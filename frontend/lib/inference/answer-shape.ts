// 엔진 답을 화면에 보이는 꼴. 낱값 답 짝짓기와 출력 칸 표시 종류를 여기 한 곳에 둔다. 순수 함수, 값은 바꾸지 않는다.
import { parseRankedLabels, parseSegments } from "./box-format"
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

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v)

// 엔진 출처 계약이 출력 칸을 하나도 주지 않았고 답이 모두 객체면, 답의 열쇠를 처음 나온 순서대로 value 칸으로 세운다.
// 그 밖은 받은 칸 그대로다(AAS 출처 · 칸이 있는 계약 · 객체가 아닌 답).
export function fieldsForRecords(outputs: OutputField[], predictions: unknown[], source: "aas" | "engine"): OutputField[] {
  if (source !== "engine" || outputs.length > 0 || predictions.length === 0) return outputs
  if (!predictions.every(isObject)) return outputs
  const names: string[] = []
  for (const p of predictions) for (const k of Object.keys(p)) if (!names.includes(k)) names.push(k)
  return names.map((name) => ({ name, kind: "value" }))
}

// 엔진은 칸마다 표시 종류를 주지 않아 화면이 value 로만 안다. 엔진 출처 value 칸의 값이 순위 라벨 꼴 · 구간 꼴이면 그 부품을 고른다.
// 뜻(순번 · 단위)은 짐작하지 않는다. 빈 배열은 꼴로 알 수 없어 칸 이름이 segments 일 때만 구간으로 본다. 그 밖은 kind 그대로.
export function partKindOf(output: OutputField, value: unknown, source: "aas" | "engine"): string {
  if (source !== "engine" || output.kind !== "value") return output.kind
  if (parseRankedLabels(value) !== null) return "label"
  const segments = parseSegments(value)
  if (segments !== null && segments.length > 0) return "segments"
  if (output.name === "segments" && Array.isArray(value) && value.length === 0) return "segments"
  return output.kind
}
