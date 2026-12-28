// 등록 요청 재료 만들기 한 곳: 2단계 초안 → 묶음 zip · 머리글 · 데이터셋 올리기 재료 · 데이터셋 카드 본문. React · fetch 없음.
// 선 꼴의 정본은 contracts/screen-data/계약.md 「5. 등록 요청」. 보내는 일(올리기 → 등록 → 카드 저장)은 부르는 쪽이 한다.
import { toModelBundle } from "@/lib/api/model-bundle"
import { assembleBundle, bundleName } from "@/lib/register/bundle/assemble"
import { checkDraft, type AasFacts, type Draft, type DraftCheck, type FileReads, type Missing } from "@/lib/register/draft"
import type { InferenceFieldsBody } from "@/lib/register/inference-fields"
import type { PickedHub } from "@/lib/works/register-hub-pick"
import type { Visibility } from "@/lib/works/hub-register-fields"

const TO_SERVICE: Record<Visibility, "public" | "private"> = { 공개: "public", 비공개: "private" }

/** 머리글 값은 ISO-8859-1 만 된다. 파일 이름의 그 밖의 글자는 _ 로 바꾼다. */
const asciiName = (name: string) => name.replace(/[^\x20-\x7e]/g, "_")

export type HeaderValues = {
  fileName: string
  hubInstanceKey: number
  modelName: string
  taskType: string
  pythonVersion: string
  inferenceFields: InferenceFieldsBody
  datasetTitle: string
  modelSummary: string
  modelKeywords: readonly string[]
  visibility: Visibility | ""
  datasetDetailType: string
  baseModel: string
}

/** 등록 머리글. 값이 빈 선택 머리글은 싣지 않는다. X-Dataset-Sha256 은 올린 뒤에 안다(withDatasetSha). */
export function registerHeaders(v: HeaderValues): Record<string, string> {
  const enc = (text: string) => encodeURIComponent(text.trim())
  const summary = v.modelSummary.replace(/\r\n/g, "\n").trim()
  return {
    "Content-Type": "application/zip",
    "X-File-Name": asciiName(v.fileName),
    "X-Hub-Instance-Key": String(v.hubInstanceKey),
    "X-Model-Name": enc(v.modelName),
    "X-Task-Type": enc(v.taskType),
    ...(v.pythonVersion ? { "X-Python-Version": v.pythonVersion } : {}),
    "X-Inference-Fields": encodeURIComponent(JSON.stringify(v.inferenceFields)),
    ...(v.datasetTitle.trim() ? { "X-Dataset-Title": enc(v.datasetTitle) } : {}),
    ...(summary ? { "X-Model-Summary": encodeURIComponent(summary) } : {}),
    ...(v.modelKeywords.length ? { "X-Model-Keywords": encodeURIComponent(JSON.stringify(v.modelKeywords)) } : {}),
    ...(v.visibility ? { "X-Visibility": TO_SERVICE[v.visibility] } : {}),
    ...(v.datasetDetailType ? { "X-Dataset-Detail-Type": enc(v.datasetDetailType) } : {}),
    ...(v.baseModel.trim() ? { "X-Base-Model": enc(v.baseModel) } : {}),
  }
}

/** 데이터셋 올리기가 돌려준 지문을 등록 머리글에 끼운다. */
export const withDatasetSha = (headers: Record<string, string>, sha256: string): Record<string, string> => ({ ...headers, "X-Dataset-Sha256": sha256 })

export type RegisterMaterials = {
  /** `POST /api/model-registrations` 의 몸통과 머리글 */
  bundle: File
  headers: Record<string, string>
  /** 있으면 먼저 `POST /api/dataset-uploads` 로 올리고, 받은 지문을 withDatasetSha 로 끼운다 */
  dataset: { file: File; headers: Record<string, string> } | null
  /** 등록 뒤 `POST …/dataset-card` 의 몸통 */
  datasetCard: { summary: string; keywords: string[]; visibility: "public" | "private" }
}

export type MaterialsResult = { ok: true; materials: RegisterMaterials } | { ok: false; missing: Missing }

const NO_MATERIALS: Missing = { key: "model.file", message: "모델 파일과 기준 입력이 있어야 등록할 수 있습니다." }

/** 보낼 값(퍼센트 인코딩 전). 묶음을 짓기 전에도 안다 — 검토 화면의 표와 등록 머리글이 이 값 하나를 읽는다. */
export type RegisterValues = { header: HeaderValues; datasetCard: RegisterMaterials["datasetCard"] }

export type ValuesResult = { ok: true; values: RegisterValues } | { ok: false; missing: Missing }

export function registerValues(picked: PickedHub, d: Draft, facts: AasFacts, check: DraftCheck): ValuesResult {
  if (check.missing.length > 0) return { ok: false, missing: check.missing[0] }
  if (!check.inference.ok || !d.modelFile || !d.visibility) throw new Error("checkDraft let an incomplete draft through")
  if (!check.passThrough && !check.materials) return { ok: false, missing: NO_MATERIALS }
  // 「파이썬 버전」 「바탕 모델」 칸은 AAS 에 값이 없을 때만 있다. AAS 에 이름이 있는 바탕 모델은 서비스가 AAS 에서 읽는다.
  return {
    ok: true,
    values: {
      header: {
        fileName: check.passThrough ? d.modelFile.name : bundleName(d.modelFile.name),
        hubInstanceKey: picked.item.instance_key,
        modelName: d.model.title,
        taskType: d.model.task,
        pythonVersion: d.pythonVersion, // 12-17: AAS 값으로 미리 채운 칸이라 고친 값이 그대로 간다
        inferenceFields: check.inference.body,
        datasetTitle: d.dataset.title,
        modelSummary: d.model.summary,
        modelKeywords: d.model.keywords,
        visibility: d.visibility,
        datasetDetailType: d.detailType,
        baseModel: d.baseModel, // 12-17: 위와 같음(뒷단이 AAS 이름을 앞세우는 문제는 뒷단 카드)
      },
      datasetCard: { summary: d.dataset.summary.trim(), keywords: d.dataset.keywords, visibility: TO_SERVICE[d.visibility] },
    },
  }
}

/** `entry` 는 화면이 짓는 묶음에 넣을 실행 코드(entry.py)의 글. 이미 묶인 zip 이면 쓰지 않는다. */
export async function registerMaterials(input: { picked: PickedHub; draft: Draft; facts: AasFacts; reads: FileReads; entry: string }): Promise<MaterialsResult> {
  const { picked, draft: d, facts } = input
  const check = checkDraft(d, picked.environment, facts, input.reads)
  const planned = registerValues(picked, d, facts, check)
  if (!planned.ok) return planned
  const model = d.modelFile as File

  const bundle = check.materials && !check.passThrough ? await assembleBundle(model, check.materials, input.entry) : await toModelBundle(model)

  return {
    ok: true,
    materials: {
      bundle,
      headers: registerHeaders(planned.values.header),
      dataset: d.datasetFile ? { file: d.datasetFile, headers: { "Content-Type": d.datasetFile.type || "application/octet-stream", "X-File-Name": encodeURIComponent(d.datasetFile.name) } } : null,
      datasetCard: planned.values.datasetCard,
    },
  }
}
