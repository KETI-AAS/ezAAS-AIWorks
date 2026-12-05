"""카탈로그 API (prefix: /api/v1/catalog)."""
from __future__ import annotations

from typing import Any, Optional

from fastapi import APIRouter, HTTPException, Query

from app.storage_layout import BUCKETS

from .service import CatalogService

router = APIRouter()
_catalog: Optional[CatalogService] = None


def init_catalog(c: CatalogService) -> None:
    global _catalog
    _catalog = c


def cat() -> CatalogService:
    if _catalog is None:
        raise HTTPException(500, "catalog not initialized")
    return _catalog


@router.get("/layout", summary="저장소 버킷 체계 (landing / raw / standardized / ai-ready)")
def layout() -> dict[str, Any]:
    s = cat().store
    return {
        "storage": "s3" if s.is_s3 else "local",
        "buckets": {
            "landing": {"uri": s.uri(BUCKETS.landing), "role": "외부에서 직접 넣는 원천 (서비스는 읽기만)"},
            "raw": {"uri": s.uri(BUCKETS.raw), "role": "업로드 원본 그대로: {upload_id}/..."},
            "standardized": {"uri": s.uri(BUCKETS.standardized), "role": "UTF-8 CSV 표준화: {upload_id}/*.csv"},
            "ai-ready": {"uri": s.uri(BUCKETS.ai_ready),
                         "role": "학습 데이터 + AAS: {model}/{dataset_id}/data.csv · aas.json · mapping-spec.json"},
        },
    }


@router.get("/datasets", summary="AAS 카탈로그 — ai-ready 버킷의 데이터셋 AAS 목록")
def list_datasets(model: Optional[str] = Query(None, description="model_slug 로 거르기")):
    return cat().list(model)


@router.get("/datasets/{dataset_id}/aas", summary="데이터셋 AAS (Environment JSON)")
def get_aas(dataset_id: str):
    env = cat().get_aas(dataset_id)
    if env is None:
        raise HTTPException(404, f"not found: {dataset_id}")
    return env
