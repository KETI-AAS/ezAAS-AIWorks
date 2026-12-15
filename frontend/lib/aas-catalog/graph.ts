// AAS 관계 보기의 점 · 선을 만들고 자리를 잡는다 — 순수 함수.
//
// 점과 선의 종류는 나중에 온톨로지(지식그래프)로 옮길 때의 클래스 · 관계 이름과 1:1 로 맞춘다(NODE_TYPE · EDGE_TYPE).
// 화면은 왼쪽 → 오른쪽으로 「원천 데이터 → 표준 데이터 → 데이터셋 AAS → (열 의미) → 모델 AAS → 학습 조합 → 등록 데이터셋 · 모델 버전」 순서로 그린다.
import { aasLabel, platformVersionId, UNLINKED_HUB } from "./group"
import type { AasCatalog, AasHub } from "./types"

export type NodeKind =
  | "source"
  | "standard"
  | "datasetAas"
  | "concept"
  | "modelAas"
  | "pair"
  | "registeredDataset"
  | "modelVersion"

export type EdgeKind =
  | "standardized"
  | "prepared"
  | "preparedFor"
  | "hasMeaning"
  | "meaningOf"
  | "combines"
  | "trainsOn"
  | "trainsModel"
  | "trainedInto"
  | "nextVersion"

export const NODE_KIND: Record<NodeKind, { label: string; color: string; column: number; type: string }> = {
  source: {
    label: "원천 데이터",
    color: "var(--muted-foreground)",
    column: 0,
    type: "aiworks:SourceData",
  },
  standard: {
    label: "표준 데이터",
    color: "var(--chart-3)",
    column: 1,
    type: "aiworks:StandardData",
  },
  datasetAas: {
    label: "데이터셋 AAS",
    color: "var(--chart-1)",
    column: 2,
    type: "aiworks:DatasetAAS",
  },
  concept: {
    label: "열 의미",
    color: "var(--chart-5)",
    column: 3,
    type: "aiworks:ColumnConcept",
  },
  modelAas: {
    label: "모델 AAS",
    color: "var(--chart-4)",
    column: 4,
    type: "aiworks:ModelAAS",
  },
  pair: {
    label: "학습 조합",
    color: "var(--success)",
    column: 5,
    type: "aiworks:TrainingCombination",
  },
  registeredDataset: {
    label: "등록 데이터셋",
    color: "var(--chart-2)",
    column: 6,
    type: "aiworks:RegisteredDataset",
  },
  modelVersion: {
    label: "모델 버전",
    color: "var(--warning)",
    column: 6,
    type: "aiworks:ModelVersion",
  },
}

export const EDGE_KIND: Record<EdgeKind, { label: string; type: string }> = {
  standardized: {
    label: "열 맞추기 · 공통 전처리",
    type: "aiworks:standardizedInto",
  },
  prepared: { label: "특화 전처리", type: "aiworks:preparedInto" },
  preparedFor: { label: "이 모델용 데이터", type: "aiworks:preparedFor" },
  hasMeaning: { label: "열의 뜻", type: "aiworks:hasColumnMeaning" },
  meaningOf: { label: "모델 입력 · 출력", type: "aiworks:meaningOfModelIO" },
  combines: {
    label: "학습 조합으로 묶음",
    type: "aiworks:hasTrainingCombination",
  },
  trainsOn: { label: "학습 데이터", type: "aiworks:trainsOn" },
  trainsModel: { label: "모델", type: "aiworks:trainsModel" },
  trainedInto: { label: "학습으로 만든 버전", type: "aiworks:trainedInto" },
  nextVersion: { label: "다음 버전", type: "aiworks:nextVersion" },
}

/** 열 번호 → 열 머리 글. */
export const COLUMN_LABEL = [
  "원천 데이터",
  "표준 데이터",
  "데이터셋 AAS",
  "열 의미",
  "모델 AAS",
  "학습 조합",
  "등록 데이터셋 · 모델 버전",
]

export type GraphDetail = { label: string; value: string }

export type GraphNode = {
  id: string
  kind: NodeKind
  label: string
  sub: string | null
  href: string | null
  /** 이 점이 처음 나온 모델 AAS 묶음의 순번(자리 잡기의 첫 기준) */
  hubIndex: number
  details: GraphDetail[]
}

export type GraphEdge = {
  id: string
  source: string
  target: string
  kind: EdgeKind
}

export type AasGraph = { nodes: GraphNode[]; edges: GraphEdge[] }

