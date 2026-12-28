// 고른 Instance 의 AASX 에 든 데이터셋 파일을 가져온다(카드 0360). React 없음. 표인지 열 설명표인지는 서비스가 내용으로 가른다.
export type HubDataset =
  | { kind: "file"; file: File }
  /** 데이터 표가 여럿 — 사람이 고른다 */
  | { kind: "choose"; names: string[] }
  /** 파일 자리에 데이터 표가 없다(열 설명표뿐이거나 다른 꼴) */
  | { kind: "no_table" }
  /** 표 같지만 UTF-8 이 아니라 읽지 못했다 */
  | { kind: "not_utf8" }
  /** AAS 에 적힌 파일을 Hub 의 AASX 안에서 짝짓지 못했다(없거나 같은 이름이 여럿) */
  | { kind: "not_extracted" }
  /** 파일 자리가 비었거나 이 서버가 Hub 에서 받지 않는다 — 알릴 것이 없다 */
  | { kind: "none" }
  | { kind: "failed" }

/** 파일은 없지만 화면이 까닭을 말하는 상태. 나머지(none · not_connected)는 말하지 않는다. */
const NOTICES = ["no_table", "not_utf8", "not_extracted"] as const

/** content-disposition 의 filename*(UTF-8) → 이름. 없으면 null. */
export function fileNameOf(header: string | null): string | null {
  const m = /filename\*=UTF-8''([^;]+)/i.exec(header ?? "")
  if (!m) return null
  try {
    return decodeURIComponent(m[1]).split(/[\\/]/).pop() || null
  } catch {
    return null
  }
}

export async function loadHubDataset(instanceKey: number, name?: string, fetcher: typeof fetch = fetch): Promise<HubDataset> {
  try {
    const res = await fetcher(`/api/hub-instances/${instanceKey}/dataset-file${name ? `?name=${encodeURIComponent(name)}` : ""}`, { cache: "no-store" })
    if (!res.ok) return { kind: "failed" }
    const fileName = fileNameOf(res.headers.get("content-disposition"))
    if (fileName) return { kind: "file", file: new File([await res.blob()], fileName) }
    const body = (await res.json()) as { state?: unknown; names?: unknown }
    if (body.state === "choose" && Array.isArray(body.names)) return { kind: "choose", names: body.names.filter((n): n is string => typeof n === "string") }
    return { kind: NOTICES.find((k) => k === body.state) ?? "none" }
  } catch {
    return { kind: "failed" }
  }
}
