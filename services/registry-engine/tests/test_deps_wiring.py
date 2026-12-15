# 가짜로 본 것 · 못 보는 것: get_deps 가 이어 붙인 람다가 이름을 모두 풀고 어댑터에 무엇을 넘기는지만 본다(엔진 · DB · 저장소에 닿지 않는다).
# 경로 시험은 가짜 Deps 를 넣으므로 get_deps 의 람다 몸통은 여기서만 돈다(11-10: 정의 없는 시간 상한 이름이 사람 스택에서 처음 드러남).
import pytest

from app import db, db_catalog, db_contract, db_hub, db_read, deploy_engine, main
from app.settings import Settings

_PATCHED = {
    deploy_engine: ("prepare", "model_version_status", "train_contract", "fetch_artifact", "link_produced_version"),
    db: ("actor_exists",),
    db_read: ("list_registrations", "get_registration", "registered_version_of", "bundle_ref", "find_by_aas"),
    db_contract: ("write_train_contract", "clear_train_contract"),
    db_hub: ("list_instances", "get_environment_columns"),
    db_catalog: ("list_models", "get_model", "list_datasets", "get_dataset", "list_pairs", "get_pair", "count_rows"),
}


@pytest.fixture
def wired(monkeypatch):
    calls: list[tuple[str, tuple]] = []
    for module, names in _PATCHED.items():
        for name in names:
            monkeypatch.setattr(module, name, lambda *a, _n=name, **kw: calls.append((_n, a)))
    main._state.clear()
    main._state["settings"] = Settings("http://s3", "ak", "sk", "r", "bkt", "postgresql://x", "http://de", "", 1)
    yield main.get_deps(), calls
    main._state.clear()


def test_get_deps_의_람다가_모두_풀리고_엔진_읽기는_한_번에_2초_안(wired):
    deps, calls = wired
    deps.prepare(7, 1)
    deps.actor_exists(1)
    deps.list_registrations(5)
    deps.get_registration(7)
    deps.registered_version_of(7)
    deps.model_status(7)
    deps.read_train_contract(7)
    deps.write_train_contract(7, {"a": 1})
    deps.clear_train_contract(7)
    deps.bundle_ref(7)
    deps.fetch_artifact(31, "aasx", 1, "dest")
    deps.link_produced(31, 7, 1)
    deps.find_registration_by_aas("shell", "1.0")
    deps.list_hub_instances(q="", include_deleted=False, limit=20, offset=0)
    deps.hub_environment_columns(5)
    deps.catalog_models(5)
    deps.catalog_model(7)
    deps.catalog_datasets(5)
    deps.catalog_dataset(3)
    deps.catalog_pairs(5)
    deps.catalog_pair(44)
    deps.catalog_counts()
    assert sorted(name for name, _ in calls) == sorted(n for names in _PATCHED.values() for n in names)
    for name in ("model_version_status", "train_contract"):
        (args,) = [a for n, a in calls if n == name]
        assert args[:2] == ("http://de", 7)
        assert 0 < args[2] <= 2.0, f"{name} 시간 상한 {args[2]}"
    # 산출 받기는 읽기용 2초 상한이 아니라 자기 상한(기본 120초)과 묶음 크기 상한을 받는다
    (args,) = [a for n, a in calls if n == "fetch_artifact"]
    assert args == ("http://de", 31, "aasx", 1, "dest", 1, 120.0)
    (args,) = [a for n, a in calls if n == "link_produced_version"]
    assert args == ("http://de", 31, 7, 1)


def test_get_deps_의_데이터셋_글_쓰기_람다는_접속_문자열과_인자를_그대로_넘긴다(monkeypatch):
    from app import db_dataset_card

    calls = []
    monkeypatch.setattr(db_dataset_card, "write_dataset_card", lambda *a: calls.append(a) or 3)
    main._state.clear()
    main._state["settings"] = Settings("http://s3", "ak", "sk", "r", "bkt", "postgresql://x", "http://de", "", 1)
    try:
        assert main.get_deps().write_dataset_card(7, {"summary": "가"}, 2) == 3
    finally:
        main._state.clear()
    assert calls == [("postgresql://x", 7, {"summary": "가"}, 2)]


