"""실행 코드 본(`entry.py`) 시험. 학습 이미지 `aas/train-base:py3.12` 안에서 돌린다(도구 넷이 다 있다).

    docker run --rm -v <frontend/assets/bundle>:/bundle:ro --entrypoint sh aas/train-base:py3.12 -c \
      "pip install -q --target /tmp/pt pytest && PYTHONPATH=/tmp/pt python -m pytest -q -p no:cacheprovider /bundle/test_entry.py"

모델은 그 자리에서 씨앗을 고정해 만든다(회사 데이터 없음). 맞대는 값은 라이브러리에 직접 물은 답이다.
못 보는 것: 서빙 이미지(bento)에서의 적재 · 엔진의 기준 맞대기 — 실측(카드 0226)이 본다.
"""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import pytest

import importlib.util

_spec = importlib.util.spec_from_file_location("bundle_entry", Path(__file__).with_name("entry.py"))
entry = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(entry)

COLUMNS = ["a", "b", "c"]
TOOLS = ["catboost", "xgboost", "lightgbm", "random_forest"]
FILES = {"catboost": "model.cbm", "xgboost": "model.ubj", "lightgbm": "model.txt", "random_forest": "model.joblib"}
HAS_OWN_LABELS = {"catboost", "random_forest"}


def data(kinds: int):
    rng = np.random.default_rng(7)
    x = rng.normal(size=(120, 3))
    score = x[:, 0] + 2.0 * x[:, 1] - x[:, 2]
    if kinds == 0:
        return x, score
    cuts = np.quantile(score, np.linspace(0, 1, kinds + 1)[1:-1])
    return x, np.searchsorted(cuts, score)


def train(tool: str, path: Path, kinds: int, names: list[str] | None):
    """씨앗을 고정해 작은 모델을 만들어 저장한다. 돌려주는 함수는 라이브러리에 직접 물은 라벨 · 값."""
    x, y = data(kinds)
    labels = y if names is None or tool not in HAS_OWN_LABELS else np.asarray(names)[y]
    if tool == "catboost":
        from catboost import CatBoostClassifier, CatBoostRegressor

        cls = CatBoostClassifier if kinds else CatBoostRegressor
        model = cls(iterations=20, depth=3, random_seed=7, verbose=False, allow_writing_files=False)
        model.fit(x, labels)
        model.save_model(str(path))
        return lambda m: np.ravel(model.predict(m))
    if tool == "xgboost":
        import xgboost

        params = {"max_depth": 3, "seed": 7, "objective": "reg:squarederror"}
        if kinds == 2:
            params["objective"] = "binary:logistic"
        elif kinds > 2:
            params.update(objective="multi:softprob", num_class=kinds)
        booster = xgboost.train(params, xgboost.DMatrix(x, label=y), num_boost_round=20)
        booster.save_model(str(path))
        return lambda m: _codes(booster.predict(xgboost.DMatrix(m)), kinds, names)
    if tool == "lightgbm":
        import lightgbm

        params = {"objective": "regression", "seed": 7, "verbosity": -1, "min_data_in_leaf": 5}
        if kinds == 2:
            params["objective"] = "binary"
        elif kinds > 2:
            params.update(objective="multiclass", num_class=kinds)
        booster = lightgbm.train(params, lightgbm.Dataset(x, label=y), num_boost_round=20)
        booster.save_model(str(path))
        return lambda m: _codes(booster.predict(m), kinds, names)
    import joblib
    from sklearn.ensemble import RandomForestClassifier, RandomForestRegressor

    cls = RandomForestClassifier if kinds else RandomForestRegressor
    forest = cls(n_estimators=10, random_state=7).fit(x, labels)
    joblib.dump(forest, path)
    return forest.predict


def _codes(raw, kinds: int, names):
    """부스터의 원 출력 → 값(회귀) 또는 사람이 적은 라벨 순서의 라벨."""
    if kinds == 0:
        return raw
    codes = (raw >= 0.5).astype(int) if kinds == 2 else np.argmax(raw, axis=1)
    return codes if names is None else np.asarray(names)[codes]


