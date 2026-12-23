// 모델 파일 → 어떤 길로 묶음을 만드나(카드 0226). 이 갈래와 도구 표 · 한계 글은 이 파일 한 곳이다. React 없음.
//  · generated: 아는 도구 넷의 표 모델과 ONNX 로 내보낸 표 모델 — 실행 코드는 우리가 넣는다.
//  · own-code: 사람이 준 entry.py(와 requirements.txt)를 넣는다. AI 엔진에 실행 환경이 있는 도구일 때만.
//  · blocked: 등록해도 추론 준비에서 멈출 것을 고른 순간 막는다(엔진 prep/trial_gate.py 는 도구 이름으로 기준 이미지를 고른다 — 표 도구 넷과 onnxruntime).
//  · PyTorch(.pt · .pth)는 따로 기준 이미지가 없다. 12-23 사람 「CPU 로 연다」 — 엔진이 기본 바탕(aas/bento-base) 위에 묶음의 requirements 를 설치해 띄운다.
//    그래서 모델 파일 하나로는 막고(실행 코드 · requirements 가 없다), zip 묶음에 entry.py 와 requirements.txt 가 함께 있으면 막지 않고 알린다. GPU 는 범위 밖이다.
import { frameworkWord } from "@/lib/register/code-words"

/** 실행 코드 본(assets/bundle/entry.py)이 아는 알고리즘 이름. scikit-learn 은 학습 묶음의 이름(random_forest)을 그대로 쓴다 — joblib 로 여는 갈래다.
 * onnx 는 ONNX 로 내보낸 모델을 onnxruntime 으로 여는 갈래다(0343 12-23 사람 「1번으로 가자」 — 파이썬이 아닌 모델은 ONNX 로 서빙한다). */
export type Algorithm = "catboost" | "xgboost" | "lightgbm" | "random_forest" | "onnx"

export type Tool = { algorithm: Algorithm; label: string; framework: string; extension: string }

const tool = (extension: string, algorithm: Algorithm, label: string, framework: string): Tool => ({ extension, algorithm, label, framework })

export const TOOLS: readonly Tool[] = [
  tool(".cbm", "catboost", "CatBoost", "catboost"),
  tool(".ubj", "xgboost", "XGBoost", "xgboost"),
  tool(".json", "xgboost", "XGBoost", "xgboost"),
  tool(".txt", "lightgbm", "LightGBM", "lightgbm"),
  tool(".joblib", "random_forest", "scikit-learn", "sklearn"),
  tool(".pkl", "random_forest", "scikit-learn", "sklearn"),
  tool(".pickle", "random_forest", "scikit-learn", "sklearn"),
  tool(".onnx", "onnx", "ONNX", "onnx"),
]

/** 고르기 창에서는 보이되 확장자만으로 실행 코드를 만들 수 없는 것(자주 올리는 것). */
const OTHER_EXTENSIONS = [".bin", ".dat", ".pt", ".pth", ".safetensors", ".h5", ".keras", ".zip"]

export const MODEL_ACCEPT = [...TOOLS.map((t) => t.extension), ...OTHER_EXTENSIONS].join(",")

export const NO_RUNTIME = "이 프레임워크는 AI 엔진에 실행 환경이 없어 등록해도 추론 준비에서 멈춥니다"
/** .pt · .pth 는 엔진이 확장자로 PyTorch 로 본다. 모델 파일 하나로는 띄울 수 없다 — 실행 코드와 requirements 를 묶음으로 올리는 길을 말한다. */
export const PYTORCH_NEEDS_BUNDLE = "PyTorch 모델은 실행 코드(entry.py)와 requirements.txt(torch 포함)를 모델 파일과 함께 zip 묶음으로 올려 주세요 — AI 엔진이 CPU 로 띄워요"
/** 묶음 안 PyTorch 모델에 requirements 가 없거나 비었을 때(엔진 까닭 낱말 requirements_needed 와 같은 뜻). */
export const PYTORCH_NEEDS_REQUIREMENTS = "PyTorch 모델은 AI 엔진에 따로 실행 환경이 없어 묶음의 requirements.txt 로 설치해야 해요 — requirements 를 함께 올려 주세요"
/** 묶음 안 PyTorch 모델에 실행 코드와 requirements 가 다 있을 때의 알림(막지 않는다). */
export const PYTORCH_BUNDLE_NOTE = "PyTorch 는 AI 엔진 기본 바탕 위에 requirements 를 설치해 CPU 로 띄워요. 설치에 몇 분 걸릴 수 있어요."
export const toolUnknown = (ext: string) =>
  `파일 꼴(${ext})만으로는 프레임워크를 알 수 없습니다 — AAS 의 프레임워크 칸이 비어 있어 등록해도 추론 준비에서 멈춥니다`
