// 순수 함수. 읽기 길 응답(unknown) → 정해진 꼴. 줄 하나라도 꼴이 틀리면 null(부르는 쪽이 「꼴이 틀리다」로 알린다).
// 빈 칸은 null · 빈 목록으로 받는다 — 값을 지어내지 않는다.
import { parseSummary } from "@/lib/register/dataset-summary"
import { parseTrainingDataset } from "@/lib/register/training-dataset-line"
import type {
  CatalogCounts,
  CatalogDataset,
  CatalogDatasetDetail,
  CatalogDatasetFile,
  CatalogDatasetVersion,
  CatalogEnvironment,
  CatalogModel,
  CatalogAncestry,
  CatalogLineage, CatalogModelDetail,
  CatalogModelFile,
  CatalogModelVersion,
  CatalogPairDetail,
  CatalogPairLine,
  CatalogVersionFiles,
} from "./catalog-types"

type Rec = Record<string, unknown>
const rec = (v: unknown): Rec | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : null)
const str = (v: unknown): string | null => (typeof v === "string" ? v : null)
const int = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null)
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [])
const nums = (v: unknown): Record<string, number> => {
  const out: Record<string, number> = {}
  for (const [k, x] of Object.entries(rec(v) ?? {})) if (typeof x === "number" && Number.isFinite(x)) out[k] = x
  return out
}

function env(r: Rec): CatalogEnvironment {
  const omitted = str(r.environment_omitted)
  return { environment: r.environment ?? null, ...(omitted ? { environment_omitted: omitted } : {}) }
}

// 파일 한 개: 이름 · 크기 · 지문이 꼴대로 있어야 한다. 하나라도 틀리면 null(없는 것으로 본다 — 값을 지어내지 않는다).
function modelFile(v: unknown): CatalogModelFile | null {
  const r = rec(v)
  const [name, size, sha] = [str(r?.name), int(r?.size_bytes), str(r?.sha256)]
  return !name || size === null || size < 0 || sha === null ? null : { name, size_bytes: size, sha256: sha }
}

function datasetFile(v: unknown): CatalogDatasetFile | null {
  const base = modelFile(v)
  return base ? { ...base, format: str(rec(v)?.format) || "other" } : null
}

/** 판의 files 블록. 옛 응답(블록 없음) · 꼴이 틀린 블록은 둘 다 null. */
export function parseVersionFiles(v: unknown): CatalogVersionFiles {
  const r = rec(v)
  return { model: modelFile(r?.model), dataset: datasetFile(r?.dataset) }
}

function modelVersion(v: unknown): CatalogModelVersion | null {
  const r = rec(v)
  const id = int(r?.ai_model_version_id)
  if (!r || id === null || str(r.version) === null) return null
  return { ai_model_version_id: id, version: r.version as string, created_at: str(r.created_at), metrics: nums(r.metrics), framework: str(r.framework), algorithm: str(r.algorithm), files: parseVersionFiles(r.files) }
}

export function parseCounts(v: unknown): CatalogCounts | null {
  const r = rec(v)
  if (!r) return null
  const [models, datasets, pairs] = [int(r.models), int(r.datasets), int(r.pairs)]
  return models === null || datasets === null || pairs === null ? null : { models, datasets, pairs }
}

