# input-files/app/store.py 와 같은 꼴에 오류만 StoreUnavailable 로 바꿨다. boto3 는 이 파일에서만 import 한다.
# 객체 저장소(S3 호환) 접근. path 스타일 + s3v4. 버킷은 첫 사용 때 한 번 확인한다.
import io
from collections.abc import Iterator
from typing import Any, BinaryIO

import boto3
from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError

from .settings import Settings


class StoreUnavailable(Exception):
    """저장소에 닿지 못함(boto · 네트워크 · 파일). 글에는 예외 형 이름만 담는다.

    input-files 와 다른 점: 저장소 오류를 이 형 하나로 바꿔, 등록 순서가 이것만 잡게 한다(코드 버그를 503 으로 숨기지 않는다).
    """


_NOT_FOUND = ("404", "NoSuchKey", "NotFound")
STREAM_CHUNK = 1 << 20  # 내려받기를 흘려 보내는 덩어리(1 MiB)


class _RangedObject(io.RawIOBase):
    """객체를 통째로 받지 않고 읽는 자리만 범위 GET 으로 받는 읽기 전용 파일 꼴(zipfile 이 뒤쪽 목차부터 읽는다)."""

    def __init__(self, client: Any, bucket: str, key: str, size: int) -> None:
        super().__init__()
        self._c, self._bucket, self._key, self._size, self._pos = client, bucket, key, size, 0

    def readable(self) -> bool:
        return True

    def seekable(self) -> bool:
        return True

    def tell(self) -> int:
        return self._pos

    def seek(self, offset: int, whence: int = io.SEEK_SET) -> int:
        base = {io.SEEK_SET: 0, io.SEEK_CUR: self._pos, io.SEEK_END: self._size}.get(whence)
        if base is None:
            raise ValueError("whence")
        self._pos = max(0, base + offset)
        return self._pos

    def readinto(self, b: Any) -> int:
        want = min(len(b), self._size - self._pos)
        if want <= 0:
            return 0
        end = self._pos + want - 1
        try:
            body = self._c.get_object(Bucket=self._bucket, Key=self._key, Range=f"bytes={self._pos}-{end}")["Body"]
            data = body.read()
        except (ClientError, BotoCoreError, OSError) as e:
            raise StoreUnavailable(type(e).__name__) from None
        data = data[:want]
        b[: len(data)] = data
        self._pos += len(data)
        return len(data)


def _client(s: Settings, connect: int, read: int, retries: dict[str, Any]) -> Any:
    return boto3.client(
        "s3",
        endpoint_url=s.s3_endpoint,
        aws_access_key_id=s.s3_access_key,
        aws_secret_access_key=s.s3_secret_key,
        region_name=s.s3_region,
        config=Config(
            signature_version="s3v4",
            s3={"addressing_style": "path"},
            connect_timeout=connect,
            read_timeout=read,
            retries=retries,
        ),
    )


