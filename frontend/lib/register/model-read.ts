// 올린 모델 파일(또는 묶음)에서 화면이 알아낼 수 있는 것. React 없음 · 파일 안의 코드를 실행하지 않는다(pickle 은 열지 않는다).
//  · zip: 중앙 목록만 읽어(bundle/zip-top) 맨 위 자리 부품이 있는지 본다.
//  · LightGBM .txt: 앞 머리(첫 Tree= 줄 전까지)만 읽는다.
//  · XGBoost .json: 크기 상한 안이면 JSON 으로 읽는다. .ubj(이진)는 풀지 않고 도구만 말한다.
//  · ONNX .onnx: protobuf 머리 · 그래프 입력 · 출력만 읽는다(onnx-read). 큰 칸은 건너뛴다(0343 12-23).
//  · 그 밖: 확장자가 말하는 도구만. 안을 읽는 것은 다음 단계다.
import { readZip, dropped, type ZipItem } from "@/lib/register/bundle/zip-top"
import { extensionOf, frameworkLabelOf, toolOf } from "@/lib/register/bundle/tools"
import { readOnnx, type OnnxFacts } from "@/lib/register/onnx-read"

export type Problem = "classification" | "regression"

export type ZipParts = { entry: boolean; requirements: boolean; meta: boolean; model: boolean; refInput: boolean; refOutput: boolean }

export type ModelFacts =
  | { kind: "zip"; has: ZipParts; /** requirements.txt 가 있고 설치할 줄이 있나. 목록만 본 때는 크기가 0 이 아니면 true, 파일을 풀어 읽은 때(review)는 빈 줄 · # 주석만이면 false */ requirementsUsable: boolean; missing: string[]; tool: string | null; /** 프레임워크를 알아본 model/ 안 파일. 없으면 null */ modelFile: string | null; /** 확장자가 아니라 파일 앞 표식으로 알아봤나 */ byMarker?: boolean }
  | { kind: "lightgbm" | "xgboost"; problem: Problem | null; classes: number | null; features: string[] | null; featureCount: number | null }
  | OnnxFacts
  | { kind: "tool-only"; tool: string | null; ext: string }
  | { kind: "unreadable"; reason: string }

type Named = Blob & { name: string }

/** LightGBM 머리를 읽는 바이트(feature_names 한 줄이 길 수 있다). */
export const LIGHTGBM_HEAD_BYTES = 1_000_000
/** 이보다 큰 XGBoost JSON 은 통째로 풀지 않는다. */
export const XGBOOST_JSON_MAX = 50_000_000

const PART_NAMES: Record<keyof ZipParts, string> = {
  entry: "entry.py",
  requirements: "requirements.txt",
  meta: "meta.json",
  model: "model/",
  refInput: "reference/input.*",
  refOutput: "reference/output.*",
}

export async function readModelFacts(file: Named): Promise<ModelFacts> {
  const ext = extensionOf(file.name)
  try {
    if (ext === ".zip") return await readZipFacts(file)
    if (ext === ".txt") return await readLightgbm(file)
    if (ext === ".json") return await readXgboostJson(file)
    if (ext === ".onnx") return await readOnnx(file)
  } catch {
    return { kind: "unreadable", reason: "파일을 읽지 못했어요." }
  }
  return toolOnly(file.name)
}

function toolOnly(name: string): ModelFacts {
  return { kind: "tool-only", tool: toolOf(name)?.label ?? null, ext: extensionOf(name) }
}

async function readZipFacts(file: Named): Promise<ModelFacts> {
  return zipFactsOf(await readZip(file))
}

/** 중앙 목록(readZip 의 결과)에서 알아낸 것. 목록을 이미 읽은 쪽(검수 단계)이 같은 규칙을 다시 쓰려고 나눠 두었다. */
export function zipFactsOf(items: ZipItem[] | null | undefined): ModelFacts {
  if (items === null) return { kind: "unreadable", reason: "zip 으로 읽히지 않아요. 올린 파일을 확인해 주세요." }
  if (items === undefined) return { kind: "unreadable", reason: "아주 큰 zip(zip64)이라 여기서는 안을 읽지 않아요. 등록할 때 엔진이 검사해요." }
  const names = items.map((i) => i.name).filter((n) => !dropped(n))
  const files = names.filter((n) => !n.endsWith("/"))
  const has: ZipParts = {
    entry: names.includes("entry.py"),
    requirements: names.includes("requirements.txt"),
    meta: names.includes("meta.json"),
    model: names.some((n) => n.startsWith("model/")),
    refInput: files.some((n) => /^reference\/input\.[^/]+$/.test(n)),
    refOutput: files.some((n) => /^reference\/output\.[^/]+$/.test(n)),
  }
  const missing = (Object.keys(has) as (keyof ZipParts)[]).filter((k) => !has[k]).map((k) => PART_NAMES[k])
  // 파일 하나 길과 같은 규칙(확장자)으로 알아본다 — 표 도구 넷뿐 아니라 PyTorch · ONNX 도(실행 환경이 없는 꼴을 묶음 길도 알리게).
  const inner = files.find((n) => n.startsWith("model/") && frameworkLabelOf(n)) ?? null
  const requirementsItem = items.find((i) => i.name === "requirements.txt")
  return { kind: "zip", has, requirementsUsable: !!requirementsItem && requirementsItem.size > 0, missing, tool: inner ? frameworkLabelOf(inner) : null, modelFile: inner }
}

