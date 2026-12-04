// 상세 읽기 길의 본문 → 버전 기록 줄. 순수 함수. 꼴이 틀리면 null(빈 기록으로 보이지 않는다).
export type VersionLine = { key: string; version: string; date: string }

export function versionLines(body: unknown): VersionLine[] | null {
  const versions = (body as { versions?: unknown } | null)?.versions
  if (!Array.isArray(versions)) return null
  const out: VersionLine[] = []
  for (const [i, v] of versions.entries()) {
    const o = (v ?? {}) as { version?: unknown; created_at?: unknown }
    if (typeof o.version !== "string") return null
    out.push({ key: `${i}-${o.version}`, version: o.version, date: typeof o.created_at === "string" ? o.created_at.slice(0, 10) : "—" })
  }
  return out
}
