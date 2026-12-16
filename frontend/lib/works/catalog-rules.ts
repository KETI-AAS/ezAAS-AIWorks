import type { Catalog } from "@/lib/data-source/contract"
import { inferenceView } from "@/lib/works/inference-entry"
import { DATA_CATEGORY_BY_TYPE } from "@/lib/works/register-fields"

/** 찾아보기 한 화면의 줄 만들기 · 거르기. 그리는 일은 components/works/explore.tsx. */
export type Mode = "models" | "datasets" | "pairs"

export type FacetKey = "task" | "dataType" | "industry" | "inference"

export type Row = {
  id: string
  search: string
  facets: Record<FacetKey, string>
  sortName: string
}

export const FACETS: { key: FacetKey; label: string; modes: Mode[] }[] = [
  { key: "task", label: "적용 Task", modes: ["models", "datasets", "pairs"] },
  { key: "dataType", label: "데이터 유형", modes: ["models", "datasets", "pairs"] },
  { key: "industry", label: "산업 분야", modes: ["models", "datasets", "pairs"] },
  { key: "inference", label: "추론", modes: ["models", "pairs"] },
]

type Rows = Pick<Catalog, "models" | "datasets" | "pairs" | "inference">

export function buildRows(mode: Mode, { models, datasets, pairs, inference }: Rows): Row[] {
  // 거르기 값은 「추론 가능」 하나. 준비 안 됨 · 모름은 값이 없다.
  const ready = (modelId: string) => {
    const view = inferenceView(inference[modelId])
    return view?.ready ? view.label : ""
  }
  if (mode === "models") {
    return models.map((m) => ({
      id: m.id,
      sortName: m.name,
      search: [m.name, m.purpose, m.description, ...m.tags].join(" ").toLowerCase(),
      facets: { task: m.task, dataType: DATA_CATEGORY_BY_TYPE[m.dataType], industry: m.industry, inference: ready(m.id) },
    }))
  }
  if (mode === "datasets") {
    return datasets.map((d) => ({
      id: d.id,
      sortName: d.name,
      search: [d.name, d.description, ...d.tags].join(" ").toLowerCase(),
      facets: { task: d.task, dataType: DATA_CATEGORY_BY_TYPE[d.dataType], industry: d.industry, inference: "" },
    }))
  }
  return pairs.map((p) => {
    const m = models.find((x) => x.id === p.model.id)
    const dataType = datasets.find((x) => x.id === p.dataset.id)?.dataType ?? m?.dataType
    return {
      id: p.id,
      sortName: p.model.name,
      search: [p.model.name, p.dataset.name, p.description].join(" ").toLowerCase(),
      facets: { task: p.task, dataType: dataType ? DATA_CATEGORY_BY_TYPE[dataType] : "", industry: m?.industry ?? "", inference: ready(p.model.id) },
    }
  })
}

export type Selection = Partial<Record<FacetKey, string[]>>

export function matchesSelection(row: Row, sel: Selection, skip?: FacetKey) {
  return (Object.keys(sel) as FacetKey[]).every((k) => k === skip || !sel[k]?.length || sel[k]!.includes(row.facets[k]))
}
