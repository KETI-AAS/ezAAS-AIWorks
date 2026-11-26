// 브라우저에서 등록 서비스의 등록 목록(같은 출처의 /api/model-registrations 중계)을 묶어서 한 번에 읽고 잠깐 기억한다.
// 줄마다 따로 읽지 않는다 — 한 번의 읽기 결과가 종 · 큐의 모든 줄에 쓰인다. 새 서비스 경로는 없다(등록 서비스의 기존 목록 읽기).
// 읽은 판이 필요한 번호를 모두 담고 있으면 다시 읽지 않는다(등록 행은 없어지지 않는다). 모자라면(막 등록했을 수 있다) 간격을 두고 다시 읽는다.
import { REGISTERED_LIST_LIMIT, registeredVersionsFromBody, registrationOf, UNKNOWN_REGISTERED, type RegisteredVersions } from "@/lib/registry/registered-versions"

/** 모자라서 다시 읽는 최소 간격. */
export const REREAD_MS = 10_000
/** 한 번 읽기를 기다리는 상한 — 등록 서비스가 멈춰도 종의 엔진 잡 읽기가 함께 멈추지 않게. */
export const READ_TIMEOUT_MS = 5_000

export type RegisteredReader = {
  /** 이 번호들의 등록 여부를 알 수 있는 읽기를 돌려준다. 번호가 없으면 읽지 않고 지금 기억값을 돌려준다. */
  ensure: (versions: readonly number[]) => Promise<RegisteredVersions>
  /** 지금 기억값(읽기 없음). 읽은 적 없으면 unknown. */
  peek: () => RegisteredVersions
}

export function createRegisteredReader(
  fetchList: () => Promise<RegisteredVersions>,
  now: () => number = Date.now,
  rereadMs: number = REREAD_MS,
): RegisteredReader {
  let cached: RegisteredVersions = UNKNOWN_REGISTERED
  let at = -Infinity
  let inflight: Promise<RegisteredVersions> | null = null

  const settled = (versions: readonly number[]) => versions.every((v) => registrationOf(cached, v) === "yes")

  async function ensure(versions: readonly number[]): Promise<RegisteredVersions> {
    if (versions.length === 0 || settled(versions)) return cached
    if (inflight) return inflight
    if (now() - at < rereadMs) return cached
    inflight = (async () => {
      try {
        const next = await fetchList()
        at = now()
        // 못 읽은 때는 지난 값을 버리지 않는다 — 읽은 적이 있는 목록이 더 낫다(읽은 판의 yes 는 그대로 맞다).
        if (next.kind === "known" || cached.kind !== "known") cached = next
        return cached
      } finally {
        inflight = null
      }
    })()
    return inflight
  }

  return { ensure, peek: () => cached }
}

/** 같은 출처 중계로 등록 목록을 읽는다. 어떤 실패도 throw 하지 않고 unknown 으로 답한다. */
export async function fetchRegisteredVersions(): Promise<RegisteredVersions> {
  try {
    const res = await fetch(`/api/model-registrations?limit=${REGISTERED_LIST_LIMIT}`, { cache: "no-store", signal: AbortSignal.timeout(READ_TIMEOUT_MS) })
    if (res.status !== 200) return UNKNOWN_REGISTERED
    return registeredVersionsFromBody(await res.json())
  } catch {
    return UNKNOWN_REGISTERED
  }
}

/** 화면이 함께 쓰는 하나(종 · 큐가 같은 기억을 본다). */
export const registeredReader: RegisteredReader = createRegisteredReader(fetchRegisteredVersions)
