"""사용자 파일 업로드 → 표준화(UTF-8 CSV) → 객체 저장소 적재.

업로드한 파일도 '저장 위치'의 한 종류로 다룬다. 버킷·경로 규칙은 app/storage_layout.py 가 기준이다.
모두 ① 레거시 단계(legacy 버킷)다.
  legacy/{upload_id}/original/...       원본 그대로 (재현·감사용)
  legacy/{upload_id}/converted/...csv   CSV 커넥터가 읽을 UTF-8 CSV 사본
  legacy/{upload_id}/_annotation/...    (선택) 컬럼 정의서
  legacy/{upload_id}/_upload.json       업로드 기록
이후 처리는 기존 CSV 커넥터(test → discover → register)와 같다.

지원 형식: CSV/TSV/TXT(인코딩 자동 판별: UTF-8 → CP949), Excel(xlsx/xlsm/xls, 시트마다 CSV 1개),
Parquet, JSON(레코드 배열), ZIP(위 형식들을 묶은 압축 — 폴더 구조 유지).
"""
from __future__ import annotations

import codecs
import hashlib
import re
import shutil
import uuid
import zipfile
from dataclasses import dataclass, field
from pathlib import Path, PurePosixPath
from typing import Any, BinaryIO, Iterable, Optional

import pandas as pd
from pydantic import BaseModel, Field

from app.common.errors import UploadError  # noqa: F401  (기존 import 경로 호환)
from app.storage_layout import (BUCKETS, ObjectStore, annotation_key, converted_key, object_store_from, original_key,
                                upload_record_key)

from .config import IngestionSettings

TABLE_EXT = {".csv", ".tsv", ".txt"}
EXCEL_EXT = {".xlsx", ".xlsm", ".xls"}
OTHER_EXT = {".parquet", ".json"}
ARCHIVE_EXT = {".zip"}
SUPPORTED_EXT = TABLE_EXT | EXCEL_EXT | OTHER_EXT | ARCHIVE_EXT
ANNOTATION_EXT = {".xlsx", ".xls", ".csv"}
_CHUNK = 1 << 20


class UploadedTable(BaseModel):
    path: str                       # data/ 아래 상대 경로 (정규화된 CSV)
    source: str                     # 원본 파일명 (+ #시트 / zip 내부 경로)
    encoding: Optional[str] = None  # 원본 텍스트 인코딩 (CSV 계열)
    rows: Optional[int] = None      # 변환 시 셀 수 있었던 경우의 행 수 (Excel/Parquet/JSON)
    bytes: int = 0


class UploadResult(BaseModel):
    upload_id: str
    location: str                   # CSV 커넥터에 넘길 위치 = legacy/{upload_id}/converted/ (s3://... 또는 서버 경로)
    raw_location: str               # 원본 위치 = legacy/{upload_id}/original/ (필드 이름은 화면 호환으로 유지)
    pattern: str = "**/*.csv"
    annotation_uri: Optional[str] = None
    storage: str                    # "s3" | "local"
    tables: list[UploadedTable] = Field(default_factory=list)
    skipped: list[str] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
    total_bytes: int = 0


# ---------------------------------------------------------------------------- 변환
def _safe_rel(name: str) -> PurePosixPath:
    """업로드/압축 내부 경로를 안전한 상대 경로로 (zip-slip·절대경로 차단)."""
    parts = [p for p in PurePosixPath(name.replace("\\", "/")).parts if p not in ("", ".", "..", "/")]
    parts = [re.sub(r"[^\w.\-가-힣 ()]+", "_", p).strip() or "_" for p in parts]
    if not parts:
        raise UploadError(f"잘못된 파일명: {name!r}")
    return PurePosixPath(*parts)