def test_get_deps_의_학습_데이터셋_잇기_람다는_접속_문자열을_앞에_붙이고_키워드_인자를_그대로_넘긴다(monkeypatch):
    from app import db_training_dataset

    calls = []
    monkeypatch.setattr(db_training_dataset, "link_ready_dataset", lambda *a, **kw: calls.append((a, kw)) or {"state": "linked"})
    main._state.clear()
    main._state["settings"] = Settings("http://s3", "ak", "sk", "r", "bkt", "postgresql://x", "http://de", "", 1)
    try:
        assert main.get_deps().link_training_dataset(version_id=7, name="n") == {"state": "linked"}
    finally:
        main._state.clear()
    assert calls == [(("postgresql://x",), {"version_id": 7, "name": "n"})]


def test_get_deps_의_잇기_실패_표시_람다는_접속_문자열과_판_번호를_넘긴다(monkeypatch):
    from app import db_training_dataset

    calls = []
    monkeypatch.setattr(db_training_dataset, "mark_link_failed", lambda *a: calls.append(a))
    main._state.clear()
    main._state["settings"] = Settings("http://s3", "ak", "sk", "r", "bkt", "postgresql://x", "http://de", "", 1)
    try:
        main.get_deps().mark_link_failed(7)
    finally:
        main._state.clear()
    assert calls == [("postgresql://x", 7)]


def test_get_deps_의_데이터셋_파일_람다는_접속_문자열과_인자를_그대로_넘기고_저장소는_데이터셋_버킷이다(monkeypatch):
    from app import db_dataset_file

    calls = []
    monkeypatch.setattr(db_dataset_file, "upsert_dataset_object", lambda *a: calls.append(a) or {"storage_object_id": 5})
    monkeypatch.setattr(db_dataset_file, "find_dataset_object", lambda *a: calls.append(("find", *a)) or 8)
    monkeypatch.setattr(db_dataset_file, "read_download_target", lambda *a: calls.append(("target", *a)) or {"object": None})
    main._state.clear()
    main._state["settings"] = Settings("http://s3", "ak", "sk", "r", "bkt", "postgresql://x", "http://de", "", 1)
    try:
        deps = main.get_deps()
        assert deps.write_dataset_object("ref", "csv", 2) == {"storage_object_id": 5}
        assert deps.find_dataset_object("aas-datasets", "sha256/k") == 8
        assert deps.download_target(7, "dataset") == {"object": None}
        assert (deps.store.bucket, deps.dataset_store.bucket) == ("bkt", "aas-datasets")
    finally:
        main._state.clear()
    assert calls == [("postgresql://x", "ref", "csv", 2), ("find", "postgresql://x", "aas-datasets", "sha256/k"),
                     ("target", "postgresql://x", 7, "dataset")]


def test_get_deps_의_저장소_둘러보기_람다는_접속_문자열을_앞에_붙이고_인자를_그대로_넘긴다(monkeypatch):
    from app import db_storage

    calls = []
    for name in ("list_objects", "get_object", "bucket_summary", "bucket_objects"):
        monkeypatch.setattr(db_storage, name, lambda *a, _n=name, **kw: calls.append((_n, a, kw)))
    main._state.clear()
    main._state["settings"] = Settings("http://s3", "ak", "sk", "r", "bkt", "postgresql://x", "http://de", "", 1)
    try:
        deps = main.get_deps()
        deps.storage_objects(("bkt",), bucket=None, ref=("model_version", 5), limit=10)
        deps.storage_object(("bkt",), object_id=11)
        deps.storage_buckets(("bkt",))
        deps.storage_bucket_objects("bkt", "sha256/", 50)
    finally:
        main._state.clear()
    assert calls == [
        ("list_objects", ("postgresql://x", ("bkt",)), {"bucket": None, "ref": ("model_version", 5), "limit": 10}),
        ("get_object", ("postgresql://x", ("bkt",)), {"object_id": 11}),
        ("bucket_summary", ("postgresql://x", ("bkt",)), {}),
        ("bucket_objects", ("postgresql://x", "bkt", "sha256/", 50), {}),
    ]
