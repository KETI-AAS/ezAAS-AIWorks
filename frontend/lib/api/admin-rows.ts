/**
 * 서버 전용. 관리 화면의 AAS 표 줄을 DB(RegistryEngine GET /catalog/...)에서 만든다.
 * 상태는 AI 엔진 서빙 명세의 판정(readiness_state)만 쓴다 — 승인 같은 지어낸 값은 없다.
 */
import type { AasRow, AasStatus, AdminLive } from "@/components/admin/admin-dashboard"
import { taskOf } from "@/lib/registry/catalog-adapter"
import { listCatalogDatasets, listCatalogModels, listCatalogPairs } from "@/lib/registry/catalog"
import { datasetEntryId, modelEntryId, pairEntryId } from "@/lib/registry/catalog-ids"
import { datasetNameText } from "@/lib/registry/dataset-name"
import { representativeVersionId } from "@/lib/registry/model-links"
import { versionNames } from "@/lib/registry/later-version"
import { listRegistrations } from "@/lib/registry/registrations"

const NONE = "—"
const day = (iso: string | null) => (iso ? iso.slice(0, 10) : NONE)

function statusOf(readiness: string | null | undefined, prepFailed = false): AasStatus {
  if (readiness === "ready") return "Approved"
  if (prepFailed || (readiness && /fail|block|error|reject/i.test(readiness))) return "Validation Failed"
  return "Pending"
}

export async function loadAdminLive(): Promise<AdminLive> {
  const [models, datasets, pairs, regs] = await Promise.all([
    listCatalogModels(),
    listCatalogDatasets(),
    listCatalogPairs(),
    listRegistrations(),
  ])
  const modelNames = regs.kind === "ok" ? versionNames(regs.items) : {}
  const failed = [models, datasets, pairs].find((r) => r.kind !== "ok")
  if (failed || models.kind !== "ok" || datasets.kind !== "ok" || pairs.kind !== "ok") {
    const message =
      failed?.kind === "unreachable"
        ? "RegistryEngine 서비스에 연결하지 못했습니다."
        : failed?.kind === "error"
          ? `${failed.message} (${failed.code})`
          : "목록을 읽지 못했습니다."
    return { rows: [], counts: { datasets: 0, models: 0, pairs: 0 }, error: message, modelNames }
  }

  const statusByModel = new Map(models.data.map((m) => [m.ai_model_id, statusOf(m.serving?.readiness_state, m.prep_failed)]))
  const taskByModel = new Map(models.data.map((m) => [m.ai_model_id, taskOf(m.task_type)]))

  const rows: AasRow[] = [
    ...datasets.data.map((d) => ({
      id: `ds-${d.ai_dataset_id}`,
      name: datasetNameText(d.name),
      type: "AI Dataset" as const,
      task: taskOf(d.task_type),
      version: d.version?.version ?? NONE,
      author: d.contact.NameOfContact ?? NONE,
      registeredAt: day(d.created_at),
      // 데이터셋은 엔진 판정이 없다 — 쓰는 쌍이 있으면 등록 끝(Approved), 없으면 대기
      status: (d.pair_count > 0 ? "Approved" : "Pending") as AasStatus,
      href: `/datasets/${datasetEntryId(d.ai_dataset_id)}`,
    })),
    ...models.data.map((m) => ({
      id: `ml-${m.ai_model_id}`,
      name: m.name,
      type: "AI Model" as const,
      task: taskOf(m.task_type),
      version: m.latest_version?.version ?? NONE,
      author: NONE,
      registeredAt: day(m.created_at),
      status: statusByModel.get(m.ai_model_id) ?? statusOf(null),
      href: `/models/${modelEntryId(representativeVersionId(m))}`,
    })),
    ...pairs.data.map((p) => ({
      id: `ap-${p.aas_composition_id}`,
      name: `${datasetNameText(p.dataset_name)} → ${p.model_name}`,
      type: "AI Asset Pair" as const,
      task: taskByModel.get(p.ai_model_id) ?? taskOf(null),
      version: p.aas_version_label ?? NONE,
      author: NONE,
      registeredAt: day(p.created_at),
      status: statusByModel.get(p.ai_model_id) ?? statusOf(null),
      href: `/pairs/${pairEntryId(p.aas_composition_id)}`,
    })),
  ]
  return { rows, counts: { datasets: datasets.data.length, models: models.data.length, pairs: pairs.data.length }, modelNames }
}