def _detect_encoding(path: Path) -> str:
    """UTF-8(BOM 포함)로 끝까지 디코딩되면 utf-8, 아니면 CP949(국내 설비·MES 내보내기)."""
    dec = codecs.getincrementaldecoder("utf-8-sig")()
    try:
        with path.open("rb") as f:
            while chunk := f.read(_CHUNK):
                dec.decode(chunk)
            dec.decode(b"", final=True)
        return "utf-8"
    except UnicodeDecodeError:
        pass
    dec = codecs.getincrementaldecoder("cp949")()
    try:
        with path.open("rb") as f:
            while chunk := f.read(_CHUNK):
                dec.decode(chunk)
            dec.decode(b"", final=True)
        return "cp949"
    except UnicodeDecodeError as exc:
        raise UploadError(f"{path.name}: 텍스트 인코딩을 판별할 수 없습니다 (UTF-8/CP949 아님)") from exc


def _to_utf8(src: Path, dst: Path, encoding: str) -> None:
    dst.parent.mkdir(parents=True, exist_ok=True)
    if encoding == "utf-8":
        # BOM 제거만 하고 그대로 복사
        with src.open("rb") as f, dst.open("wb") as out:
            head = f.read(3)
            if head != codecs.BOM_UTF8:
                out.write(head)
            shutil.copyfileobj(f, out, _CHUNK)
        return
    with src.open("r", encoding=encoding, newline="") as f, dst.open("w", encoding="utf-8", newline="") as out:
        shutil.copyfileobj(f, out, _CHUNK)


def _header_row(raw: pd.DataFrame) -> int:
    """제목·빈 줄이 위에 있는 엑셀 시트에서 실제 헤더 행을 찾는다 (값이 채워진 비율이 처음으로 80% 이상인 행)."""
    if raw.empty:
        return 0
    width = raw.notna().sum(axis=1).max()
    for i, n in enumerate(raw.notna().sum(axis=1).head(30)):
        if width and n >= 0.8 * width:
            return i
    return 0


def _frame_to_csv(df: pd.DataFrame, dst: Path) -> int:
    dst.parent.mkdir(parents=True, exist_ok=True)
    df.to_csv(dst, index=False, encoding="utf-8")
    return len(df)


def _excel_tables(src: Path, rel: PurePosixPath, out_dir: Path) -> Iterable[tuple[Path, PurePosixPath, str, int]]:
    try:
        sheets = pd.read_excel(src, sheet_name=None, header=None, dtype=object)
    except Exception as exc:
        raise UploadError(f"{rel}: 엑셀 파일을 읽을 수 없습니다 ({str(exc).splitlines()[0]})") from exc
    multi = len(sheets) > 1
    for sheet, raw in sheets.items():
        raw = raw.dropna(how="all").dropna(axis=1, how="all")
        if raw.empty:
            continue
        h = _header_row(raw)
        header = [str(c).strip() if pd.notna(c) else f"column_{j + 1}" for j, c in enumerate(raw.iloc[h])]
        df = raw.iloc[h + 1:].copy()
        df.columns = header
        stem = rel.with_suffix("").as_posix()
        name = f"{stem}__{_safe_rel(str(sheet)).as_posix()}.csv" if multi else f"{stem}.csv"
        dst_rel = PurePosixPath(name)
        dst = out_dir / dst_rel
        yield dst, dst_rel, f"{rel}#{sheet}", _frame_to_csv(df, dst)


@dataclass
class _Work:
    out_dir: Path
    tables: list[UploadedTable] = field(default_factory=list)
    skipped: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)


