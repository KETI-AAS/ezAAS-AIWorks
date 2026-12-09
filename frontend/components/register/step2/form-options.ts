// 등록 2 단계 칸의 형 · 고르기 목록. React 없음(카드 0224). register-workflow 에 있던 것을 그대로 옮겼다.
import { taskWord } from "@/lib/register/code-words"
import { TASK_OPTION_NAME } from "@/lib/register/field-names"
import { taskTypes } from "@/lib/registry-data"

export type DatasetForm = {
  title: string
  author: string
  version: string
  summary: string
  detailType: string
  keywords: string
}

export type ModelForm = {
  title: string
  author: string
  version: string
  summary: string
  framework: string
  task: string
  license: string
  keywords: string
  assetType: ModelAssetType
  artifactReference: string
  dependencyReference: string
  /** 바탕 모델 답(0259 · lib/register/base-model): 이름 · 「없음」 값 · 빈 글(안 적음) */
  baseModel?: string
}

export type ModelAssetType =
  | "weights"
  | "checkpoint"
  | "adapter"
  | "graph"
  | "runtime"
  | "package"
  | "container"
  | "external"

export type ModelAssetOption = {
  value: ModelAssetType
  label: string
  examples: string
  description: string
  source: "file" | "reference"
  accept?: string
  referenceLabel?: string
  referencePlaceholder?: string
  dependencyLabel?: string
  dependencyPlaceholder?: string
}

export const modelAssetOptions: ModelAssetOption[] = [
  {
    value: "weights",
    label: "가중치",
    examples: ".pth, .pt, .safetensors",
    description: "학습된 텐서 값입니다. 추론에 사용할 모델 구조나 코드가 함께 필요합니다.",
    source: "file",
    accept: ".pth,.pt,.safetensors",
    dependencyLabel: "모델 구조 또는 코드 참조",
    dependencyPlaceholder: "예: registry://models/yolov8-code:v1",
  },
  {
    value: "checkpoint",
    label: "학습 체크포인트",
    examples: ".ckpt, .pt, .tar",
    description: "가중치와 학습 상태가 포함된 체크포인트입니다.",
    source: "file",
    accept: ".ckpt,.pt,.tar",
    dependencyLabel: "모델 구조 또는 학습 코드 참조",
    dependencyPlaceholder: "예: https://git.example.com/models/project",
  },
  {
    value: "adapter",
    label: "어댑터 / Delta",
    examples: "LoRA, PEFT adapter",
    description: "원본 모델과의 차이값입니다. 함께 사용할 Base Model이 필요합니다.",
    source: "file",
    accept: ".safetensors,.bin,.pt,.zip",
    dependencyLabel: "Base Model 참조",
    dependencyPlaceholder: "예: hf://organization/base-model@v1",
  },
  {
    value: "graph",
    label: "실행 그래프",
    examples: ".onnx, SavedModel",
    description: "연산 그래프와 가중치, 입출력 구조를 포함합니다. SavedModel은 ZIP으로 올려주세요.",
    source: "file",
    accept: ".onnx,.pb,.zip",
  },
  {
    value: "runtime",
    label: "런타임 전용 엔진",
    examples: ".engine, .tflite, OpenVINO IR",
    description: "특정 실행 환경에 최적화된 모델입니다. 필요한 런타임 정보를 함께 입력합니다.",
    source: "file",
    accept: ".engine,.tflite,.xml,.bin,.blob",
    dependencyLabel: "필요 런타임 / 실행 환경",
    dependencyPlaceholder: "예: TensorRT 10 · CUDA 12.4 · NVIDIA L4",
  },
  {
    value: "package",
    label: "모델 패키지",
    examples: "Hugging Face, MLflow, ZIP",
    description: "가중치, 설정, 토크나이저, 코드 등을 하나의 압축 패키지로 등록합니다.",
    source: "file",
    accept: ".zip", // 등록 서비스가 받는 모델 묶음은 zip 하나(0171 걷기 ③-13 — tar · gz 는 받지 않음)
  },
  {
    value: "container",
    label: "컨테이너",
    examples: "OCI / Docker image",
    description: "코드, 라이브러리, 모델이 포함된 컨테이너 이미지 위치를 등록합니다.",
    source: "reference",
    referenceLabel: "컨테이너 이미지 URI",
    referencePlaceholder: "예: registry.example.com/ai/model:1.0",
  },
  {
    value: "external",
    label: "외부 모델 참조",
    examples: "API URL, Registry URI",
    description: "파일 대신 외부 서비스 또는 모델 레지스트리의 위치와 버전을 등록합니다.",
    source: "reference",
    referenceLabel: "API URL 또는 Registry URI",
    referencePlaceholder: "예: https://api.example.com/models/v1 또는 registry://models/name@v1",
  },
]

/** 공개 범위는 두 가지뿐이다. */
export const visibilityOptions = ["공개", "비공개"] as const
// 태스크 고르기 목록: 저장 · 전송 값은 영어 코드 그대로, 화면에는 「한국어 (English)」
export const taskItems = taskTypes.map((t) => ({ value: t as string, label: TASK_OPTION_NAME[t] ?? taskWord(t) }))

export const defaultKeywordSuggestions = ["제조", "불량", "예측", "센서", "검사", "공정"]

export const detailTypesByCategory: Record<string, string[]> = {
  "이미지 데이터": ["검사 이미지", "제품 이미지", "결함 이미지", "열화상 이미지"],
  "표형 데이터": ["공정 데이터", "센서 데이터", "진동 데이터", "시계열 데이터", "품질 데이터"],
  "오디오 데이터": ["음성 데이터", "설비 소음 데이터", "환경음 데이터"],
  "영상 데이터": ["검사 영상", "공정 영상", "CCTV 영상"],
  "텍스트 데이터": ["문서 데이터", "로그 데이터", "자연어 데이터"],
  "구조화 데이터": ["메타데이터", "이벤트 데이터", "트랜잭션 데이터"],
  "기타 데이터": ["센서 데이터", "공정 데이터", "복합 데이터"],
}
