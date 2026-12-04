// CSV 양식(입력 이름만 든 머리줄 파일)을 만드는 순수 함수. React 없음.
import { isValueField, type InputField } from "./contract"

const csvHead = (name: string) => (/[",\r\n]/.test(name) ? `"${name.replace(/"/g, '""')}"` : name)

// 계약의 입력 이름 그대로 머리줄만 든 CSV 글. 칸 이름은 올릴 때 똑같아야 하므로 값을 바꾸지 않는다(따옴표만 필요할 때 씌운다).
export function csvTemplateText(inputs: InputField[]): string {
  return inputs.filter(isValueField).map((f) => csvHead(f.name)).join(",") + "\r\n"
}

export const csvTemplateFileName = (modelId: string) => `${modelId.replace(/[^\w.-]+/g, "_")}-입력-양식.csv`
