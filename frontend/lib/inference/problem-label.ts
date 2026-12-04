// 추론 못 하는 까닭 줄 머리에 보일 이름. 칸 이름(readiness.missing.<칸> · readiness.conflicts.<칸> · 입력 칸 경로)만 보이고,
// prepare · readiness 같은 속 낱말은 사람에게 보이지 않는다 — 글(message)이 그 까닭을 말한다(0171 걷기 ④-2). React 없음.
// 엔진 칸 키(ai_framework 등)는 한글 이름표로 바꾼다. 이름표가 없는 키 · AAS 안의 자리는 자료라서 그대로 두고 고정폭으로 보인다.
import { checkFieldWord } from "@/lib/register/code-words"

const HIDDEN = new Set(["prepare", "readiness", "output_contract", "input_contract", "spec"])
const FIELD_PREFIXES = ["readiness.missing.", "readiness.conflicts."]

export type ProblemLabel = { text: string; mono: boolean }

export function problemLabelView(path: string): ProblemLabel | null {
  const p = path.trim()
  if (!p || HIDDEN.has(p)) return null
  for (const prefix of FIELD_PREFIXES) {
    if (!p.startsWith(prefix)) continue
    const key = p.slice(prefix.length)
    if (!key) return null
    const word = checkFieldWord(key)
    return { text: word, mono: word === key }
  }
  return { text: p, mono: true }
}

export function problemLabel(path: string): string | null {
  return problemLabelView(path)?.text ?? null
}
