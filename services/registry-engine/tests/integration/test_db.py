"""register_rows 통합 시험 — 실제 PostgreSQL 17 (pg 표시)."""
import dataclasses
from concurrent.futures import ThreadPoolExecutor
from concurrent.futures import TimeoutError as FutureTimeout

import psycopg
import pytest

from app.annotation import read_annotation
from app.dataset import DatasetRows
from app.db import AAS_ALREADY_REGISTERED_MESSAGE, ObjectRef, _write_dataset, register_rows
from app.db_read import as_later_version, get_registration, list_registrations, registered_version_of
from app.errors import RegistrationError

pytestmark = pytest.mark.pg

TABLES = ("ai_model", "model_version", "aas_composition", "aas_instance", "storage_object")
COLUMNS = {
    "contact_information": {"name": "시험"},
    "kind_of_learning": {"kind": "supervised"},
    "inputs": [{"name": "x", "type": "float"}],
    "outputs": [{"name": "y", "type": "float"}],
    "training_results": {"rmse": 0.5},
    "details": {"note": "한글"},
    "ai_type_specific_information": {"framework": "catboost"},
}
AAS_JSON = {"assetAdministrationShells": [{"idShort": "m"}], "submodels": []}


def _ref(key: str, file_name: str, hash_char: str) -> ObjectRef:
    return ObjectRef("aas-models", key, hash_char * 64, 10, file_name, "application/octet-stream")


def _register(db_url: str, actor_id: int, *, aas_identifier="urn:test:aas:1", bundle_key="m/b.zip",
              version_label="1.0", dataset=None, aasx_key="m/m.aasx", **card):
    return register_rows(
        db_url,
        actor_id=actor_id,
        bundle=_ref(bundle_key, "b.zip", "a"),
        aasx=_ref(aasx_key, "m.aasx", "b"),
        name="모델",
        task_type="regression",
        product_aas_identifier="urn:test:model:1",
        columns=COLUMNS,
        aas_identifier=aas_identifier,
        aas_version_label=version_label,
        aas_json=AAS_JSON,
        dataset=dataset,
        **card,
    )


def _counts(conn: psycopg.Connection) -> dict[str, int]:
    return {t: conn.execute(f"SELECT count(*) FROM {t}").fetchone()[0] for t in TABLES}


def test_success_writes_one_of_each(db_url, conn, actor_id):
    ids = _register(db_url, actor_id)
    assert _counts(conn) == {
        "ai_model": 1, "model_version": 1, "aas_composition": 1, "aas_instance": 1, "storage_object": 2,
    }
    cols = ", ".join(COLUMNS)
    row = conn.execute(f"SELECT {cols}, storage, content_hash FROM model_version").fetchone()
    assert list(row[:7]) == list(COLUMNS.values())
    assert row[7] == "s3://aas-models/m/b.zip" and row[8] == "a" * 64
    assert conn.execute("SELECT aas_json FROM aas_instance").fetchone()[0] == AAS_JSON
    dataset = conn.execute(
        "SELECT d.product_aas_identifier FROM aas_composition c JOIN ai_dataset d USING (ai_dataset_id)"
    ).fetchone()[0]
    assert dataset == "urn:aiworks:dataset:undecided"
    current = conn.execute("SELECT current_model_version_id FROM ai_model").fetchone()[0]
    assert current == ids.ai_model_version_id


def test_summary_and_keywords_land_in_ai_model_and_stay_null_when_absent(db_url, conn, actor_id):
    given = _register(db_url, actor_id, description="진동 진단\n둘째 줄", tags=["제조", "불량 예측"])
    plain = _register(db_url, actor_id, version_label="2.0")
    q = "SELECT description, tags FROM ai_model WHERE ai_model_id=%s"
    assert conn.execute(q, (given.ai_model_id,)).fetchone() == ("진동 진단\n둘째 줄", ["제조", "불량 예측"])
    assert conn.execute(q, (plain.ai_model_id,)).fetchone() == (None, None)


