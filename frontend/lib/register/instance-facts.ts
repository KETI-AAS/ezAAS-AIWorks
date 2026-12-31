// 등록 화면이 보이는 Instance 정보(이름 · 작성자 · 버전 · 업데이트)를 한 곳에서 정한다 — 2 ~ 4단계가 같은 값을 보이게. 순수 모듈.
import type { AasEnvironment } from "@/lib/aas/aas-types"
import { analyzeAas, extractModelMeta } from "@/lib/aas/extract-metadata"

export type InstanceFacts = { name: string; author: string; version: string; updated_at: string | null }

/** 작성자는 1단계 목록과 같이 Hub 에 올린 사람(uploader_login)이다. AAS 의 제조사 · 수집처를 작성자로 대신 쓰지 않는다 — 모르면 비운다. */
export function instanceFacts(item: { name: string; updated_at: string | null; uploader_login?: string | null }, env: AasEnvironment): InstanceFacts {
  const { submodels } = analyzeAas(env)
  const modelSm = submodels.find((s) => s.autoKind === "model")?.submodel
  const model = modelSm ? extractModelMeta(modelSm) : {}
  return { name: item.name, author: item.uploader_login || "", version: model.version || "", updated_at: item.updated_at }
}

/** AAS 의 판 이름. 등록 서비스 aasx.version_label 과 같은 규칙이다(administration 의 version(.revision), 없으면 1.0). */
export function aasVersionLabel(env: AasEnvironment): string {
  const admin = (env.assetAdministrationShells?.[0] as { administration?: { version?: string; revision?: string } | null } | undefined)?.administration
  if (!admin?.version) return "1.0"
  return admin.revision ? `${admin.version}.${admin.revision}` : admin.version
}
