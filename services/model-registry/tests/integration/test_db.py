"""register_rows 통합 시험 — 실제 PostgreSQL 17 (pg 표시)."""
import dataclasses

import psycopg
import pytest

from app.annotation import read_annotation
from app.dataset import DatasetRows
from app.db import ObjectRef, register_rows
from app.db_read import get_registration, list_registrations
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
              version_label="1.0", dataset=None):
    return register_rows(
        db_url,
        actor_id=actor_id,
        bundle=_ref(bundle_key, "b.zip", "a"),
        aasx=_ref("m/m.aasx", "m.aasx", "b"),
        name="모델",
        task_type="regression",
        product_aas_identifier="urn:test:model:1",
        columns=COLUMNS,
        aas_identifier=aas_identifier,
        aas_version_label=version_label,
        aas_json=AAS_JSON,
        dataset=dataset,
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
    assert other.aid_version_label == "1.0-" + "d" * 12  # 실제로 적힌 판 이름
    assert again.aid_version_label == "1.0"  # 같은 해시를 다시 쓸 때도 적힌 판 이름
    versions = [r[0] for r in conn.execute("SELECT version FROM dataset_version ORDER BY aid_version_id")]
    assert versions == ["1.0", "1.0-" + "d" * 12]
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


def test_같은_해시를_다시_등록하면_annotation_이름_표와_확률_행도_나중_것으로_고쳐_쓴다(db_url, conn, actor_id):
    def stored(version_id):
        labeled = conn.execute("SELECT labeled FROM dataset_version WHERE aid_version_id=%s", (version_id,)).fetchone()[0]
        return labeled["_registry"]["annotation"]

    first = _register(db_url, actor_id, version_label="1.0", dataset=_with_annotation(OLD_ANNOTATION))
    assert stored(first.aid_version_id)["target"]["category_names"] is None
    assert "probabilities" not in stored(first.aid_version_id)
    again = _register(db_url, actor_id, version_label="2.0", dataset=_with_annotation(NEW_ANNOTATION))
    assert (again.aid_version_id, again.dataset_reused) == (first.aid_version_id, True)  # 같은 해시 -> 같은 판
    ann = stored(first.aid_version_id)
    assert ann["target"]["categories"] == ["0", "1"]
    assert ann["target"]["category_names"] == {"0": {"und": "no failure", "ko": "정상"},
                                               "1": {"und": "machine failure", "ko": "고장"}}
    assert ann["probabilities"] == [{"column_name": "p", "data_type": "float", "of": "1"}]
    back = _register(db_url, actor_id, version_label="3.0", dataset=_with_annotation(OLD_ANNOTATION))
    assert back.aid_version_id == first.aid_version_id  # 옛 꼴로 다시 쓰면 이름 표 · 확률 행이 남지 않는다
    assert stored(first.aid_version_id)["target"]["category_names"] is None
    assert "probabilities" not in stored(first.aid_version_id)
    assert conn.execute("SELECT count(*) FROM dataset_version").fetchone()[0] == 1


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
    assert get_registration(db_url, trained) is None
