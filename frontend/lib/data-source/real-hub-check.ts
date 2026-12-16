// 출처: develop 535096b frontend/lib/register/hub-client.ts:79-93 의 checkList · checkEnvironment 를 옮김(브라우저용 get 은 옮기지 않음).
// 서비스 응답 꼴 검사. 틀리면 무엇이 틀렸는지 짧은 낱말을 돌려주고, 맞으면 null.
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v)

export function checkList(v: unknown): string | null {
  if (!isObj(v) || !Array.isArray(v.items) || typeof v.total !== "number" || typeof v.total_not_deleted !== "number" || !isObj(v.sync)) return "목록"
  for (const it of v.items) {
    if (!isObj(it) || typeof it.instance_key !== "number" || typeof it.name !== "string" || !Array.isArray(it.contains)) return "목록 줄"
  }
  return null
}

export function checkEnvironment(v: unknown): string | null {
  if (!isObj(v) || typeof v.instance_key !== "number") return "구조"
  if (v.environment === null) return v.environment_omitted === "too_large" ? null : "구조 없음의 까닭"
  const e = v.environment
  if (!isObj(e) || !Array.isArray(e.assetAdministrationShells) || !Array.isArray(e.submodels)) return "구조"
  return null
}
