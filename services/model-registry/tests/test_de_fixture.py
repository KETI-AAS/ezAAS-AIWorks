# de 시험용 합성 AASX(tests/integration/de_fixture.build_aasx)를 이 서비스의 read_aas 로 읽어, 명판 일곱 칸 · 데이터셋 행이
# 엔진이 기대하는 꼴(PoC 의 jsonb 와 같은 dict)로 나오는지만 본다. docker · 엔진 · 저장소 · DB 는 못 본다 - 그건 de 시험 몫.
from app.hub import make_hub
from app.register import Deps, read_aas
from app.settings import Settings
from tests.integration import de_fixture as fx


def test_합성_AASX는_명판_일곱_칸과_분류_데이터셋_행으로_읽힌다(tmp_path):
    path = fx.build_aasx(tmp_path / "a.aasx", shell_id="urn:t:shell:1", version="7", revision="2")
    settings = Settings("http://s3", "ak", "sk", "r", "bkt", "postgresql://x", "http://de", "", 100)
    deps = Deps(None, make_hub(settings), None, None, "postgresql://x", "bkt", None)
    read = read_aas(deps, str(path))
    assert (read.shell_id, read.version_label) == ("urn:t:shell:1", "7.2")
    cols = read.columns
    assert len(cols) == 7 and read.skipped == []
    assert cols["details"] == fx.DETAILS and cols["inputs"] == fx.INPUTS
    assert cols["outputs"] == {"Dimension1": {"Size": "1", "Result": {"en": "machine_failure: Machine failure 예측(0/1)"}}}
    assert cols["contact_information"] == cols["kind_of_learning"] == cols["training_results"] == {}
    rows = read.dataset
    assert rows.product_aas_identifier == fx.DATASET_URI and rows.problem == "classification"
    assert rows.labeled["Classification"]["Labels"] == {"Label0": {"ClassName": "0"}, "Label1": {"ClassName": "1"}}
    assert rows.labeled["_registry"] == {"problem": "classification"}
    assert rows.metadata["TargetVariable"] == fx.OUTPUT_NAME

