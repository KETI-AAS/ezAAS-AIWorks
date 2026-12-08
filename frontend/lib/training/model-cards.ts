// 학습 1단계 「모델 고르기」 카드 줄을 짓는 순수 모듈(서버 · 브라우저 어디서나). 서버 전용 모듈은 부르지 않는다.
// 카탈로그 모델 줄(CatalogModel) + 등록 행(ModelChoices.rows) → 카드 줄. 카드 순서는 카탈로그 순서 그대로다.
import { NONE, toModel } from "@/lib/registry/catalog-adapter"
import { datasetEntryId } from "@/lib/registry/catalog-ids"
import type { CatalogAncestry, CatalogModel } from "@/lib/registry/catalog-types"
import type { Model, TaskType } from "@/lib/registry-data"

export type TrainModelCard = {
  /** 9월 판 카드가 읽는 꼴(toModel). */
  model: Model
  /** 짝 번호(aas_composition_id). 짝이 없으면 null. */
  composition: number | null
  /** 학습에 쓸 모델 판 번호. 등록 행에서 같은 짝의 것을 가져온다. 없으면 null. */
  versionId: number | null
  datasetName: string | null
  datasetHref: string | null
  /** 이 카드를 고를 수 없는 까닭 한 줄. 고를 수 있으면 null. */
  blockReason: string | null
  /** 학습에 쓸 판(versionId)의 바탕 모델 계보(0259). 판이 없으면 대표 버전의 것, 그것도 없으면 null. 7단계가 새 모델의 세대를 여기서 센다. */
  ancestry: CatalogAncestry | null
}

/** 등록 행에서 쓰는 두 칸(train-model-section 의 ModelChoices.rows 와 같은 꼴). 순수 모듈이 부품 파일을 import 하지 않게 여기 둔다. */
export type CardChoiceRow = { composition: number; versionId: number }

export const REASON_NO_PAIR = "이 모델은 AAS 와 AI 페어로 묶이지 않았습니다."
export const REASON_NO_ROW = "학습에 쓸 등록 정보가 없습니다."

export function buildModelCards(catalog: CatalogModel[], rows: readonly CardChoiceRow[] | null): TrainModelCard[] {
  const versionBy = new Map((rows ?? []).map((r) => [r.composition, r.versionId]))
  return catalog.map((m) => {
    const composition = m.pair?.aas_composition_id ?? null
    const versionId = composition === null ? null : (versionBy.get(composition) ?? null)
    const blockReason = composition === null ? REASON_NO_PAIR : versionId === null ? REASON_NO_ROW : null
    const model = toModel(m)
    const ancestry = (versionId === null ? undefined : m.ancestry?.find((a) => a.ai_model_version_id === versionId)) ?? model.ancestry ?? null
    return {
      model,
      composition,
      versionId,
      datasetName: m.dataset?.name ?? null,
      datasetHref: m.dataset ? `/datasets/${datasetEntryId(m.dataset.ai_dataset_id)}` : null,
      blockReason,
      ancestry,
    }
  })
}

/** 설명의 첫 문장. 설명이 없으면 null(그 줄을 그리지 않는다). */
export function firstSentence(text: string): string | null {
  const t = text.trim()
  if (t === "") return null
  const match = t.match(/^.*?[.!?。](\s|$)/)
  return (match ? match[0] : t).trim()
}

/** 화면에 보일 태스크 이름. 모르는 것은 「기타」. */
const TASK_LABEL: Record<TaskType, string> = {
  Regression: "회귀",
  Classification: "분류",
  "Object Detection": "객체 탐지",
  Segmentation: "세그멘테이션",
  OCR: "문자 인식(OCR)",
  "Anomaly Detection": "이상 탐지",
  기타: "기타",
}
export const taskLabel = (task: TaskType): string => TASK_LABEL[task]

export const ALL = "전체"

/** 거르개에 넣을 값 목록. 값이 없는 줄(「—」)은 고를 거리가 아니라 뺀다. 처음 나온 차례. */
export function taskOptions(cards: TrainModelCard[]): TaskType[] {
  return Array.from(new Set(cards.map((c) => c.model.task)))
}
export function frameworkOptions(cards: TrainModelCard[]): string[] {
  return Array.from(new Set(cards.map((c): string => c.model.framework))).filter((f) => f !== NONE)
}

/** 찾기 · 문제 종류 · 프레임워크 거르개. 찾기는 이름 · 문제 종류 · 프레임워크 · 태그에서 대소문자 없이. */
export function filterCards(cards: TrainModelCard[], query: string, task: string, framework: string): TrainModelCard[] {
  const q = query.trim().toLowerCase()
  return cards.filter(({ model: m }) => {
    const hay = `${m.name} ${taskLabel(m.task)} ${m.framework} ${m.tags.join(" ")}`.toLowerCase()
    return (q === "" || hay.includes(q)) && (task === ALL || m.task === task) && (framework === ALL || m.framework === framework)
  })
}
