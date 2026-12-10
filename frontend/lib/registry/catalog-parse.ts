// 순수 함수. 읽기 길 응답(unknown) → 정해진 꼴. 줄 하나라도 꼴이 틀리면 null(부르는 쪽이 「꼴이 틀리다」로 알린다).
// 빈 칸은 null · 빈 목록으로 받는다 — 값을 지어내지 않는다.
import type {
  CatalogDataset,
  CatalogDatasetDetail,
  CatalogDatasetOrigin,
  CatalogDatasetOriginRun,
  CatalogDatasetVersion,
  CatalogEnvironment,
  CatalogIoField,
  CatalogModel,
  CatalogModelDetail,
  CatalogModelVersion,
  CatalogPairDetail,
  CatalogPairLine,
} from "./catalog-types"
import { parseAncestry, parseTrainLineage } from "./train-lineage"
import { parseVisibility } from "@/lib/register/visibility-word"
import { frameworkWord } from "@/lib/register/code-words"

type Rec = Record<string, unknown>
const rec = (v: unknown): Rec | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : null)
const str = (v: unknown): string | null => (typeof v === "string" ? v : null)
const wordOrNull = (v: string | null): string | null => (v === null ? null : frameworkWord(v))
// 프레임워크 출처 칸 다섯(0284). 옛 응답(칸 없음)이면 칸을 두지 않는다 — 화면은 출처를 말하지 않는다.
type FrameworkKeys = "framework_source" | "framework_file" | "framework_file_checked" | "framework_declared" | "framework_declared_source"
function frameworkSourceOf(r: Rec): Pick<CatalogModel, FrameworkKeys> {
  if (typeof r.framework_file_checked !== "boolean") return {}
  return {
    framework_source: str(r.framework_source), framework_file: str(r.framework_file), framework_file_checked: r.framework_file_checked,
    framework_declared: str(r.framework_declared), framework_declared_source: str(r.framework_declared_source),
  }
}
// 데이터셋 제목(0296): 비지 않은 글일 때만 칸을 둔다 — 옛 응답 · 제목 없음 · 공백이면 칸 자체가 없다(이전 꼴과 같음).
const titleText = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v.trim() : null)
function titleOf(v: unknown): { title?: string } {
  const t = titleText(v)
  return t === null ? {} : { title: t }
}
const int = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null)
// 데이터셋 줄의 출처(0297). 칸이 없거나(옛 응답) 꼴이 틀리면 칸 자체를 두지 않는다 — 줄은 버리지 않는다(출처는 덧붙임 칸).
// 학습 번호가 없는 학습 조각은 버리고, 남는 조각이 없으면 출처를 모르는 것으로 본다.
function originRun(v: unknown): CatalogDatasetOriginRun | null {
  const r = rec(v)
  const run = int(r?.train_run_id)
  if (!r || run === null) return null
  return { train_run_id: run, ai_model_id: int(r.ai_model_id), model_name: titleText(r.model_name), ai_model_version_id: int(r.ai_model_version_id) }
}
function originOf(v: unknown): { origin?: CatalogDatasetOrigin } {
  const r = rec(v)
  if (r?.kind === "uploaded") return { origin: { kind: "uploaded" } }
  if (r?.kind !== "trained" || !Array.isArray(r.runs)) return {}
  const runs = r.runs.map(originRun).filter((x): x is CatalogDatasetOriginRun => x !== null)
  return runs.length ? { origin: { kind: "trained", runs, source_dataset_id: int(r.source_dataset_id) } } : {}
}
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [])
const nums = (v: unknown): Record<string, number> => {
  const out: Record<string, number> = {}
  for (const [k, x] of Object.entries(rec(v) ?? {})) if (typeof x === "number" && Number.isFinite(x)) out[k] = x
  return out
}

const texts = (v: unknown): Record<string, string> => {
  const out: Record<string, string> = {}
  for (const [k, x] of Object.entries(rec(v) ?? {})) if (typeof x === "string") out[k] = x
  return out
}
const ioFields = (v: unknown): CatalogIoField[] =>
  (Array.isArray(v) ? v : []).flatMap((x) => {
    const r = rec(x)
    const name = str(r?.name)
    return r && name ? [{ name, description: str(r.description), size: str(r.size) }] : []
  })
const pairsOf = (v: unknown): { name: string; value: string }[] =>
  (Array.isArray(v) ? v : []).flatMap((x) => {
    const r = rec(x)
    return r && str(r.name) !== null && str(r.value) !== null ? [{ name: r.name as string, value: r.value as string }] : []
  })

