// 이미 등록된 모델 이름(최근 200개). 학습 결과를 등록할 때 같은 이름을 알리는 데만 쓴다. 읽기는 같은 출처의 등록 목록 중계(GET /api/model-registrations) 하나뿐이다.
import { REGISTERED_LIST_LIMIT } from "@/lib/registry/registered-versions"

/** 못 읽거나 꼴이 틀리면 빈 목록 — 알림이 없을 뿐 등록은 그대로 된다. */
export async function loadModelNames(fetcher: typeof fetch = fetch): Promise<string[]> {
  try {
    const res = await fetcher(`/api/model-registrations?limit=${REGISTERED_LIST_LIMIT}`, { cache: "no-store" })
    if (!res.ok) return []
    const { items } = (await res.json()) as { items?: unknown }
    if (!Array.isArray(items)) return []
    return items.flatMap((it: { name?: unknown } | null) => (typeof it?.name === "string" ? [it.name.trim()] : []))
  } catch {
    return []
  }
}
