from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.catalog.routes import router as catalog_router
from app.common.web import register_error_handlers
from app.ingestion.config import IngestionSettings, check_renamed
from app.ingestion.routes import router as ingestion_router
from app.ingestion.service import IngestionService
from app.mapping.config import settings
from app.mapping.routes.api import router as mapping_router
from app.mapping.services.pipeline import MappingService


def create_app(service: MappingService | None = None, ingestion_settings: IngestionSettings | None = None) -> FastAPI:
    app = FastAPI(
        title="dataset-orchestration",
        description="레거시 제조데이터 의미 매핑 · 전처리 · AI-Ready 데이터셋 생성 서비스",
        version="0.1.0",
    )
    app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])
    register_error_handlers(app)  # 서비스 예외(NotFound·NotReady 등) → HTTP 응답

    # 서비스 인스턴스는 app.state 에 두고, 라우터는 Depends(get_<name>) 로 꺼내 쓴다
    svc = service or MappingService(settings)
    if ingestion_settings is None:
        check_renamed()  # 옛 환경 변수 이름(S3_* · MINIO_*)만 있으면 새 이름을 대고 멈춘다
    ingestion = IngestionService(ingestion_settings or IngestionSettings(), svc, svc.settings.data_dir)
    app.state.mapping = svc
    app.state.ingestion = ingestion
    app.state.catalog = ingestion.catalog

    app.include_router(mapping_router, prefix="/api/v1/mapping", tags=["mapping"])
    app.include_router(ingestion_router, prefix="/api/v1/ingestion", tags=["ingestion"])
    app.include_router(catalog_router, prefix="/api/v1/catalog", tags=["catalog"])

    @app.get("/health")
    async def health():
        return {
            "status": "ok",
            "service": "dataset-orchestration",
            "mapping": {
                "embedding": svc.embedding.name,
                "interpreter": svc.interpreter.name,
                "dictionary_concepts": len(svc.dictionary.concepts),
            },
        }

    return app


app = create_app()