function modelFile(v: unknown): CatalogModel["model_file"] {
  const r = rec(v)
  if (!r || str(r.bucket) === null || str(r.key) === null) return null
  return { bucket: r.bucket as string, key: r.key as string, file_name: str(r.file_name), size_bytes: int(r.size_bytes) }
}

function split(v: unknown): CatalogDataset["split"] {
  const r = rec(v)
  if (!r) return null
  const ratio = Array.isArray(r.ratio) && r.ratio.length === 3 && r.ratio.every((x) => typeof x === "number" && Number.isFinite(x))
    ? (r.ratio as [number, number, number]) : null
  return { ratio, train: int(r.train), val: int(r.val), test: int(r.test) }
}

function env(r: Rec): CatalogEnvironment {
  const omitted = str(r.environment_omitted)
  return { environment: r.environment ?? null, ...(omitted ? { environment_omitted: omitted } : {}) }
}

function modelVersion(v: unknown): CatalogModelVersion | null {
  const r = rec(v)
  const id = int(r?.ai_model_version_id)
  if (!r || id === null || str(r.version) === null) return null
  return { ai_model_version_id: id, version: r.version as string, created_at: str(r.created_at), metrics: nums(r.metrics), framework: str(r.framework), algorithm: str(r.algorithm) }
}

export function parsePairLine(v: unknown): CatalogPairLine | null {
  const r = rec(v)
  if (!r) return null
  const [c, m, d] = [int(r.aas_composition_id), int(r.ai_model_id), int(r.ai_dataset_id)]
  if (c === null || m === null || d === null || str(r.model_name) === null || str(r.dataset_name) === null) return null
  return {
    aas_composition_id: c, ai_model_id: m, model_name: r.model_name as string, ai_dataset_id: d, dataset_name: r.dataset_name as string,
    aas_identifier: str(r.aas_identifier), aas_version_label: str(r.aas_version_label), created_at: str(r.created_at),
    ...(titleText(r.dataset_title) === null ? {} : { dataset_title: titleText(r.dataset_title) as string }),
  }
}

export function parseModel(v: unknown): CatalogModel | null {
  const r = rec(v)
  if (!r) return null
  const [mid, first, count] = [int(r.ai_model_id), int(r.first_version_id), int(r.version_count)]
  if (mid === null || first === null || count === null || str(r.name) === null) return null
  const lv = rec(r.latest_version)
  const ds = rec(r.dataset)
  const pair = rec(r.pair)
  const sv = rec(r.serving)
  return {
    ai_model_id: mid, first_version_id: first, name: r.name as string, task_type: str(r.task_type), license: str(r.license),
    description: str(r.description), tags: strs(r.tags), created_at: str(r.created_at), version_count: count,
    latest_version: lv && int(lv.ai_model_version_id) !== null && str(lv.version) !== null
      ? { ai_model_version_id: lv.ai_model_version_id as number, version: lv.version as string, created_at: str(lv.created_at) } : null,
    // 0284: 엔진 낱말(catboost)은 화면 이름(CatBoost)으로 — 목록 · 상세 · 짝 · 학습 고르기가 모두 이 값을 쓴다(오류 패턴 1)
    framework: wordOrNull(str(r.framework)), ...frameworkSourceOf(r),
    algorithm: str(r.algorithm), file_extension: str(r.file_extension), program_language: str(r.program_language),
    metrics: nums(r.metrics), input_features: strs(r.input_features), output_notes: strs(r.output_notes),
    learning_kind: str(r.learning_kind), input_kind: str(r.input_kind), input_fields: ioFields(r.input_fields),
    output_fields: ioFields(r.output_fields), hyperparameters: pairsOf(r.hyperparameters), model_file: modelFile(r.model_file),
    dataset: ds && int(ds.ai_dataset_id) !== null && str(ds.name) !== null
      ? { ai_dataset_id: ds.ai_dataset_id as number, name: ds.name as string, ...titleOf(ds.title) } : null,
    pair: pair && int(pair.aas_composition_id) !== null
      ? { aas_composition_id: pair.aas_composition_id as number, aas_identifier: str(pair.aas_identifier), aas_version_label: str(pair.aas_version_label) } : null,
    serving: sv && str(sv.readiness_state) !== null
      ? { readiness_state: sv.readiness_state as string, modality: str(sv.modality), problem_type: str(sv.problem_type) } : null,
    visibility: parseVisibility(r.visibility),
  }
}