def test_visibility_lands_in_ai_model_license(db_url, conn, actor_id):
    shown = _register(db_url, actor_id, license="private")
    plain = _register(db_url, actor_id, version_label="2.0")
    q = "SELECT license FROM ai_model WHERE ai_model_id=%s"
    assert conn.execute(q, (shown.ai_model_id,)).fetchone()[0] == "private"
    assert conn.execute(q, (plain.ai_model_id,)).fetchone()[0] is None


def test_same_bundle_twice_reuses_objects_not_pairs_and_same_aas_version_is_409(db_url, conn, actor_id):
    first = _register(db_url, actor_id, version_label="1.0")
    second = _register(db_url, actor_id, version_label="2.0")  # 같은 AAS 의 다음 판은 새 짝
    assert second.bundle_storage_object_id == first.bundle_storage_object_id
    assert second.aasx_storage_object_id == first.aasx_storage_object_id
    expected = {"ai_model": 2, "model_version": 2, "aas_composition": 2, "aas_instance": 2, "storage_object": 2}
    assert _counts(conn) == expected
    with pytest.raises(RegistrationError) as err:  # 같은 AAS · 같은 판은 한 번만(모델과 AAS 는 1:1)
        _register(db_url, actor_id, version_label="2.0")
    assert (err.value.status, err.value.code, err.value.retryable) == (409, "registration.aas_already_registered", False)
    assert err.value.message == AAS_ALREADY_REGISTERED_MESSAGE  # 끝맺음 + 갈 곳(0283)
    assert _counts(conn) == expected


def test_late_failure_leaves_no_rows(db_url, conn, actor_id):
    with pytest.raises(RegistrationError) as err:
        _register(db_url, actor_id, aas_identifier=None)
    assert err.value.code == "registration.db_error" and err.value.status == 500
    assert set(_counts(conn).values()) == {0}


def test_unknown_actor_is_403_and_leaves_no_rows(db_url, conn, actor_id):
    with pytest.raises(RegistrationError) as err:
        _register(db_url, actor_id + 1000)
    assert (err.value.status, err.value.code) == (403, "registration.unknown_actor")
    assert set(_counts(conn).values()) == {0}


def test_missing_undecided_dataset_is_500_and_leaves_no_rows(db_url, conn, actor_id):
    conn.execute("DELETE FROM ai_dataset WHERE product_aas_identifier='urn:aiworks:dataset:undecided'")
    with pytest.raises(RegistrationError) as err:
        _register(db_url, actor_id)
    assert (err.value.status, err.value.code) == (500, "registration.undecided_dataset_missing")
    assert err.value.retryable is False
    assert set(_counts(conn).values()) == {0}


def _dataset(content_hash="c" * 64, version="1.0", product="urn:test:dataset:1") -> DatasetRows:
    return DatasetRows(
        product_aas_identifier=product, name="데이터셋", task_type="classification", problem="classification", version=version,
        content_hash=content_hash, labeled={"Classification": {}, "_registry": {"annotation": {"file": "a.csv"}}},
        size_information={"NumberOfRows": "5"}, metadata={"_registry": {"aas_storage": {"Location": "x"}}},
        contact_information=None, boundary_conditions={"Limit": "1"}, annotation_file="a.csv", skipped=(),
    )