export function parsePairLine(v: unknown): CatalogPairLine | null {
  const r = rec(v)
  if (!r) return null
  const [c, m, d] = [int(r.aas_composition_id), int(r.ai_model_id), int(r.ai_dataset_id)]
  if (c === null || m === null || d === null || str(r.model_name) === null || str(r.dataset_name) === null) return null
  return {
    aas_composition_id: c, ai_model_id: m, model_name: r.model_name as string, ai_dataset_id: d, dataset_name: r.dataset_name as string,
    aas_identifier: str(r.aas_identifier), aas_version_label: str(r.aas_version_label), created_at: str(r.created_at),
    ai_model_version_id: int(r.ai_model_version_id),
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
  // 사람이 고친 칸(0152). 모양은 화면 쪽 parseOverrides 가 다시 거른다 — 여기서는 사전이 아니면 빈 사전으로만 둔다.
  const overrides = rec(r.overrides) && !Array.isArray(r.overrides) ? (r.overrides as Record<string, unknown>) : {}
  return {
    overrides,
    ancestry: (Array.isArray(r.ancestry) ? r.ancestry : []).map(ancestryLine).filter((x) => x !== null),
    ai_model_id: mid, first_version_id: first, name: r.name as string, task_type: str(r.task_type), license: str(r.license),
    description: str(r.description), tags: strs(r.tags), created_at: str(r.created_at), version_count: count,
    latest_version: lv && int(lv.ai_model_version_id) !== null && str(lv.version) !== null
      ? { ai_model_version_id: lv.ai_model_version_id as number, version: lv.version as string, created_at: str(lv.created_at) } : null,
    framework: str(r.framework), algorithm: str(r.algorithm), file_extension: str(r.file_extension), program_language: str(r.program_language),
    metrics: nums(r.metrics), metrics_source: r.metrics_source === "aas" ? "aas" : null, input_features: strs(r.input_features), output_notes: strs(r.output_notes),
    ...(strs(r.input_notes).length ? { input_notes: strs(r.input_notes) } : {}),
    dataset: ds && int(ds.ai_dataset_id) !== null && str(ds.name) !== null ? { ai_dataset_id: ds.ai_dataset_id as number, name: ds.name as string } : null,
    pair: pair && int(pair.aas_composition_id) !== null
      ? { aas_composition_id: pair.aas_composition_id as number, aas_identifier: str(pair.aas_identifier), aas_version_label: str(pair.aas_version_label) } : null,
    serving: sv && str(sv.readiness_state) !== null
      ? { readiness_state: sv.readiness_state as string, modality: str(sv.modality), problem_type: str(sv.problem_type),
          ...(str(sv.answer_check) !== null ? { answer_check: sv.answer_check as string } : {}) } : null,
  }
}

// 바탕 모델 계보 한 줄(0259). 판 번호 · 세대(1 이상) · 맨 처음 판이 꼴대로 없으면 버린다 — 곁 정보라 목록 · 상세를 못 읽는 일이 없게.
function modelRef(v: unknown): { ai_model_version_id: number; model_name: string | null } | null {
  const r = rec(v)
  const id = int(r?.ai_model_version_id)
  return id === null ? null : { ai_model_version_id: id, model_name: str(r?.model_name) }
}
function ancestryLine(v: unknown): CatalogAncestry | null {
  const r = rec(v)
  const [vid, generation] = [int(r?.ai_model_version_id), int(r?.generation)]
  const root = modelRef(r?.root)
  if (!r || vid === null || generation === null || generation < 1 || !root) return null
  const base = rec(r.base_model)
  const baseName = str(base?.name)
  return {
    ai_model_version_id: vid, generation, parent: modelRef(r.parent), root,
    base_model: baseName ? { name: baseName, timestamp: str(base?.timestamp) } : null,
    from_scratch: r.from_scratch === true, broken: r.broken === true,
    ...(r.root_from_scratch === true ? { root_from_scratch: true } : {}),
  }
}

// 계보 한 줄. 판 · 학습 번호가 없는 줄은 버린다(계보는 곁 정보라 그 때문에 상세를 못 읽는 일이 없게).
function lineageLine(v: unknown): CatalogLineage | null {
  const r = rec(v)
  const [vid, run] = [int(r?.ai_model_version_id), int(r?.train_run_id)]
  if (!r || vid === null || run === null) return null
  const base = rec(r.base)
  const baseId = int(base?.ai_model_version_id)
  return {
    ai_model_version_id: vid, train_run_id: run,
    base: baseId === null ? null : { ai_model_version_id: baseId, model_name: str(base?.model_name) },
    ai_ready_dataset_id: int(r.ai_ready_dataset_id), dataset_name: str(r.dataset_name), trained_by: int(r.trained_by),
  }
}

export function parseModelDetail(v: unknown): CatalogModelDetail | null {
  const base = parseModel(v)
  const r = rec(v)
  if (!base || !r || !Array.isArray(r.versions) || !Array.isArray(r.pairs)) return null
  const versions = r.versions.map(modelVersion)
  const pairs = r.pairs.map(parsePairLine)
  if (versions.includes(null) || pairs.includes(null)) return null
  const visibility = r.visibility === "public" || r.visibility === "private" ? r.visibility : null
  const lineage = (Array.isArray(r.lineage) ? r.lineage : []).map(lineageLine).filter((x) => x !== null)
  const training = parseTrainingDataset(r.training_dataset)
  const ranges = Object.entries(rec(r.input_ranges) ?? {}).filter((e): e is [string, [number, number]] => Array.isArray(e[1]) && e[1].length === 2 && e[1].every((n) => typeof n === "number"))
  return { ...(ranges.length ? { input_ranges: Object.fromEntries(ranges) } : {}), ...base, overrides: base.overrides ?? {}, lineage, ...env(r), visibility, versions: versions as CatalogModelVersion[], pairs: pairs as CatalogPairLine[], ...(training ? { training_dataset: training } : {}) }
}

export function parseDataset(v: unknown): CatalogDataset | null {
  const r = rec(v)
  if (!r) return null
  const [id, versions, pairs] = [int(r.ai_dataset_id), int(r.version_count), int(r.pair_count)]
  if (id === null || versions === null || pairs === null || str(r.name) === null) return null
  const ver = rec(r.version)
  const contact: Record<string, string> = {}
  for (const [k, x] of Object.entries(rec(r.contact) ?? {})) if (typeof x === "string") contact[k] = x
  const [fileRows, fileColumns, fileType] = [int(r.file_rows), int(r.file_columns), str(r.file_type)]
  return {
    ...(str(r.split_ratio) ? { split_ratio: str(r.split_ratio) as string } : {}),
    ...(fileRows !== null ? { file_rows: fileRows } : {}), ...(fileColumns !== null ? { file_columns: fileColumns } : {}), ...(fileType !== null ? { file_type: fileType } : {}),
    ai_dataset_id: id, name: r.name as string, task_type: str(r.task_type), license: str(r.license), description: str(r.description),
    tags: strs(r.tags), created_at: str(r.created_at), product_aas_identifier: str(r.product_aas_identifier), version_count: versions, pair_count: pairs,
    version: ver && int(ver.aid_version_id) !== null && str(ver.version) !== null
      ? { aid_version_id: ver.aid_version_id as number, version: ver.version as string, created_at: str(ver.created_at) } : null,
    records: int(r.records), columns: int(r.columns), file_size_bytes: int(r.file_size_bytes), file_format: str(r.file_format),
    labeled: typeof r.labeled === "boolean" ? r.labeled : null, label_classes: strs(r.label_classes), target: str(r.target),
    source: str(r.source), source_license: str(r.source_license), source_version: str(r.source_version), attribution: str(r.attribution), contact,
  }
}

function datasetVersion(v: unknown): CatalogDatasetVersion | null {
  const r = rec(v)
  const id = int(r?.aid_version_id)
  if (!r || id === null || str(r.version) === null) return null
  const [name, size, rowCount] = [str(r.file_name), int(r.file_size_bytes), int(r.file_rows)]
  return {
    aid_version_id: id, version: r.version as string, created_at: str(r.created_at), records: int(r.records), columns: int(r.columns),
    ...(name !== null ? { file_name: name } : {}), ...(size !== null ? { file_size_bytes: size } : {}), ...(rowCount !== null ? { file_rows: rowCount } : {}),
  }
}

/** 값이 있을 때만 생기는 칸들: 올라온 파일 · 수집 조건 · AAS 저장 위치. */
function datasetExtras(r: Record<string, unknown>) {
  const f = rec(r.stored_file)
  const name = str(f?.name)
  const boundary = Object.entries(rec(r.boundary) ?? {}).filter((e): e is [string, string] => typeof e[1] === "string")
  const aasStorage = str(r.aas_storage)
  const ann = rec(r.annotation_file)
  const rawFormat = str(ann?.format)
  const annFormat: "xlsx" | "csv" | null = rawFormat === "xlsx" || rawFormat === "csv" ? rawFormat : null
  return {
    ...(f && name !== null
      ? { stored_file: { name, size_bytes: int(f.size_bytes), format: str(f.format) ?? "other", uri: str(f.uri), uploaded_at: str(f.uploaded_at) } }
      : {}),
    ...(boundary.length ? { boundary: Object.fromEntries(boundary) } : {}),
    ...(aasStorage !== null ? { aas_storage: aasStorage } : {}),
    ...(ann
      ? {
          annotation_file: {
            name: str(ann.name), format: annFormat, size_bytes: int(ann.size_bytes),
            issue: str(ann.issue), download_version_id: int(ann.download_version_id),
          },
        }
      : {}),
  }
}

export function parseDatasetDetail(v: unknown): CatalogDatasetDetail | null {
  const base = parseDataset(v)
  const r = rec(v)
  if (!base || !r || !Array.isArray(r.versions) || !Array.isArray(r.pairs)) return null
  const versions = r.versions.map(datasetVersion)
  const pairs = r.pairs.map(parsePairLine)
  if (versions.includes(null) || pairs.includes(null)) return null
  const visibility = r.visibility === "public" || r.visibility === "private" ? r.visibility : null
  const summary = parseSummary(r.dataset_file)
  return { ...base, ...env(r), visibility, versions: versions as CatalogDatasetVersion[], pairs: pairs as CatalogPairLine[], ...(summary ? { file_summary: summary } : {}), ...datasetExtras(r) }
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
export function parseItems<T>(body: unknown, one: (v: unknown) => T | null): T[] | null {
  const items = rec(body)?.items
  if (!Array.isArray(items)) return null
  const out = items.map(one)
  return out.includes(null) ? null : (out as T[])
}