export function parseModelDetail(v: unknown): CatalogModelDetail | null {
  const base = parseModel(v)
  const r = rec(v)
  if (!base || !r || !Array.isArray(r.versions) || !Array.isArray(r.pairs)) return null
  const versions = r.versions.map(modelVersion)
  const pairs = r.pairs.map(parsePairLine)
  if (versions.includes(null) || pairs.includes(null)) return null
  // 사람이 고친 칸(0152). 모양은 화면 쪽 parseOverrides 가 다시 거른다 — 여기서는 사전이 아니면 빈 사전으로만 둔다.
  const overrides = typeof r.overrides === "object" && r.overrides !== null && !Array.isArray(r.overrides) ? (r.overrides as Record<string, unknown>) : {}
  return {
    ...base, ...env(r), overrides, versions: versions as CatalogModelVersion[], pairs: pairs as CatalogPairLine[],
    train_lineage: parseTrainLineage(r.lineage), ancestry: parseAncestry(r.ancestry),
  }
}

export function parseDataset(v: unknown): CatalogDataset | null {
  const r = rec(v)
  if (!r) return null
  const [id, versions, pairs] = [int(r.ai_dataset_id), int(r.version_count), int(r.pair_count)]
  if (id === null || versions === null || pairs === null || str(r.name) === null) return null
  const ver = rec(r.version)
  const contact: Record<string, string> = {}
  for (const [k, x] of Object.entries(rec(r.contact) ?? {})) if (typeof x === "string") contact[k] = x
  return {
    ai_dataset_id: id, name: r.name as string, ...titleOf(r.title), task_type: str(r.task_type), license: str(r.license), description: str(r.description),
    tags: strs(r.tags), created_at: str(r.created_at), product_aas_identifier: str(r.product_aas_identifier), version_count: versions, pair_count: pairs,
    version: ver && int(ver.aid_version_id) !== null && str(ver.version) !== null
      ? { aid_version_id: ver.aid_version_id as number, version: ver.version as string, created_at: str(ver.created_at) } : null,
    records: int(r.records), columns: int(r.columns), file_size_bytes: int(r.file_size_bytes), file_format: str(r.file_format),
    labeled: typeof r.labeled === "boolean" ? r.labeled : null, label_classes: strs(r.label_classes), target: str(r.target),
    source: str(r.source), source_license: str(r.source_license), source_version: str(r.source_version), attribution: str(r.attribution), contact,
    feature_columns: strs(r.feature_columns), split: split(r.split), collection_period: str(r.collection_period), storage_path: str(r.storage_path),
    collector: texts(r.collector), environment_conditions: texts(r.environment_conditions), synthetic: str(r.synthetic),
    label_description: str(r.label_description), annotation_file: str(r.annotation_file), ...originOf(r.origin),
    visibility: parseVisibility(r.visibility),
  }
}

function datasetVersion(v: unknown): CatalogDatasetVersion | null {
  const r = rec(v)
  const id = int(r?.aid_version_id)
  if (!r || id === null || str(r.version) === null) return null
  return { aid_version_id: id, version: r.version as string, created_at: str(r.created_at), records: int(r.records), columns: int(r.columns) }
}

export function parseDatasetDetail(v: unknown): CatalogDatasetDetail | null {
  const base = parseDataset(v)
  const r = rec(v)
  if (!base || !r || !Array.isArray(r.versions) || !Array.isArray(r.pairs)) return null
  const versions = r.versions.map(datasetVersion)
  const pairs = r.pairs.map(parsePairLine)
  if (versions.includes(null) || pairs.includes(null)) return null
  return { ...base, ...env(r), visibility_differs: r.visibility_differs === true, versions: versions as CatalogDatasetVersion[], pairs: pairs as CatalogPairLine[] }
}

export function parsePairDetail(v: unknown): CatalogPairDetail | null {
  const line = parsePairLine(v)
  const r = rec(v)
  if (!line || !r) return null
  const model = r.model === null ? null : parseModelDetail(r.model)
  const dataset = r.dataset === null ? null : parseDatasetDetail(r.dataset)
  if ((r.model !== null && !model) || (r.dataset !== null && !dataset)) return null
  return { ...line, ...env(r), model, dataset }
}

/** `{items:[…]}` 응답을 줄 하나씩 거른다. 배열이 아니거나 한 줄이라도 틀리면 null. */
/** 대신된 판 응답 {superseded_by: N} → 새 판 번호 N(양의 정수). 꼴이 다르면 null. */
export function parseSupersededBy(v: unknown): number | null {
  const n = int(rec(v)?.superseded_by)
  return n !== null && Number.isInteger(n) && n > 0 ? n : null
}

export function parseItems<T>(body: unknown, one: (v: unknown) => T | null): T[] | null {
  const items = rec(body)?.items
  if (!Array.isArray(items)) return null
  const out = items.map(one)
  return out.includes(null) ? null : (out as T[])
}