def test_dataset_rows_and_reuse(db_url, conn, actor_id):
    first = _register(db_url, actor_id, version_label="1.0", dataset=_dataset())
    assert first.dataset_reused is False and first.aid_version_label == "1.0"
    row = conn.execute(
        "SELECT storage, length(content_hash), labeled, size_information, metadata, contact_information,"
        " boundary_conditions, is_labeled FROM dataset_version WHERE aid_version_id=%s", (first.aid_version_id,)
    ).fetchone()
    assert row[0] == "" and row[1] == 64 and row[2]["_registry"]["annotation"]["file"] == "a.csv"
    assert row[3] == {"NumberOfRows": "5"} and row[4]["_registry"]["aas_storage"] == {"Location": "x"}
    assert row[5] is None and row[6] == {"Limit": "1"} and row[7] is True
    pair = conn.execute("SELECT ai_dataset_id FROM aas_composition").fetchone()[0]
    assert pair == first.ai_dataset_id
    cur = conn.execute("SELECT current_dataset_version_id FROM ai_dataset WHERE ai_dataset_id=%s", (pair,))
    assert cur.fetchone()[0] == first.aid_version_id
    assert conn.execute("SELECT product_aas_identifier FROM ai_dataset WHERE ai_dataset_id=%s", (pair,)).fetchone()[0]         == "urn:test:dataset:1"

    again = _register(db_url, actor_id, version_label="2.0", dataset=_dataset())  # 같은 해시 -> 새 판 없음
    assert (again.ai_dataset_id, again.aid_version_id, again.dataset_reused) == (pair, first.aid_version_id, True)
    assert conn.execute("SELECT count(*) FROM dataset_version").fetchone()[0] == 1

    other = _register(db_url, actor_id, version_label="3.0", dataset=_dataset("d" * 64))  # 다른 해시, 같은 판 이름
    assert other.dataset_reused is False and other.ai_dataset_id == pair
    assert other.aid_version_label == "1.0 (2)"  # 같은 이름이 이미 있어 번호가 붙는다(해시는 붙지 않는다)
    assert again.aid_version_label == "1.0"  # 같은 판을 다시 쓸 때는 그 판의 이름
    versions = [r[0] for r in conn.execute("SELECT version FROM dataset_version ORDER BY aid_version_id")]
    assert versions == ["1.0", "1.0 (2)"]
    metas = [r[0] for r in conn.execute("SELECT metadata FROM dataset_version ORDER BY aid_version_id")]
    assert "aas_version_label" not in metas[0]["_registry"]  # 이름이 안 바뀐 판에는 원래 이름 칸이 없다
    assert metas[1]["_registry"]["aas_version_label"] == "1.0"  # 바뀐 판에만 AAS 가 준 원래 이름
    assert metas[1]["_registry"]["aas_storage"] == {"Location": "x"}  # 원래 _registry 는 그대로 합쳐진다
    cur = conn.execute("SELECT current_dataset_version_id FROM ai_dataset WHERE ai_dataset_id=%s", (pair,))
    assert cur.fetchone()[0] == other.aid_version_id
    assert conn.execute("SELECT count(*) FROM ai_dataset WHERE product_aas_identifier=%s",
                        ("urn:test:dataset:1",)).fetchone()[0] == 1


OLD_ANNOTATION = "column_name,role,data_type,categories\nx,X,float,\ny,Y,int,0|1\n"
NEW_ANNOTATION = ("column_name,role,data_type,categories,categories@ko\nx,X,float,,\n"
                  "y,Y,int,0=no failure|1=machine failure,0=정상|1=고장\np,P,float,1,\n")


def _with_annotation(csv_text: str) -> DatasetRows:
    """register._read_dataset 이 두는 꼴 그대로: 실제 annotation 읽기 결과를 labeled._registry.annotation 에."""
    read = read_annotation(csv_text.encode(), "a.csv")
    note = {"file": "a.csv", "target": read.target}
    if read.probabilities:
        note["probabilities"] = read.probabilities
    labeled = {"Classification": {}, "_registry": {"problem": "classification", "annotation": note}}
    return dataclasses.replace(_dataset(), labeled=labeled)


def test_같은_해시라도_annotation_결과가_다르면_새_판이고_옛_판은_그대로이며_옛_꼴로_돌아오면_옛_판을_쓴다(db_url, conn, actor_id):
    def stored(version_id):
        labeled = conn.execute("SELECT labeled FROM dataset_version WHERE aid_version_id=%s", (version_id,)).fetchone()[0]
        return labeled["_registry"]["annotation"]

    first = _register(db_url, actor_id, version_label="1.0", dataset=_with_annotation(OLD_ANNOTATION))
    assert stored(first.aid_version_id)["target"]["category_names"] is None
    assert "probabilities" not in stored(first.aid_version_id)
    again = _register(db_url, actor_id, version_label="2.0", dataset=_with_annotation(NEW_ANNOTATION))
    assert again.aid_version_id != first.aid_version_id and again.dataset_reused is False  # 같은 해시여도 칸이 다르면 새 판
    ann = stored(again.aid_version_id)
    assert ann["target"]["categories"] == ["0", "1"]
    assert ann["target"]["category_names"] == {"0": {"und": "no failure", "ko": "정상"},
                                               "1": {"und": "machine failure", "ko": "고장"}}
    assert ann["probabilities"] == [{"column_name": "p", "data_type": "float", "of": "1"}]
    assert stored(first.aid_version_id)["target"]["category_names"] is None  # 옛 판의 이름 표 · 확률 행은 그대로
    assert "probabilities" not in stored(first.aid_version_id)
    back = _register(db_url, actor_id, version_label="3.0", dataset=_with_annotation(OLD_ANNOTATION))
    assert (back.aid_version_id, back.dataset_reused) == (first.aid_version_id, True)  # 옛 꼴로 다시 등록 -> 옛 판
    assert conn.execute("SELECT count(*) FROM dataset_version").fetchone()[0] == 2