export const ZIP_IN_MODEL_FIELD = "zip 묶음은 「이전」 으로 돌아가 「묶음(zip)이 있음」 을 골라 올려 주세요"

/** 2 단계 모델 물음에 늘 보이는 한계 글(무엇이 되고 안 되나). */
export const TOOL_LIMITS: readonly string[] = [
  "CatBoost · XGBoost · LightGBM · scikit-learn 표 모델(숫자 칸)은 모델 파일만 올리면 됩니다(기준 입력은 데이터셋 파일에서 채우고 기준 답은 선택)",
  "ONNX 로 내보낸 표 모델(.onnx · 숫자 칸)도 모델 파일만 올리면 됩니다 — 어느 언어 · 도구로 만들었든 ONNX 런타임으로 돌립니다",
  "표 프레임워크 넷인데 전처리나 파일 꼴이 다르면 실행 코드(entry.py)를 함께 올려 주세요",
  "PyTorch 모델(.pt · .pth)은 실행 코드(entry.py)와 requirements.txt(torch 포함)를 모델 파일과 함께 zip 묶음으로 올리면 AI 엔진이 CPU 로 띄웁니다(설치에 몇 분 걸릴 수 있어요 · GPU 는 아직 안 됩니다)",
  "그 밖의 프레임워크는 AI 엔진에 실행 환경이 없어 아직 안 됩니다",
  "AI 엔진은 파이썬으로 만든 모델만 돌립니다 — AAS 프로그래밍 언어가 파이썬이 아니면 ONNX 로 내보내 올려야 추론됩니다(그대로 올리면 등록은 되지만 추론은 안 됩니다)",
  "이미지 · 소리 모델은 아직 안 됩니다(ONNX 도 숫자 표 입력만 됩니다)",
]

export function extensionOf(name: string): string {
  const dot = name.lastIndexOf(".")
  return dot >= 0 ? name.slice(dot).toLowerCase() : ""
}

export const toolOf = (fileName: string): Tool | null => TOOLS.find((t) => t.extension === extensionOf(fileName)) ?? null

/** 도구 표(TOOLS)에 없지만 확장자만으로 프레임워크를 아는 것(엔진 prep/surface.py 도 확장자로 본다). */
const OTHER_FRAMEWORK_LABELS: Readonly<Record<string, string>> = { ".pt": "PyTorch", ".pth": "PyTorch" }

/** 파일 꼴(확장자)이 말하는 프레임워크 이름표. 모르면 null. 파일 하나 길과 묶음 안 model/ 파일이 같은 규칙을 쓴다. */
export const frameworkLabelOf = (fileName: string): string | null => toolOf(fileName)?.label ?? OTHER_FRAMEWORK_LABELS[extensionOf(fileName)] ?? null

/** requirements.txt 글에 설치할 줄이 하나라도 있나(빈 줄 · # 주석만이면 false). 엔진도 주석만 있는 것은 「얹을 것 없음」 으로 본다. */
export const hasRequirementLines = (text: string): boolean => text.split(/\r?\n/).some((l) => l.trim() !== "" && !l.trim().startsWith("#"))

/** 묶음 안 모델이 PyTorch 일 때 화면이 할 말. 막지는 않는다(받기는 그대로 — 엔진이 서빙 시험에서 다시 본다).
 *  · problem: requirements 가 없거나 비었다(엔진 requirements_needed) — 확인할 것.
 *  · note: 실행 코드와 requirements 가 다 있다 — 알림.
 *  · 실행 코드가 없으면 둘 다 null: 그 말은 묶음 목록의 entry.py 줄(AI 엔진이 모델을 띄울 수 없어요)이 이미 한다.
 *  PyTorch 가 아니면 둘 다 null. */
