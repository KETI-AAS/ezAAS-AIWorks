// 등록 2단계의 칸 이름(「한국어 기술 용어 (English)」)과 「왜 주나」 한 줄. 아무것도 import 하지 않는 잎 파일.
// 이름은 09ba2fc lib/register/field-names.ts 에서 2단계가 쓰는 줄, 「왜」 는 같은 판 question-text.ts 의 도움말을 ver2 말끝으로 줄인 것이다.

export const FIELD_NAME = {
  zipFile: "묶음 파일 (Bundle)",
  modelFile: "모델 파일 (Model)",
  refInput: "기준 입력 (Reference input)",
  refAnswer: "기준 답 (Expected output)",
  modality: "모달리티 (Modality)",
  target: "타깃 열 (Target)",
  outputNames: "출력 이름 (Output)",
  problem: "문제 유형 (Problem type)",
  classValues: "라벨 (Label)",
  python: "파이썬 버전 (Python)",
  baseModel: "바탕 모델 (Base model)",
  title: "제목 (Title)",
  task: "태스크 (Task)",
  summary: "개요 (Summary)",
  keywords: "키워드 (Keywords)",
  datasetName: "데이터셋 이름 (Dataset name)",
  datasetFile: "데이터셋 파일 (Dataset)",
  category: "데이터 카테고리 (Category)",
  detailType: "세부 유형 (Subtype)",
  visibility: "AI 페어 공개 범위 (Visibility)",
  datasetRead: "읽은 결과 (Read result)",
  modelMatch: "AAS 와 대조 (Cross-check with AAS)",
  servingPackage: "서빙 묶음 (Serving package)",
  directUpload: "직접 올리기 (Manual upload) — 고급",
  /** ② 모델 파일의 언어 알림이 다는 ⓘ(0343) — 칸이 아니라 알림 안의 말이다 */
  onnxExport: "ONNX 로 내보내기 (Export to ONNX)",
} as const

export const WHY = {
  zipFile: "실행 코드 · 모델 · 기준 입력이 든 zip이에요. 등록할 때 한 번 띄워 봐요.",
  modelFile: "묶음(zip)이든 모델 파일이든 하나만 올려 주세요. 화면이 읽어서 채울 수 있는 것은 채워요. 추론 요청이 오면 AI 엔진이 이 파일로 답해요.",
  refInput: "등록할 때 모델을 한 번 띄워 이 입력을 넣어 봐요. 올리지 않으면 ① 데이터셋의 앞 줄로 채워요.",
  refAnswer: "선택이에요. 주면 모델이 낸 답과 맞대 봐요.",
  datasetFile: "필수예요. 먼저 올려 주세요 — 이 데이터를 읽어 모델의 입력 · 출력을 정해요. AAS · 모델 파일 · 데이터셋 파일 셋이 한 짝(AI 페어)으로 등록돼요. 공개하면 모델과 함께 내려받을 수 있어요.",
  datasetFileNeeded: "필수예요. 먼저 올려 주세요 — 이 데이터를 읽어 입력 · 출력을 정해요. 기준 입력도 이 파일 첫 줄에서 만들어요. 공개하면 모델과 함께 내려받을 수 있어요.",
  inference: "AI 엔진이 추론 요청을 받고 답하는 형식이에요. 아래 값은 AAS 에서 읽어 채웠어요.",
  python: "선택이에요. 모델을 돌릴 실행 환경을 정하는 데 써요.",
  baseModel: "선택이에요. 이 모델이 어느 모델에서 나왔는지 상세에 남겨요.",
  visibility: "모델과 데이터셋에 함께 적용돼요. 둘을 따로 공개할 수는 없어요.",
} as const

/** 「없음 — 처음부터」 를 고른 값. 등록 서비스가 받는 글자 그대로다. */
export const NO_BASE_MODEL = "__none__"