def _snapshot(conn, version_id):
    """판 행의 xmin(행이 다시 쓰였는지)과 다섯 jsonb 칸 · 이름 · 해시."""
    return conn.execute(
        "SELECT xmin::text, version, content_hash, labeled, size_information, metadata, contact_information,"
        " boundary_conditions FROM dataset_version WHERE aid_version_id=%s", (version_id,)
    ).fetchone()


def test_같은_AASX_를_다시_등록하면_판_행을_쓰지_않고_그_판을_쓴다(db_url, conn, actor_id):
    first = _register(db_url, actor_id, aas_identifier="urn:test:aas:1", dataset=_dataset())
    before = _snapshot(conn, first.aid_version_id)
    again = _register(db_url, actor_id, aas_identifier="urn:test:aas:2", dataset=_dataset())  # 다른 모델, 같은 데이터셋
    assert again.aid_version_id == first.aid_version_id and again.dataset_reused is True
    assert again.aid_version_label == "1.0"
    assert conn.execute("SELECT count(*) FROM dataset_version").fetchone()[0] == 1
    assert _snapshot(conn, first.aid_version_id) == before  # xmin 이 같다 = 행을 쓰지 않았다


def test_같은_해시에_jsonb_가_다르면_새_판이고_옛_판과_그_판을_쓰는_작업은_그대로(db_url, conn, actor_id):
    first = _register(db_url, actor_id, aas_identifier="urn:test:aas:1", dataset=_dataset())
    # 옛 판을 가리키는 추론 작업 한 줄(필요한 칸만)
    env_id = conn.execute(
        "INSERT INTO env_profile (framework, framework_version, python_version) VALUES ('catboost','1','3.12')"
        " RETURNING env_profile_id"
    ).fetchone()[0]
    try:
        job_id = conn.execute(
            "INSERT INTO inference_job (aas_composition_id, ai_model_version_id, env_profile_id, input_kind,"
            " aid_version_id, input_hash, serving_manifest_hash, trace_id, global_trace_id, created_by_app_user_id)"
            " VALUES (%s,%s,%s,'uploaded_file',%s,%s,%s,'t','g',%s) RETURNING inference_job_id",
            (first.aas_composition_id, first.ai_model_version_id, env_id, first.aid_version_id,
             "0" * 64, "0" * 64, actor_id),
        ).fetchone()[0]
        before = _snapshot(conn, first.aid_version_id)
        changed = dataclasses.replace(
            _dataset(), labeled={"Classification": {}, "_registry": {"annotation": {"file": "b.csv"}}}
        )
        second = _register(db_url, actor_id, aas_identifier="urn:test:aas:2", dataset=changed)  # 같은 해시, 다른 labeled
        assert second.aid_version_id != first.aid_version_id and second.dataset_reused is False
        assert first.ai_dataset_id == second.ai_dataset_id
        assert first.aid_version_label == "1.0" and second.aid_version_label == "1.0 (2)"
        versions = [r[0] for r in conn.execute("SELECT version FROM dataset_version ORDER BY aid_version_id")]
        assert versions == ["1.0", "1.0 (2)"]
        assert _snapshot(conn, first.aid_version_id) == before  # 옛 판은 xmin · 다섯 칸 그대로
        cur = conn.execute("SELECT current_dataset_version_id FROM ai_dataset WHERE ai_dataset_id=%s",
                           (first.ai_dataset_id,)).fetchone()[0]
        assert cur == second.aid_version_id
        assert conn.execute("SELECT aid_version_id FROM inference_job WHERE inference_job_id=%s",
                            (job_id,)).fetchone()[0] == first.aid_version_id  # 작업은 옛 판을 그대로 가리킨다
        # 이름이 바뀐 판도 같은 해시 · 같은 값으로 다시 등록하면 그 판을 쓴다(행을 쓰지 않는다)
        renamed_before = _snapshot(conn, second.aid_version_id)
        third = _register(db_url, actor_id, aas_identifier="urn:test:aas:3", dataset=changed)
        assert (third.aid_version_id, third.dataset_reused, third.aid_version_label) == (second.aid_version_id, True, "1.0 (2)")
        assert _snapshot(conn, second.aid_version_id) == renamed_before
        assert conn.execute("SELECT count(*) FROM dataset_version").fetchone()[0] == 2
    finally:
        conn.execute("DELETE FROM inference_job")
        conn.execute("DELETE FROM env_profile WHERE env_profile_id=%s", (env_id,))


