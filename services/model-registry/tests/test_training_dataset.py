# 학습 데이터셋 잇기 판정(0245): 열 대조 · 기준 입력에서 입력 칸 · 타깃 이름. 순수 함수만 — DB · 저장소 없음.
import json
import zipfile

from app import training_dataset as td


def _summary(names, fmt="csv", columns=None):
    return {"format": fmt, "status": "read", "rows": 5, "columns": len(names) if columns is None else columns, "column_names": names}


def test_열이_입력_칸과_타깃과_정확히_같으면_잇는다():
    assert td.decide(_summary(["a", "b", "y"]), ["a", "b"], "y") == td.Decision(td.LINKABLE)


def test_열_순서가_달라도_같은_집합이면_잇는다():
    assert td.decide(_summary(["y", "b", "a"]), ["a", "b"], "y").state == td.LINKABLE


def test_어긋나면_빠진_열은_기대_순서로_넘친_열은_파일_순서로_적는다():
    d = td.decide(_summary(["z", "a", "w"]), ["a", "b"], "y")
    assert (d.state, d.missing, d.extra) == (td.COLUMN_MISMATCH, ("b", "y"), ("z", "w"))
    assert td.details_entry(d) == {"state": "column_mismatch", "missing": ["b", "y"], "extra": ["z", "w"]}


def test_머리줄에_같은_이름이_두_번_있으면_잇지_않고_까닭은_duplicate_column이다():
    d = td.decide(_summary(["a", "a", "b", "y"]), ["a", "b"], "y")
    assert (d.state, d.reason) == (td.NOT_LINKED, "duplicate_column")


def test_잇지_못하는_까닭은_정해진_차례대로_낱말로_남는다():
    ok = _summary(["a", "y"])
    cases = [
        (None, ["a"], "y", "summary_missing"),
        (_summary(["a", "y"], fmt="tsv"), ["a"], "y", "not_csv"),
        (_summary(["a", "y"], columns=300), ["a"], "y", "columns_unread"),  # 열 이름이 상한에서 잘렸다
        ({**ok, "column_names": None}, ["a"], "y", "columns_unread"),
        (ok, None, "y", "features_unknown"),
        (ok, [], "y", "features_unknown"),
        (ok, ["a"], None, "target_unknown"),
        (ok, ["a", "y"], "y", "target_is_feature"),
    ]
    for summary, features, target, reason in cases:
        d = td.decide(summary, features, target)
        assert (d.state, d.reason) == (td.NOT_LINKED, reason)
        assert td.details_entry(d) == {"state": "not_linked", "reason": reason}


def test_잇기로_한_판정은_details_칸이_없다():
    assert td.details_entry(td.Decision(td.LINKABLE)) is None


def _bundle(tmp_path, input_json: str | None):
    path = tmp_path / "m.zip"
    with zipfile.ZipFile(path, "w") as z:
        z.writestr("model.onnx", "x")
        if input_json is not None:
            z.writestr("reference/input.json", input_json)
    return str(path)


def test_기준_입력의_열쇠_합집합이_처음_나온_순서로_입력_칸이다(tmp_path):
    rows = [{"a": 1, "b": 2}, {"b": 3, "c": 4}]
    assert td.reference_features(_bundle(tmp_path, json.dumps(rows))) == ["a", "b", "c"]


def test_줄이_사전이_아니거나_파일이_없거나_이름이_글이_아니면_None이다(tmp_path):
    assert td.reference_features(_bundle(tmp_path, json.dumps([[1, 2]]))) is None
    assert td.reference_features(_bundle(tmp_path, json.dumps([{"a": 1}, 3]))) is None
    assert td.reference_features(_bundle(tmp_path, json.dumps([{"": 1}]))) is None
    assert td.reference_features(_bundle(tmp_path, json.dumps([{"x" * 201: 1}]))) is None
    assert td.reference_features(_bundle(tmp_path, None)) is None
    assert td.reference_features(str(tmp_path / "없는.zip")) is None
    (tmp_path / "bad.zip").write_bytes(b"zip")
    assert td.reference_features(str(tmp_path / "bad.zip")) is None


def test_타깃은_annotation_열_이름이_먼저고_없으면_TargetVariable_이다():
    labeled = {"_registry": {"annotation": {"target": {"column_name": " y "}}}}
    assert td.target_of(labeled, {"TargetVariable": "t"}) == "y"
    assert td.target_of({"_registry": {"annotation": {"target": {}}}}, {"Deep": [{"targetVariable": "t"}]}) == "t"
    assert td.target_of(None, {"TargetVariable": 3}) == "3"


def test_타깃이_어디에도_없거나_글이_아니면_None이다():
    assert td.target_of({"_registry": {}}, {"TargetVariable": ""}) is None
    assert td.target_of(None, {"TargetVariable": {"x": 1}}) is None
    assert td.target_of(None, None) is None


def test_행으로_내보내는_꼴은_번호_낱말_열_이름만_다시_만들고_모르는_꼴은_None이다():
    from app.db_read import _training_dataset as shown

    linked = {"state": "linked", "legacy_dataset_id": 1, "dataset_build_id": 2, "ai_ready_dataset_id": 3, "storage_object_id": 4}
    assert shown({"training_dataset": linked}) == {"state": "linked", "ai_ready_dataset_id": 3}
    assert shown({"training_dataset": {"state": "column_mismatch", "missing": ["a", 5], "extra": "x", "secret": 1}}) == {
        "state": "column_mismatch", "missing": ["a"], "extra": []}
    assert shown({"training_dataset": {"state": "not_linked", "reason": "not_csv", "x": 1}}) == {"state": "not_linked", "reason": "not_csv"}
    assert shown({"training_dataset": {"state": "link_failed", "x": 1}}) == {"state": "link_failed"}
    for odd in ({"training_dataset": {"state": "linked"}}, {"training_dataset": {"state": "?"}}, {"training_dataset": 3}, {}, None):
        assert shown(odd) is None


def test_모델_상세에는_이어지지_않은_까닭의_낱말만_싣고_열_이름과_번호는_싣지_않는다():
    from app.catalog_view import registry_training_dataset as shown

    of = lambda entry: shown({"_registry": {"training_dataset": entry}})
    assert of({"state": "link_failed"}) == {"state": "link_failed"}
    assert of({"state": "column_mismatch", "missing": ["a"], "extra": ["z"]}) == {"state": "column_mismatch"}
    assert of({"state": "not_linked", "reason": "not_csv", "x": 1}) == {"state": "not_linked", "reason": "not_csv"}
    for odd in ({"state": "linked", "ai_ready_dataset_id": 3}, {"state": "?"}, {"state": "not_linked"}, 3, None):
        assert of(odd) is None
    assert shown(None) is None and shown({}) is None
