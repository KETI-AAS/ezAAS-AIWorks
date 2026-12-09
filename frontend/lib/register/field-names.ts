// 등록 2 단계의 칸 이름과 출처 낱말(카드 0226 · 사람 결정 12-07). 아무것도 import 하지 않는 잎 파일 — 어디서든 가져다 쓴다.
// 칸 이름은 「한국어 기술 용어 (English)」. 설명 문장 안에서는 괄호 없이 한국어만 쓴다.

export const FIELD_NAME = {
  modality: "모달리티 (Modality)",
  target: "타깃 열 (Target)",
  outputNames: "출력 이름 (Output)",
  problem: "문제 유형 (Problem type)",
  classValues: "라벨 (Label)",
  framework: "프레임워크 (Framework)",
  python: "파이썬 버전 (Python)",
  baseModel: "바탕 모델 (Base model)",
  task: "태스크 (Task)",
  assetType: "모델 자산 유형 (Asset type)",
  modelFile: "모델 파일 (Model)",
  refInput: "기준 입력 (Input)",
  refAnswer: "기준 답 (Expected output)",
  title: "제목 (Title)",
  datasetName: "데이터셋 이름 (Dataset name)",
  visibility: "공개 범위 (Visibility)",
  summary: "개요 (Summary)",
  keywords: "키워드 (Keywords)",
  datasetFile: "데이터셋 파일 (Dataset)",
  datasetCategory: "데이터 카테고리 (Category)",
  datasetDetailType: "세부 유형 (Subtype)",
} as const

/** 태스크 고르기 목록의 이름 — 저장 값은 영어 코드 그대로다. 배지 · 표는 괄호 없는 낱말(code-words taskWord)을 쓴다. */
export const TASK_OPTION_NAME: Record<string, string> = {
  Classification: "분류 (Classification)",
  "Object Detection": "객체 탐지 (Object Detection)",
  Segmentation: "세그멘테이션 (Segmentation)",
  "Anomaly Detection": "이상 탐지 (Anomaly Detection)",
  Regression: "회귀 (Regression)",
  Forecasting: "예측 (Forecasting)",
  OCR: "문자 인식 (OCR)",
  기타: "기타 (Other)",
}

/** 값이 어디서 왔나 — 모든 칸이 이 낱말만 쓴다. */
export const SOURCE_WORDS = {
  aas: "AAS 에서",
  datasetFile: "데이터셋 파일에서",
  /** 데이터셋 이름: 고른 데이터셋 파일의 이름에서(0256) */
  datasetFileName: "데이터셋 파일 이름에서",
  modelFile: "모델 파일에서",
  typed: "직접 입력",
  /** Hub 의 기록(고른 항목 · 올린 사람) — AAS 안의 값이 아니다(0231) */
  hub: "Hub 에서",
  /** 라벨: 기준 답 파일의 타깃 열에서(0231) */
  answerFile: "기준 답 파일에서",
  /** 데이터 카테고리: AAS 의 파일 형식 칸에서 정해진다 */
  aasFileType: "AAS 파일 형식에서",
  /** 데이터 카테고리: 올린 데이터셋 파일의 확장자에서(AAS 칸보다 먼저 · 0256) */
  datasetFileFormat: "데이터셋 파일 형식에서",
  /** 어긋남 고침 후보(0243): 준비 검사에서 모델이 실제로 낸 답의 키 */
  modelAnswer: "모델이 낸 답에서",
  /** 등록 때 남긴 값 — 등록 화면에서 정했거나 첨부 주석 파일이 말한 것(둘은 엔진 판정으로 가를 수 없다) */
  registerRecord: "등록 때 정한 값에서",
  /** 엔진이 맞댄 신고 이름 — AAS 에 이름이 있으면 AAS, 없으면 등록 값(판정이 어느 쪽인지 알려 주지 않는다) */
  declared: "AAS 또는 등록 값에서",
  /** 어긋남 자리에서 사람이 고쳐 저장한 값 */
  fixed: "직접 고친 값에서",
  /** 등록소에 남은 데이터셋의 타깃 · 라벨 */
  datasetRecord: "데이터셋 정보에서",
} as const
