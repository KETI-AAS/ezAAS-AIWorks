# input-files/app/store.py 와 같은 꼴(거울). boto3 는 이 파일에서만 import 한다.
# 객체 저장소(S3 호환) 접근. path 스타일 + s3v4. 버킷은 첫 사용 때 한 번 확인한다.
import boto3
from botocore.config import Config
from botocore.exceptions import ClientError

from .settings import Settings


class ObjectStore:
    def __init__(self, s: Settings):
        self._bucket = s.bucket
        self._ready = False
        self._c = boto3.client(
            "s3",
            endpoint_url=s.s3_endpoint,
            aws_access_key_id=s.s3_access_key,
            aws_secret_access_key=s.s3_secret_key,
            region_name=s.s3_region,
            config=Config(
                signature_version="s3v4",
                s3={"addressing_style": "path"},
                connect_timeout=5,
                read_timeout=60,
                retries={"max_attempts": 2},
            ),
        )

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
        self.ensure_bucket()
        try:
            self._c.head_object(Bucket=self._bucket, Key=key)
            return True
        except ClientError as e:
            if e.response.get("Error", {}).get("Code") in ("404", "NoSuchKey", "NotFound"):
                return False
            raise

    def upload(self, path: str, key: str, content_type: str) -> None:
        self.ensure_bucket()
        self._c.upload_file(path, self._bucket, key, ExtraArgs={"ContentType": content_type})
