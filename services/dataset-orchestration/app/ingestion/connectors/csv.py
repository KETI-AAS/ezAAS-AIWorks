"""CSV 커넥터 — 객체 저장소(s3://) 또는 허용된 서버 로컬 경로의 CSV 파일 묶음을 DuckDB 로 직접 읽는다.

- 파일을 API 서버로 업로드하지 않는다. 위치(버킷/경로 + 패턴)만 등록한다.
- 스키마 탐색: 파일마다 헤더·자료형만 추론해 컬럼 구성이 같은 파일끼리 묶는다.
- 샘플: 여러 파일에서 고르게 일부 행만 읽는다 (매핑·프로파일용).
- 추출: 매핑 명세에 있는 컬럼만 읽어 Parquet 으로 스트리밍 저장한다 (전체를 메모리에 올리지 않음).
"""
from __future__ import annotations

import difflib
import hashlib
import io
import math
import re
from pathlib import Path
from typing import Any, Optional

import pandas as pd
import pyarrow.parquet as pq

from app.mapping.schemas.legacy import ColumnMetadataInput

from ..config import IngestionSettings
from ..duck import connect, ensure_extension, quote_ident
from ..schemas import (
    AnnotationInfo,
    ConnectionTestResult,
    CsvSourceConfig,
    GroupColumn,
    SchemaGroup,
    SourceFile,
)
from .base import Connector

_NATIVE_ENCODINGS = {"utf-8", "utf8", "utf-16", "utf16", "latin-1", "latin1"}
_AUTO_FALLBACK = "cp949"   # 국내 설비·MES 내보내기 CSV 에 흔한 인코딩

_ANNOTATION_ALIASES = {
    "column_name": ("column_name", "column", "columnname", "컬럼명", "컬럼", "name", "feature"),
    "description": ("description", "desc", "설명", "definition"),
    "unit": ("unit", "units", "단위", "uom"),
    "data_type": ("data_type", "datatype", "dtype", "type", "자료형"),
    "role": ("role", "역할"),
    "variable_group": ("variable_group", "group", "variablegroup"),
    "dataset_name": ("dataset_name", "dataset", "데이터셋"),
}


class SourceAccessError(ValueError):
    """원천 위치에 접근할 수 없음 (경로·권한·파일 없음)."""


