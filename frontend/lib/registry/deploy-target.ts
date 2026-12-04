// 서버 전용. 추론 화면 id → 화면에 보일 모델 이름과 엔진 판 연결(binding).
// `reg-<판 번호>` 는 등록 서비스에 올린 판이다: 연결 값을 DE_BINDINGS 에서 찾지 않고 등록 서비스 행에서 만든다.
// 그 밖의 id 는 견본(개발 시드) 모델이고 연결은 DE_BINDINGS 그대로다.
import type { Binding } from "@/lib/de/bindings"
import { bindingFor } from "@/lib/de/bindings"
import { getModel } from "@/lib/registry-data"

import { getCatalogModel } from "./catalog"
import { registeredVersionOfLater } from "./later-version"
import { getRegistration } from "./registrations"

const REGISTERED = /^reg-([1-9][0-9]*)$/

export type DeployTarget =
  // registeredVersionId: 등록한 판(첫 판) 번호(뒤 판일 때만 있다 — 없으면 binding 의 판이 등록한 판). 학습으로 생긴 뒤 판이면 binding 의 판과 다르다(0171) — 추론은 뒤 판으로, 예시 입력은 등록한 판의 묶음에서 읽는다.
  | { kind: "registered"; model: { id: string; name: string }; binding: Binding; registeredVersionId?: number; datasetName?: string | null }
  | { kind: "sample"; model: { id: string; name: string }; binding: Binding | null }
  | { kind: "not_found" }
  | { kind: "unavailable"; message: string }

/** 올린 판 id(`reg-<n>`)의 판 번호. 아니면 null. */
export function registeredVersionOf(id: string): number | null {
  const m = REGISTERED.exec(id)
  return m ? Number(m[1]) : null
}

/** 올린 판(reg-<n>)인데 등록 서비스에 그 행이 없다 — 엔진에만 있는 판이다. 추론 화면은 404 대신 안내를 보인다(견본 id 의 없음은 그대로 404). */
export function isUnregisteredDeploy(id: string, target: DeployTarget): boolean {
  return target.kind === "not_found" && registeredVersionOf(id) !== null
}

// 안내 글(작업대를 주소로 바로 연 경우). 글자 하나로 화면 · 시험이 같은 말을 쓴다.
export const UNREGISTERED_MODEL_HEADLINE = "등록되지 않은 모델입니다"
export const UNREGISTERED_MODEL_REASON = "엔진에만 있는 버전이라 이 화면에서 쓸 수 없습니다"

// 등록 읽기는 AAS 파일이 있는 모델만 준다. AAS 없이 짝만 있는 이미지 · 음성 판은 목록 읽기 길의 짝 번호로 잇는다
// (파일 입력이라 묶음의 기준 입력이 필요 없다). 표 입력 판은 지금처럼 등록 행이 있어야 한다.
const FILE_MODALITIES: ReadonlySet<string> = new Set(["image", "audio"])

/** 등록 행 없는 이미지 · 음성 판의 이름 · 짝 번호. 짝이 없거나 다른 입력 종류이거나 읽지 못하면 null(지어내지 않음). */
export async function filePairOf(versionId: number): Promise<{ name: string; compositionId: number } | null> {
  const r = await getCatalogModel(versionId)
  if (r.kind !== "ok" || !r.data.pair || !FILE_MODALITIES.has(r.data.serving?.modality ?? "")) return null
  return { name: r.data.name, compositionId: r.data.pair.aas_composition_id }
}

/** 추론 화면 id 를 모델 이름 · 연결로 푼다. 올린 판은 등록 서비스가 준 짝 번호를 쓴다(지어내지 않음). */
export async function resolveDeployTarget(id: string): Promise<DeployTarget> {
  const versionId = registeredVersionOf(id)
  if (versionId === null) {
    const model = getModel(id)
    if (!model) return { kind: "not_found" }
    return { kind: "sample", model: { id: model.id, name: model.name }, binding: bindingFor(id) }
  }
  const r = await getRegistration(versionId)
  if (r.kind === "not_found") {
    const pair = await filePairOf(versionId)
    if (!pair) return { kind: "not_found" }
    return { kind: "registered", model: { id, name: pair.name }, binding: { versionId, compositionId: pair.compositionId } }
  }
  if (r.kind === "unreachable") return { kind: "unavailable", message: "등록 서버에 연결하지 못해 등록한 모델 버전을 불러오지 못했습니다" }
  if (r.kind === "error") return { kind: "unavailable", message: `등록 서버 오류(${r.code})` }
  const later = registeredVersionOfLater(r.item)
  return {
    kind: "registered",
    model: { id, name: r.item.name },
    binding: { versionId: r.item.ai_model_version_id, compositionId: r.item.aas_composition_id },
    // 걸음 ① 띠 머리의 데이터셋 이름(등록 행이 이미 준 값 — 새 읽기 없음)
    datasetName: r.item.dataset?.name ?? null,
    ...(later !== null ? { registeredVersionId: later } : {}),
  }
}
