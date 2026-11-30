// 허브 목록 · 구조를 화면 글로 바꾼다. React 없음. 서비스가 준 값만 쓰고 지어내지 않는다.
import type { HubItem, HubList, HubSync } from "@/lib/register/hub-client"

/** 등록 서비스가 503 registration.hub_not_configured 로 답했을 때 보이는 까닭. 서비스가 Hub 에서 AASX 를 받는 설정(hub)인데 접속 정보가 없을 때만 난다. */
export const HUB_REGISTER_REASON =
  "AAS 허브에 연결할 수 없어 등록하지 못했습니다. 관리자에게 알려 주세요."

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
  const base = `AAS 허브 목록 기준 시각 ${shortTime(sync.as_of)}`
  if (sync.stalled === null) return { text: `${base} — 목록이 최신인지 알 수 없습니다`, stalled: false }
  if (!sync.stalled) return { text: base, stalled: false }
  const n = sync.consecutive_failures ?? 0
  return { text: `${base} · 목록이 멈춰 있습니다 — 그 뒤 ${n}번 연속 실패했고, 이 목록은 그때까지의 사본입니다`, stalled: true }
}

/** 목록 위 한 줄: 조건 안의 수 / 거르기 전 수. 숫자는 응답에서 — 지워진 것까지 보는 검수 켜짐이면 조건을 풀었다고 말한다. 찾는 중이면 「찾은」. */
export function filterLine(list: Pick<HubList, "total" | "total_not_deleted">, opts: { withDeleted: boolean; searching: boolean }): string {
  if (opts.withDeleted) return `조건을 풀어 전부 보는 중(검수) — ${list.total} 건 보임 · AAS 허브에서 지워지지 않은 전체 ${list.total_not_deleted}`
  const what = "검증 성공 · 데이터셋과 모델 정보가 있는 것"
  return opts.searching
    ? `${what} 중 찾은 ${list.total} 건 / 전체 ${list.total_not_deleted}`
    : `${what} ${list.total} 건 / 전체 ${list.total_not_deleted}`
}

const containsLabel = (code: string) => (code === "AID" ? "데이터셋" : code === "AIMN" ? "모델" : code)

/** 목록 한 줄의 부제: 플랫폼 · 서브모델 종류 · 갱신 시각. */
export function itemMeta(i: HubItem): string {
  const parts = [i.platform, i.contains.length ? i.contains.map(containsLabel).join(" · ") : "정보 종류 없음", shortTime(i.updated_at)]
  return parts.join(" · ")
}

/** 1단계 줄 회색 표시 글. 고를 수는 있고, 마지막 「등록」 에서 서비스가 같은 까닭으로 거절한다. */
export const PRODUCT_URI_MISSING_TEXT = "등록 불가 — 제품 주소 없음"

/** 서비스가 제품 주소 없음으로 표시한 줄인가(옛 응답에는 칸이 없어 아니다). */
export const isProductUriMissing = (i: Pick<HubItem, "product_uri_missing">): boolean => i.product_uri_missing === true

/** 「AAS 허브에서 지워진 것도 보기」 체크는 검수용이다 — 주소에 `?all=1` 이 있을 때만 그린다(사람 11-30). search 는 location.search 꼴. */
export function showDeletedToggle(search: string): boolean {
  return new URLSearchParams(search).get("all") === "1"
}
