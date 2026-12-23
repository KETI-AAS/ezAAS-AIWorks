// 0343: 모델 상세 · 추론 화면이 「실제로 무엇이 돌아가나」를 보이는 글. React 없음.
// AAS 에 적힌 프레임워크(model.framework)와 AI 엔진이 알려 준 실행 환경(GET /model-versions/{판} 의 runtime)을 맞대어 화면 글을 만든다.
// runtime 이 없으면(옛 엔진 · 읽지 못함 · 엔진이 모르는 판) AAS 글 그대로 — 지어내지 않는다.
import type { EngineRuntime } from "@/lib/data-source/contract"
import { frameworkWord } from "@/lib/register/code-words"

export type RuntimeView = {
  /** 「프레임워크」 칸에 보일 글. runtime 이 있으면 「ONNX 런타임 1.31.1」, 없으면 AAS 글 그대로(없으면 빈 글). */
  value: string
  /** AAS 와 엔진이 다를 때만 붙는 한 줄. 아니면 null. */
  note: string | null
  /** 파이썬 버전(「3.12」). runtime 이 없거나 비면 null. */
  python: string | null
  /** 실행 장치(「CPU」). runtime 이 없거나 비면 null. */
  accelerator: string | null
}

const rec = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null)

/** 엔진 응답의 runtime 칸을 읽는다. 칸이 없거나(옛 엔진) 꼴이 아니면 null — 없는 것과 같다. */
export function parseRuntime(v: unknown): EngineRuntime | null {
  const r = rec(v)
  if (!r || typeof r.framework !== "string" || r.framework.trim() === "") return null
  const text = (x: unknown) => (typeof x === "string" ? x.trim() : "")
  return {
    framework: r.framework.trim(),
    framework_version: text(r.framework_version),
    python: text(r.python),
    accelerator: text(r.accelerator),
  }
}

// 이름 비교용 별칭. 키는 소문자 알파벳만 남긴 글, 값은 엔진 낱말(ENV_FRAMEWORKS)이다.
const ALIASES: Record<string, string> = {
  sklearn: "sklearn", scikitlearn: "sklearn", scikit: "sklearn",
  torch: "pytorch", pytorch: "pytorch",
  onnx: "onnx", onnxruntime: "onnx",
  tf: "tensorflow", tensorflow: "tensorflow",
  keras: "keras", xgboost: "xgboost", lightgbm: "lightgbm", catboost: "catboost",
}

/** 프레임워크 글을 비교용 낱말로. 「scikit-learn 1.7」 · 「sklearn」 · 「Scikit-Learn」 이 모두 sklearn 이다. 모르는 이름은 소문자 알파벳만 남긴 글. */
export function canonicalFramework(text: string): string {
  const head = text.trim().toLowerCase().split(/[\d(]/)[0]
  const letters = head.replace(/[^a-z]/g, "")
  return ALIASES[letters] ?? letters
}

/** 「+cpu」 · 「+cu121」 같은 파이토치 빌드 꼬리를 읽기 쉽게. 「2.15.0+cpu」 → 「2.15.0 (CPU)」. */
function versionText(raw: string): string {
  const v = raw.trim()
  const plus = v.indexOf("+")
  if (plus < 0) return v
  const base = v.slice(0, plus)
  const local = v.slice(plus + 1).trim()
  if (local === "") return base
  const cuda = /^cu(\d{2})(\d)$/i.exec(local)
  const label = /^cpu$/i.test(local) ? "CPU" : cuda ? `CUDA ${cuda[1]}.${cuda[2]}` : local
  return `${base} (${label})`
}

/** 실행 환경에서의 프레임워크 이름. ONNX 는 모델 파일 형식이 아니라 실행기를 말하므로 「ONNX 런타임」. */
function runtimeName(framework: string): string {
  const key = canonicalFramework(framework)
  if (key === "onnx") return "ONNX 런타임"
  const word = frameworkWord(key)
  return word !== key ? word : framework
}

function acceleratorText(raw: string): string | null {
  const v = raw.trim()
  if (v === "") return null
  const lower = v.toLowerCase()
  if (lower === "cpu") return "CPU"
  if (lower === "gpu") return "GPU"
  if (lower === "cuda") return "GPU (CUDA)"
  return v
}

/** 「으로」 · 「로」 고르기. 한글은 받침(ㄹ 은 「로」), 영문은 읽는 소리의 끝(L · M · N · R)을 본다. */
function withRo(word: string): string {
  const last = [...word.trim()].pop() ?? ""
  const code = last.charCodeAt(0)
  if (code >= 0xac00 && code <= 0xd7a3) {
    const jong = (code - 0xac00) % 28
    return `${word}${jong === 0 || jong === 8 ? "로" : "으로"}`
  }
  const lower = last.toLowerCase()
  // 엘 · 알 · 일 · 칠 · 팔 은 ㄹ 받침이라 「로」, 엠 · 엔 · 영 · 삼 · 육 은 그 밖의 받침이라 「으로」.
  if ("mn036".includes(lower)) return `${word}으로`
  return `${word}로`
}

/** 「프레임워크」 칸의 화면 글. aasFramework 는 AAS 에 적힌 글, runtime 은 엔진이 알려 준 실행 환경(없으면 null · undefined). */
export function runtimeView(aasFramework: string | null | undefined, runtime: EngineRuntime | null | undefined): RuntimeView {
  const aas = (aasFramework ?? "").trim()
  if (!runtime || runtime.framework.trim() === "") return { value: aas, note: null, python: null, accelerator: null }

  const name = runtimeName(runtime.framework)
  const version = versionText(runtime.framework_version ?? "")
  const differs = aas !== "" && canonicalFramework(aas) !== canonicalFramework(runtime.framework)
  return {
    value: version === "" ? name : `${name} ${version}`,
    note: differs ? `AAS 에는 ${withRo(aas)} 적혀 있어요 — AI 엔진은 ${withRo(name)} 실행해요` : null,
    python: runtime.python?.trim() ? runtime.python.trim() : null,
    accelerator: acceleratorText(runtime.accelerator ?? ""),
  }
}

/** 추론 화면 「실행 환경」 한 줄. runtime 이 없으면 null(부르는 쪽이 지금 글을 그대로 둔다). */
export function runtimeEnvLine(runtime: EngineRuntime | null | undefined): string | null {
  if (!runtime || runtime.framework.trim() === "") return null
  const v = runtimeView(null, runtime)
  return [v.value, v.python ? `파이썬 ${v.python}` : null, v.accelerator].filter(Boolean).join(" · ")
}
