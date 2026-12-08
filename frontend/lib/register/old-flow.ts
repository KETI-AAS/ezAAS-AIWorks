// 옛 등록 세 단계에서 「등록」을 켜는 조건과 진짜 요청 몸통. React 없음.
// 진짜 길(registerModel)은 허브 인스턴스 키 · 모델 이름 · 작업 종류 · 파이썬 판 · 추론 세 칸(입력 종류 · 출력 대상 · 출력 이름) · 모델 개요 · 키워드 · 공개 범위 · 모델 묶음(.zip) 만 받는다.
import { inferenceFieldsGap, type InferenceCheck } from "@/lib/aas/ai-submodel"
import type { AasxSource, RegisterInput } from "@/lib/register/client"
import type { InferenceFieldsBody } from "@/lib/register/inference-fields"
import { keywordsGap, summaryGap } from "@/lib/register/model-card"
import type { SlotValues } from "@/lib/register/request-slots"
import type { FieldId } from "@/lib/register/step2-fields"

// 모델 묶음(.zip)을 받을 수 있는 옛 「모델 자산 유형」. 그 밖의 유형(가중치 · 체크포인트 · 런타임 · 컨테이너 · 외부 참조)은 진짜 길이 못 받는다.
export const ZIP_ASSET_TYPES = ["package", "adapter", "graph"] as const
/** 등록할 수 있는 유형인가 — 고르기 목록이 나머지를 꺼 두고(0256 감사 15), 등록 문이 다시 막는다. */
export const isRegistrableAsset = (assetType: string): boolean => (ZIP_ASSET_TYPES as readonly string[]).includes(assetType)

// 모델 자산 유형 칸의 처음 값. 등록할 수 있는 유형(ZIP_ASSET_TYPES)이어야 처음부터 「등록」 길이 막히지 않는다.
export const INITIAL_MODEL_ASSET_TYPE = "package" as const

// 2 단계 데이터셋 칸이 다 찼는지.
// visibility 는 「공개 범위」 고르기의 낱말(공개 · 비공개). 개요 · 키워드가 저장 상한을 넘으면 다음으로 못 간다(등록 뒤 저장이 400 으로 끝나지 않게).
// fileName: 고른 학습 데이터셋 파일 이름(0221 · 사람 결정으로 필수). 이 칸을 넘기는 부름(string | null)만 파일을 본다 — 넘기지 않는 옛 부름은 지금과 같다.
export type DatasetStepInput = { title: string; detailType: string; task: string; visibility: string; summary: string; keywords: string; fileName?: string | null }

export function datasetStepComplete(d: DatasetStepInput): boolean {
  if (d.fileName !== undefined && !d.fileName?.trim()) return false
  return Boolean(d.title.trim() && d.detailType && d.task && d.visibility && d.summary.trim() && d.keywords.trim() && !summaryGap(d.summary) && !keywordsGap(d.keywords))
}

export type GateInput = {
  source: "sample" | "hub" | null
  hubKey?: string | null // 허브 목록에서 고른 인스턴스 키. 있으면 서비스가 서버2 에 동기화된 Hub 자료로 AASX 를 만들어 등록한다
  assetType: string
  assetLabel: string
  fileName: string | null
  // 2 단계 모델 묶음(세 칸 또는 zip)의 고른 순간 점검에서 남은 까닭(0226). 있으면 그 글로 막는다.
  bundleGap?: string | null
  title: string
  task: string
  inference: InferenceCheck // 추론에 필요한 칸(비면 등록 못 함)
  summary?: string // 모델 개요 · 키워드 — 저장 상한을 넘으면 등록 못 함(서비스가 400)
  keywords?: string
  // 고른 학습 데이터셋 파일 이름(필수). null · 빈 글이면 막는다(0221 · 0224 가 필수 형으로 좁힘)
  datasetFileName: string | null
  // 켜진 2 단계 칸(칸 목록 step2-fields 의 enabledFieldIds). 끈 칸의 저장 상한은 보지 않는다 — 없으면 모든 칸이 켜진 것으로 본다(옛 부름과 같다)
  fields?: ReadonlySet<FieldId>
}

export const DATASET_FILE_REASON = "학습 데이터셋 파일을 올려야 등록할 수 있습니다."

export type Gate = { ok: true } | { ok: false; reason: string }

export const SAMPLE_REASON = "예시 자료는 등록할 수 없습니다 — AAS 허브에서 AAS 를 골라 주세요."

export const NOT_HUB_REASON = "AAS 허브에서 AAS 를 골라야 등록할 수 있습니다."

export function registerGate(i: GateInput): Gate {
  if (i.source === "sample") return { ok: false, reason: SAMPLE_REASON }
  if (i.source !== "hub" || !i.hubKey) return { ok: false, reason: NOT_HUB_REASON }
  if (!(ZIP_ASSET_TYPES as readonly string[]).includes(i.assetType)) {
    return {
      ok: false,
      reason: `「${i.assetLabel}」 유형은 아직 등록하지 못합니다 — .zip 으로 올리는 모델 패키지 · 어댑터 · 실행 그래프를 고르세요.`,
    }
  }
  if (i.bundleGap) return { ok: false, reason: i.bundleGap }
  if (!i.fileName || !i.fileName.toLowerCase().endsWith(".zip")) return { ok: false, reason: "모델 파일은 .zip 만 등록할 수 있습니다." }
  if (!i.title.trim()) return { ok: false, reason: "모델 제목이 있어야 등록할 수 있습니다." }
  if (!i.task) return { ok: false, reason: "문제 유형 (Problem type) 에서 분류 / 회귀를 골라야 등록할 수 있습니다." } // 태스크는 문제 유형에서 계산한다 — 비면 문제 유형이 비었다
  const on = (id: FieldId) => !i.fields || i.fields.has(id)
  const gap = (on("summary") ? summaryGap(i.summary ?? "") : null) ?? (on("keywords") ? keywordsGap(i.keywords ?? "") : null) ?? inferenceFieldsGap(i.inference)
  if (gap) return { ok: false, reason: gap }
  if (!i.datasetFileName?.trim()) return { ok: false, reason: DATASET_FILE_REASON }
  return { ok: true }
}

// 옛 칸의 값 → 진짜 요청 몸통.
// AASX 출처는 허브 인스턴스 키(hubInstanceKey) 하나뿐.
// slots: 2 단계 칸 중 서버로 가는 것의 글(칸 목록 step2-fields 의 slotValues — 끈 칸은 없다). 머리글이 되는 길은 request-slots.ts.
// datasetSha256(0221): 올린 데이터셋 파일의 지문 — 있으면 그대로 넘긴다.
export function toRegisterInput(
  i: AasxSource & {
    title: string
    task: string
    pythonVersion: string
    bundle: File
    inferenceFields: InferenceFieldsBody
    slots?: SlotValues
    datasetSha256?: string
  },
): RegisterInput {
  const common = { modelName: i.title, taskType: i.task, pythonVersion: i.pythonVersion, bundle: i.bundle, inferenceFields: i.inferenceFields }
  return {
    ...common,
    hubInstanceKey: i.hubInstanceKey,
    ...(i.slots && Object.keys(i.slots).length ? { slots: i.slots } : {}),
    ...(i.datasetSha256 ? { datasetSha256: i.datasetSha256 } : {}),
  }
}