def test_two_users_share_dataset(db_url, conn, actor_id):
    second_user = conn.execute(
        "INSERT INTO app_user (email, created_at) VALUES ('u2@example.test', now()) RETURNING app_user_id"
    ).fetchone()[0]
    a = _register(db_url, actor_id, dataset=_dataset())
    b = _register(db_url, second_user, aas_identifier="urn:test:aas:2", dataset=_dataset())
    assert a.ai_dataset_id == b.ai_dataset_id and b.dataset_reused is True
    rows = conn.execute("SELECT app_user_id, ai_dataset_id FROM aas_composition ORDER BY aas_composition_id").fetchall()
    assert rows == [(actor_id, a.ai_dataset_id), (second_user, a.ai_dataset_id)]
    plain = _register(db_url, actor_id, aas_identifier="urn:test:aas:3")  # 데이터셋 없이는 미정 데이터셋
    assert (plain.aid_version_id, plain.dataset_reused) == (None, None)
    assert conn.execute("SELECT product_aas_identifier FROM ai_dataset WHERE ai_dataset_id=%s",
                        (plain.ai_dataset_id,)).fetchone()[0] == "urn:aiworks:dataset:undecided"


def test_읽기_둘은_짝_있는_판만_큰_번호부터_주고_미정과_현재_판을_맞게_준다(db_url, conn, actor_id):
    first = _register(db_url, actor_id, aas_identifier="urn:test:aas:1", dataset=_dataset())
    second = _register(db_url, actor_id, aas_identifier="urn:test:aas:2", dataset=None)
    model_id = conn.execute("INSERT INTO ai_model (name, task_type, product_aas_identifier) VALUES ('학습','regression','urn:t:x') RETURNING ai_model_id").fetchone()[0]
    obj = conn.execute("SELECT storage_object_id FROM storage_object LIMIT 1").fetchone()[0]
    insert_version = (
        "INSERT INTO model_version (ai_model_id, version, storage_object_id, storage, content_hash, contact_information,"
        " kind_of_learning, inputs, outputs, training_results, details, ai_type_specific_information)"
        " VALUES (%s,%s,%s,'s3://x/y',%s,'{}','{}','[]','[]','{}','{}','{}') RETURNING ai_model_version_id"
    )
    conn.execute(insert_version, (model_id, "1.0", obj, "d" * 64))  # 짝 없는 모델의 판
    # 엔진 학습은 학습한 짝의 모델 아래에 새 판을 넣는다(training/repository.py model_of_run) — 올린 판이 아니다
    trained = conn.execute(insert_version, (first.ai_model_id, "train-1", obj, "e" * 64)).fetchone()[0]
    items = list_registrations(db_url, 50)
    assert [i["ai_model_version_id"] for i in items] == [second.ai_model_version_id, first.ai_model_version_id]
    assert [i["dataset"]["undecided"] for i in items] == [True, False]
    assert items[0]["dataset"]["current_version"] is None and items[0]["dataset"]["current_aid_version_id"] is None
    assert items[1]["dataset"]["current_version"] == first.aid_version_label
    assert items[1]["aas_identifier"] == "urn:test:aas:1" and items[1]["name"] == "모델"
    assert list_registrations(db_url, 1) == items[:1]
    assert get_registration(db_url, first.ai_model_version_id) == items[1]
    assert get_registration(db_url, 99999) is None
    assert get_registration(db_url, trained) is None  # 한 건 읽기의 엄격한 쪽 — 뒤 판은 등록 행이 없다
    # 뒤 판(0171): 목록은 첫 판 행 하나에 뒤 판 번호만 알리고, 뒤 판 번호는 모델의 첫 판 번호로 풀린다(읽기만)
    assert items[1]["later_versions"] == [trained] and items[0]["later_versions"] == []
    assert registered_version_of(db_url, trained) == first.ai_model_version_id
    assert registered_version_of(db_url, first.ai_model_version_id) is None and registered_version_of(db_url, 99999) is None
    later = as_later_version(get_registration(db_url, first.ai_model_version_id), trained)
    assert (later["ai_model_version_id"], later["registered_version_id"], later["later_version"]) == (trained, first.ai_model_version_id, True)


