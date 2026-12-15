"""파일 저장소 + AI Works 테이블 기록.

로컬 파일(JSON)은 서비스의 작업 사본으로 그대로 쓰고, 저장할 때마다 같은 내용을 AI Works 테이블에도 기록한다.
DB 기록을 먼저 하고 성공해야 파일을 저장하므로, DB 기록이 실패하면 그 단계는 저장되지 않은 것으로 끝난다.
"""
from __future__ import annotations

from pathlib import Path
from typing import Any, Optional

from pydantic import BaseModel

from app.mapping.storage.repository import FileRepository

from .config import AiWorksSettings
from .recorder import AiWorksRecorder


class AiWorksRepository(FileRepository):
    def __init__(self, root: Path, recorder: AiWorksRecorder):
        super().__init__(root)
        self.recorder = recorder

    def attach_store(self, store: Any) -> None:
        """객체 저장소(ingestion 이 만든 ObjectStore) — 레거시 원본·AI-Ready 파일의 버킷/키를 구하는 데 쓴다."""
        self.recorder.store = store

    def save(self, collection: str, key: str, obj: BaseModel) -> None:
        if collection == "legacy":
            self.recorder.on_legacy(obj)
        elif collection == "builds":
            rs = self.load("requirements", obj.requirement_set_id)
            spec = self.load("specs", obj.spec_id) if obj.spec_id else None
            self.recorder.on_build(obj, rs, spec)
        elif collection == "datasets":
            self.recorder.on_dataset(obj)
        # requirements(모델 AAS 파싱 결과)·specs(매핑 명세)는 각각 model_version·dataset_build.mapping_result 에 반영된다
        super().save(collection, key, obj)

    def log(self, action: str, target: str, target_id: str, detail: Optional[dict] = None,
            actor: Optional[str] = None) -> None:
        super().log(action, target, target_id, detail, actor)
        self.recorder.audit(action, target, target_id, detail, actor)


def make_repository(root: Path, settings: Optional[AiWorksSettings] = None) -> FileRepository:
    """AIWORKS_DATABASE_URL 이 있으면 AI Works 테이블에도 기록하는 저장소, 없으면 파일 저장소."""
    settings = settings or AiWorksSettings()
    if not settings.enabled:
        return FileRepository(root)
    return AiWorksRepository(root, AiWorksRecorder(settings))