export function torchBundleSay(label: string | null | undefined, parts: { entry: boolean; requirementsUsable: boolean }): { problem: string | null; note: string | null } {
  if (label !== "PyTorch") return { problem: null, note: null }
  if (!parts.requirementsUsable) return { problem: PYTORCH_NEEDS_REQUIREMENTS, note: null }
  return { problem: null, note: parts.entry ? PYTORCH_BUNDLE_NOTE : null }
}

/** PyTorch 저장본(torch.save)은 zip 이고 torch 가 첫 항목으로 「<뿌리>/data.pkl」 을 쓴다(0343 실제 가중치로 확인 · 엔진 prep/surface.py 도 둘째 조각을 본다).
 * 파일 앞 바이트(지역 머리글 하나가 들 만큼)로 그 표식을 본다. 확장자를 바꾼 가중치(.bin 등)를 알아보는 데 쓴다. */
export function isTorchArchiveHead(head: Uint8Array): boolean {
  if (head.length < 30 || head[0] !== 0x50 || head[1] !== 0x4b || head[2] !== 0x03 || head[3] !== 0x04) return false
  const nameLength = head[26] | (head[27] << 8)
  if (nameLength === 0 || head.length < 30 + nameLength) return false
  const parts = new TextDecoder().decode(head.subarray(30, 30 + nameLength)).split("/")
  return parts.length === 2 && parts[1] === "data.pkl"
}

/** 확장자로 프레임워크는 아는데 모델 파일 하나로는 띄울 수 없는 꼴이면 그 글, 아니면 null. 파일 하나 길(막음)이 쓴다 — 묶음 길은 torchBundleSay. */
export function noRuntimeReason(fileName: string): string | null {
  const ext = extensionOf(fileName)
  if (ext === ".pt" || ext === ".pth") return PYTORCH_NEEDS_BUNDLE
  return null
}

// AAS 도구 글(「CatBoost 1.2.5」 · 「scikit-learn (joblib)」)에서 이름 하나를 고른다 — 엔진 prep/match.py 의 낱말 맞대기를 따른다.
const ALIASES: Record<string, string> = {
  sklearn: "sklearn", scikitlearn: "sklearn", xgboost: "xgboost", lightgbm: "lightgbm", lgbm: "lightgbm",
  catboost: "catboost", pytorch: "pytorch", torch: "pytorch", onnx: "onnx", tensorflow: "tensorflow", keras: "keras",
}
/** AI 엔진에 기준 실행 환경이 있는 도구(엔진 env_profiles.py 의 표 도구 넷 + onnxruntime). */
const RUNNABLE = new Set(TOOLS.map((t) => t.framework))

/** AAS 도구 글 → 그 안에서 찾은 아는 이름들(엔진 낱말 · 겹침 없음). 모르는 글이면 빈 목록. */
export function aasFrameworkNames(raw: string): string[] {
  const words = raw.trim().toLowerCase().split(/[\s,;()/[\]]+/).filter(Boolean)
  const keys = words.map((w) => w.replace(/[-_]?v?\d[\d.]*$/, "").replace(/[^a-z0-9]/g, ""))
  const pairs = keys.slice(1).map((k, i) => keys[i] + k)
  return [...new Set([...keys, ...pairs].flatMap((k) => (Object.hasOwn(ALIASES, k) ? [ALIASES[k]] : [])))]
}

/** AAS 도구 글 → 아는 이름 하나. 비었거나 모르는 글 · 이름이 둘 이상이면 null(맞대지 않는다). */
export function aasFramework(raw: string): string | null {
  const found = aasFrameworkNames(raw)
  return found.length === 1 ? found[0] : null
}

/** note: 막지는 않지만 고른 순간 알릴 것. */
export type ModelPlan =
  | { kind: "generated"; tool: Tool; note: string | null }
  | { kind: "own-code"; note: string | null }
  | { kind: "blocked"; reason: string }

