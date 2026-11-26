// 추론 화면의 겉모양을 가르는 순수 규칙(카드 0144). 값을 받는 길(칸 · 줄 · 파일 · 보내는 모양)은 여기서 바꾸지 않는다.
import { isFileField, isValueField, type InferenceContract, type InputField } from "./contract"

// image: 이미지 칸이 있는 모델 — 끌어 놓기 카드. table: 값 칸만 있는 표 · 시계열 모델 — 칸 카드. stack: 그 밖(소리 · 파일 · 섞임) — 지금 모양 그대로.
export type InputLook = "image" | "table" | "stack"

export function inputLook(contract: Pick<InferenceContract, "inputs">): InputLook {
  if (contract.inputs.some((f) => isFileField(f) && f.dtype === "image")) return "image"
  // isTableContract 와 같은 규칙: 모든 칸이 값 칸이면 표.
  return contract.inputs.every(isValueField) ? "table" : "stack"
}

// 넓은 화면은 왼쪽 입력 카드 · 오른쪽 결과 카드, 좁으면 위아래.
export const WORKBENCH_GRID = "grid items-start gap-4 lg:grid-cols-[3fr_2fr]"

const csvHead = (name: string) => (/[",\r\n]/.test(name) ? `"${name.replace(/"/g, '""')}"` : name)

// 계약의 입력 이름 그대로 머리줄만 든 CSV 글. 칸 이름은 올릴 때 똑같아야 하므로 값을 바꾸지 않는다(따옴표만 필요할 때 씌운다).
export function csvTemplateText(inputs: InputField[]): string {
  return inputs.filter(isValueField).map((f) => csvHead(f.name)).join(",") + "\r\n"
}

export const csvTemplateFileName = (modelId: string) => `${modelId.replace(/[^\w.-]+/g, "_")}-입력-양식.csv`