def bundle(tmp_path: Path, tool: str, kinds: int, classes, outputs, names=None):
    (tmp_path / "model").mkdir()
    direct = train(tool, tmp_path / "model" / FILES[tool], kinds, names)
    meta = {
        "algorithm": tool,
        "model_file": FILES[tool],
        "columns": COLUMNS,
        "classes": classes,
        "target": "y",
        "outputs": outputs,
    }
    (tmp_path / "meta.json").write_text(json.dumps(meta), encoding="utf-8")
    return entry.load(str(tmp_path)), direct


def rows():
    x, _ = data(0)
    matrix = x[:8]
    return matrix, [dict(zip(COLUMNS, map(float, line))) for line in matrix]


@pytest.mark.parametrize("tool", TOOLS)
def test_회귀_답은_라이브러리에_직접_물은_값과_같다(tmp_path, tool):
    predictor, direct = bundle(tmp_path, tool, 0, None, ["y"])
    matrix, lines = rows()
    answers = predictor.predict(lines)
    assert [sorted(a) for a in answers] == [["y"]] * 8
    assert [a["y"] for a in answers] == pytest.approx(list(map(float, direct(matrix))), rel=1e-6)


@pytest.mark.parametrize("kinds", [2, 3])
@pytest.mark.parametrize("tool", TOOLS)
def test_분류_라벨은_모델_것이_먼저이고_없으면_적은_순서다(tmp_path, tool, kinds):
    names = ["가", "나", "다"][:kinds]
    # 모델이 라벨을 가진 도구에는 적은 순서를 일부러 거꾸로 준다 — 모델 것이 이겨야 한다
    written = list(reversed(names)) if tool in HAS_OWN_LABELS else names
    predictor, direct = bundle(tmp_path, tool, kinds, written, ["y"], names)
    matrix, lines = rows()
    answers = predictor.predict(lines)
    assert [a["y"] for a in answers] == [str(v) for v in direct(matrix)]
    assert [sorted(a) for a in answers] == [["y"]] * 8, "기준 답에 없는 확률 열은 내지 않는다"


def test_열_이름을_가진_xgboost_모델도_답한다(tmp_path):
    """pandas 로 학습한 모델은 열 이름을 가진다 — 이름 없이 넣으면 xgboost 가 거부한다."""
    import xgboost

    x = np.array([[float(i), float(i % 7)] for i in range(40)])
    booster = xgboost.train({"seed": 226, "nthread": 1}, xgboost.DMatrix(x, label=x[:, 0] * 2, feature_names=["a", "b"]), num_boost_round=10)
    (tmp_path / "model").mkdir()
    booster.save_model(str(tmp_path / "model" / "model.ubj"))
    meta = {"algorithm": "xgboost", "model_file": "model.ubj", "columns": ["a", "b"], "classes": None, "target": "y", "problem_type": "regression", "outputs": ["y"]}
    (tmp_path / "meta.json").write_text(json.dumps(meta), encoding="utf-8")

    got = entry.load(str(tmp_path)).predict([{"a": 3.0, "b": 3.0}])

    want = booster.predict(xgboost.DMatrix(x[3:4], feature_names=["a", "b"]))[0]
    assert got == [{"y": pytest.approx(float(want))}]


def test_기준_답에_확률_열이_있으면_같이_낸다(tmp_path):
    predictor, _ = bundle(tmp_path, "xgboost", 2, [0, 1], ["y", "probability"])
    answer = predictor.predict(rows()[1])[0]
    assert sorted(answer) == ["probability", "y"]
    assert answer["y"] == int(answer["probability"] >= 0.5)


def test_글_칸은_받지_않는다(tmp_path):
    predictor, _ = bundle(tmp_path, "catboost", 0, None, ["y"])
    with pytest.raises(ValueError):
        predictor.predict([{"a": "글", "b": 1.0, "c": 2.0}])
