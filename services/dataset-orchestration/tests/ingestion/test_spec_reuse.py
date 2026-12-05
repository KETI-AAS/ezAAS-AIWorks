"""매핑 명세 재사용: 같은 모델에 비슷한 데이터를 다시 올리면 이전 명세를 추천·재사용하고, 바뀐 항목만 재검토한다."""
import io

import pandas as pd

from app.ingestion.config import IngestionSettings
from app.ingestion.schemas import CreateSourceRequest, RegisterGroupRequest
from app.ingestion.service import IngestionService
from app.mapping.schemas.build import GenerateRequest

from ..conftest import EXAMPLES
from .test_csv_connector import _confirm_motor


def _register(ing, frame, ann):
    up = ing.uploads.save([("data.csv", io.BytesIO(frame.to_csv(index=False).encode()))], ("cols.xlsx", io.BytesIO(ann)))
    src = ing.create(CreateSourceRequest(name="m", config={
        "location": up.location, "pattern": up.pattern, "annotation_uri": up.annotation_uri}))
    src = ing.discover(src.source_id)
    return ing.register_group(src.source_id, src.groups[0].group_id, RegisterGroupRequest())


def test_suggest_and_reuse_spec(service, aas_env, landing):
    ing = IngestionService(IngestionSettings(s3_endpoint=""), service, service.settings.data_dir)
    ann = (landing / "motor_annotation.xlsx").read_bytes()
    df = pd.read_csv(EXAMPLES / "legacy_motor_data.csv")

    # 1차: 9월 데이터로 명세 확정·생성
    ds1 = _register(ing, df.iloc[:120], ann)
    b1 = _confirm_motor(service, ds1, aas_env)
    out1, _ = service.generate(b1.build_id, GenerateRequest())
    spec1 = service.get_spec(service.get_build(b1.build_id).spec_id)

    # 2차: 10월 데이터 — 컬럼은 같고 관련 없는 컬럼이 하나 늘었다. 요구조건은 다시 파싱(새 ID)
    df2 = df.iloc[120:].copy()
    df2["Operator"] = "kim"
    ds2 = _register(ing, df2, ann)
    rs2 = service.parse_requirements(aas_env, include_targets=False)
    assert rs2.requirement_set_id != spec1.target.requirement_set_id

    sug = service.suggest_specs(rs2.requirement_set_id, ds2.legacy_dataset_id)
    assert [s["spec_id"] for s in sug] == [spec1.spec_id]
    assert sug[0]["same_requirements"] and sug[0]["coverage"] == 1.0 and not sug[0]["same_schema"]
    assert sug[0]["generated_datasets"] == 1

    r = service.reuse_spec(spec1.spec_id, ds2.legacy_dataset_id, rs2.requirement_set_id)
    assert not r["needs_review"]                                   # 바뀐 항목 없음 → 전부 승계
    review = service.review(r["build_id"])
    assert review.ready_to_confirm
    spec2 = service.confirm(r["build_id"], "euna")
    assert spec2.version == 2 and spec2.parent_spec_id == spec1.spec_id
    out2, rep = service.generate(r["build_id"], GenerateRequest())
    assert rep.passed and out2.record_count == len(df2)

    # 새 버전이 생기면 이전 버전은 추천에서 빠진다
    assert [s["spec_id"] for s in service.suggest_specs(rs2.requirement_set_id, ds2.legacy_dataset_id)] == [spec2.spec_id]

    # 매핑했던 컬럼이 빠진 데이터 → 일치율이 낮아지고, 재사용 시 그 항목만 재검토
    df3 = df.drop(columns=["Vib_DE_RMS"])
    ds3 = _register(ing, df3, ann)
    s3 = service.suggest_specs(rs2.requirement_set_id, ds3.legacy_dataset_id)[0]
    assert s3["missing_columns"] == ["Vib_DE_RMS"] and s3["coverage"] < 1
    r3 = service.reuse_spec(s3["spec_id"], ds3.legacy_dataset_id, rs2.requirement_set_id)
    assert [i["input_name"] for i in r3["needs_review"]] == ["DE_Bearing_VibVelocity_RMS"]
