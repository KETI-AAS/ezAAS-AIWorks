import type { AdminRow, ReviewDecision } from "@/lib/data-source/contract"

const MAX_REASON = 500

/** 승인 · 거절 단추가 붙는 줄: 검토 대기인 모델. */
export function reviewable(row: Pick<AdminRow, "type" | "status">): boolean {
  return row.type === "model" && row.status === "pending"
}

/** 이 결정을 받을 수 없는 까닭. 받을 수 있으면 null. 결정은 브라우저에서 오므로 꼴부터 본다. */
export function reviewRefusal(row: Pick<AdminRow, "type" | "status"> | undefined, decision: unknown): string | null {
  if (!row) return "그 줄을 찾을 수 없어요."
  if (!reviewable(row)) return "검토 대기인 모델만 승인하거나 거절할 수 있어요."
  const d = decision as { kind?: unknown; reason?: unknown } | null
  if (d?.kind === "approve") return null
  if (d?.kind !== "reject") return "알 수 없는 결정이에요."
  if (typeof d.reason !== "string" || d.reason.trim() === "") return "거절하는 까닭을 적어 주세요."
  return d.reason.length > MAX_REASON ? `거절하는 까닭은 ${MAX_REASON}자까지 적을 수 있어요.` : null
}

/** 결정을 반영한 줄. */
export function decidedRow(row: AdminRow, decision: ReviewDecision): AdminRow {
  return decision.kind === "approve"
    ? { ...row, status: "passed", statusSource: "관리 화면에서 승인" }
    : { ...row, status: "failed", statusSource: `관리 화면에서 거절 — ${decision.reason.trim()}` }
}

/** 1536 → 「1.5 KB」. */
export function fileSizeText(bytes: number): string {
  const units = ["B", "KB", "MB", "GB"]
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  return `${unit === 0 ? value : value.toFixed(1)} ${units[unit]}`
}