def test_같은_데이터셋에_같은_이름을_동시에_등록해도_이름이_부딪히지_않고_번호가_이어진다(db_url, conn, actor_id):
    # ai_dataset 행 잠금을 쥔 채 둘을 들여보내 겹치게 한다 — 잠금이 풀리면 한 쪽씩 차례로 이름을 고른다
    import threading
    import time

    first = _register(db_url, actor_id, aas_identifier="urn:test:aas:0", dataset=_dataset("a" * 64))
    assert first.aid_version_label == "1.0"
    results, errors = [], []

    def run(n: int) -> None:
        try:
            results.append(_register(db_url, actor_id, aas_identifier=f"urn:test:aas:{n}", bundle_key=f"m/b{n}.zip",
                                     aasx_key=f"m/m{n}.aasx", dataset=_dataset(str(n) * 64)))
        except Exception as exc:  # 부딪히면 여기로 온다
            errors.append(exc)

    with psycopg.connect(db_url, connect_timeout=5) as holder:
        holder.execute("SELECT 1 FROM ai_dataset WHERE ai_dataset_id=%s FOR UPDATE", (first.ai_dataset_id,))
        workers = [threading.Thread(target=run, args=(n,)) for n in (1, 2)]
        for w in workers:
            w.start()
        waiting, deadline = 0, time.monotonic() + 5
        while waiting < 2 and time.monotonic() < deadline:  # 둘 다 잠금 앞에서 기다릴 때까지
            waiting = conn.execute(
                "SELECT count(*) FROM pg_stat_activity WHERE wait_event_type = 'Lock' AND datname = current_database()"
            ).fetchone()[0]
        assert waiting == 2, f"두 등록이 잠금 앞에서 겹치지 않았다(기다린 수 {waiting})"
        holder.commit()  # 잠금을 푼다
    for w in workers:
        w.join(timeout=10)
    assert not errors, errors
    assert sorted(r.aid_version_label for r in results) == ["1.0 (2)", "1.0 (3)"]
    assert [r[0] for r in conn.execute("SELECT version FROM dataset_version ORDER BY aid_version_id")][0] == "1.0"
    assert conn.execute("SELECT count(DISTINCT version) FROM dataset_version").fetchone()[0] == 3

