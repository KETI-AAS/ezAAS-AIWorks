"""원천 데이터로 모델을 추론/학습할 수 있는지 판정 (컬럼 선별 단계)."""
import io

import numpy as np
import pandas as pd

from app.mapping.schemas.candidate import CheckStatus, Feasibility, Tier
from app.mapping.schemas.requirement import Attr

from .test_aas_formats import ETCH_NAMEPLATE

RNG = np.random.default_rng(0)


def _csv(**cols) -> bytes:
    buf = io.StringIO()
    pd.DataFrame(cols).to_csv(buf, index=False)
    return buf.getvalue().encode()


def _train(n=50) -> bytes:
    return _csv(**{"CU": RNG.normal(9.8, 0.3, n), "C/V SPEED": RNG.normal(1.22, 0.02, n), "A1523": RNG.normal(1.2, 0.03, n)})


def _build(service, raw: bytes, reference: bool = True):
    rs = service.parse_requirements(ETCH_NAMEPLATE, include_targets=True)
    if reference:
        rs = service.attach_reference_profile(rs.requirement_set_id, _train(), "train.csv")
    ds = service.register_legacy(raw, "raw.csv")
    return service.create_build(rs.requirement_set_id, ds.legacy_dataset_id, top_k=5)


def _check(ev, attr):
    return next(c for c in ev.checks if c.attribute == attr)


def test_reference_profile_from_training_data(service):
    rs = service.parse_requirements(ETCH_NAMEPLATE, include_targets=True)
    rs = service.attach_reference_profile(rs.requirement_set_id, _train(), "train.csv")
    ref = {r.name: r.reference_profile for r in rs.inputs}
    assert ref["CU"].column == "CU" and 8 < ref["CU"].mean < 11
    assert ref["A1523"] is not None and rs.reference_dataset == "train.csv"


def test_same_company_data_is_usable(service):
    n = 40
    raw = _csv(**{"CU": RNG.normal(9.9, 0.3, n), "C/V SPEED": RNG.normal(1.21, 0.02, n),
                  "A1523": RNG.normal(1.19, 0.03, n), "H2SO4_1": [None] * n, "LAYERNR": [None] * n})
    b = _build(service, raw)
    f = {i.name: i for i in b.feasibility.inputs}
    assert {k: v.column for k, v in f.items()} == {"CU": "CU", "C/V SPEED": "C/V SPEED", "A1523": "A1523"}
    assert b.feasibility.inference in ("feasible", "conditional")
    assert b.feasibility.training in ("feasible", "conditional")
    # 컬럼명이 AAS 입력명과 같으면 개념 정보가 없어도 '추정 일치'
    ev = next(e for e in b.candidates["tg_01"].candidates if e.column_name == "A1523")
    assert _check(ev, Attr.CONCEPT).status == CheckStatus.MATCH and not _check(ev, Attr.CONCEPT).confirmed
    assert _check(ev, Attr.VALUE_RANGE).status == CheckStatus.MATCH


def test_empty_column_is_excluded(service):
    n = 30
    raw = _csv(**{"CU": [None] * n, "Cu_conc": RNG.normal(9.8, 0.3, n)})
    b = _build(service, raw, reference=False)
    # 이름이 같아 후보에는 남지만 값이 없어 제외
    ev = next(e for e in b.candidates["in_01"].candidates if e.column_name == "CU")
    assert ev.tier == Tier.EXCLUDED
    assert _check(ev, Attr.DATA_AVAILABILITY).status == CheckStatus.MISMATCH
    assert b.candidates["in_01"].primary != "CU" and b.candidates["in_01"].suggested != "CU"


def test_value_range_far_from_training_is_suspected(service):
    n = 30  # 이름은 같지만 값이 학습 데이터와 수십 배 차이 (다른 공정)
    raw = _csv(**{"CU": RNG.normal(450, 20, n), "C/V SPEED": RNG.normal(1.2, 0.02, n)})
    b = _build(service, raw)
    ev = next(e for e in b.candidates["in_01"].candidates if e.column_name == "CU")
    assert _check(ev, Attr.VALUE_RANGE).status == CheckStatus.MISMATCH
    assert ev.tier == Tier.SUSPECTED_MISMATCH
    assert b.candidates["in_01"].feasibility == Feasibility.MISSING
    assert b.feasibility.inference == "infeasible"


def test_anonymized_columns_are_undeterminable(service):
    n = 30
    raw = _csv(**{str(i): RNG.normal(i * 10, 1, n) for i in range(12)})
    b = _build(service, raw)
    assert b.feasibility.column_interpretability == 0
    assert b.feasibility.inference == "undeterminable"


def test_unit_suffix_is_not_read_as_minimum(service):
    ds = service.register_legacy(_csv(etch_rate_nm_min=[80.0, 90.0]), "w.csv")
    col = ds.column("etch_rate_nm_min")
    assert col.attr(Attr.UNIT).value == "nm/min"
    assert not col.attr(Attr.VALUE_REPRESENTATION).known


def test_feasibility_api(client):
    rid = client.post("/api/v1/mapping/requirements/parse?include_targets=true", json=ETCH_NAMEPLATE).json()["requirement_set_id"]
    r = client.post(f"/api/v1/mapping/requirements/{rid}/reference-profile",
                    files={"file": ("train.csv", _train(), "text/csv")}, data={"column_map": '{"CU": "CU"}'})
    assert r.status_code == 200, r.text
    assert all(i["reference_profile"] for i in r.json()["inputs"])
    lid = client.post("/api/v1/mapping/legacy-datasets", files={"file": ("raw.csv", _train(), "text/csv")}).json()["legacy_dataset_id"]
    bid = client.post("/api/v1/mapping/builds", json={"requirement_set_id": rid, "legacy_dataset_id": lid}).json()["build_id"]
    f = client.get(f"/api/v1/mapping/builds/{bid}/feasibility").json()
    assert f["inference_label"] in ("가능", "조건부 가능") and f["training"] is not None
