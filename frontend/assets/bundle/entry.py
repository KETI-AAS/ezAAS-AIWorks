# 출처: develop 535096b frontend/assets/bundle/entry.py
"""화면이 세 칸(모델 파일 · 기준 입력 · 기준 답)으로 만든 묶음의 `entry.py`(Registry 카드 0226).

떠 온 곳: 엔진 AAS-DeployEngine 커밋 0d8710e 의 `deploy/images/train-base/aas_train/bundle_entry.py`.
학습 묶음은 학습이 배운 모델을 담지만 여기는 남이 만든 모델을 담아, 아래 네 곳이 다르다.

1. 답의 열쇠는 `meta.outputs`(기준 답의 열 이름)에 있는 것만 낸다 — 확률 열을 늘 더하지 않는다.
2. 분류 라벨 순서는 모델이 가진 `classes_` 가 먼저다. 없으면(xgboost · lightgbm Booster)
   `meta.classes`(사람이 적은 분류 값 순서)를 쓴다.
3. 입력 칸은 숫자만 받는다(`meta.columns` = 기준 입력의 열 순서) — `cell` 은 떠 온 그대로다.
4. xgboost 모델이 학습 때의 열 이름을 가지고 있으면(pandas 로 학습) 그 이름을 자리 순서대로 붙여 넣는다.
   붙이지 않으면 xgboost 가 거부한다. 자리 순서로 넣는 것은 다른 세 도구와 같다.

묶음 꼴: `model/<모델 파일>` · `meta.json`(`algorithm` · `model_file` · `columns` · `classes` ·
`target` · `problem_type` · `outputs`).

- 부호를 고르는 규칙: 이진 xgboost · lightgbm 은 양성 확률 `>= 0.5`, 그 밖의 분류는 확률이 가장 큰
  첫 자리(같으면 앞).
- 라이브러리는 서빙 이미지마다 하나뿐이라 함수 안에서 import 한다.
- `algorithm: onnx`(0343): ONNX 로 내보낸 모델을 onnxruntime 으로 연다(`open_onnx`). 입력 꼴은 그래프에서
  읽고, 답은 tensor 인 첫 출력이다. 분류기가 라벨을 내면 라벨 그대로 답한다(확률 열쇠는 내지 않는다).
- 오류 글에 입력 값 · 경로를 넣지 않는다. 입력 탓은 `ValueError`(서빙이 400 으로 낸다).
"""

from __future__ import annotations

import json
import math
import re
from collections.abc import Callable
from pathlib import Path
from typing import Any

MODEL_DIR = "model"
META_FILE = "meta.json"
PROBABILITY = "probability"
# 라벨 글이 열쇠 · 명판 · annotation 에 그대로 못 들어가는 글자. 명판 Result 는 「이름: 설명」을
# `:` `：` 에서 가르고 이름을 `;` 로 나눈다(엔진 `prep/nameplate.py` `_result_names`). annotation 의
# `categories` 는 `|` 로 항목을, `=` 로 값 · 이름을 가른다(annotation 파일 스펙)
_UNSAFE_LABEL = re.compile(r"[:：;|=\x00-\x1f]")
# 이진 양성 확률 하나를 내는 부스터. 나머지는 클래스마다 확률을 낸다
_SCALAR_BINARY = frozenset({"xgboost", "lightgbm"})
# ONNX 입력 원소 꼴 → numpy 꼴. 이 밖의 꼴(글 · 이미지 따위)은 표 입력으로 넣지 않는다
_ONNX_DTYPES = {"tensor(float)": "float32", "tensor(double)": "float64", "tensor(int64)": "int64"}


def cell(value: Any) -> float:
    """입력 칸 하나 → 학습이 배운 float64 값. 빈 값(None)은 결측(NaN)이다."""
    if value is None:
        return math.nan
    if isinstance(value, (int, float)):  # bool 은 int 다 — 학습도 1.0 · 0.0 으로 배운다
        try:
            return float(value)
        except OverflowError:
            raise ValueError("숫자가 너무 크다") from None
    raise ValueError("칸 값이 숫자가 아니다")


def code_of(score: Any, algorithm: str) -> int:
    """분류 점수 한 줄 → 클래스 부호. 학습기의 규칙과 같다."""
    if not isinstance(score, (list, tuple)):
        if algorithm not in _SCALAR_BINARY:
            raise ValueError("분류 점수의 꼴이 알고리즘과 다르다")
        return 1 if float(score) >= 0.5 else 0
    best = 0
    for index in range(1, len(score)):
        if float(score[index]) > float(score[best]):
            best = index
    return best


def label_text(value: Any) -> str:
    """라벨 값 → 글. 정수인 실수(`1.0`)는 `1`.

    엔진 `prep/output_match.py` 의 `_label_text` 와 같다(단위 시험이 맞댄다).
    """
    if isinstance(value, float) and value.is_integer():
        return str(int(value))
    return str(value)


