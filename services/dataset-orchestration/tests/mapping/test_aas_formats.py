"""프론트엔드 mock-aas 형식 / model_version.inputs(jsonb) 형식 호환."""
from app.mapping.schemas.requirement import Attr


def test_frontend_mock_nameplate(service):
    env = {"submodels": [{
        "idShort": "AIModelNameplate", "id": "urn:aas:sm:model:1:nameplate", "modelType": "Submodel",
        "semanticId": {"type": "ExternalReference", "keys": [{"type": "GlobalReference", "value": "https://admin-shell.io/idta/AIModelNameplate/1/0"}]},
        "submodelElements": [
            {"idShort": "GeneralInformation", "modelType": "SubmodelElementCollection", "value": [
                {"idShort": "ModelName", "modelType": "Property", "valueType": "xs:string", "value": "PdM"},
                {"idShort": "Version", "modelType": "Property", "valueType": "xs:string", "value": "2.1"}]},
            {"idShort": "Inputs", "modelType": "SubmodelElementCollection", "value": [
                {"idShort": "Input_1", "modelType": "SubmodelElementCollection", "value": [
                    {"idShort": "Name", "modelType": "Property", "valueType": "xs:string", "value": "spindle_temp"},
                    {"idShort": "Type", "modelType": "Property", "valueType": "xs:string", "value": "float32"},
                    {"idShort": "Shape", "modelType": "Property", "valueType": "xs:string", "value": "[1]"},
                    {"idShort": "Description", "modelType": "MultiLanguageProperty", "value": [{"language": "ko", "text": "주축 온도 (℃)"}]}]}]}]}]}
    rs = service.parse_requirements(env)
    assert rs.model_name == "PdM" and rs.model_version == "2.1"
    r = rs.inputs[0]
    assert r.attr(Attr.DATA_TYPE).value == "float"
    assert r.attr(Attr.QUANTITY).value == "temperature"
    # 단위는 설명문에만 있으므로 명시 단위로 확정하지 않음 → 미확인
    assert not r.attr(Attr.UNIT).known


def test_model_version_inputs_jsonb(service):
    rs = service.parse_requirements({"model_name": "m", "inputs": [
        {"name": "vib_de", "type": "xs:double", "unit": "mm/s", "description": "구동측 진동속도 RMS"},
        {"name": "rpm", "type": "xs:double", "unit": "rpm", "required": False}]})
    assert [r.name for r in rs.inputs] == ["vib_de", "rpm"]
    assert rs.inputs[0].attr(Attr.MEASUREMENT_LOCATION).value == "drive_end"
    assert rs.inputs[1].is_required_input is False


def _dim(n, key, text):
    return {"idShort": f"Dimension{n}", "modelType": "SubmodelElementCollection", "value": [
        {"idShort": "Size", "modelType": "Property", "valueType": "xs:string", "value": "1"},
        {"idShort": key, "modelType": "MultiLanguageProperty", "value": [{"language": "en", "text": text}]}]}


ETCH_NAMEPLATE = {"submodels": [{
    "idShort": "AIModelNameplateForManufacturing", "id": "urn:sm:etch", "modelType": "Submodel",
    "submodelElements": [
        {"idShort": "Inputs", "modelType": "SubmodelElementCollection", "value": [
            {"idShort": "KindOfInput", "modelType": "Property", "valueType": "xs:string", "value": "Tabular data"},
            _dim(1, "Information", "CU: Copper-related process variable"),
            _dim(2, "Information", "C/V SPEED: Conveyor/process speed"),
            {"idShort": "Preprocessing", "modelType": "File", "contentType": "text/plain"}]},
        {"idShort": "Outputs", "modelType": "SubmodelElementCollection", "value": [
            _dim(1, "Result", "A1523: Etching rate")]}]}]}


def test_ai_model_nameplate_dimension_template(service):
    rs = service.parse_requirements(ETCH_NAMEPLATE)
    # KindOfInput·Preprocessing 은 입력이 아니고, Information 의 "이름: 설명" 에서 이름을 얻는다
    assert [r.name for r in rs.inputs] == ["CU", "C/V SPEED"]
    assert rs.inputs[1].definition == "Conveyor/process speed"
    assert all(r.role == "input" for r in rs.inputs)


def test_include_targets_adds_outputs(service):
    rs = service.parse_requirements(ETCH_NAMEPLATE, include_targets=True)
    assert [(r.input_id, r.name, r.role) for r in rs.inputs] == [
        ("in_01", "CU", "input"), ("in_02", "C/V SPEED", "input"), ("tg_01", "A1523", "target")]
    assert rs.inputs[-1].definition == "Etching rate"
