"""모델 입력 요구조건 스키마 (특허 3절)."""
from __future__ import annotations

from enum import Enum
from typing import Optional

from pydantic import BaseModel, Field

from .common import Fact, utcnow
from datetime import datetime


class Attr(str, Enum):
    """요구조건/컬럼 비교에 쓰이는 표준 속성 키."""

    CONCEPT = "concept"                          # 의미(개념) — 의미사전 concept_id
    QUANTITY = "quantity"                        # 물리량 (velocity, acceleration, temperature ...)
    UNIT = "unit"                                # 단위 (정규화 심볼)
    DATA_TYPE = "data_type"                      # 자료형 (float, integer, boolean, string, datetime)
    MEASUREMENT_TARGET = "measurement_target"    # 측정 대상 (motor_bearing ...)
    MEASUREMENT_LOCATION = "measurement_location"  # 측정 위치 (drive_end ...)
    VALUE_REPRESENTATION = "value_representation"  # 값의 표현 방식 (rms, peak, mean ...)
    TIME_CONDITION = "time_condition"            # 시간 조건 (샘플링 주기 등)
    # 아래 두 항목은 요구조건 속성이 아니라 후보 판단용 검사 항목 (COMPARABLE_ATTRS 에 넣지 않음)
    VALUE_RANGE = "value_range"                  # 값 범위 — AAS 값 조건 또는 학습 데이터 참조 프로파일과 비교
    DATA_AVAILABILITY = "data_availability"      # 값 존재 여부 (결측 비율)


COMPARABLE_ATTRS: list[Attr] = [
    Attr.CONCEPT,
    Attr.QUANTITY,
    Attr.UNIT,
    Attr.DATA_TYPE,
    Attr.MEASUREMENT_TARGET,
    Attr.MEASUREMENT_LOCATION,
    Attr.VALUE_REPRESENTATION,
    Attr.TIME_CONDITION,
]


class RequirementAttribute(Fact):
    """요구조건 속성 = Fact + 필수 여부."""

    required: bool = False
    required_reason: Optional[str] = None


class ValueCondition(BaseModel):
    """입력값 조건 (AAS 에 명시된 경우만)."""

    min: Optional[float] = None
    max: Optional[float] = None
    allowed_values: Optional[list[str]] = None
    nullable: Optional[bool] = None


class ReferenceProfile(BaseModel):
    """모델 학습 데이터셋에서 계산한 입력항목 값 분포 (값 범위 판단의 기준)."""

    source: str                       # 참조 데이터셋 파일명/ID
    column: str                       # 참조 데이터셋 컬럼명
    unit: Optional[str] = None        # 참조값의 단위 (요구 단위로 가정)
    count: int
    min: float
    max: float
    mean: float
    std: float
    p05: float
    p95: float


class ModelInputRequirement(BaseModel):
    input_id: str                     # 요구조건 내 고유 ID (예: in_01)
    order_index: int                  # 모델 입력 순서
    id_short: str                     # AAS 요소 idShort
    name: str                         # 모델이 요구하는 입력항목명(출력 컬럼명)
    display_name: Optional[str] = None
    definition: Optional[str] = None
    semantic_id: Optional[str] = None
    concept_description_id: Optional[str] = None
    is_required_input: bool = True
    role: str = "input"               # input | target(학습 정답, AAS Outputs)
    attributes: dict[Attr, RequirementAttribute] = Field(default_factory=dict)
    value_condition: Optional[ValueCondition] = None
    reference_profile: Optional[ReferenceProfile] = None
    synonyms: list[str] = Field(default_factory=list)
    aas_path: Optional[str] = None    # 참조한 AAS 요소 경로
    semantic_text: Optional[str] = None  # 임베딩용 의미 표현 (의미정보 보완 후 채워짐)

    def attr(self, key: Attr) -> RequirementAttribute:
        return self.attributes.get(key) or RequirementAttribute()

    @property
    def missing_attributes(self) -> list[Attr]:
        return [k for k in COMPARABLE_ATTRS if not self.attr(k).known]


class RequirementSet(BaseModel):
    """한 AI 모델(버전)의 전체 입력 요구조건."""

    requirement_set_id: str
    model_name: Optional[str] = None
    model_version: Optional[str] = None
    aas_identifier: Optional[str] = None
    submodel_id: Optional[str] = None
    submodel_semantic_id: Optional[str] = None
    inputs: list[ModelInputRequirement]
    warnings: list[str] = Field(default_factory=list)
    reference_dataset: Optional[str] = None  # 참조 프로파일을 계산한 학습 데이터셋
    content_hash: Optional[str] = None
    input_notice: Optional[str] = None  # 화면이 앞에서 알릴 까닭. 해시·재사용 판정에는 넣지 않는다
    created_at: datetime = Field(default_factory=utcnow)
