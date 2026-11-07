"""register_rows 통합 시험 — 실제 PostgreSQL 17 (pg 표시)."""
import psycopg
import pytest

from app.db import ObjectRef, register_rows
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
              version_label="1.0"):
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
