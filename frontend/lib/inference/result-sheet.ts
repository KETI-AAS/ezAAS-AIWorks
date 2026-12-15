// 결과 한 장(9월 「최종 판정 · 입력한 값」 꼴)에 올릴 값. 순수 모듈.
// 값은 모두 DeployEngine 이 준 결과와 보낸 입력에서 온다 — 9월 화면의 견본 점수 · 시간 같은 값은 만들지 않는다.
import type { OutputField } from "@/lib/inference/contract"
import { formatOutput } from "@/lib/inference/result-registry"

export type SheetItem = { name: string; text: string; unit?: string }
export type Sheet = {
  // 첫 줄의 결과 칸별 값. 첫 줄이 칸 이름을 가진 객체가 아니면 null(그 장은 그리지 않는다).
  verdict: SheetItem[] | null
  // 첫 줄 말고 더 있는 결과 줄 수.
  more: number
  // 첫 줄에 보낸 입력값. 모르면(이력 · 파일) 빈 목록.
  inputs: SheetItem[]
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v)

const plain = (v: unknown): string => {
  if (v === null || v === undefined) return "-"
  if (typeof v === "string") return v === "" ? "-" : v
  if (typeof v === "number" || typeof v === "boolean") return String(v)
  return JSON.stringify(v)
}

export function sheetOf(
  predictions: readonly unknown[],
  outputs: readonly OutputField[],
  inputRow: unknown,
  inputUnits: Readonly<Record<string, string | undefined>> = {},
): Sheet {
  const first = predictions[0]
  const verdict =
    isRecord(first) && outputs.length > 0
      ? outputs
          .filter((o) => o.name in first)
          .map((o) => ({ name: o.name, text: formatOutput(o, first[o.name]), ...(o.unit ? { unit: o.unit } : {}) }))
      : null
  const inputs = isRecord(inputRow)
    ? Object.entries(inputRow).map(([name, v]) => ({ name, text: plain(v), ...(inputUnits[name] ? { unit: inputUnits[name] } : {}) }))
    : []
  return { verdict: verdict && verdict.length > 0 ? verdict : null, more: Math.max(0, predictions.length - 1), inputs }
}
