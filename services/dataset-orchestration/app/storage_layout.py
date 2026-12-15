"""객체 저장소(RustFS/MinIO 등 S3 호환) 버킷·경로 체계 — 서비스 전체의 단일 기준.

데이터셋 생성의 세 단계마다 버킷을 하나씩 둔다. 버킷 = 단계 = DB 테이블 = AAS 계보(DataLineage) 칸.

  landing/    외부 시스템·사용자가 직접 넣는 원천. 서비스는 읽기만 한다 (단계 아님).
              landing/{자유 구조}/...                          (예: pcb_integrated/, daeduck_cv/2026-02-04/)
  legacy/     ① 레거시 데이터 — 사용자가 업로드한 데이터                        → DB legacy_dataset
              legacy/{upload_id}/original/{원본 경로}         업로드 원본 그대로 (재현·감사용, 수정 금지. ZIP 은 압축 그대로)
              legacy/{upload_id}/converted/{표}.csv           원본을 UTF-8 CSV 로 바꾼 사본. CSV 커넥터가 읽는 위치
                                                              (Excel 은 시트마다 1개, ZIP 은 폴더 구조 유지)
              legacy/{upload_id}/_annotation/{컬럼 정의서}
              legacy/{upload_id}/_upload.json                 업로드 기록 (파일 목록·변환 결과)
  standard/   ② 표준 데이터 — 시맨틱 매핑 + 공통 전처리 결과                 → DB dataset_build.standard_storage_object_id
              standard/{model_slug}/{build_id}/data.csv
              standard/{model_slug}/{build_id}/mapping-spec.json  확정한 매핑 명세
  ai-ready/   ③ AI-Ready 데이터셋 — 특화 전처리 결과 + AAS 카탈로그          → DB ai_ready_dataset
              ai-ready/{model_slug}/{dataset_id}/data.csv
              ai-ready/{model_slug}/{dataset_id}/aas.json           데이터셋 AAS (카탈로그 항목)
              ai-ready/{model_slug}/{dataset_id}/mapping-spec.json  생성에 쓴 매핑 명세

S3 설정(AIWORKS_S3_ENDPOINT)이 없으면 같은 구조를 서버 로컬 {data_dir}/store/{bucket}/... 에 만든다.
버킷 이름은 환경변수로 바꿀 수 있다 (S3_BUCKET_LANDING / _LEGACY / _STANDARD / _AI_READY).
"""
from __future__ import annotations

import json
import os
import re
import shutil
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Optional


@dataclass(frozen=True)
class Buckets:
    landing: str = os.getenv("S3_BUCKET_LANDING", "landing")
    legacy: str = os.getenv("S3_BUCKET_LEGACY", "legacy")
    standard: str = os.getenv("S3_BUCKET_STANDARD", "standard")
    ai_ready: str = os.getenv("S3_BUCKET_AI_READY", "ai-ready")

    def all(self) -> list[str]:
        return [self.landing, self.legacy, self.standard, self.ai_ready]


BUCKETS = Buckets()


def slug(text: Optional[str], default: str = "unknown") -> str:
    """경로용 이름: 소문자·숫자·하이픈 (한글 등은 제거). 모델 이름 → ai-ready/{model_slug}/."""
    s = re.sub(r"[^a-z0-9]+", "-", (text or "").lower()).strip("-")
    return s[:60] or default


def model_key(catalog_key: Optional[str], model_name: Optional[str], aas_id: Optional[str]) -> str:
    """ai-ready/{model_key}/ 폴더 이름: 플랫폼 모델 ID > 모델 이름 > 모델 AAS id 의 마지막 의미 있는 구간."""
    if catalog_key:
        return slug(catalog_key, "model")
    if model_name:
        return slug(model_name, "model")
    if aas_id:
        parts = [p for p in re.split(r"[/:#]", aas_id) if p and not re.fullmatch(r"v?\d+(\.\d+)*", p)]
        if parts:
            return slug(parts[-1], "model")
    return "model"


# 경로 규칙 ------------------------------------------------------------------
ORIGINAL_DIR = "original"
CONVERTED_DIR = "converted"


def _under(upload_id: str, folder: str, rel: str) -> str:
    return f"{upload_id}/{folder}/{rel}".rstrip("/") if rel else f"{upload_id}/{folder}/"