export type GraphOptions = {
  /** 원천 · 표준 데이터(데이터 이력)를 그린다 */
  lineage: boolean
  /** 데이터셋 열의 뜻(semanticId 의 Concept)을 그린다 */
  concepts: boolean
  /** 이 모델 AAS 묶음만 그린다. 비우면 모두. */
  hub?: string | null
}

/** 카탈로그 화면의 묶음 앵커(관계 보기에서 모델 AAS 점을 누르면 그 자리로 간다). */
export function hubAnchor(aasId: string): string {
  if (aasId === UNLINKED_HUB) return "hub-unlinked"
  return `hub-${aasLabel(aasId)
    .label.toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")}`
}

/** s3://legacy/up_123/original/ → up_123 · s3://standard/reg-1/bld_9/data.csv → bld_9 */
export function uriKey(uri: string): string {
  const parts = uri
    .replace(/^[a-z0-9]+:\/\//i, "")
    .split("/")
    .filter(Boolean)
  const id = parts.find((p) => /^(up|bld|ard)_/.test(p))
  return id ?? parts[parts.length - 1] ?? uri
}

const fmtCount = (n: number | null) => (n === null ? null : `${n.toLocaleString("ko-KR")}행`)

export function buildAasGraph(catalog: AasCatalog, opts: GraphOptions): AasGraph {
  const nodes = new Map<string, GraphNode>()
  const edges = new Map<string, GraphEdge>()
  const addNode = (n: GraphNode) => {
    if (!nodes.has(n.id)) nodes.set(n.id, n)
  }
  const addEdge = (source: string, target: string, kind: EdgeKind) => {
    const id = `${source}->${target}:${kind}`
    if (!edges.has(id)) edges.set(id, { id, source, target, kind })
  }

  const hubs = catalog.hubs.filter((h) => !opts.hub || h.aasId === opts.hub)
  hubs.forEach((h, hubIndex) => addHub(h, hubIndex))

  function addHub(h: AasHub, hubIndex: number) {
    const aasNode = `aas:${h.aasId || "unlinked"}`
    addNode({
      id: aasNode,
      kind: "modelAas",
      label: h.label,
      sub: h.aasId ? (h.versionLabel ? `모델 AAS · 버전 ${h.versionLabel}` : "모델 AAS") : "모델 AAS 없음",
      href: `/aas#${hubAnchor(h.aasId)}`,
      hubIndex,
      details: [
        ...(h.aasId ? [{ label: "AAS 식별자", value: h.aasId }] : []),
        { label: "데이터셋 AAS", value: `${h.datasetAas.length}개` },
        { label: "학습 조합", value: `${h.pairs.length}개` },
        { label: "등록 모델", value: `${h.models.length}개` },
      ],
    })

    for (const d of h.datasetAas) {
      const dsNode = `ds:${d.datasetId}`
      const vid = platformVersionId(d.platformModelId)
      addNode({
        id: dsNode,
        kind: "datasetAas",
        label: d.name,
        sub:
          [fmtCount(d.recordCount), d.specVersion ? `열 맞추기 결과 버전 ${d.specVersion}` : null]
            .filter(Boolean)
            .join(" · ") || null,
        href: `/aas/datasets/${encodeURIComponent(d.datasetId)}`,
        hubIndex,
        details: [
          { label: "AAS 식별자", value: d.aasId },
          ...(d.recordCount !== null ? [{ label: "행 수", value: fmtCount(d.recordCount)! }] : []),
          ...(d.inputFeatures.length ? [{ label: "입력 열", value: d.inputFeatures.join(", ") }] : []),
          ...(d.targetVariable ? [{ label: "정답 열", value: d.targetVariable }] : []),
          ...(vid !== null ? [{ label: "대상 모델 버전", value: d.platformModelId! }] : []),
          ...(d.createdAt
            ? [
                {
                  label: "만든 때",
                  value: d.createdAt.slice(0, 16).replace("T", " "),
                },
              ]
            : []),
        ],
      })
      addEdge(dsNode, aasNode, "preparedFor")

      if (opts.lineage) {
        const stdNode = d.standardUri ? `std:${d.standardUri}` : null
        const srcNode = d.sourceUri ? `src:${d.sourceUri}` : null
        if (stdNode && d.standardUri) {
          addNode({
            id: stdNode,
            kind: "standard",
            label: uriKey(d.standardUri),
            sub: "표준 데이터",
            href: null,
            hubIndex,
            details: [{ label: "저장 위치", value: d.standardUri }],
          })
          addEdge(stdNode, dsNode, "prepared")
        }
        if (srcNode && d.sourceUri) {
          addNode({
            id: srcNode,
            kind: "source",
            label: uriKey(d.sourceUri),
            sub: "원천 데이터",
            href: null,
            hubIndex,
            details: [{ label: "저장 위치", value: d.sourceUri }],
          })
          addEdge(srcNode, stdNode ?? dsNode, stdNode ? "standardized" : "prepared")
        }
      }

      if (opts.concepts) {
        for (const c of catalog.conceptsByDataset?.[d.datasetId] ?? []) {
          const ccNode = `cc:${c.concept.toLowerCase()}`
          addNode({
            id: ccNode,
            kind: "concept",
            label: c.concept,
            sub: c.role === "target" ? "정답 열의 뜻" : "입력 열의 뜻",
            href: null,
            hubIndex,
            details: [
              { label: "열 이름", value: c.column },
              ...(c.semanticId ? [{ label: "semanticId", value: c.semanticId }] : []),
            ],
          })
          addEdge(dsNode, ccNode, "hasMeaning")
          addEdge(ccNode, aasNode, "meaningOf")
        }
      }
    }

    for (const p of h.pairs) {
      const pairNode = `pair:${p.compositionId}`
      addNode({
        id: pairNode,
        kind: "pair",
        label: `${p.modelName} + ${p.datasetName}`,
        sub: "학습 조합",
        href: `/pairs/regp-${p.compositionId}`,
        hubIndex,
        details: [
          { label: "모델", value: p.modelName },
          { label: "데이터셋", value: p.datasetName },
        ],
      })
      addEdge(aasNode, pairNode, "combines")
      const rd = h.registeredDatasets.find((d) => d.aiDatasetId === p.aiDatasetId)
      const rdNode = `rds:${p.aiDatasetId}`
      addNode({
        id: rdNode,
        kind: "registeredDataset",
        label: rd?.name ?? p.datasetName,
        sub: "등록 데이터셋",
        href: `/datasets/regd-${p.aiDatasetId}`,
        hubIndex,
        details: rd?.productAasId ? [{ label: "데이터셋 AAS 식별자", value: rd.productAasId }] : [],
      })
      addEdge(pairNode, rdNode, "trainsOn")
      const m = h.models.find((x) => x.aiModelId === p.aiModelId)
      if (m) addEdge(pairNode, `mv:${m.firstVersionId}`, "trainsModel")
    }

    for (const m of h.models) {
      const trainedBy = new Map(m.trained.map((t) => [t.versionId, t]))
      for (const v of m.versions.length
        ? m.versions
        : [{ versionId: m.firstVersionId, version: "?", createdAt: null }]) {
        const t = trainedBy.get(v.versionId)
        addNode({
          id: `mv:${v.versionId}`,
          kind: "modelVersion",
          label: `${m.name} 버전 ${v.version}`,
          sub: t
            ? `학습 실행 ${t.trainRunId}번으로 만듦`
            : v.versionId === m.firstVersionId
              ? "처음 등록한 버전"
              : "등록한 버전",
          href: `/models/reg-${v.versionId}`,
          hubIndex,
          details: [
            { label: "모델", value: m.name },
            { label: "버전", value: v.version },
            ...(v.createdAt
              ? [
                  {
                    label: "만든 때",
                    value: v.createdAt.slice(0, 16).replace("T", " "),
                  },
                ]
              : []),
          ],
        })
        if (t?.baseVersionId) addEdge(`mv:${t.baseVersionId}`, `mv:${v.versionId}`, "trainedInto")
        else if (!t && v.versionId !== m.firstVersionId)
          addEdge(`mv:${m.firstVersionId}`, `mv:${v.versionId}`, "nextVersion")
      }
      // 학습 조합이 없는 모델은 모델 AAS 와 바로 잇지 않는다(잇는 근거가 없다)
    }
  }

  // 양 끝이 모두 있는 선만
  const kept = [...edges.values()].filter((e) => nodes.has(e.source) && nodes.has(e.target))
  return { nodes: [...nodes.values()], edges: kept }
}

/* ------------------------------------------------------------------ 자리 잡기 */

export const NODE_W = 184
export const NODE_H = 46
const ROW_H = 62
const COL_GAP = 64
const PAD_X = 24
const PAD_TOP = 44
const PAD_BOTTOM = 24

export type GraphLayout = {
  pos: Record<string, { x: number; y: number }>
  width: number
  height: number
  columns: { label: string; x: number }[]
}

const KIND_ORDER: NodeKind[] = [
  "source",
  "standard",
  "datasetAas",
  "concept",
  "modelAas",
  "pair",
  "registeredDataset",
  "modelVersion",
]

/** 종류별 열에 놓고, 이웃의 평균 자리(barycenter)로 두 번 정렬해 선이 덜 엇갈리게 한다. 빈 열은 접는다. */
export function layoutGraph(g: AasGraph): GraphLayout {
  const usedCols = [...new Set(g.nodes.map((n) => NODE_KIND[n.kind].column))].sort((a, b) => a - b)
  const colIndex = new Map(usedCols.map((c, i) => [c, i]))
  const cols: GraphNode[][] = usedCols.map(() => [])
  for (const n of g.nodes) cols[colIndex.get(NODE_KIND[n.kind].column)!].push(n)

  for (const col of cols) {
    col.sort(
      (a, b) =>
        a.hubIndex - b.hubIndex ||
        KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) ||
        a.label.localeCompare(b.label),
    )
  }

  const neighbors = new Map<string, string[]>()
  for (const e of g.edges) {
    neighbors.set(e.source, [...(neighbors.get(e.source) ?? []), e.target])
    neighbors.set(e.target, [...(neighbors.get(e.target) ?? []), e.source])
  }
  const colOf = new Map<string, number>()
  cols.forEach((col, i) => col.forEach((n) => colOf.set(n.id, i)))

  const rank = new Map<string, number>()
  const reRank = () => cols.forEach((col) => col.forEach((n, i) => rank.set(n.id, i / Math.max(1, col.length - 1))))
  reRank()

  const sweep = (order: number[], side: (c: number, other: number) => boolean) => {
    for (const c of order) {
      const score = new Map<string, number>()
      for (const n of cols[c]) {
        const ns = (neighbors.get(n.id) ?? []).filter((m) => side(c, colOf.get(m) ?? c))
        score.set(n.id, ns.length ? ns.reduce((s, m) => s + (rank.get(m) ?? 0), 0) / ns.length : rank.get(n.id) ?? 0)
      }
      cols[c].sort((a, b) => score.get(a.id)! - score.get(b.id)!)
      cols[c].forEach((n, i) => rank.set(n.id, i / Math.max(1, cols[c].length - 1)))
    }
  }
  const forward = cols.map((_, i) => i)
  const backward = [...forward].reverse()
  for (let k = 0; k < 2; k++) {
    sweep(forward.slice(1), (c, o) => o < c)
    sweep(backward.slice(1), (c, o) => o > c)
  }

  const maxRows = Math.max(1, ...cols.map((c) => c.length))
  const innerH = maxRows * ROW_H
  const pos: GraphLayout["pos"] = {}
  cols.forEach((col, ci) => {
    const x = PAD_X + ci * (NODE_W + COL_GAP)
    const offset = (innerH - col.length * ROW_H) / 2
    col.forEach((n, ri) => {
      pos[n.id] = {
        x,
        y: PAD_TOP + offset + ri * ROW_H + (ROW_H - NODE_H) / 2,
      }
    })
  })

  return {
    pos,
    width: PAD_X * 2 + usedCols.length * NODE_W + Math.max(0, usedCols.length - 1) * COL_GAP,
    height: PAD_TOP + innerH + PAD_BOTTOM,
    columns: usedCols.map((c, i) => ({
      label: COLUMN_LABEL[c],
      x: PAD_X + i * (NODE_W + COL_GAP),
    })),
  }
}

/* ------------------------------------------------------------------ 내보내기 */

/** 그래프를 온톨로지로 옮기기 쉬운 JSON(점 = 클래스가 붙은 개체, 선 = 관계)으로. */
export function graphToJson(g: AasGraph) {
  return {
    "@context": { aiworks: "urn:ezaas:aiworks:ontology#" },
    nodes: g.nodes.map((n) => ({
      id: n.id,
      type: NODE_KIND[n.kind].type,
      label: n.label,
      properties: Object.fromEntries(n.details.map((d) => [d.label, d.value])),
    })),
    edges: g.edges.map((e) => ({
      source: e.source,
      target: e.target,
      type: EDGE_KIND[e.kind].type,
    })),
  }
}