def probability_names(classes: list[Any]) -> list[str]:
    """확률 열쇠를 만드는 규칙 한 곳. 학습 컨테이너가 `meta.json` 에 적고 엔진은 그 값을 베낀다.

    이진은 하나(`probability`, 뒤 클래스). 다중은 클래스마다 `probability_<라벨 글>` — 라벨 글
    하나라도 비었거나 · 앞뒤 공백이 있거나 · 위 글자를 품거나 · 글이 겹치면 모든 클래스를 자리
    번호로 쓴다(`probability_<0 부터>`). 공백 · 한글 · 점은 가운데에 있어도 된다.
    """
    if len(classes) == 2:
        return [PROBABILITY]
    texts = [label_text(value) for value in classes]
    safe = len(set(texts)) == len(texts) and all(
        text and text == text.strip() and not _UNSAFE_LABEL.search(text) for text in texts
    )
    if safe:
        return [f"{PROBABILITY}_{text}" for text in texts]
    return [f"{PROBABILITY}_{index}" for index in range(len(texts))]


def probabilities(score: Any, count: int) -> list[float]:
    """분류 점수 한 줄 → 클래스마다 확률. 이진 부스터의 양성 확률 하나는 [1 - p, p] 로 편다."""
    if not isinstance(score, (list, tuple)):
        p = float(score)
        return [1.0 - p, p]
    if len(score) != count:
        raise ValueError("점수 수가 클래스 수와 다르다")
    return [float(v) for v in score]


def _plain(value: Any) -> Any:
    if hasattr(value, "item"):
        value = value.item()
    return value