def test_모델_버전은_등록할_때_본_데이터셋_버전에_묶이고_뒤_등록이_현재_버전을_옮겨도_그대로다(db_url, conn, actor_id):
    # registry 0147(사람 11-26): 0082 검증의 A · B · C — 같은 데이터셋, C 만 다른 칸(다른 해시)
    def pinned(version_id):
        d = conn.execute("SELECT details FROM model_version WHERE ai_model_version_id=%s", (version_id,)).fetchone()[0]
        return (d or {}).get("_registry", {}).get("dataset_version_id")
    a = _register(db_url, actor_id, version_label="1.0", dataset=_dataset())
    b = _register(db_url, actor_id, version_label="2.0", dataset=_dataset())  # 같은 칸 → 같은 판 다시 씀
    c = _register(db_url, actor_id, version_label="3.0", dataset=_dataset("d" * 64))  # 다른 칸 → 새 판이 현재가 됨
    assert pinned(a.ai_model_version_id) == a.aid_version_id
    assert pinned(b.ai_model_version_id) == a.aid_version_id  # B 는 A 와 같은 판을 봤다
    assert pinned(c.ai_model_version_id) == c.aid_version_id != a.aid_version_id
    cur = conn.execute("SELECT current_dataset_version_id FROM ai_dataset WHERE ai_dataset_id=%s", (a.ai_dataset_id,))
    assert cur.fetchone()[0] == c.aid_version_id  # 데이터셋의 현재 버전은 지금처럼 옮겨 가고, 앞 모델의 묶임만 그대로
    d_reg = _register(db_url, actor_id, version_label="4.0", dataset=_dataset())  # 옛 판(A 의 판)을 다시 쓰는 등록(리뷰 11-26 의 D)
    assert d_reg.aid_version_id == a.aid_version_id and pinned(d_reg.ai_model_version_id) == a.aid_version_id
    cur = conn.execute("SELECT current_dataset_version_id FROM ai_dataset WHERE ai_dataset_id=%s", (a.ai_dataset_id,))
    assert cur.fetchone()[0] == c.aid_version_id  # 현재는 가장 높은 판에 남는다(되돌리지 않음 · 관제 11-26)
    d = conn.execute("SELECT details FROM model_version WHERE ai_model_version_id=%s", (a.ai_model_version_id,)).fetchone()[0]
    assert {k for k in d if k != "_registry"} == {k for k in (COLUMNS.get("details") or {}) if k != "_registry"}  # 다른 칸은 그대로


def test_데이터셋이_없는_등록은_묶지_않는다(db_url, conn, actor_id):
    reg = _register(db_url, actor_id)  # 데이터셋 없음 — 정해지지 않은 데이터셋
    d = conn.execute("SELECT details FROM model_version WHERE ai_model_version_id=%s", (reg.ai_model_version_id,)).fetchone()[0]
    assert "dataset_version_id" not in ((d or {}).get("_registry") or {})


def test_same_uri_registered_first_by_two_at_once_makes_one_dataset(db_url, conn, actor_id):
    """검수 회차 3: 처음 등록 둘이 겹치면 데이터셋이 두 줄 생겼다. 앞 등록이 끝날 때까지 뒤 등록이 기다려야 한다."""
    first_name, second_name = (dataclasses.replace(_dataset(), name=n) for n in ("먼저 제목", "나중 제목"))
    with ThreadPoolExecutor(1) as pool:
        with psycopg.connect(db_url) as ahead:
            first = _write_dataset(ahead, actor_id, first_name)  # 쓰고 아직 commit 하지 않음
            later = pool.submit(_register, db_url, actor_id, dataset=second_name)
            with pytest.raises(FutureTimeout):
                later.result(timeout=1.5)
        second = later.result(timeout=10)  # with 를 나오며 commit — 그제야 이어 간다
    rows = conn.execute("SELECT ai_dataset_id, name FROM ai_dataset WHERE product_aas_identifier=%s",
                        (first_name.product_aas_identifier,)).fetchall()
    assert rows == [(first[0], "먼저 제목")]
    assert (second.ai_dataset_id, second.dataset_name) == (first[0], "먼저 제목")  # 이름은 바뀌지 않고, 저장된 이름을 돌려준다


def test_different_uris_do_not_wait_for_each_other(db_url, conn, actor_id):
    other = dataclasses.replace(_dataset(), product_aas_identifier="urn:test:dataset:other")
    with psycopg.connect(db_url) as ahead, ThreadPoolExecutor(1) as pool:
        _write_dataset(ahead, actor_id, _dataset())
        assert pool.submit(_register, db_url, actor_id, dataset=other).result(timeout=10).dataset_name == other.name
