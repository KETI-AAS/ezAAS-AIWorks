// AAS 에서 읽는 자리를 한곳에 모은 상수. 읽는 자리가 바뀌면 이 파일만 고친다.

export const SUBMODEL_ID_SHORT = "InferenceInterface"
export const INPUTS_LIST = "Inputs"
export const OUTPUTS_LIST = "Outputs"

// 입력 칸 하나의 항목 이름
export const INPUT_SLOTS = {
  name: "name",
  dtype: "dtype",
  isRequired: "is_required",
  description: "description",
  unit: "unit",
  trainMin: "train_min",
  trainMax: "train_max",
  allowedValues: "allowed_values",
  valueMapping: "value_mapping",
  valueMappingCategory: "category",
  valueMappingModelValue: "model_value",
  fileFormats: "file_formats",
  inputSize: "input_size",
  colorMode: "color_mode",
  normalization: "normalization",
  normMean: "mean",
  normStd: "std",
  sampleRate: "sample_rate",
  maxSeconds: "max_seconds",
} as const

// 결과 칸 하나의 항목 이름
export const OUTPUT_SLOTS = {
  name: "name",
  kind: "kind",
  description: "description",
  unit: "unit",
  labels: "labels",
} as const

// 화면이 부품을 아는 결과 종류. 이 밖의 값은 그대로 두고 알림만 남긴다.
export const KNOWN_OUTPUT_KINDS = ["value", "label", "probability", "boxes", "transcript", "segments"] as const
