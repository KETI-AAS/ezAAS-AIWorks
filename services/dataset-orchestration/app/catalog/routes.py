"""카탈로그 API (prefix: /api/v1/catalog)."""
from __future__ import annotations

from typing import Annotated, Any, Optional

from fastapi import APIRouter, Depends, HTTPException, Query

from app.common.web import state_dependency
from app.storage_layout import BUCKETS

from .service import CatalogService

router = APIRouter()
get_catalog = state_dependency("catalog")
CatalogDep = Annotated[CatalogService, Depends(get_catalog)]


@router.get("/layout", summary="저장소 버킷 체계 (landing / legacy / standard / ai-ready)")
def layout(svc: CatalogDep) -> dict[str, Any]:
    s = svc.store
    return {
        "storage": "s3" if s.is_s3 else "local",
        "buckets": {
            "landing": {"uri": s.uri(BUCKETS.landing), "role": "외부에서 직접 넣는 원천 (서비스는 읽기만)"},
            "legacy": {"uri": s.uri(BUCKETS.legacy),
                       "role": "① 레거시 데이터: {upload_id}/original/ 업로드 원본 · {upload_id}/converted/*.csv UTF-8 사본"},
            "standard": {"uri": s.uri(BUCKETS.standard),
                         "role": "② 표준 데이터(시맨틱 매핑 + 공통 전처리): {model}/{build_id}/data.csv · mapping-spec.json"},
            "ai-ready": {"uri": s.uri(BUCKETS.ai_ready),
                         "role": "③ AI-Ready(특화 전처리) + AAS: {model}/{dataset_id}/data.csv · aas.json · mapping-spec.json"},
        },
    }


@router.get("/datasets", summary="AAS 카탈로그 — ai-ready 버킷의 데이터셋 AAS 목록")
def list_datasets(svc: CatalogDep, model: Optional[str] = Query(None, description="model_slug 로 거르기")):
    return svc.list(model)


@router.get("/datasets/{dataset_id}/aas", summary="데이터셋 AAS (Environment JSON)")
def get_aas(svc: CatalogDep, dataset_id: str):
    env = svc.get_aas(dataset_id)
    if env is None:
        raise HTTPException(404, f"not found: {dataset_id}")
    return env
