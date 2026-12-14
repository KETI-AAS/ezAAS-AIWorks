# 데이터셋 저장소(0221 A1): 설정 둘 · 버킷 고르기 · stat · 흘려 읽기. 가짜 S3 클라이언트만 쓴다(진짜 저장소는 서버1 에서 한 번).
import io

import pytest
from botocore.exceptions import ClientError, EndpointConnectionError

from app import settings as st
from app.settings import MissingSetting, Settings
from app.store import STREAM_CHUNK, ObjectStore, StoreUnavailable


class _Body:
    def __init__(self, data: bytes, fail_after: int | None = None):
        self._io, self._fail_after, self.closed, self.sizes = io.BytesIO(data), fail_after, False, []

    def read(self, n=-1):
        if self._fail_after is not None and self._io.tell() >= self._fail_after:
            raise OSError("끊김")
        out = self._io.read(n)
        self.sizes.append(len(out))
        return out

    def close(self):
        self.closed = True


class _FakeS3:
    def __init__(self, data: bytes | None = b"abc", head_code: str | None = None, body_fail_after: int | None = None):
        self.data, self.head_code, self.body_fail_after, self.calls, self.body = data, head_code, body_fail_after, [], None

    def head_object(self, Bucket, Key):
        self.calls.append(("head", Bucket, Key))
        if self.head_code:
            raise ClientError({"Error": {"Code": self.head_code}}, "HeadObject")
        if self.data is None:
            raise ClientError({"Error": {"Code": "404"}}, "HeadObject")
        return {"ContentLength": len(self.data)}

    def get_object(self, Bucket, Key):
        self.calls.append(("get", Bucket, Key))
        if self.data is None:
            raise ClientError({"Error": {"Code": "NoSuchKey"}}, "GetObject")
        self.body = _Body(self.data, self.body_fail_after)
        return {"ContentLength": len(self.data), "Body": self.body}


def _settings() -> Settings:
    return Settings("http://x", "ak", "sk", "r", "bkt", "postgresql://x", "http://de", "", 1)


def test_설정_둘은_기본값이_있고_환경값을_읽고_정수가_아니면_이름만_대고_멈춘다(monkeypatch):
    for k, v in {"AIWORKS_S3_ACCESS_KEY": "ak", "AIWORKS_S3_SECRET_KEY": "sk", "AIWORKS_DATABASE_URL": "postgresql://x"}.items():
        monkeypatch.setenv(k, v)
    s = st.load_settings()
    assert (s.dataset_bucket, s.dataset_max_bytes) == ("aas-datasets", 1_000_000_000)
    monkeypatch.setenv("REGISTRY_DATASET_BUCKET", "d2")
    monkeypatch.setenv("REGISTRY_DATASET_MAX_BYTES", "1234")
    s = st.load_settings()
    assert (s.dataset_bucket, s.dataset_max_bytes) == ("d2", 1234)
    monkeypatch.setenv("REGISTRY_DATASET_MAX_BYTES", "1GB")
    with pytest.raises(MissingSetting, match="REGISTRY_DATASET_MAX_BYTES"):
        st.load_settings()


def test_버킷을_고르면_그_버킷으로_부르고_stat_은_크기나_None_을_준다():
    c = _FakeS3(b"12345")
    assert ObjectStore(_settings(), client=c, bucket="aas-datasets").stat("sha256/k") == 5
    assert ObjectStore(_settings(), client=c).stat("sha256/k") == 5
    assert [call[1] for call in c.calls] == ["aas-datasets", "bkt"]
    assert ObjectStore(_settings(), client=_FakeS3(None)).stat("sha256/k") is None


def test_stat_의_그_밖_오류는_StoreUnavailable_이다():
    with pytest.raises(StoreUnavailable):
        ObjectStore(_settings(), client=_FakeS3(head_code="500")).stat("k")

    class _Down(_FakeS3):
        def head_object(self, Bucket, Key):
            raise EndpointConnectionError(endpoint_url="http://x")

    with pytest.raises(StoreUnavailable):
        ObjectStore(_settings(), client=_Down()).stat("k")


def test_흘려_읽기는_1MiB_덩어리로_나누고_다_읽으면_닫고_없으면_None_이고_중간_오류는_StoreUnavailable():
    data = b"x" * (STREAM_CHUNK * 2 + 10)
    c = _FakeS3(data)
    size, chunks = ObjectStore(_settings(), client=c).open_stream("k")
    got = list(chunks)
    assert size == len(data) and [len(x) for x in got] == [STREAM_CHUNK, STREAM_CHUNK, 10] and b"".join(got) == data
    assert c.body.closed
    assert ObjectStore(_settings(), client=_FakeS3(None)).open_stream("k") is None
    _, broken = ObjectStore(_settings(), client=_FakeS3(data, body_fail_after=STREAM_CHUNK)).open_stream("k")
    with pytest.raises(StoreUnavailable):
        list(broken)