class CsvConnector(Connector):
    type = "csv"
    title = "CSV 파일 (객체 저장소 / 서버 경로)"
    description = "버킷 또는 서버 폴더의 CSV 파일들을 업로드 없이 직접 읽습니다. 헤더가 같은 파일끼리 하나의 데이터셋으로 묶습니다."
    config_model = CsvSourceConfig

    def __init__(self, config: CsvSourceConfig, settings: IngestionSettings):
        super().__init__(config, settings)
        self.cfg: CsvSourceConfig = config
        self._encoding: Optional[str] = None if (config.encoding or "auto").lower() == "auto" else config.encoding.lower()

    @property
    def encoding(self) -> str:
        return self._encoding or "utf-8"

    # ------------------------------------------------------------------ 위치·연결
    def _resolve_uri(self, uri: str) -> tuple[bool, str]:
        uri = uri.strip()
        if uri.startswith("s3://"):
            return True, uri
        if "://" in uri:
            raise SourceAccessError(f"지원하지 않는 경로 형식: {uri} (s3:// 또는 서버 경로)")
        roots = [Path(r).resolve() for r in self.settings.local_roots]
        if not roots:
            raise SourceAccessError("서버 로컬 경로 사용이 비활성화되어 있습니다 (INGESTION_LOCAL_ROOTS 설정 필요). s3:// 경로를 사용하세요")
        p = Path(uri).resolve()
        if not any(p == r or r in p.parents for r in roots):
            raise SourceAccessError(f"허용된 경로(INGESTION_LOCAL_ROOTS) 밖입니다: {uri}")
        return False, p.as_posix()

    def _glob(self) -> tuple[bool, str]:
        is_s3, base = self._resolve_uri(self.cfg.location)
        if base.lower().endswith((".csv", ".tsv", ".txt")) or any(ch in base for ch in "*?["):
            return is_s3, base
        pattern = self.cfg.pattern.strip().lstrip("/")
        if ".." in pattern.split("/"):
            raise SourceAccessError("패턴에 '..' 을 쓸 수 없습니다")
        return is_s3, f"{base.rstrip('/')}/{pattern}"

    def validate(self) -> None:
        self._glob()
        if self.cfg.annotation_uri:
            self._resolve_uri(self.cfg.annotation_uri)

    def _con(self):
        is_s3, _ = self._glob()
        return connect(self.settings, s3=is_s3)

    def _read_opts(self, sniff_rows: Optional[int] = None) -> tuple[str, dict[str, Any]]:
        """read_csv 옵션 SQL 조각 + 파라미터."""
        opts = ["header := $header", "nullstr := $nullstr", "union_by_name := true", "sample_size := $sample_size"]
        params: dict[str, Any] = {
            "header": self.cfg.header,
            "nullstr": self.cfg.null_strings or [""],
            "sample_size": int(sniff_rows or self.settings.sniff_rows),
        }
        if self.cfg.delimiter:
            opts.append("delim := $delim")
            params["delim"] = self.cfg.delimiter
        enc = self.encoding
        if enc not in ("utf-8", "utf8"):
            opts.append("encoding := $encoding")
            params["encoding"] = enc
        return ", ".join(opts), params

    def _load_encoding_ext(self, con, enc: str) -> None:
        if enc in _NATIVE_ENCODINGS:
            return
        try:
            ensure_extension(con, "encodings")
        except Exception as exc:
            raise SourceAccessError(
                f"인코딩 '{enc}' 을(를) 읽을 수 없습니다 (DuckDB encodings 확장 필요: pip install duckdb-extension-encodings). "
                "UTF-8 로 변환해 올리거나 확장을 설치하세요"
            ) from exc

    def _prepare(self, con, probe: Optional[str] = None) -> None:
        """인코딩 준비. encoding=auto 이면 첫 파일로 UTF-8 을 시도하고, 깨지면 CP949 로 판정한다."""
        if self._encoding is None and probe is not None:
            try:
                self._encoding = "utf-8"
                self._describe(con, probe, 256)
            except Exception as exc:
                if "unicode" not in str(exc).lower() and "utf-8" not in str(exc).lower():
                    self._encoding = None
                    raise
                self._load_encoding_ext(con, _AUTO_FALLBACK)
                self._encoding = _AUTO_FALLBACK
                self._describe(con, probe, 256)
            return
        self._load_encoding_ext(con, self.encoding)

    def _list_files(self, con) -> list[SourceFile]:
        _, glob = self._glob()
        try:
            rows = con.execute("SELECT filename, size FROM read_blob($g) ORDER BY filename", {"g": glob}).fetchall()
        except Exception as exc:
            msg = str(exc)
            if "No files found" in msg or "does not exist" in msg:
                raise SourceAccessError(f"패턴에 맞는 파일이 없습니다: {glob}") from exc
            raise SourceAccessError(f"원천에 접근할 수 없습니다: {msg.splitlines()[0]}") from exc
        if not rows:
            raise SourceAccessError(f"패턴에 맞는 파일이 없습니다: {glob}")
        return [SourceFile(path=r[0], size=int(r[1]) if r[1] is not None else None) for r in rows]

    def _describe(self, con, path: str, sniff_rows: int) -> list[GroupColumn]:
        opts, params = self._read_opts(sniff_rows)
        params["f"] = path
        rows = con.execute(f"DESCRIBE SELECT * FROM read_csv($f, {opts})", params).fetchall()
        return [GroupColumn(name=str(r[0]), type=str(r[1])) for r in rows]

    # ------------------------------------------------------------------ 인터페이스 구현
    def test(self) -> ConnectionTestResult:
        try:
            con = self._con()
            files = self._list_files(con)
            self._prepare(con, probe=files[0].path)
            cols = self._describe(con, files[0].path, min(self.settings.sniff_rows, 512))
        except Exception as exc:
            return ConnectionTestResult(ok=False, message=str(exc).splitlines()[0])
        warnings = []
        if len(files) > self.settings.max_files:
            warnings.append(f"파일 수 {len(files)} 가 한도 {self.settings.max_files} 를 넘습니다 — 패턴을 좁혀 주세요")
        total = sum(f.size or 0 for f in files)
        return ConnectionTestResult(
            ok=True, file_count=len(files), total_bytes=total, sample_files=[f.path for f in files[:5]],
            message=f"파일 {len(files)}개 ({total / 1e6:.1f} MB), 첫 파일 컬럼 {len(cols)}개 확인, 인코딩 {self.encoding}",
            warnings=warnings,
        )

    @staticmethod
    def _spread(n: int, k: int) -> list[int]:
        """0..n-1 에서 처음·끝을 포함해 고르게 k 개 인덱스 (파일명이 날짜·폴더 순이면 기간 전체를 덮는다)."""
        if n <= k:
            return list(range(n))
        return sorted({round(i * (n - 1) / (k - 1)) for i in range(k)})

    def discover(self) -> list[SchemaGroup]:
        con = self._con()
        files = self._list_files(con)
        if len(files) > self.settings.max_files:
            raise SourceAccessError(
                f"파일 {len(files)}개 — 한 소스에서 다룰 수 있는 최대 파일 수({self.settings.max_files})를 넘습니다. "
                "패턴(기간·폴더)을 나눠 등록하세요")
        self._prepare(con, probe=files[0].path)

        sampled = len(files) > self.settings.schema_check_limit
        probe_idx = self._spread(len(files), max(2, self.settings.schema_probe_files)) if sampled else list(range(len(files)))

        # 1) 헤더 확인 (전체 또는 표본)
        keys: dict[int, tuple[str, ...]] = {}
        groups: dict[tuple[str, ...], dict[str, Any]] = {}
        for i in probe_idx:
            cols = self._describe(con, files[i].path, self.settings.sniff_rows)
            key = tuple(c.name for c in cols)
            keys[i] = key
            g = groups.setdefault(key, {"columns": cols, "files": [], "types": {c.name: set() for c in cols}, "checked": 0, "uncertain": 0})
            g["checked"] += 1
            for c in cols:
                g["types"][c.name].add(c.type)

        # 2) 파일 배정 — 표본 모드에서는 확인하지 않은 파일을 바로 앞 표본 파일의 그룹으로 본다
        probes = sorted(keys)
        p = 0
        for i, f in enumerate(files):
            while p + 1 < len(probes) and probes[p + 1] <= i:
                p += 1
            key = keys[probes[p]]
            g = groups[key]
            g["files"].append(f)
            if i not in keys and p + 1 < len(probes) and keys[probes[p + 1]] != key:
                g["uncertain"] += 1   # 앞뒤 표본의 스키마가 달라 경계가 불확실한 구간

        out = []
        for key, g in groups.items():
            gid = "g_" + hashlib.sha1("\x1f".join(key).encode()).hexdigest()[:10]
            conflicts = {k: sorted(v) for k, v in g["types"].items() if len(v) > 1}
            notes = []
            if sampled:
                notes.append(
                    f"파일 {len(g['files']):,}개 중 {g['checked']:,}개의 헤더로 스키마를 확인했습니다 "
                    f"(전체 {len(files):,}개 중 {len(probe_idx):,}개 표본, 파일명 순으로 고르게 선택)")
                if g["uncertain"]:
                    notes.append(f"스키마가 바뀌는 구간 근처의 파일 {g['uncertain']:,}개는 그룹 배정이 추정입니다 — "
                                 "없는 컬럼은 생성 단계에서 결측으로 읽히고 입력 적합성 검증에서 드러납니다")
            out.append(SchemaGroup(
                group_id=gid, columns=g["columns"], file_count=len(g["files"]),
                total_bytes=sum(f.size or 0 for f in g["files"]), files=g["files"], type_conflicts=conflicts,
                schema_basis="sampled" if sampled else "exact", checked_file_count=g["checked"], notes=notes,
            ))
        out.sort(key=lambda g: -g.file_count)
        return out

    def _union_sql(self, paths: list[str], per_file: Optional[int]) -> tuple[str, dict[str, Any]]:
        opts, params = self._read_opts()
        parts = []
        for i, p in enumerate(paths):
            params[f"f{i}"] = p
            lim = f" LIMIT {int(per_file)}" if per_file else ""
            parts.append(f"(SELECT * FROM read_csv($f{i}, {opts}){lim})")
        return " UNION ALL BY NAME ".join(parts), params

    def sample(self, group: SchemaGroup, n: int) -> pd.DataFrame:
        con = self._con()
        self._prepare(con, probe=group.files[0].path)
        files = [f.path for f in group.files]
        k = max(1, min(self.settings.sample_files, len(files)))
        idx = sorted({round(i * (len(files) - 1) / max(k - 1, 1)) for i in range(k)}) if len(files) > 1 else [0]
        picked = [files[i] for i in idx]
        sql, params = self._union_sql(picked, math.ceil(n / len(picked)))
        df = con.execute(f"SELECT * FROM ({sql}) LIMIT {int(n)}", params).df()
        order = [c.name for c in group.columns]
        return df[[c for c in order if c in df.columns]]

    def _all_files_sql(self, group: SchemaGroup, select: str) -> tuple[str, dict[str, Any]]:
        opts, params = self._read_opts()
        params["files"] = [f.path for f in group.files]
        return f"SELECT {select} FROM read_csv($files, {opts})", params

    def count_rows(self, group: SchemaGroup) -> int:
        con = self._con()
        self._prepare(con, probe=group.files[0].path)
        sql, params = self._all_files_sql(group, "count(*)")
        return int(con.execute(sql, params).fetchone()[0])

    def estimate_rows(self, group: SchemaGroup) -> int:
        """표본 파일의 행 수로 전체 행 수를 추정한다 (바이트 비율 우선, 크기 정보가 없으면 파일 수 비율)."""
        con = self._con()
        self._prepare(con, probe=group.files[0].path)
        idx = self._spread(len(group.files), max(1, self.settings.count_probe_files))
        picked = [group.files[i] for i in idx]
        opts, params = self._read_opts()
        params["files"] = [f.path for f in picked]
        rows = int(con.execute(f"SELECT count(*) FROM read_csv($files, {opts})", params).fetchone()[0])
        picked_bytes = sum(f.size or 0 for f in picked)
        if picked_bytes and group.total_bytes:
            return round(rows * group.total_bytes / picked_bytes)
        return round(rows * len(group.files) / len(picked))

    def extract(self, group: SchemaGroup, columns: list[str], out_path: Path) -> int:
        known = {c.name for c in group.columns}
        missing = [c for c in columns if c not in known]
        if missing:
            raise SourceAccessError(f"원천 그룹에 없는 컬럼: {missing}")
        con = self._con()
        self._prepare(con, probe=group.files[0].path)
        select = ", ".join(quote_ident(c) for c in columns)
        sql, params = self._all_files_sql(group, select)
        rel = con.sql(sql, params=params)
        # 스트리밍 읽기 — DuckDB 2.x: to_arrow_reader / 1.x: fetch_arrow_reader
        reader = rel.to_arrow_reader(100_000) if hasattr(rel, "to_arrow_reader") else rel.fetch_arrow_reader(100_000)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        rows = 0
        writer = None
        try:
            for batch in reader:
                if writer is None:
                    writer = pq.ParquetWriter(out_path, batch.schema)
                writer.write_batch(batch)
                rows += batch.num_rows
            if writer is None:  # 빈 결과
                pq.write_table(reader.schema.empty_table(), out_path)
        finally:
            if writer is not None:
                writer.close()
        return rows

    def current_files(self, group: SchemaGroup) -> list[SourceFile]:
        con = self._con()
        try:
            rows = con.execute("SELECT filename, size FROM read_blob($files) ORDER BY filename",
                               {"files": [f.path for f in group.files]}).fetchall()
        except Exception as exc:
            raise SourceAccessError(f"등록 당시 파일 중 일부에 접근할 수 없습니다: {str(exc).splitlines()[0]}") from exc
        return [SourceFile(path=r[0], size=int(r[1]) if r[1] is not None else None) for r in rows]

    # ------------------------------------------------------------------ 컬럼 정의 파일(annotation)
    def _read_bytes(self, uri: str) -> bytes:
        is_s3, path = self._resolve_uri(uri)
        if is_s3:
            con = connect(self.settings, s3=True)
            row = con.execute("SELECT content FROM read_blob($u)", {"u": path}).fetchone()
            if not row:
                raise SourceAccessError(f"annotation 파일을 찾을 수 없습니다: {uri}")
            return bytes(row[0])
        return Path(path).read_bytes()

    def read_annotation(self, columns: list[str]) -> Optional[AnnotationInfo]:
        uri = self.cfg.annotation_uri
        if not uri:
            return None
        data = self._read_bytes(uri)
        suffix = Path(uri.split("?")[0]).suffix.lower()
        df = pd.read_excel(io.BytesIO(data)) if suffix in (".xlsx", ".xls") else pd.read_csv(io.BytesIO(data))
        return parse_annotation(df, uri, columns, self.cfg.annotation_dataset_name)


