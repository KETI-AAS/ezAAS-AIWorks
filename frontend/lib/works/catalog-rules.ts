import type { Catalog, Dataset, SourceFields } from "@/lib/data-source/contract"
import { inferenceView } from "@/lib/works/inference-entry"
import { DATA_CATEGORY_BY_TYPE } from "@/lib/works/hub-register-fields"

/** 찾아보기 한 화면의 줄 만들기 · 거르기. 그리는 일은 components/works/explore.tsx. */
export type Mode = "models" | "datasets" | "pairs"

export type FacetKey = "task" | "dataType" | "industry" | "inference"

export type Row = {
  id: string
  search: string
  facets: Record<FacetKey, string>
  sortName: string
  /** 데이터셋 줄의 건수. 값이 없으면 null. */
  count: number | null
}

export const FACETS: { key: FacetKey; label: string; modes: Mode[] }[] = [
  { key: "task", label: "적용 Task", modes: ["models", "datasets", "pairs"] },
  { key: "dataType", label: "데이터 유형", modes: ["models", "datasets", "pairs"] },
  { key: "industry", label: "산업 분야", modes: ["models", "datasets", "pairs"] },
  { key: "inference", label: "추론", modes: ["models", "pairs"] },
]

/** 이 탭에 그릴 거르기 묶음. 출처가 산업 분야를 주지 않으면 그 묶음은 없다. */
export function facetsFor(mode: Mode, fields: SourceFields) {
  return FACETS.filter((f) => f.modes.includes(mode) && (f.key !== "industry" || fields.industry))
}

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
      count: null,
      search: [m.name, m.purpose, m.description, ...m.tags].join(" ").toLowerCase(),
      facets: { task: m.task, dataType: DATA_CATEGORY_BY_TYPE[m.dataType], industry: m.industry, inference: ready(m.id) },
    }))
  }
  if (mode === "datasets") {
    return datasets.map((d) => ({
      id: d.id,
      sortName: d.name,
      count: sampleTotal(d.totalSamples),
      search: [d.name, d.aasName ?? "", d.description, ...d.tags].join(" ").toLowerCase(),
      facets: { task: d.task, dataType: DATA_CATEGORY_BY_TYPE[d.dataType], industry: d.industry, inference: "" },
    }))
  }
  return pairs.map((p) => {
    const m = models.find((x) => x.id === p.model.id)
    const dataType = datasets.find((x) => x.id === p.dataset.id)?.dataType ?? m?.dataType
    return {
      id: p.id,
      sortName: p.model.name,
      count: null,
      search: [p.model.name, p.dataset.name, p.dataset.aasName ?? "", p.description].join(" ").toLowerCase(),
      facets: { task: p.task, dataType: dataType ? DATA_CATEGORY_BY_TYPE[dataType] : "", industry: m?.industry ?? "", inference: ready(p.model.id) },
    }
  })
}

export type Selection = Partial<Record<FacetKey, string[]>>

export function matchesSelection(row: Row, sel: Selection, skip?: FacetKey) {
  return (Object.keys(sel) as FacetKey[]).every((k) => k === skip || !sel[k]?.length || sel[k]!.includes(row.facets[k]))
}

export type Sort = "default" | "name" | "count"

/** 건수순은 많은 것부터, 건수를 모르는 줄은 맨 뒤. */
export function sortRows(rows: Row[], sort: Sort): Row[] {
  if (sort === "name") return [...rows].sort((a, b) => a.sortName.localeCompare(b.sortName, "ko"))
  if (sort === "count") return [...rows].sort((a, b) => (b.count ?? -1) - (a.count ?? -1))
  return rows
}

// ---- 값이 없으면 그리지 않는 칸. 계약의 고정값("" · [0, 0, 0] · 0 · 「—」)은 진짜 값이 아니다.

/** `totalSamples` 글 → 수. 「—」 처럼 수가 아니면 null. */
export function sampleTotal(text: string): number | null {
  return /^[0-9][0-9,]*$/.test(text.trim()) ? Number(text.replaceAll(",", "")) : null
}

/** 「12,480건」. 수가 아니면 단위를 붙이지 않는다. */
export function samplesText(text: string): string {
  return sampleTotal(text) === null ? text : `${text}건`
}

export function imageSrc(src: string | null | undefined): string | null {
  return src?.trim() ? src : null
}

/** 라벨 가짓수. 분포가 있으면 분포에서, 없으면 classCount. 둘 다 0 이면 모름. */
export function labelCount(d: Pick<Dataset, "distribution" | "classCount">): number | null {
  const fromRows = d.distribution.filter((c) => c.value > 0).length
  return fromRows || d.classCount || null
}

/** 분할 막대 · 문장에 쓸 비율과 개수. 비율의 합이 0 이면 비율은 없는 것이다. */
export function splitView(d: Pick<Dataset, "splitRatio" | "splitSizes">) {
  const ratio = d.splitRatio.reduce((a, b) => a + b, 0) > 0 ? d.splitRatio : null
  return { ratio, sizes: d.splitSizes ?? null }
}
