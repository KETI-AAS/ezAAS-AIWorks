"""③ 특화 전처리 — 표준 데이터를 모델에 맞게 다듬어 AI-Ready 데이터셋을 만든다.

지금은 처리 없이 표준 데이터를 그대로 넘긴다. 모델별 처리(파생 변수, 스케일링, 구간 나누기 등)는
apply() 안에 추가한다. 반환하는 log 는 AI-Ready 데이터셋의 lineage.specialized 와 DB 전처리 결과에 남는다.
"""
from __future__ import annotations

from typing import Any

import pandas as pd


def apply(df: pd.DataFrame, spec: Any, requirements: Any) -> tuple[pd.DataFrame, dict[str, Any]]:
    """표준 데이터 → AI-Ready 데이터. (df, 적용 기록)"""
    return df.copy(), {"steps": [], "note": "특화 전처리 없음 — 표준 데이터를 그대로 사용"}
