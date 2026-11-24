// 허브 목록 · 구조를 화면 글로 바꾼다. React 없음. 서비스가 준 값만 쓰고 지어내지 않는다.
import type { HubItem, HubList, HubSync } from "@/lib/register/hub-client"

/** 허브 인스턴스로는 아직 등록할 수 없는 까닭(마지막 「등록」 막힘 글). */
export const HUB_REGISTER_REASON =
  "Hub AASX 받기 연결 전 — Hub 접속 정보가 아직 없어 허브에서 AASX 를 받아 올 수 없습니다. 같은 화면의 「파일 업로드」에서 AASX 를 올려 등록하세요."

const pad = (n: number) => String(n).padStart(2, "0")

/** ISO 시각 → 「2026-11-13 14:40」(브라우저 시간대). 읽을 수 없으면 원문. */
export function shortTime(iso: string | null): string {
  if (!iso) return "—"
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** 목록 머리 한 줄: 동기화 기준 시각 · 멈춤. stalled 를 모르면(동기화 행 없음) 그렇게 말한다. */
export function syncLine(sync: HubSync): { text: string; stalled: boolean } {
  const base = `Hub 동기화 기준 시각 ${shortTime(sync.as_of)}`
  if (sync.stalled === null) return { text: `${base} — 동기화 상태를 알 수 없음(상태 표에 행이 없음)`, stalled: false }
  if (!sync.stalled) return { text: base, stalled: false }
  const n = sync.consecutive_failures ?? 0
  return { text: `${base} · 동기화 멈춤 — 그 뒤 ${n}번 연속 실패, 이 목록은 그때까지의 사본입니다`, stalled: true }
}

/** 목록 위 한 줄: 조건 안의 수 / 거르기 전 수. 숫자는 응답에서 — 지워진 것까지 보는 검수 켜짐이면 조건을 풀었다고 말한다. 찾는 중이면 「찾은」. */
export function filterLine(list: Pick<HubList, "total" | "total_not_deleted">, opts: { withDeleted: boolean; searching: boolean }): string {
  if (opts.withDeleted) return `조건을 풀어 전부 보는 중(검수) — ${list.total} 건 보임 · Hub 에서 지워지지 않은 전체 ${list.total_not_deleted}`
  const what = "검증 성공 · AI 서브모델(AID · AIMN) 있는 것"
  return opts.searching
    ? `${what} 중 찾은 ${list.total} 건 / 전체 ${list.total_not_deleted}`
    : `${what} ${list.total} 건 / 전체 ${list.total_not_deleted}`
}

/** 목록 한 줄의 부제: 플랫폼 · 서브모델 종류 · 갱신 시각. */
export function itemMeta(i: HubItem): string {
  const parts = [i.platform, i.contains.length ? i.contains.join(" · ") : "서브모델 종류 없음", shortTime(i.updated_at)]
  return parts.join(" · ")
}
