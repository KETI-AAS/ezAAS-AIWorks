# 관리자 페어 삭제(0254)의 DB 없는 부분: 길의 입력 검사 · 설정 · 지우는 순서 · 파일 쓰기.
# 못 보는 것: SQL 이 무엇을 지우는지(tests/integration/test_admin_delete_db.py).
import os

import psycopg
import pytest
from fastapi.testclient import TestClient

from app import db_admin_delete as d
from app import main
from app.errors import RegistrationError
from app.settings import Settings, load_settings

H = {"x-actor-user-id": "1"}
FP = "a" * 64


@pytest.fixture
def client():
    calls: list[tuple] = []

    class Deps:
        def delete_plan(self, version_id, actor):
            calls.append(("plan", version_id, actor))
            return {"fingerprint": FP}

        def delete_pair(self, version_id, fingerprint, actor):
            calls.append(("delete", version_id, fingerprint, actor))
            return {"restore_file": "r.sql"}

    main._state.clear()
    main._state["settings"] = Settings("http://s3", "ak", "sk", "r", "bkt", "postgresql://x", "http://de", "", 1)
    main._state["deps"] = Deps()
    yield TestClient(main.app), calls
    main._state.clear()


def test_미리보기와_삭제는_행위자_버전_지문을_그대로_넘긴다(client):
    http, calls = client
    assert http.get("/admin/pairs/7/delete-plan", headers=H).json() == {"fingerprint": FP}
    assert http.delete(f"/admin/pairs/7?fingerprint={FP}", headers=H).json() == {"restore_file": "r.sql"}
    assert calls == [("plan", 7, 1), ("delete", 7, FP, 1)]


@pytest.mark.parametrize("method, path, headers", [
    ("get", "/admin/pairs/7/delete-plan", {}),
    ("delete", f"/admin/pairs/7?fingerprint={FP}", {}),
    ("get", "/admin/pairs/x/delete-plan", H),
    ("delete", f"/admin/pairs/0?fingerprint={FP}", H),
    ("delete", "/admin/pairs/7", H),
    ("delete", "/admin/pairs/7?fingerprint=abc", H),
])
def test_행위자_번호_지문이_틀리면_400_이고_아무것도_부르지_않는다(client, method, path, headers):
    http, calls = client
    assert getattr(http, method)(path, headers=headers).status_code == 400
    assert calls == []


def test_되살림_자리_설정은_없으면_None_이고_있으면_그_글이다(monkeypatch):
    for name, value in (("AIWORKS_S3_ACCESS_KEY", "a"), ("AIWORKS_S3_SECRET_KEY", "s"), ("AIWORKS_DATABASE_URL", "postgresql://x")):
        monkeypatch.setenv(name, value)
    monkeypatch.delenv("REGISTRY_RESTORE_DIR", raising=False)
    assert load_settings().restore_dir is None
    monkeypatch.setenv("REGISTRY_RESTORE_DIR", " /var/restore ")
    assert load_settings().restore_dir == "/var/restore"


def test_지우는_순서는_FK_의_자식이_부모보다_먼저다():
    order = [table for table, _key, _where in d.DELETE_ORDER]
    assert len(order) == len(set(order))
    for (child, column, parent), how in d.KNOWN_FKS.items():
        if child in order:  # Hub 표는 지우지 않는다
            assert order.index(child) < order.index(parent), (child, column, parent, how)


def test_파일_쓰기는_다_쓴_파일만_남기고_실패하면_아무것도_남기지_않는다(tmp_path, monkeypatch):
    path = d._write_file(str(tmp_path), "r.sql", "select 1;\n")
    assert open(path, encoding="utf-8").read() == "select 1;\n" and os.listdir(tmp_path) == ["r.sql"]

    def broken(_fd):
        raise OSError("disk")

    monkeypatch.setattr(d.os, "fsync", broken)
    with pytest.raises(OSError):
        d._write_file(str(tmp_path), "s.sql", "select 2;\n")
    assert os.listdir(tmp_path) == ["r.sql"]


def test_DB_오류는_접속_문자열_없이_서비스_오류가_된다(monkeypatch):
    def refuse(url, **_options):
        raise psycopg.OperationalError(f"connection to {url} failed")

    monkeypatch.setattr(d.psycopg, "connect", refuse)
    with pytest.raises(RegistrationError) as err:
        d.delete_plan("postgresql://user:pw@127.0.0.1:1/none", 1, 1)
    assert (err.value.status, err.value.code) == (503, "registration.db_unavailable")
    assert "pw" not in err.value.message