def _norm(s: str) -> str:
    return re.sub(r"[\s_\-/]+", "", str(s)).lower()


def parse_annotation(df: pd.DataFrame, uri: str, columns: list[str], dataset_name: Optional[str] = None) -> AnnotationInfo:
    """컬럼 정의 파일(dataset_name, column_name, role, variable_group, data_type, description, [unit]) 해석.

    이름이 정확히(대소문자·공백 무시) 같은 컬럼에만 적용한다. 비슷한 이름은 자동 적용하지 않고 경고로 알린다
    (추정을 사실처럼 반영하지 않는 원칙)."""
    header = {_norm(c): c for c in df.columns}
    col_of = {}
    for key, aliases in _ANNOTATION_ALIASES.items():
        for a in aliases:
            if _norm(a) in header:
                col_of[key] = header[_norm(a)]
                break
    if "column_name" not in col_of:
        raise ValueError("annotation 파일에 column_name(컬럼명) 열이 없습니다")
    warnings: list[str] = []
    if dataset_name and "dataset_name" in col_of:
        df = df[df[col_of["dataset_name"]].astype(str) == dataset_name]
    elif "dataset_name" in col_of and df[col_of["dataset_name"]].nunique() > 1:
        warnings.append("annotation 에 여러 dataset_name 이 있습니다 — annotation_dataset_name 으로 선택하세요")

    by_norm = {_norm(c): c for c in columns}
    out: dict[str, ColumnMetadataInput] = {}
    missing: list[str] = []
    for _, row in df.iterrows():
        raw_name = str(row[col_of["column_name"]]).strip()
        if not raw_name or raw_name.lower() == "nan":
            continue
        target = by_norm.get(_norm(raw_name))
        if not target:
            missing.append(raw_name)
            continue

        def val(key: str) -> Optional[str]:
            if key not in col_of:
                return None
            v = row[col_of[key]]
            return None if pd.isna(v) or str(v).strip() == "" else str(v).strip()

        extra = {k: val(k) for k in ("data_type", "role", "variable_group", "dataset_name") if val(k) is not None}
        extra["source"] = f"annotation:{uri}"
        out[target] = ColumnMetadataInput(description=val("description"), unit=val("unit"), extra=extra)

    not_annotated = [c for c in columns if c not in out]
    for m in missing:
        close = difflib.get_close_matches(m, not_annotated, n=1, cutoff=0.75)
        if close:
            warnings.append(f"annotation 의 '{m}' 과(와) 데이터의 '{close[0]}' 이름이 비슷합니다 — 오타인지 확인하세요 (자동 적용하지 않음)")
    has_unit = "unit" in col_of
    if not has_unit:
        warnings.append("annotation 에 unit(단위) 열이 없습니다 — 단위는 '미확인'으로 남습니다. unit 열 추가를 권장합니다")
    return AnnotationInfo(uri=uri, columns=out, missing_in_data=missing, not_annotated=not_annotated,
                          has_unit=has_unit, warnings=warnings)
