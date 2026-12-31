"""Buckets of the e2e object store: buckets | empty | count. Endpoint and keys come from the process environment only."""

import os
import sys

import boto3
from botocore.config import Config

BUCKETS = ("aas-inputs", "aas-results", "aas-models", "aas-datasets", "landing", "legacy", "standard", "ai-ready")


def client():
    return boto3.client("s3", endpoint_url=os.environ["AAS_S3_ENDPOINT_URL"], aws_access_key_id=os.environ["AAS_S3_ACCESS_KEY"],
                        aws_secret_access_key=os.environ["AAS_S3_SECRET_KEY"], region_name="us-east-1",
                        config=Config(signature_version="s3v4", s3={"addressing_style": "path"}))


def keys(s3, bucket):
    for page in s3.get_paginator("list_objects_v2").paginate(Bucket=bucket):
        yield from (o["Key"] for o in page.get("Contents", []))


def main(command):
    s3 = client()
    have = {b["Name"] for b in s3.list_buckets()["Buckets"]}
    if command == "buckets":
        for name in BUCKETS:
            if name not in have:
                s3.create_bucket(Bucket=name)
        print(f"buckets   {len(BUCKETS)} ready")
    elif command == "empty":
        removed = 0
        # 디렉터리 꼴 저장소라 깊은 것부터 지워야 빈 폴더 표시가 남지 않는다
        for name in sorted(have):
            for _ in range(8):
                found = sorted(keys(s3, name), key=len, reverse=True)
                if not found:
                    break
                for key in found:
                    s3.delete_object(Bucket=name, Key=key)
                    removed += 1
            left = list(keys(s3, name))
            if left:
                raise SystemExit(f"bucket {name} still has {len(left)} objects")
        main("buckets")
        print(f"buckets   emptied, {removed} objects removed")
    elif command == "count":
        counts = {name: sum(1 for _ in keys(s3, name)) for name in sorted(have)}
        print("objects " + " ".join(f"{k}={v}" for k, v in counts.items() if v) + f" total={sum(counts.values())}")
    else:
        raise SystemExit(f"unknown command {command}")


if __name__ == "__main__":
    main(sys.argv[1])