def original_key(upload_id: str, rel: str = "") -> str:
    """legacy/{upload_id}/original/{rel} — 업로드 원본."""
    return _under(upload_id, ORIGINAL_DIR, rel)


def converted_key(upload_id: str, rel: str = "") -> str:
    """legacy/{upload_id}/converted/{rel} — UTF-8 CSV 사본 (커넥터가 읽는 곳)."""
    return _under(upload_id, CONVERTED_DIR, rel)


def annotation_key(upload_id: str, filename: str) -> str:
    return f"{upload_id}/_annotation/{filename}"


def upload_record_key(upload_id: str) -> str:
    return f"{upload_id}/_upload.json"


def standard_prefix(model_slug: str, build_id: str) -> str:
    """standard/{model_slug}/{build_id}/ — 표준 데이터 (시맨틱 매핑 + 공통 전처리)."""
    return f"{model_slug}/{build_id}/"


def ai_ready_prefix(model_slug: str, dataset_id: str) -> str:
    return f"{model_slug}/{dataset_id}/"


@dataclass
class ObjectStore:
    """S3 호환 저장소(boto3) 또는 로컬 폴더에 같은 버킷/키 체계로 쓰고 읽는다."""

    endpoint: str
    access_key: str
    secret_key: str
    region: str = "us-east-1"
    use_ssl: bool = False
    url_style: str = "path"
    local_root: Path = Path("data/store")
    force_local: bool = False
    buckets: Buckets = BUCKETS
    _client: Any = field(default=None, init=False, repr=False)
    _ready: set = field(default_factory=set, init=False, repr=False)

    @property
    def is_s3(self) -> bool:
        return bool(self.endpoint) and not self.force_local

    # ---------------------------------------------------------------- 내부
    def _s3(self):
        if self._client is None:
            try:
                import boto3
                from botocore.config import Config
            except ImportError as exc:  # pragma: no cover
                raise RuntimeError("객체 저장소 쓰기에는 boto3 가 필요합니다 (pip install boto3)") from exc
            endpoint = self.endpoint if "://" in self.endpoint else f"{'https' if self.use_ssl else 'http'}://{self.endpoint}"
            self._client = boto3.client(
                "s3", endpoint_url=endpoint, region_name=self.region or "us-east-1",
                aws_access_key_id=self.access_key, aws_secret_access_key=self.secret_key,
                config=Config(s3={"addressing_style": "path" if self.url_style == "path" else "virtual"}),
            )
        return self._client

    def ensure_bucket(self, bucket: str) -> None:
        if bucket in self._ready:
            return
        if self.is_s3:
            cli = self._s3()
            try:
                cli.head_bucket(Bucket=bucket)
            except Exception:
                cli.create_bucket(Bucket=bucket)
        else:
            (self.local_root / bucket).mkdir(parents=True, exist_ok=True)
        self._ready.add(bucket)

    # ---------------------------------------------------------------- 공개 API
    def uri(self, bucket: str, key: str = "") -> str:
        if self.is_s3:
            return f"s3://{bucket}/{key}"
        p = (self.local_root / bucket / key).as_posix()
        return p + "/" if key.endswith("/") or not key else p

    def put_file(self, bucket: str, key: str, path: Path, content_type: Optional[str] = None) -> str:
        self.ensure_bucket(bucket)
        if self.is_s3:
            extra = {"ContentType": content_type} if content_type else None
            self._s3().upload_file(str(path), bucket, key, ExtraArgs=extra) if extra else \
                self._s3().upload_file(str(path), bucket, key)
        else:
            dst = self.local_root / bucket / key
            dst.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(path, dst)
        return self.uri(bucket, key)

    def put_bytes(self, bucket: str, key: str, data: bytes, content_type: Optional[str] = None) -> str:
        self.ensure_bucket(bucket)
        if self.is_s3:
            kw = {"ContentType": content_type} if content_type else {}
            self._s3().put_object(Bucket=bucket, Key=key, Body=data, **kw)
        else:
            dst = self.local_root / bucket / key
            dst.parent.mkdir(parents=True, exist_ok=True)
            dst.write_bytes(data)
        return self.uri(bucket, key)

    def put_json(self, bucket: str, key: str, obj: Any) -> str:
        return self.put_bytes(bucket, key, json.dumps(obj, ensure_ascii=False, indent=2, default=str).encode("utf-8"),
                              "application/json")

    def get_bytes(self, bucket: str, key: str) -> bytes:
        if self.is_s3:
            return self._s3().get_object(Bucket=bucket, Key=key)["Body"].read()
        return (self.local_root / bucket / key).read_bytes()

    def list_keys(self, bucket: str, prefix: str = "", suffix: str = "") -> list[str]:
        if self.is_s3:
            self.ensure_bucket(bucket)
            out: list[str] = []
            token = None
            while True:
                kw = {"Bucket": bucket, "Prefix": prefix}
                if token:
                    kw["ContinuationToken"] = token
                r = self._s3().list_objects_v2(**kw)
                out += [o["Key"] for o in r.get("Contents", []) if o["Key"].endswith(suffix)]
                if not r.get("IsTruncated"):
                    return out
                token = r.get("NextContinuationToken")
        base = self.local_root / bucket
        if not base.exists():
            return []
        keys = (p.relative_to(base).as_posix() for p in base.rglob("*") if p.is_file())
        return sorted(k for k in keys if k.startswith(prefix) and k.endswith(suffix))

    def split(self, uri: str) -> Optional[tuple[str, str]]:
        """URI → (bucket, key). 이 저장소의 위치가 아니면 None."""
        if uri.startswith("s3://"):
            rest = uri[5:]
            bucket, _, key = rest.partition("/")
            return bucket, key
        try:
            rel = Path(uri).resolve().relative_to(self.local_root.resolve()).as_posix()
        except ValueError:
            return None
        bucket, _, key = rel.partition("/")
        return bucket, key + ("/" if uri.endswith("/") and key else "")

    def layer_of(self, uri: Optional[str]) -> Optional[str]:
        """위치가 어느 계층(landing/legacy/standard/ai-ready)인지. 저장소 밖이면 external."""
        if not uri:
            return None
        sp = self.split(uri)
        if not sp:
            return "external"
        names = {self.buckets.landing: "landing", self.buckets.legacy: "legacy",
                 self.buckets.standard: "standard", self.buckets.ai_ready: "ai-ready"}
        return names.get(sp[0], "external")

    def upload_id_of(self, uri: Optional[str]) -> Optional[str]:
        """legacy/{upload_id}/... 위치면 upload_id, 아니면 None."""
        sp = self.split(uri) if uri else None
        if not sp or sp[0] != self.buckets.legacy or not sp[1]:
            return None
        return sp[1].split("/", 1)[0] or None

    def original_uri_for(self, uri: str) -> Optional[str]:
        """legacy/{upload_id}/converted/ (커넥터가 읽는 사본) → legacy/{upload_id}/original/ (업로드 원본)."""
        upload_id = self.upload_id_of(uri)
        return self.uri(self.buckets.legacy, original_key(upload_id)) if upload_id else None

    def delete_prefix(self, bucket: str, prefix: str) -> int:
        """prefix 아래 객체를 지운다 (DB 기록에 실패한 단계의 파일 정리용). 지운 개수."""
        if not prefix.strip("/"):
            raise ValueError("빈 prefix 는 지우지 않습니다")
        keys = self.list_keys(bucket, prefix)
        if self.is_s3:
            for i in range(0, len(keys), 1000):
                chunk = keys[i:i + 1000]
                if chunk:
                    self._s3().delete_objects(Bucket=bucket, Delete={"Objects": [{"Key": k} for k in chunk]})
        else:
            for k in keys:
                (self.local_root / bucket / k).unlink(missing_ok=True)
        return len(keys)


def object_store_from(settings: Any, data_dir: Path) -> ObjectStore:
    """IngestionSettings → ObjectStore."""
    return ObjectStore(
        endpoint=settings.s3_endpoint, access_key=settings.s3_access_key, secret_key=settings.s3_secret_key,
        region=settings.s3_region, use_ssl=settings.s3_use_ssl, url_style=settings.s3_url_style,
        local_root=Path(data_dir) / "store", force_local=getattr(settings, "upload_storage", "auto") == "local",
    )
