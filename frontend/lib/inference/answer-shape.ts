// 엔진 답을 화면에 보이는 꼴. 낱값 답 짝짓기와 출력 칸 표시 종류를 여기 한 곳에 둔다. 순수 함수, 값은 바꾸지 않는다.
import type { OutputField } from "./contract"

// 엔진 명세는 출력의 뜻 글(meaning)만 준다. 이름이 probability 이거나 뜻에 「확률」이 들면 % 로 보이고(값 그대로,
// JSON 탭 · CSV 는 원값), 그 밖은 값 그대로. 라벨 순번 · 단위 같은 다른 뜻은 짐작하지 않는다.
export function displayKindOf(name: string, meaning: string | null | undefined): "probability" | "value" {
  if (name.trim().toLowerCase() === "probability") return "probability"
  return typeof meaning === "string" && meaning.includes("확률") ? "probability" : "value"
}

const isScalar = (p: unknown) => typeof p !== "object" || p === null

export function recordsOf(predictions: unknown[], outputs: OutputField[], answerShape: "scalar" | "record" | null): unknown[] {
  if (answerShape !== "scalar" || outputs.length !== 1) return predictions
  if (!predictions.every(isScalar)) return predictions
  return predictions.map((p) => ({ [outputs[0].name]: p }))
}
