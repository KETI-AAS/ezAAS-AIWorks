import type { InputField } from "@/lib/inference/contract"

// 칸 부품이 받는 값. 화면 안에서는 모든 값이 글자로 다닌다. 형 변환은 checkRows 가 한다.
export type FieldPartProps = {
  field: InputField
  value: string
  onChange: (value: string) => void
  ariaLabel: string
  invalid: boolean
  disabled?: boolean
}

// 파일 칸 부품이 받는 값. 파일은 글자가 아니라서 글자 칸과 따로 다닌다.
export type FilePartProps = {
  field: InputField
  file: File | null
  onChange: (file: File | null) => void
  ariaLabel: string
  invalid: boolean
  disabled?: boolean
}
