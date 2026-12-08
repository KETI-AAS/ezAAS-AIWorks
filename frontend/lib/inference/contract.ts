// 화면이 아는 입력 · 출력 정보. 어디서 오든(개발용 AAS 서브모델, 엔진 서빙 명세) 이 모양으로 모인다. React 없음.

export const VALUE_DTYPES = ["float", "int", "bool", "string", "category"] as const
export const FILE_DTYPES = ["image", "audio", "file"] as const

export type NormalizationSpec = { mean: number[]; std: number[] }

// 입력 칸 하나. 배열 순서가 곧 입력 순서다.
export type InputField = {
  name: string
  // 모르는 값도 버리지 않고 그대로 둔다. 화면은 JSON 칸으로 받는다.
  dtype: string
  required: boolean
  description?: string
  unit?: string
  trainMin?: number
  trainMax?: number
  // 범위를 어디서 얻었나. 없으면 엔진 계약의 학습 범위, "file" 이면 등록 때 올린 데이터셋 파일에서(0251)
  rangeSource?: "file"
  allowedValues?: string[]
  // 범주 값을 모델에 넣을 때의 변환. 예 {"L":0,"M":1,"H":2}
  valueMapping?: Record<string, string | number | boolean>
  fileFormats?: string[]
  inputSize?: [number, number]
  colorMode?: string
  normalization?: NormalizationSpec
  sampleRate?: number
  maxSeconds?: number
}

// 범위를 부르는 말. 파일에서 얻은 범위를 「학습 범위」 라고 하지 않는다.
export const rangeWord = (inputs: InputField[]) => (inputs.some((f) => f.rangeSource === "file") ? "데이터셋 범위" : "학습 범위")

// 결과 칸 하나. kind 로 결과 부품을 고른다. 모르는 값도 그대로 둔다. 화면은 JSON 으로 보인다.
export type OutputField = {
  name: string
  kind: string
  description?: string
  unit?: string
  labels?: string[]
  // 출력 차원(엔진 계약 size)
  size?: number
  // 값 글 → 언어 → 이름(엔진 계약). 없으면 순번 길(AAS 견본 계약).
  labelNames?: Record<string, Record<string, string>>
  // 확률 칸이 어느 값의 확률인지(값 글)
  probabilityOf?: string
  // 학습 때 정답이던 출력(엔진 계약 is_target). 추론 CSV 의 정답 열 이름을 알아보는 데 쓴다.
  isTarget?: boolean
}

export type InferenceContract = {
  // aas: 개발 시드(AAS 파일), engine: 엔진 서빙 명세. provenance · versionId 는 engine 만 값이 있다.
  source: "aas" | "engine"
  provenance: string | null
  versionId: number | null
  // 엔진 답의 모양. scalar: 줄마다 낱값(출력 이름 하나에 짝지음), record: 객체, null: 모름.
  answerShape: "scalar" | "record" | null
  // 엔진 입력 계약의 문제 종류(regression · binary_classification …). 모르면 null — AAS 견본 계약은 늘 null.
  problemType: string | null
  inputs: InputField[]
  outputs: OutputField[]
}

// path 는 AAS 안의 자리다. 예 "InferenceInterface/Inputs[2]/dtype"
export type ContractProblem = { path: string; message: string }

export type ContractResult =
  | { ok: true; contract: InferenceContract; notes: ContractProblem[] }
  | { ok: false; source: "aas" | "engine"; problems: ContractProblem[] }

const VALUE_SET: ReadonlySet<string> = new Set(VALUE_DTYPES)
const FILE_SET: ReadonlySet<string> = new Set(FILE_DTYPES)

export const isValueField = (f: InputField) => VALUE_SET.has(f.dtype)
export const isFileField = (f: InputField) => FILE_SET.has(f.dtype)

// 모든 칸이 값 칸이면 여러 줄 표로 받는다. 파일 칸이나 모르는 타입이 섞이면 칸을 쌓아 한 건만 받는다.
export const isTableContract = (c: InferenceContract) => c.inputs.every(isValueField)
