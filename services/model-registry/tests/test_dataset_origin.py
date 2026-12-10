# 데이터셋 줄의 출처(0297) 모양 만들기 — 순수 함수만. 진짜 SQL(판 묶기 → 학습 결과 → 원본 데이터셋)은
# tests/integration/test_dataset_origin_db.py 가 실제 PostgreSQL 로 본다.
from app import catalog_view as cv
from tests.test_catalog import _dataset


def _run(run: int, model: int, name: str | None, version: int) -> dict:
    return {"train_run_id": run, "ai_model_id": model, "model_name": name, "ai_model_version_id": version}


def test_학습_결과_판이_없으면_올린_데이터다():
    assert cv.dataset_origin(_dataset()) == {"kind": "uploaded"}
    assert cv.dataset_origin(_dataset(origin_runs=None, origin_source_id=None)) == {"kind": "uploaded"}
    assert cv.dataset_origin(_dataset(origin_runs=[], origin_source_id=7)) == {"kind": "uploaded"}


def test_학습이_여럿이면_학습_번호_차례로_모두_싣고_원본_번호를_준다():
    got = cv.dataset_origin(_dataset(origin_runs=[_run(4, 9, "학습 4 모델", 12), _run(3, 8, "학습 3 모델", 11)], origin_source_id=2))
    assert got == {"kind": "trained", "runs": [_run(3, 8, "학습 3 모델", 11), _run(4, 9, "학습 4 모델", 12)], "source_dataset_id": 2}


def test_지운_모델의_학습도_남고_이름만_비운다():
    got = cv.dataset_origin(_dataset(origin_runs=[_run(5, 9, None, 12), _run(6, 10, "  ", 13)], origin_source_id=None))
    assert got["kind"] == "trained"
    assert [r["model_name"] for r in got["runs"]] == [None, None]
    assert got["source_dataset_id"] is None


def test_원본이_자기_자신이거나_숫자가_아니면_원본_번호는_비운다():
    assert cv.dataset_origin(_dataset(ai_dataset_id=4, origin_runs=[_run(3, 8, "m", 11)], origin_source_id=4))["source_dataset_id"] is None
    assert cv.dataset_origin(_dataset(origin_runs=[_run(3, 8, "m", 11)], origin_source_id="x"))["source_dataset_id"] is None
    # 학습 번호가 없는 조각은 세지 않는다(그것뿐이면 올린 데이터)
    assert cv.dataset_origin(_dataset(origin_runs=[{"model_name": "m"}]))["kind"] == "uploaded"


def test_목록_응답의_데이터셋_줄에_origin_칸이_있고_이름_제목은_그대로다():
    item = cv.datasets_body([_dataset(origin_runs=[_run(3, 8, "학습 3 모델", 11)], origin_source_id=2, title="제목")])["items"][0]
    assert item["origin"] == {"kind": "trained", "runs": [_run(3, 8, "학습 3 모델", 11)], "source_dataset_id": 2}
    assert (item["name"], item["title"]) == ("AI4I 2020", "제목")
