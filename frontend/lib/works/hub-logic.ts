/**
 * 등록 화면이 그릴 때 쓰는 순수 함수 · 라벨. 브라우저로 가는 코드라서 견본 줄(hub-instances)과 파일을 나눴다.
 */
import type { AssetState, Group, HubInstance } from "@/lib/works/hub-instances"
import { requiredFields, validateDataset, validateModel } from "@/lib/works/hub-register-fields"

export const GROUP_LABEL: Record<Group, string> = { model: "모델", dataset: "데이터셋" }

export function groupsOf(inst: HubInstance): Group[] {
  return inst.kind === "combined" ? ["model", "dataset"] : [inst.kind]
}

export function errorsOf(group: Group, s: AssetState) {
  return group === "model" ? validateModel(s.model, s.files.model) : validateDataset(s.dataset, s.files.dataset, s.dataCategory)
}

export function readiness(inst: HubInstance, s: AssetState) {
  const groups = groupsOf(inst).map((g) => {
    const errors = errorsOf(g, s)
    const fields = requiredFields(g)
    const missing = fields.filter((f) => errors[f.key])
    return { group: g, total: fields.length, done: fields.length - missing.length, missing, errors }
  })
  const total = groups.reduce((n, g) => n + g.total, 0)
  const done = groups.reduce((n, g) => n + g.done, 0)
  return { groups, total, done, ready: done === total }
}

export function checksOf(inst: HubInstance): { group: Group; name: string }[] {
  return groupsOf(inst).flatMap((g): { group: Group; name: string }[] => {
    if (g === "dataset") return ["압축파일 정적 검사", "데이터 파싱", "AAS 값 비교"].map((name) => ({ group: g, name }))
    const names = ["파일 정적 검사", "모델 로드 검사", "AAS 값 비교"]
    return names.map((name) => ({ group: g, name }))
  })
}

/** Index in `checksOf` where the demo failure stops validation. */
export function failIndex(inst: HubInstance) {
  const checks = checksOf(inst)
  const exact = checks.findIndex((c) => c.group === inst.failure.group && c.name === inst.failure.check)
  if (exact >= 0) return exact
  const lastOfGroup = checks.map((c) => c.group).lastIndexOf(inst.failure.group)
  return lastOfGroup >= 0 ? lastOfGroup : checks.length - 1
}

export function formatSize(bytes: number) {
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1)} GB`
  if (bytes >= 1e6) return `${(bytes / 1e6).toFixed(1)} MB`
  return `${Math.max(1, Math.round(bytes / 1e3))} KB`
}
