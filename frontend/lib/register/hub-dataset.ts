// 고른 Instance 의 AASX 에 든 데이터셋 파일을 가져온다(카드 0360). React 없음. 표인지 열 설명표인지는 서비스가 내용으로 가른다.
export type HubDataset =
  | { kind: "file"; file: File }
  /** 데이터 표가 여럿 — 사람이 고른다 */
  | { kind: "choose"; names: string[] }
  /** 파일 자리에 데이터 표가 없다(열 설명표뿐이거나 다른 꼴) */
  | { kind: "no_table" }
  /** 파일 자리가 비었거나 이 서버가 Hub 에서 받지 않는다 — 알릴 것이 없다 */
  | { kind: "none" }
  | { kind: "failed" }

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
    return { kind: body.state === "no_table" ? "no_table" : "none" }
  } catch {
    return { kind: "failed" }
  }
}
