"""견본 넣기. 완성된 AASX 를 읽어 Hub 줄을 만든다(새 식별자를 짓지 않는다).

  seed.py hashes <fixtures>                                   AIWORKS_HUB_AASX_UPLOADS 값
  seed.py load <fixtures> <pg port> <registry url> <csv>      Hub 줄 · AASX 올리기 · 저장소 견본
"""

import hashlib
import io
import json
import sys
import urllib.request
import zipfile
from pathlib import Path

# Hub 키 → 목록에 보이는 이름. 시험이 이 이름으로 찾는다
NAMES = {
    910001: "C359_CatBoost_Plain",
    910004: "C359_CatBoost_NoSuchPackage",
    910009: "C364_CatBoost_Normal",
    910012: "C364B_Normal",
    910013: "C364B_NoEntry",
    910014: "C364B_NotBundle",
}
SAMPLE_KEY = "e2e-ver2/{}"


def find(fixtures, name):
    path = Path(fixtures) / name
    if not path.is_file():
        raise SystemExit(f"견본 파일이 없다: {path}")
    return path


def aasx(fixtures, key):
    return find(fixtures, f"{key}.aasx").read_bytes()


def uploads(fixtures):
    return ",".join(f"{k}:{hashlib.sha256(aasx(fixtures, k)).hexdigest()}" for k in NAMES)


def insert_hub(c, key, name, body):
    env = json.loads(zipfile.ZipFile(io.BytesIO(body)).read("aasx/data.json"))
    shell, subs = env["assetAdministrationShells"][0], env["submodels"]

    def dump(v):
        return json.dumps(v, ensure_ascii=False)

    c.execute(
        "INSERT INTO hub_aas_instance (hub_instance_key, aas_identifier, aas_id_short, hub_instance_name, hub_status, hub_is_deleted,"
        " hub_submodel_count, hub_created_at, hub_updated_at, aas_shells_json, aas_submodels_json, aas_concept_desc_json, hub_extra)"
        " VALUES (%s,%s,%s,%s,'success','N',%s,now(),now(),%s,%s,%s,%s)",
        (key, shell["id"], name, name, len(subs), dump([shell]), dump(subs), dump(env.get("conceptDescriptions", [])),
         dump({"aiworks_test": "0372"})))
    for i, s in enumerate(subs):
        sem = ((s.get("semanticId") or {}).get("keys") or [{}])[0].get("value")
        kind = c.execute("SELECT capa_submodel_type FROM hub_submodel_type_map WHERE semantic_id=%s", (sem,)).fetchone()
        # 서비스는 submodel_json 을 한 칸짜리 배열로 읽는다
        c.execute(
            "INSERT INTO hub_aas_instance_submodel (hub_instance_key, hub_template_key, hub_submodel_key, submodel_identifier,"
            " submodel_id_short, submodel_semantic_id, submodel_kind, capa_submodel_type, submodel_json)"
            " VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s)",
            (key, 1, key * 10 + i, s["id"], s.get("idShort"), sem, s.get("kind", "Instance"), kind and kind[0], dump([s])))


def load(fixtures, port, registry, csv):
    import os

    import boto3
    import psycopg
    from botocore.config import Config

    dsn = f"host=127.0.0.1 port={int(port)} dbname=aiworks user=aas options=-csearch_path=aiworks,public"
    with psycopg.connect(dsn, connect_timeout=5) as c:
        mark = c.execute("SELECT shobj_description(oid,'pg_database') FROM pg_database WHERE datname=current_database()").fetchone()[0]
        if mark != "e2e372 test database":
            raise SystemExit("REFUSED: this database has no e2e372 mark")
        for key, name in NAMES.items():
            insert_hub(c, key, name, aasx(fixtures, key))
    print(f"hub rows  {len(NAMES)}")
    for key in NAMES:
        req = urllib.request.Request(f"{registry}/aasx-uploads", data=aasx(fixtures, key), method="POST",
                                     headers={"X-Actor-User-Id": "1", "Content-Type": "application/octet-stream",
                                              "X-File-Name": f"{key}.aasx"})
        with urllib.request.urlopen(req, timeout=60) as r:
            print(f"aasx      {key} {r.status}")
    s3 = boto3.client("s3", endpoint_url=os.environ["AAS_S3_ENDPOINT_URL"], aws_access_key_id=os.environ["AAS_S3_ACCESS_KEY"],
                      aws_secret_access_key=os.environ["AAS_S3_SECRET_KEY"], region_name="us-east-1",
                      config=Config(signature_version="s3v4", s3={"addressing_style": "path"}))
    s3.put_object(Bucket="legacy", Key=SAMPLE_KEY.format(csv), Body=find(fixtures, csv).read_bytes())
    print(f"sample    s3://legacy/{SAMPLE_KEY.format(csv)}")


if __name__ == "__main__":
    if sys.argv[1] == "hashes":
        print(uploads(sys.argv[2]))
    else:
        load(*sys.argv[2:6])
