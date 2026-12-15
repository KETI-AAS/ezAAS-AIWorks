// 입력 dtype → 칸 부품. 새 부품은 여기 한 줄을 더한다.
import type { ComponentType } from "react"

import { AudioField } from "@/components/deploy-engine/inference/fields/audio-field"
import { FileField } from "@/components/deploy-engine/inference/fields/file-field"
import { ImageField } from "@/components/deploy-engine/inference/fields/image-field"
import { JsonField } from "@/components/deploy-engine/inference/fields/json-field"
import { NumberField } from "@/components/deploy-engine/inference/fields/number-field"
import { SelectField } from "@/components/deploy-engine/inference/fields/select-field"
import { TextField } from "@/components/deploy-engine/inference/fields/text-field"
import { ToggleField } from "@/components/deploy-engine/inference/fields/toggle-field"
import type { FieldPartProps, FilePartProps } from "@/components/deploy-engine/inference/fields/types"
import { UnsupportedField } from "@/components/deploy-engine/inference/fields/unsupported-field"

import { isFileField, type InputField } from "./contract"

type Part = ComponentType<FieldPartProps>
type FilePart = ComponentType<FilePartProps>

const BY_DTYPE: Record<string, Part> = {
  float: NumberField,
  int: NumberField,
  category: SelectField,
  bool: ToggleField,
  string: TextField,
}

// 파일 칸은 파일을 그대로 받는 부품이 따로 있다.
const FILE_BY_DTYPE: Record<string, FilePart> = { image: ImageField, audio: AudioField, file: FileField }
export const filePartFor = (f: InputField): FilePart => FILE_BY_DTYPE[f.dtype] ?? FileField

export function fieldPartFor(f: InputField): Part {
  // 파일 칸은 filePartFor 로 그린다. 글자 칸 자리에 오면 보낼 수 없는 칸으로 알린다.
  if (isFileField(f)) return UnsupportedField
  // 허용 값이 없는 범주는 고를 것이 없으니 글자 칸으로 받는다.
  if (f.dtype === "category" && !(f.allowedValues && f.allowedValues.length > 0)) return TextField
  return BY_DTYPE[f.dtype] ?? JsonField
}

