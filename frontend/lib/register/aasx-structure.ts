// AASX 올리기(서버) 응답에 실린 AAS 구조(environment)를 옛 트리 뷰어 · 옛 추출 함수가 읽는 모양으로 꺼낸다.
// 서버가 같은 검사에서 읽은 값을 AAS JSON 그대로 주므로 옮기지 않는다 — 꼴이 맞는지만 보고 그대로 돌려준다.
// 구조가 없으면(응답 상한을 넘어 서버가 싣지 않았거나, 구조를 아직 모르는 서버) null: 화면은 미리 보기 줄만 보이고 가짜 구조는 그리지 않는다.
import type { AasEnvironment } from "@/lib/aas/aas-types"
import type { AasxUploaded } from "@/lib/register/client"

export function structureOf(uploaded: AasxUploaded): AasEnvironment | null {
  const env = (uploaded as { environment?: unknown }).environment
  if (!env || typeof env !== "object") return null
  const e = env as Record<string, unknown>
  if (!Array.isArray(e.assetAdministrationShells) || !Array.isArray(e.submodels)) return null
  return env as AasEnvironment
}

/** 서버가 구조를 응답 상한 때문에 싣지 않았다고 알렸는가(그래서 구조 보기 자리에 까닭을 보인다). */
export const structureOmitted = (uploaded: AasxUploaded): boolean =>
  (uploaded as { environment_omitted?: unknown }).environment_omitted === "too_large"