class Predictor:
    """줄 → 칸 순서대로 → 점수 → 답. 라이브러리를 모른다 — 점수 함수만 받는다."""

    def __init__(
        self,
        model: Any,
        score: Callable[[list[list[float]]], list[Any]],
        meta: dict[str, Any],
    ) -> None:
        # 시험 컨테이너가 적재된 모델의 클래스 이름을 잰다(`aas_bento/probe.py`) — 속성으로 둔다
        self.model = model
        self._score = score
        self._algorithm = str(meta["algorithm"])
        self._columns = [str(name) for name in meta["columns"]]
        classes = meta.get("classes")
        self._classes = list(classes) if classes else None
        own = getattr(model, "classes_", None)  # 라벨 순서는 모델 값이 먼저
        if self._classes is not None and own is not None and len(own) > 0:
            self._classes = [_plain(value) for value in own]
        outputs = meta.get("outputs")
        self._outputs = [str(name) for name in outputs] if outputs else None
        self._target = str(meta["target"])
        if self._classes is not None and self._target in probability_names(self._classes):
            raise ValueError("정답 열 이름이 확률 열쇠와 겹친다")

    def predict(self, rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
        matrix: list[list[float]] = []
        for row in rows:
            if not isinstance(row, dict):
                raise ValueError("입력 줄이 사전이 아니다")
            if any(name not in row for name in self._columns):
                raise ValueError("없는 칸이 있다")
            matrix.append([cell(row[name]) for name in self._columns])
        scores = self._score(matrix)
        if len(scores) != len(rows):
            raise ValueError("점수 수가 줄 수와 다르다")
        return [self._wanted(self._answer(score)) for score in scores]

    def _wanted(self, answer: dict[str, Any]) -> dict[str, Any]:
        """기준 답에 있는 열쇠만 남긴다(`meta.outputs`)."""
        if self._outputs is None:
            return answer
        return {name: value for name, value in answer.items() if name in self._outputs}

    def _answer(self, score: Any) -> dict[str, Any]:
        classes = self._classes
        if classes is None:
            if isinstance(score, (list, tuple)):
                raise ValueError("답이 값 하나가 아니다")
            return {self._target: float(_plain(score))}
        if self._algorithm == "onnx" and not isinstance(score, (list, tuple)):
            return {self._target: _plain(score)}  # ONNX 분류기의 라벨 출력은 라벨 그대로다
        answer: dict[str, Any] = {self._target: _plain(classes[code_of(score, self._algorithm)])}
        shares = probabilities(score, len(classes))
        if len(classes) == 2:
            answer[PROBABILITY] = shares[1]
        else:
            for index, name in enumerate(probability_names(classes)):
                answer[name] = shares[index]
        return answer


def _rows(values: Any) -> list[Any]:
    return values.tolist() if hasattr(values, "tolist") else list(values)


def _rank(item: Any) -> int | None:
    shape = item.shape
    return len(shape) if isinstance(shape, (list, tuple)) else None


def open_onnx(path: Path, columns: list[str]) -> tuple[Any, Callable[..., Any]]:
    """ONNX 모델 → (세션, 줄 → 점수). 화면(lib/register/onnx-read.ts `onnxInputs`)과 같은 규칙.

    - 입력 하나(2차원 [N, k] 또는 모양 모름): 칸을 `columns` 순서대로 쌓아 [N, k] 하나로 넣는다.
    - 입력 여럿(또는 1차원 입력 하나): 칸 하나씩 — 입력 이름이 모두 칸 이름이면 이름으로, 아니면 자리 순서로.
    - 원소 꼴은 그래프의 것(float · double · int64)으로 바꿔 넣는다.
    - 답은 tensor 인 첫 출력. 한 줄에 값 하나면 그 값, 여럿이면 목록(분류 확률).
    칸 수가 맞지 않는 것은 적재가 아니라 예측에서 `ValueError` 로 낸다(서빙이 400 으로 알린다).
    """
    import numpy as np
    import onnxruntime

    session = onnxruntime.InferenceSession(str(path), providers=["CPUExecutionProvider"])
    inputs = session.get_inputs()
    if not inputs or any(item.type not in _ONNX_DTYPES for item in inputs):
        raise ValueError("ONNX 입력이 숫자 표가 아니다")
    outputs = [item.name for item in session.get_outputs() if str(item.type).startswith("tensor(")]
    if not outputs:
        raise ValueError("ONNX 출력에 tensor 가 없다")
    stacked = len(inputs) == 1 and _rank(inputs[0]) != 1
    names = [item.name for item in inputs]
    if stacked:
        picks = None
    elif all(name in columns for name in names):
        picks = [columns.index(name) for name in names]
    elif len(names) == len(columns):
        picks = list(range(len(columns)))
    else:
        picks = None

    def typed(values: Any, kind: str) -> Any:
        dtype = _ONNX_DTYPES[kind]
        if dtype == "int64" and not bool(np.all(np.isfinite(values) & (values == np.round(values)))):
            raise ValueError("정수 입력에 정수가 아닌 값이 있다")
        return values.astype(dtype)

    def onnx_score(matrix: list[list[float]]) -> list[Any]:
        table = np.asarray(matrix, dtype="float64").reshape(len(matrix), -1)
        if stacked:
            want = inputs[0].shape[1] if _rank(inputs[0]) == 2 else None
            if isinstance(want, int) and want != table.shape[1]:
                raise ValueError("ONNX 입력 칸 수가 기준 입력 칸 수와 다르다")
            feed = {inputs[0].name: typed(table, inputs[0].type)}
        else:
            if picks is None:
                raise ValueError("ONNX 입력 수가 기준 입력 칸 수와 다르다")
            feed = {}
            for item, index in zip(inputs, picks):
                values = table[:, index]
                feed[item.name] = typed(values.reshape(-1, 1) if _rank(item) == 2 else values, item.type)
        try:
            result = np.asarray(session.run([outputs[0]], feed)[0])
        except Exception:  # onnxruntime 은 입력 탓도 자기 오류 종류로 낸다
            raise ValueError("onnxruntime 이 입력을 읽지 못했다") from None
        if result.ndim == 0 or result.shape[0] != len(matrix):
            raise ValueError("ONNX 출력 줄 수가 입력 줄 수와 다르다")
        return [line[0] if len(line) == 1 else line for line in result.reshape(len(matrix), -1).tolist()]

    return session, onnx_score


def open_model(algorithm: str, path: Path, classifier: bool, columns: list[str] | None = None) -> tuple[Any, Callable[..., Any]]:
    """(적재한 모델, 배열 → 줄마다 점수 목록). 학습과 같이 칸 이름 없는 float64 배열을 준다."""
    if algorithm == "onnx":
        return open_onnx(path, list(columns or []))
    import numpy as np

    def array(matrix: list[list[float]]) -> Any:
        return np.asarray(matrix, dtype="float64")

    if algorithm == "catboost":
        from catboost import CatBoostClassifier, CatBoostError, CatBoostRegressor

        model = CatBoostClassifier() if classifier else CatBoostRegressor()
        model.load_model(str(path))

        def catboost_score(matrix: list[list[float]]) -> list[Any]:
            try:
                if classifier:
                    return _rows(model.predict_proba(array(matrix)))
                return _rows(model.predict(array(matrix)))
            except CatBoostError:
                raise ValueError("catboost 가 입력을 읽지 못했다") from None

        return model, catboost_score
    if algorithm == "xgboost":
        import xgboost

        booster = xgboost.Booster()
        booster.load_model(bytearray(path.read_bytes()))
        names = booster.feature_names
        return booster, lambda matrix: _rows(booster.predict(xgboost.DMatrix(array(matrix), feature_names=names)))
    if algorithm == "lightgbm":
        import lightgbm

        gbm = lightgbm.Booster(model_file=str(path))
        return gbm, lambda matrix: _rows(gbm.predict(array(matrix)))
    if algorithm == "random_forest":
        import joblib

        forest = joblib.load(path)
        call = forest.predict_proba if classifier else forest.predict
        return forest, lambda matrix: _rows(call(array(matrix)))
    raise ValueError("모르는 알고리즘이다")


def build(meta: dict[str, Any], model_path: Path) -> Predictor:
    classifier = bool(meta.get("classes"))
    columns = [str(name) for name in meta["columns"]]
    model, score = open_model(str(meta["algorithm"]), model_path, classifier, columns=columns)
    return Predictor(model, score, meta)


def load(model_dir: str) -> Predictor:
    folder = Path(model_dir)
    meta = json.loads((folder / META_FILE).read_text(encoding="utf-8"))
    name = Path(str(meta["model_file"])).name  # 폴더를 벗어나는 이름을 받지 않는다
    return build(meta, folder / MODEL_DIR / name)
