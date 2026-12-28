# GET /hub-instances/{키}/dataset-file — 고른 Instance 의 AASX 에 든 데이터 표(카드 0360). 판정은 app/hub_dataset.py.
# 표를 찾으면 파일 그대로, 아니면 까닭을 JSON 으로 준다({"state": none | not_connected | no_table | not_utf8 | not_extracted | choose, "names": []}). 파일은 저장하지 않는다.
from collections.abc import Callable

from fastapi import APIRouter, Request, Response
from fastapi.concurrency import run_in_threadpool

from .. import hub_dataset
from ..download import content_disposition
from ..errors import RegistrationError


def make_router(get_deps: Callable, actor_of: Callable[[Request], int], source_of: Callable[[], str]) -> APIRouter:
    router = APIRouter()

    @router.get("/hub-instances/{instance_key}/dataset-file")
    async def get_dataset_file(instance_key: str, request: Request, name: str | None = None):
        actor_of(request)
        if not instance_key.isdigit() or not 0 < int(instance_key) < 2**63:
            raise RegistrationError(400, "registration.bad_request", "인스턴스 키는 양의 정수여야 한다")
        found = await run_in_threadpool(hub_dataset.find, get_deps(), instance_key, source=source_of(), name=name)
        if found.data is None:
            return {"state": found.state, "names": list(found.names)}
        return Response(found.data, media_type="application/octet-stream", headers={"content-disposition": content_disposition(found.name)})

    return router
