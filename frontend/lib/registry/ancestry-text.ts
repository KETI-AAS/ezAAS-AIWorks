// 바탕 모델 계보 한 줄(0259)의 글 — 순수 함수. 다섯 곳(모델 상세 · AI 페어 상세 · 학습 1 · 7단계 · 목록 카드)이 이것만 쓴다.
// 예: 「바탕 모델 Qwen2.5-7B · 바로 위 B (버전 12) · 3대째 · 맨 처음 A (버전 7)」.
import type { CatalogAncestry } from "./catalog-types"
import { modelHref } from "./model-links"

/** 글 조각 하나. href 가 있으면 링크로 그린다(짧은 줄은 카드 전체가 링크 · 단추라 링크를 만들지 않는다). */
export type AncestryPart = { text: string; href?: string }
/** 「 · 」 로 이을 마디. 마디 안의 조각은 붙여 그린다. */
export type AncestrySegment = AncestryPart[]

export const NO_BASE_MODEL = "적힌 것 없음"
const NONE_FROM_SCRATCH = "없음 — 처음부터 학습"
const GONE = "지워진 모델"

/** 세대 글. 위 기록이 끊겼으면 센 데까지라 「이상」. */
export function generationText(generation: number, broken: boolean): string {
  return broken ? `${generation}대째 이상(위 기록 끊김)` : `${generation}대째`
}

function modelRef(m: { ai_model_version_id: number; model_name: string | null }, link: boolean): AncestryPart[] {
  const name: AncestryPart = m.model_name ? { text: m.model_name, ...(link ? { href: modelHref(m.ai_model_version_id) } : {}) } : { text: GONE }
  return [name, { text: ` (버전 ${m.ai_model_version_id})` }]
}

/** 처음부터 학습한 뿌리 모델: 「이름 (버전 n · 처음부터 학습)」. */
function scratchRoot(m: { ai_model_version_id: number; model_name: string | null }, link: boolean): AncestryPart[] {
  return [modelRef(m, link)[0], { text: ` (버전 ${m.ai_model_version_id} · 처음부터 학습)` }]
}

/** 짧은 줄(목록 카드 · 학습 1단계 카드)을 그릴 만한가 — 처음 등록하고 바탕 모델도 안 적힌 모델은 카드에 줄을 두지 않는다. */
export function ancestryWorthShowing(a: CatalogAncestry): boolean {
  return a.generation > 1 || a.base_model !== null || a.from_scratch || a.broken
}

/** 계보 마디들. compact: 카드용 짧은 줄(링크 · 맨 처음 · 「적힌 것 없음」 없이). */
export function ancestrySegments(a: CatalogAncestry, compact = false): AncestrySegment[] {
  const out: AncestrySegment[] = []
  // 「없음」 뿌리의 자손에게 바탕은 그 뿌리 등록 모델이다. 뿌리 자신(1대째)만 「없음 — 처음부터 학습」
  if (a.root_from_scratch) out.push([{ text: "바탕 모델 " }, ...(compact ? [{ text: `${a.root.model_name ?? GONE} (처음부터 학습)` }] : scratchRoot(a.root, true))])
  else if (a.base_model) out.push([{ text: "바탕 모델 " }, { text: a.base_model.name }])
  else if (a.from_scratch) out.push([{ text: `바탕 모델 ${NONE_FROM_SCRATCH}` }])
  else if (!compact) out.push([{ text: `바탕 모델 ${NO_BASE_MODEL}` }])
  // 1대째인데 끊김 = 학습 기록이 지워졌는데 명판은 바로 위 판을 적은 모델 — 「처음 등록」 이라 하지 않는다
  if (a.generation === 1) {
    // 바탕 모델 마디가 이미 「처음부터 학습」 을 말했으면 되풀이하지 않는다
    if (!a.from_scratch || a.base_model) out.push([{ text: a.from_scratch ? "처음부터 학습한 모델" : a.broken ? "학습에서 나온 모델" : "처음 등록한 모델" }])
  }
  else if (a.parent) out.push(compact ? [{ text: `바로 위 ${a.parent.model_name ?? GONE}` }] : [{ text: "바로 위 " }, ...modelRef(a.parent, true)])
  out.push([{ text: generationText(a.generation, a.broken) }])
  const rootDiffers = a.generation > 1 && !a.root_from_scratch && a.root.ai_model_version_id !== a.parent?.ai_model_version_id
  if (!compact && rootDiffers) out.push([{ text: "맨 처음 " }, ...modelRef(a.root, true)])
  return out
}

/** 마디를 이은 글(시험 · title 속성용). */
export function ancestryText(a: CatalogAncestry, compact = false): string {
  return ancestrySegments(a, compact)
    .map((seg) => seg.map((p) => p.text).join(""))
    .join(" · ")
}

/** 학습 7단계: 출발 모델 버전의 계보에서 학습 결과로 생길 새 모델의 바탕 모델 · 세대. 등록한 뒤 새 버전의 계보와 같다(바탕 모델은 이어 받고 세대 + 1). */
export function nextGeneration(start: CatalogAncestry): { baseModel: string; generation: string } {
  // 출발이 「없음」 뿌리 자신이거나 그 자손이면 새 모델의 바탕은 뿌리 모델이다(1대째의 root 는 자기 자신)
  const rootIsBase = start.root_from_scratch || (start.from_scratch && !start.base_model)
  const baseModel = rootIsBase ? scratchRoot(start.root, false).map((p) => p.text).join("") : (start.base_model?.name ?? NO_BASE_MODEL)
  return { baseModel, generation: generationText(start.generation + 1, start.broken) }
}