/** LightGBM 의 objective 첫 낱말 → 문제 유형. 모르는 것(순위 · 교차 엔트로피 따위)은 null. */
const LIGHTGBM_REGRESSION = new Set(["regression", "regression_l1", "regression_l2", "l1", "l2", "mean_absolute_error", "mae", "mean_squared_error", "mse", "rmse", "root_mean_squared_error", "huber", "fair", "poisson", "quantile", "mape", "mean_absolute_percentage_error", "gamma", "tweedie"])
const LIGHTGBM_MULTI = new Set(["multiclass", "softmax", "multiclassova", "multiclass_ova", "ova", "ovr"])

const toInt = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" && /^\d+$/.test(v.trim()) ? Number(v) : NaN
  return Number.isInteger(n) && n >= 0 ? n : null
}

/** 이름을 못 지은 모델이 기본으로 갖는 Column_0 … · numpy 로 학습해 생기는 0, 1, 2 … 는 이름으로 치지 않는다. */
export const isDefaultNames = (names: string[]) => names.length > 0 && names.every((n, i) => n === `Column_${i}` || n === String(i))

async function readLightgbm(file: Named): Promise<ModelFacts> {
  const cut = file.size > LIGHTGBM_HEAD_BYTES
  let lines = new TextDecoder("utf-8").decode(await file.slice(0, LIGHTGBM_HEAD_BYTES).arrayBuffer()).split(/\r?\n/)
  const treeAt = lines.findIndex((l) => l.startsWith("Tree="))
  if (treeAt >= 0) lines = lines.slice(0, treeAt)
  else if (cut) lines = lines.slice(0, -1) // 잘린 마지막 줄은 버린다
  const keys = new Map<string, string>()
  for (const line of lines) {
    const eq = line.indexOf("=")
    if (eq > 0) keys.set(line.slice(0, eq), line.slice(eq + 1).trim())
  }
  if (!keys.has("version") && !keys.has("objective")) {
    return { kind: "unreadable", reason: "LightGBM 모델 글(.txt)로 읽히지 않아요. 모델을 저장한 파일이 맞는지 확인해 주세요." }
  }

  const objective = (keys.get("objective") ?? "").split(/\s+/)[0]
  const problem: Problem | null =
    LIGHTGBM_REGRESSION.has(objective) ? "regression" : objective === "binary" || LIGHTGBM_MULTI.has(objective) ? "classification" : null
  const classCount = toInt(keys.get("num_class"))
  const classes = objective === "binary" ? 2 : LIGHTGBM_MULTI.has(objective) && classCount && classCount > 1 ? classCount : null

  const names = (keys.get("feature_names") ?? "").split(/\s+/).filter(Boolean)
  const last = toInt(keys.get("max_feature_idx"))
  const features = names.length > 0 && !isDefaultNames(names) ? names : null
  const featureCount = last !== null ? last + 1 : names.length > 0 ? names.length : null
  return { kind: "lightgbm", problem, classes, features, featureCount }
}

async function readXgboostJson(file: Named): Promise<ModelFacts> {
  if (file.size > XGBOOST_JSON_MAX) return { kind: "tool-only", tool: "XGBoost", ext: ".json" }
  let root: unknown
  try {
    root = JSON.parse(await file.text())
  } catch {
    return { kind: "unreadable", reason: "JSON 으로 읽히지 않아요. XGBoost 모델을 JSON 으로 저장한 파일이 맞는지 확인해 주세요." }
  }
  const learner = (root as { learner?: Record<string, unknown> } | null)?.learner
  const param = learner?.learner_model_param as Record<string, unknown> | undefined
  const objective = ((learner?.objective as { name?: unknown } | undefined)?.name ?? "") as string
  if (!learner || typeof learner !== "object" || !param || typeof objective !== "string") {
    return { kind: "unreadable", reason: "XGBoost 모델 JSON 으로 읽히지 않아요(learner 항목이 없어요)." }
  }

  const problem: Problem | null = objective.startsWith("reg:") ? "regression" : objective.startsWith("binary:") || objective.startsWith("multi:") ? "classification" : null
  const classCount = toInt(param.num_class)
  const classes = objective.startsWith("binary:") ? 2 : objective.startsWith("multi:") && classCount && classCount > 1 ? classCount : null
  const names = Array.isArray(learner.feature_names) ? learner.feature_names.filter((n): n is string => typeof n === "string") : []
  const features = names.length > 0 && !isDefaultNames(names) ? names : null
  const featureCount = toInt(param.num_feature) ?? (names.length > 0 ? names.length : null)
  return { kind: "xgboost", problem, classes, features, featureCount }
}
