// 화면이 아는 입력 · 출력 정보. 어디서 오든(지금 AAS 서브모델, 나중에 DE 경로) 이 모양으로 모인다. React 없음.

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

// 결과 칸 하나. kind 로 결과 부품을 고른다. 모르는 값도 그대로 둔다. 화면은 JSON 으로 보인다.
export type OutputField = {
  name: string
  kind: string
  description?: string
  unit?: string
  labels?: string[]
}

export type InferenceContract = {
  source: "aas"
  inputs: InputField[]
  outputs: OutputField[]
}

// path 는 AAS 안의 자리다. 예 "InferenceInterface/Inputs[2]/dtype"
export type ContractProblem = { path: string; message: string }

export type ContractResult =
  | { ok: true; contract: InferenceContract; notes: ContractProblem[] }
  | { ok: false; problems: ContractProblem[] }

const VALUE_SET: ReadonlySet<string> = new Set(VALUE_DTYPES)
const FILE_SET: ReadonlySet<string> = new Set(FILE_DTYPES)

export const isValueField = (f: InputField) => VALUE_SET.has(f.dtype)
export const isFileField = (f: InputField) => FILE_SET.has(f.dtype)

// 모든 칸이 값 칸이면 여러 줄 표로 받는다. 파일 칸이나 모르는 타입이 섞이면 칸을 쌓아 한 건만 받는다.
export const isTableContract = (c: InferenceContract) => c.inputs.every(isValueField)
