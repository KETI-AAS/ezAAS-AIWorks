// 추론 못 하는 까닭 줄 머리에 보일 이름. 칸 이름(readiness.missing.<칸> · readiness.conflicts.<칸> · 입력 칸 경로)만 보이고,
// prepare · readiness 같은 속 낱말은 사람에게 보이지 않는다 — 글(message)이 그 까닭을 말한다(0171 걷기 ④-2). React 없음.
const HIDDEN = new Set(["prepare", "readiness", "output_contract", "input_contract", "spec"])
const FIELD_PREFIXES = ["readiness.missing.", "readiness.conflicts."]

export function problemLabel(path: string): string | null {
  const p = path.trim()
  if (!p || HIDDEN.has(p)) return null
  for (const prefix of FIELD_PREFIXES) if (p.startsWith(prefix)) return p.slice(prefix.length) || null
  return p
}