class ObjectStore:
    def __init__(self, s: Settings, client: Any = None, bucket: str | None = None):
        """client 가 주어지면 boto3 클라이언트를 만들지 않고 그것을 쓴다(시험용). bucket 을 주면 s.bucket 대신 그 버킷을 쓴다(데이터셋 버킷)."""
        self._bucket = bucket or s.bucket
        self._ready = False
        # 올리기 · 받기: 큰 파일이라 길게(legacy 의 max_attempts 2 = 첫 시도 + 다시 둘).
        self._c = client if client is not None else _client(s, 5, 60, {"max_attempts": 2})
        # 범위 읽기(기준 입력 한 칸): 연결 2초 · 읽기 2초 · 다시 시도 없음. 저장소가 멈춰도 요청 스레드를 3분 잡지 않고
        # 약 2초 뒤 StoreUnavailable(→ 503)로 끝낸다. 화면 쪽 상한(5초)보다 짧아 화면이 까닭 낱말을 받는다.
        self._quick = client if client is not None else _client(s, 2, 2, {"mode": "standard", "total_max_attempts": 1})

    def ensure_bucket(self) -> None:
        if self._ready:
            return
        # 있는지 먼저 본다. 만들 권한이 없는 계정도 이미 있는 버킷은 쓸 수 있어야 한다.
        try:
            self._c.head_bucket(Bucket=self._bucket)
        except ClientError as e:
            if e.response.get("Error", {}).get("Code") not in ("404", "NoSuchBucket", "NotFound"):
                raise
            try:
                self._c.create_bucket(Bucket=self._bucket)
            except ClientError as e2:
                code = e2.response.get("Error", {}).get("Code", "")
                if code not in ("BucketAlreadyOwnedByYou", "BucketAlreadyExists"):
                    raise
        self._ready = True

    def exists(self, key: str) -> bool:
        try:
            self.ensure_bucket()
            self._c.head_object(Bucket=self._bucket, Key=key)
            return True
        except ClientError as e:
            if e.response.get("Error", {}).get("Code") in ("404", "NoSuchKey", "NotFound"):
                return False
            raise StoreUnavailable(type(e).__name__) from None
        except (BotoCoreError, OSError) as e:
            raise StoreUnavailable(type(e).__name__) from None

    @property
    def bucket(self) -> str:
        return self._bucket

    def stat(self, key: str) -> int | None:
        """key 의 객체 크기(바이트). 없으면 None, 그 밖의 오류는 StoreUnavailable. 읽기만 하므로 버킷을 만들지 않는다."""
        try:
            return int(self._c.head_object(Bucket=self._bucket, Key=key)["ContentLength"])
        except ClientError as e:
            if e.response.get("Error", {}).get("Code") in _NOT_FOUND:
                return None
            raise StoreUnavailable(type(e).__name__) from None
        except (BotoCoreError, OSError) as e:
            raise StoreUnavailable(type(e).__name__) from None

    def open_stream(self, key: str) -> tuple[int, Iterator[bytes]] | None:
        """key 의 객체를 (크기, 1 MiB 덩어리 반복자)로 연다. 통째로 메모리에 모으지 않는다. 없으면 None.

        열기(GetObject)는 여기서 끝낸다 — 없음 · 저장소 오류가 응답 머리글을 보내기 전에 드러나게. 흘리는 중의 오류는 StoreUnavailable 로 올라간다.
        """
        try:
            out = self._c.get_object(Bucket=self._bucket, Key=key)
            size, body = int(out["ContentLength"]), out["Body"]
        except ClientError as e:
            if e.response.get("Error", {}).get("Code") in _NOT_FOUND:
                return None
            raise StoreUnavailable(type(e).__name__) from None
        except (BotoCoreError, OSError) as e:
            raise StoreUnavailable(type(e).__name__) from None

        def chunks() -> Iterator[bytes]:
            try:
                while data := body.read(STREAM_CHUNK):
                    yield data
            except (ClientError, BotoCoreError, OSError) as e:
                raise StoreUnavailable(type(e).__name__) from None
            finally:
                body.close()

        return size, chunks()

    def put_bytes(self, key: str, data: bytes, content_type: str) -> None:
        """작은 값 하나(요약 json)를 바로 올린다. 큰 파일은 upload 를 쓴다."""
        try:
            self.ensure_bucket()
            self._c.put_object(Bucket=self._bucket, Key=key, Body=data, ContentType=content_type)
        except (ClientError, BotoCoreError, OSError) as e:
            raise StoreUnavailable(type(e).__name__) from None

    def upload(self, path: str, key: str, content_type: str) -> None:
        try:
            self.ensure_bucket()
            self._c.upload_file(path, self._bucket, key, ExtraArgs={"ContentType": content_type})
        except (ClientError, BotoCoreError, OSError) as e:
            raise StoreUnavailable(type(e).__name__) from None

    def download(self, key: str, dest_path: str) -> bool:
        """key 의 객체를 dest_path 로 받는다. 객체가 없으면 False."""
        try:
            self.ensure_bucket()
            self._c.download_file(self._bucket, key, dest_path)
            return True
        except ClientError as e:
            if e.response.get("Error", {}).get("Code") in ("404", "NoSuchKey", "NotFound"):
                return False
            raise StoreUnavailable(type(e).__name__) from None
        except (BotoCoreError, OSError) as e:
            raise StoreUnavailable(type(e).__name__) from None

    def open_ranged(self, key: str) -> BinaryIO | None:
        """key 의 객체를 범위 읽기 파일로 연다(통째로 받지 않는다). 객체가 없으면 None. 짧은 상한 클라이언트를 쓴다.

        읽기만 하므로 버킷을 확인 · 만들지 않는다(ensure_bucket 의 긴 클라이언트를 타지 않게) — 버킷이 없으면 HeadObject 가 404 라 None.
        """
        try:
            size = int(self._quick.head_object(Bucket=self._bucket, Key=key)["ContentLength"])
        except ClientError as e:
            if e.response.get("Error", {}).get("Code") in _NOT_FOUND:
                return None
            raise StoreUnavailable(type(e).__name__) from None
        except (BotoCoreError, OSError) as e:
            raise StoreUnavailable(type(e).__name__) from None
        return io.BufferedReader(_RangedObject(self._quick, self._bucket, key, size), buffer_size=65536)  # type: ignore[return-value]