def _convert(src: Path, rel: PurePosixPath, work: _Work, settings: IngestionSettings, depth: int = 0) -> None:
    ext = rel.suffix.lower()
    if ext in TABLE_EXT:
        enc = _detect_encoding(src)
        dst_rel = rel.with_suffix(".csv")
        dst = work.out_dir / dst_rel
        _to_utf8(src, dst, enc)
        if enc != "utf-8":
            work.warnings.append(f"{rel}: {enc.upper()} 인코딩을 UTF-8 로 변환했습니다")
        work.tables.append(UploadedTable(path=dst_rel.as_posix(), source=str(rel), encoding=enc, bytes=dst.stat().st_size))
    elif ext in EXCEL_EXT:
        found = False
        for dst, dst_rel, source, rows in _excel_tables(src, rel, work.out_dir):
            found = True
            work.tables.append(UploadedTable(path=dst_rel.as_posix(), source=source, rows=rows, bytes=dst.stat().st_size))
        if not found:
            work.skipped.append(f"{rel}: 데이터가 있는 시트가 없습니다")
    elif ext == ".parquet":
        dst_rel = rel.with_suffix(".csv")
        dst = work.out_dir / dst_rel
        rows = _frame_to_csv(pd.read_parquet(src), dst)
        work.tables.append(UploadedTable(path=dst_rel.as_posix(), source=str(rel), rows=rows, bytes=dst.stat().st_size))
    elif ext == ".json":
        try:
            df = pd.read_json(src)
        except ValueError:
            df = pd.read_json(src, lines=True)
        if not isinstance(df, pd.DataFrame) or df.empty:
            work.skipped.append(f"{rel}: 표 형태(레코드 배열) JSON 이 아닙니다")
            return
        dst_rel = rel.with_suffix(".csv")
        dst = work.out_dir / dst_rel
        rows = _frame_to_csv(df, dst)
        work.tables.append(UploadedTable(path=dst_rel.as_posix(), source=str(rel), rows=rows, bytes=dst.stat().st_size))
    elif ext in ARCHIVE_EXT:
        if depth > 0:
            work.skipped.append(f"{rel}: 압축 안의 압축은 풀지 않습니다")
            return
        _extract_zip(src, rel, work, settings)
    else:
        work.skipped.append(f"{rel}: 지원하지 않는 형식")


def _extract_zip(src: Path, rel: PurePosixPath, work: _Work, settings: IngestionSettings) -> None:
    tmp = work.out_dir.parent / "unzip" / rel.with_suffix("").as_posix()
    try:
        zf = zipfile.ZipFile(src)
    except zipfile.BadZipFile as exc:
        raise UploadError(f"{rel}: 손상된 ZIP 파일입니다") from exc
    with zf:
        total = 0
        members = [m for m in zf.infolist() if not m.is_dir()]
        if len(members) > settings.max_files:
            raise UploadError(f"{rel}: 압축 안 파일이 {len(members)}개로 한도({settings.max_files})를 넘습니다")
        for m in members:
            name = m.filename
            if name.startswith("__MACOSX/") or PurePosixPath(name).name.startswith("._") or PurePosixPath(name).name == ".DS_Store":
                continue
            total += m.file_size
            if total > settings.upload_max_bytes * 4:
                raise UploadError(f"{rel}: 압축 해제 크기가 너무 큽니다")
            inner = rel.with_suffix("") / _safe_rel(name)
            if inner.suffix.lower() not in SUPPORTED_EXT - ARCHIVE_EXT:
                work.skipped.append(f"{rel}/{name}: 지원하지 않는 형식")
                continue
            dst = tmp / _safe_rel(name)
            dst.parent.mkdir(parents=True, exist_ok=True)
            with zf.open(m) as f, dst.open("wb") as out:
                shutil.copyfileobj(f, out, _CHUNK)
            _convert(dst, inner, work, settings, depth=1)


