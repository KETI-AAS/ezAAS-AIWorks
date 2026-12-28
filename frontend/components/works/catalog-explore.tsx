import { Explore } from "@/components/works/explore"
import { loadCatalogDatasets, loadCatalogModels, loadCatalogPairs } from "@/lib/api/registry-engine-catalog"
import { isRegistryEngineLive } from "@/lib/config"
import { TASK_TYPES } from "@/lib/works/register-fields"
import type { TaskType } from "@/lib/works/ver2-registry-data"

export async function CatalogExplore({ mode, task }: { mode: "pairs" | "models" | "datasets"; task?: string }) {
  const initialTask = TASK_TYPES.includes(task as TaskType) ? (task as TaskType) : null
  if (!isRegistryEngineLive()) return <Explore mode={mode} initialTask={initialTask} models={[]} datasets={[]} assetPairs={[]} catalogError="백엔드 연결 설정이 필요합니다." />

  const [result, linkedModels] = await Promise.all([
    mode === "pairs" ? loadCatalogPairs() : mode === "models" ? loadCatalogModels() : loadCatalogDatasets(),
    mode === "datasets" ? loadCatalogModels() : null,
  ])
  if (!result.ok) {
    return <Explore mode={mode} initialTask={initialTask} models={[]} datasets={[]} assetPairs={[]} catalogError={result.message} />
  }
  const data = result.data
  return (
    <Explore
      mode={mode}
      initialTask={initialTask}
      models={"models" in data ? data.models : linkedModels?.ok ? linkedModels.data.models : []}
      datasets={"datasets" in data ? data.datasets : []}
      assetPairs={"pairs" in data ? data.pairs : []}
      inference={"inference" in data ? data.inference : undefined}
      catalogError={linkedModels && !linkedModels.ok ? linkedModels.message : undefined}
    />
  )
}