/** 확장자가 도구를 말하면 엔진은 모델 파일 값으로 띄우고 알림만 남긴다(엔진 prep/match.py · 0274). 고칠 칸은 없다 — 모델 상세가 다름을 보인다(0284). */
export const toolNote = (tool: Tool, aasToolText: string) =>
  // 이름이 둘 이상이면 어느 것인지 몰라 상세가 「다름」 을 말하지 않는다(framework-source) — 그 줄을 약속하지 않는다(0308)
  aasFrameworkNames(aasToolText).length > 1
    ? `AAS 의 프레임워크 칸(${aasToolText.trim()})에 이름이 둘 이상 적혀 있습니다 — 등록은 됩니다. AI 엔진은 모델 파일 값(${tool.label})으로 띄웁니다`
    : `AAS 의 프레임워크는 ${aasToolText.trim()} 인데 모델 파일은 ${tool.label}(${tool.extension})입니다 — 등록은 됩니다. AI 엔진은 모델 파일 값(${tool.label})으로 띄우고, 모델 상세에 AAS 와 다르다고 보입니다`

const blocked = (reason: string): ModelPlan => ({ kind: "blocked", reason })
const mismatch = (tool: Tool, declared: string) =>
  blocked(`모델 파일은 ${tool.label}(${tool.extension})인데 AAS 프레임워크는 ${frameworkWord(declared)} 입니다`)

/** 확장자만으로 엔진이 도구를 아는 것(엔진 prep/match.py 의 _AUTO_EXTENSIONS 중 도구가 있는 것) — 이 셋은 AAS 도구와 달라도 막지 않는다.
 * .json · .txt · pickle 은 AAS 도구가 말해야 한다. */
const SELF_NAMING = new Set([".cbm", ".ubj", ".onnx"])

/** hasOwnCode: 사람이 entry.py 를 골랐나. 파일 확장자가 도구를 말하면 AAS 도구와 맞아야 하고, 말하지 않으면 AAS 도구가 실행 환경을 정한다. */
export function modelPlan(fileName: string, aasToolText: string, hasOwnCode: boolean): ModelPlan {
  const ext = extensionOf(fileName)
  if (ext === ".zip") return blocked(ZIP_IN_MODEL_FIELD)
  const noRuntime = noRuntimeReason(fileName)
  if (noRuntime) return blocked(noRuntime)
  const tool = toolOf(fileName)
  const declared = aasFramework(aasToolText)
  if (tool && SELF_NAMING.has(ext)) {
    // ONNX 는 다른 도구로 학습해 내보낸 파일이라 AAS 프레임워크(학습한 도구)와 다른 것이 보통이다 — 알림을 띄우지 않는다.
    // 무엇에서 내보냈는지(producer)와 AAS 를 맞댄 것은 「AAS 와 대조」 표가 보인다(model-match). 엔진도 엇갈림이 아니라 알림으로 띄운다(NOTICE_ONNX).
    const differs = aasToolText.trim() && declared !== tool.framework && tool.framework !== "onnx"
    const note = differs ? toolNote(tool, aasToolText) : null
    return hasOwnCode ? { kind: "own-code", note } : { kind: "generated", tool, note }
  }
  if (tool) {
    if (!declared) return blocked(aasToolText.trim() ? NO_RUNTIME : toolUnknown(ext))
    // pickle(joblib · pkl)은 확장자가 도구를 말하지 않는다 — 실행 코드를 주면 AAS 도구의 실행 환경에서 돈다
    if (tool.framework === "sklearn" && hasOwnCode) return RUNNABLE.has(declared) ? { kind: "own-code", note: null } : blocked(NO_RUNTIME)
    if (declared !== tool.framework) return mismatch(tool, declared)
    return hasOwnCode ? { kind: "own-code", note: null } : { kind: "generated", tool, note: null }
  }
  if (declared === "pytorch") return blocked(PYTORCH_NEEDS_BUNDLE)
  return declared && RUNNABLE.has(declared) ? { kind: "own-code", note: null } : blocked(NO_RUNTIME)
}