# ---------------------------------------------------------------------------- 진입점
class UploadService:
    def __init__(self, settings: IngestionSettings, data_dir: Path, store: Optional[ObjectStore] = None):
        self.settings = settings
        self.root = Path(data_dir) / "ingestion"
        self.store = store or object_store_from(settings, data_dir)
        self.recorder: Any = None  # AI Works 테이블 기록기 (AiWorksRecorder) — 설정 시 raw 원본을 storage_object 로 기록

    @staticmethod
    def _file_info(key: str, path: Path, content_type: Optional[str] = None) -> dict:
        h = hashlib.sha256()
        with path.open("rb") as f:
            while chunk := f.read(_CHUNK):
                h.update(chunk)
        return {"key": key, "name": path.name, "size": path.stat().st_size, "sha256": h.hexdigest(),
                "content_type": content_type}

    def save(self, files: list[tuple[str, BinaryIO]], annotation: Optional[tuple[str, BinaryIO]] = None) -> UploadResult:
        if not files:
            raise UploadError("업로드할 파일이 없습니다")
        upload_id = f"up_{uuid.uuid4().hex[:12]}"
        work_dir = self.root / "tmp" / upload_id
        raw_dir, out_dir = work_dir / "raw", work_dir / "data"
        work = _Work(out_dir=out_dir)
        try:
            # 1) 원본 임시 저장 (스트리밍, 크기 제한)
            total = 0
            saved: list[tuple[Path, PurePosixPath]] = []
            for name, fh in files:
                rel = _safe_rel(name)
                if rel.suffix.lower() not in SUPPORTED_EXT:
                    work.skipped.append(f"{rel}: 지원하지 않는 형식 (CSV·TSV·TXT·Excel·Parquet·JSON·ZIP)")
                    continue
                dst = raw_dir / rel
                dst.parent.mkdir(parents=True, exist_ok=True)
                with dst.open("wb") as out:
                    while chunk := fh.read(_CHUNK):
                        total += len(chunk)
                        if total > self.settings.upload_max_bytes:
                            raise UploadError(f"업로드 크기가 한도({self.settings.upload_max_bytes / 1e9:.1f} GB)를 넘습니다 — "
                                              "대용량은 객체 저장소(landing 버킷)에 직접 올린 뒤 '저장소에서 연결'을 사용하세요")
                        out.write(chunk)
                saved.append((dst, rel))

            # 2) 표준화 (UTF-8 CSV)
            for path, rel in saved:
                _convert(path, rel, work, self.settings)
            if not work.tables:
                raise UploadError("읽을 수 있는 표 형식 데이터가 없습니다. " + "; ".join(work.skipped[:5]))

            # 3) 저장소 적재: legacy/{id}/original/원본, legacy/{id}/converted/표.csv
            bucket = BUCKETS.legacy
            raw_files: list[dict] = []
            converted_files: list[dict] = []
            for path, rel in saved:
                key = original_key(upload_id, rel.as_posix())
                self.store.put_file(bucket, key, path)
                raw_files.append(self._file_info(key, path))
            for t in work.tables:
                key = converted_key(upload_id, t.path)
                self.store.put_file(bucket, key, out_dir / t.path, "text/csv")
                converted_files.append(self._file_info(key, out_dir / t.path, "text/csv"))

            annotation_uri = None
            annotation_file: Optional[dict] = None
            if annotation:
                aname, afh = annotation
                arel = _safe_rel(aname)
                if arel.suffix.lower() not in ANNOTATION_EXT:
                    raise UploadError("컬럼 정의서는 xlsx·xls·csv 형식이어야 합니다")
                apath = work_dir / f"annotation{arel.suffix.lower()}"
                with apath.open("wb") as out:
                    shutil.copyfileobj(afh, out, _CHUNK)
                annotation_uri = self.store.put_file(bucket, annotation_key(upload_id, arel.name), apath)
                annotation_file = {**self._file_info(annotation_key(upload_id, arel.name), apath), "name": arel.name}

            result = UploadResult(
                upload_id=upload_id,
                location=self.store.uri(bucket, converted_key(upload_id)),
                raw_location=self.store.uri(bucket, original_key(upload_id)),
                annotation_uri=annotation_uri,
                storage="s3" if self.store.is_s3 else "local",
                tables=work.tables, skipped=work.skipped, warnings=work.warnings,
                total_bytes=sum(t.bytes for t in work.tables),
            )
            self.store.put_json(bucket, upload_record_key(upload_id), result.model_dump(mode="json"))
            if self.recorder is not None:
                try:
                    self.recorder.record_upload(upload_id, bucket, raw_files, annotation_file, converted_files)
                except Exception:
                    # DB 에 남기지 못한 업로드는 저장소에도 남기지 않는다 (경로 없는 파일 방지)
                    self.store.delete_prefix(bucket, f"{upload_id}/")
                    raise
            return result
        finally:
            shutil.rmtree(work_dir, ignore_errors=True)
