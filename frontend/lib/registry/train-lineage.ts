// 출처: develop 535096b frontend/lib/registry/train-lineage.ts 그대로
// registry 0272: 학습으로 생긴 모델 버전의 계보 한 줄 — 순수 함수.
// 등록 서비스 GET /catalog/models/{버전} 의 두 열쇠를 읽는다.
//   lineage[]  (catalog_view.lineage_item)  : 학습이 만든 버전마다 학습 실행 번호 · 바로 위(바탕) 모델 버전 · 그 모델 이름
//   ancestry[] (catalog_view.ancestry_item) : 버전마다 세대 · 맨 처음 모델 버전 · 끊김 — 여러 번 학습한 모델에서만 「맨 처음」 을 더 보인다
// 예: 「바탕 모델 PCB (버전 2) · 학습 실행 1」, 두 번 학습하면 「… · 맨 처음 PCB (버전 2) · 3대째」.
// 곁 정보라 꼴이 틀린 줄은 버린다(그 때문에 상세를 못 읽는 일이 없게). 옛 응답(열쇠 없음)은 빈 목록.
import { modelHref } from "./model-links"

type Rec = Record<string, unknown>
const rec = (v: unknown): Rec | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : null)
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v : null)
const id = (v: unknown): number | null => (typeof v === "number" && Number.isInteger(v) && v > 0 ? v : null)

export type ModelRef = { versionId: number; modelName: string | null }

/** lineage[] 한 줄: 학습 실행 하나가 만든 모델 버전. base 가 null 이면 바탕 모델 없이(처음부터) 학습한 것. */
export type TrainLineageRow = { versionId: number; trainRunId: number; base: ModelRef | null }
/** ancestry[] 한 줄에서 이 화면이 쓰는 것만. */
export type AncestryRow = { versionId: number; generation: number; root: ModelRef; broken: boolean }

/** 상세에 그릴 한 줄의 재료. 고른 버전이 학습으로 생긴 것일 때만 있다. */
export type TrainLineage = {
  trainRunId: number
  base: ModelRef | null
  /** 세대(맨 처음 = 1). ancestry 가 없는 응답이면 null. */
  generation: number | null
  /** 맨 처음 모델 버전 — 바탕 모델과 다를 때(두 번 이상 학습)만. */
  root: ModelRef | null
  broken: boolean
}

function ref(v: unknown): ModelRef | null {
  const r = rec(v)
  const vid = id(r?.ai_model_version_id)
  return vid === null ? null : { versionId: vid, modelName: str(r?.model_name) }
}

export function parseTrainLineage(v: unknown): TrainLineageRow[] {
  return (Array.isArray(v) ? v : []).flatMap((x) => {
    const r = rec(x)
    const [vid, run] = [id(r?.ai_model_version_id), id(r?.train_run_id)]
    if (!r || vid === null || run === null) return []
    return [{ versionId: vid, trainRunId: run, base: r.base === null ? null : ref(r.base) }]
  })
}

export function parseAncestry(v: unknown): AncestryRow[] {
  return (Array.isArray(v) ? v : []).flatMap((x) => {
    const r = rec(x)
    const [vid, generation] = [id(r?.ai_model_version_id), id(r?.generation)]
    const root = ref(r?.root)
    if (!r || vid === null || generation === null || !root) return []
    return [{ versionId: vid, generation, root, broken: r.broken === true }]
  })
}

/** 고른 버전의 계보. 그 버전이 학습으로 생긴 게 아니면(lineage 에 그 버전 줄이 없으면) null. */
export function trainLineageFor(versionId: number, lineage: TrainLineageRow[], ancestry: AncestryRow[]): TrainLineage | null {
  const row = lineage.find((l) => l.versionId === versionId)
  if (!row) return null
  const a = ancestry.find((x) => x.versionId === versionId) ?? null
  const rootDiffers = a !== null && a.generation > 2 && a.root.versionId !== row.base?.versionId
  return { trainRunId: row.trainRunId, base: row.base, generation: a?.generation ?? null, root: rootDiffers ? a.root : null, broken: a?.broken ?? false }
}

/** 글 조각. href 가 있으면 링크로 그린다. */
export type LineagePart = { text: string; href?: string }

const GONE = "지워진 모델"

function refParts(m: ModelRef): LineagePart[] {
  const name: LineagePart = m.modelName ? { text: m.modelName, href: modelHref(m.versionId) } : { text: GONE }
  return [name, { text: ` (버전 ${m.versionId})` }]
}

/** 「 · 」 로 이을 마디들. */
export function trainLineageSegments(l: TrainLineage): LineagePart[][] {
  const out: LineagePart[][] = []
  out.push(l.base ? [{ text: "바탕 모델 " }, ...refParts(l.base)] : [{ text: "바탕 모델 없음(처음부터 학습)" }])
  out.push([{ text: `학습 실행 ${l.trainRunId}` }])
  if (l.root) out.push([{ text: "맨 처음 " }, ...refParts(l.root)])
  if (l.generation !== null && (l.generation > 2 || l.broken)) {
    out.push([{ text: l.broken ? `${l.generation}대째 이상(위 기록 끊김)` : `${l.generation}대째` }])
  }
  return out
}

/** 마디를 이은 글(시험 · title 속성용). */
export function trainLineageText(l: TrainLineage): string {
  return trainLineageSegments(l)
    .map((seg) => seg.map((p) => p.text).join(""))
    .join(" · ")
}
