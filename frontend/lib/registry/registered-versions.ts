// 등록 서비스가 가진 모델 판(등록 행)의 번호 모음 · 어떤 판에 등록 행이 있는지 묻는 순수 부분. 브라우저 · 서버 어디서나 쓴다.
// 종 · 끝 알림 · 칩 · 관리 작업 큐의 작업 링크가 이것으로 갈린다 — 등록 행이 없는 판(엔진에만 있는 판)의 작업 주소는 404 라서 링크하지 않는다.

export type RegisteredVersions =
  /** 목록을 읽었다. complete=false 면 목록이 상한에서 잘렸을 수 있어 「없음」 을 단정하지 못한다. */
  | { kind: "known"; has: ReadonlySet<number>; complete: boolean }
  /** 목록을 읽지 못했다(등록 서비스에 못 닿음 · 꼴이 틀림). 없다고도 있다고도 하지 않는다. */
  | { kind: "unknown" }

/** 등록 목록 읽기의 상한(등록 서비스 쪽 최대). 이만큼 받았으면 더 있을 수 있다. */
export const REGISTERED_LIST_LIMIT = 200

export const UNKNOWN_REGISTERED: RegisteredVersions = { kind: "unknown" }

/** 등록 목록 응답 본문({ items: [{ ai_model_version_id, … }] }) → 번호 모음. 꼴이 틀리면 unknown(지어내지 않는다). */
export function registeredVersionsFromBody(body: unknown, limit: number = REGISTERED_LIST_LIMIT): RegisteredVersions {
  const items = (body as { items?: unknown } | null)?.items
  if (!Array.isArray(items)) return UNKNOWN_REGISTERED
  const has = new Set<number>()
  for (const it of items) {
    const v = (it as { ai_model_version_id?: unknown } | null)?.ai_model_version_id
    if (typeof v !== "number" || !Number.isInteger(v) || v < 1) return UNKNOWN_REGISTERED
    has.add(v)
    // 학습으로 생긴 뒤 판은 등록 행이 따로 없고 모델의 등록을 쓴다 — 첫 판 행이 알린 뒤 판 번호도 「있음」 이다(0171).
    const later = (it as { later_versions?: unknown }).later_versions
    if (Array.isArray(later)) for (const l of later) if (typeof l === "number" && Number.isInteger(l) && l >= 1) has.add(l)
  }
  return { kind: "known", has, complete: items.length < limit }
}

export type Registration = "yes" | "no" | "unknown"

/** 이 판에 등록 행이 있는가. 목록에 있으면 yes, 목록이 완전한데 없으면 no, 그 밖(못 읽음 · 잘렸을 수 있음 · 번호 없음)은 unknown. */
export function registrationOf(reg: RegisteredVersions, version: number | null | undefined): Registration {
  if (typeof version !== "number" || !Number.isInteger(version) || version < 1) return "unknown"
  if (reg.kind !== "known") return "unknown"
  if (reg.has.has(version)) return "yes"
  return reg.complete ? "no" : "unknown"
}
