// 모델 AAS 의 학습 설정 한 줄(AI 명판 / AITypeSpecificInformation / Hyperparameter / Hyperparameter)을 읽는 순수 모듈.
// React · fetch 없음, 던지지 않는다.
// 꼴은 「이름=값, 이름=값」 이고 이름은 엔진 칸 이름 그대로다(엔진이 만든 명판은 뒤에 「; random_seed=…; split=…」 가 붙어 「;」 앞만 읽는다).
// 같은 묶음 안의 알고리즘별 템플릿 칸(…/CatBoostSpecificInformation/Hyperparameter/*)은 이름이 엔진과 달라 읽지 않는다 — 대응표는 짐작이 된다.
import { exactSubmodelKind, isPlaceholder } from "@/lib/aas/ai-submodel"
import type { Submodel, SubmodelElement } from "@/lib/aas/aas-types"

export const AAS_HP_PATH = ["AITypeSpecificInformation", "Hyperparameter", "Hyperparameter"] as const

export type AasHyperparameters =
  // skipped = 「이름=값」 꼴이 아니거나 같은 이름이 두 번 나와 읽지 않은 조각 수(그 이름은 값으로 쓰지 않는다)
  | { kind: "found"; values: Record<string, string>; from: string; skipped: number }
  | { kind: "none"; reason: string }

export const AAS_HP_REASONS = {
  noEnvironment: "모델 AAS 를 받지 못해 엔진 기본값으로 채웠습니다.",
  omitted: "모델 AAS 가 커서 등록 서비스가 보내지 않아 엔진 기본값으로 채웠습니다.",
  noNameplate: "모델 AAS 에 AI 모델 명판 서브모델이 없어 엔진 기본값으로 채웠습니다.",
  noElement: "모델 AAS 에 학습 설정 칸이 없어 엔진 기본값으로 채웠습니다.",
  empty: "모델 AAS 의 학습 설정 칸이 비어 있어 엔진 기본값으로 채웠습니다.",
  unreadable: "모델 AAS 의 학습 설정 글을 「이름=값」 으로 읽지 못해 엔진 기본값으로 채웠습니다.",
} as const

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v)
const keyOf = (s: unknown) => (typeof s === "string" ? s : "").toLowerCase().replace(/[^a-z0-9]/g, "")

function childNamed(els: unknown, idShort: string): SubmodelElement | undefined {
  if (!Array.isArray(els)) return undefined
  return els.find((e): e is SubmodelElement => isObj(e) && keyOf(e.idShort) === keyOf(idShort))
}

function submodelsOf(env: unknown): Submodel[] {
  if (!isObj(env)) return []
  if (env.modelType === "Submodel") return [env as Submodel]
  return Array.isArray(env.submodels) ? env.submodels.filter((s): s is Submodel => isObj(s)) : []
}

type Hit = { text: string; from: string }

function findLine(sm: Submodel): Hit | undefined {
  const [top, group, leaf] = AAS_HP_PATH
  const a = childNamed(sm.submodelElements, top)
  const b = a ? childNamed(a.value, group) : undefined
  const c = b ? childNamed(b.value, leaf) : undefined
  if (!c || c.modelType !== "Property") return undefined
  const text = typeof c.value === "string" ? c.value.trim() : ""
  return { text, from: [sm.idShort ?? "", a?.idShort, b?.idShort, c.idShort].join(" / ") }
}

/** 「이름=값, 이름=값; 꼬리」 → 꼴이 맞는 조각만 { 이름: 값 }. 「;」 뒤는 읽지 않는다.
 *  꼴이 틀린 조각(= 없음 · 빈 이름 · 빈 값)은 건너뛰어 센다. 같은 이름이 두 번이면 어느 값인지 모르므로 그 이름을 통째로 뺀다(짐작하지 않는다).
 *  읽은 조각이 하나도 없으면 null. */
export function parseHyperparameterLine(text: string): { values: Record<string, string>; skipped: number } | null {
  const head = text.split(";")[0] ?? ""
  const parts = head.split(",").map((p) => p.trim()).filter((p) => p !== "")
  const seen: Record<string, string[]> = {}
  let skipped = 0
  for (const p of parts) {
    const eq = p.indexOf("=")
    const name = eq > 0 ? p.slice(0, eq).trim() : ""
    const value = eq > 0 ? p.slice(eq + 1).trim() : ""
    if (name === "" || value === "") {
      skipped += 1
      continue
    }
    ;(seen[name] ??= []).push(value)
  }
  const values: Record<string, string> = {}
  for (const [name, list] of Object.entries(seen)) {
    if (list.length === 1) values[name] = list[0]
    else skipped += list.length
  }
  return Object.keys(values).length === 0 ? null : { values, skipped }
}

/** env = 등록 서비스가 준 그 모델 버전의 AAS(environment). omitted = 서비스가 AAS 를 뺀 까닭(있으면). */
export function readAasHyperparameters(env: unknown, omitted?: string | null): AasHyperparameters {
  try {
    if (omitted) return { kind: "none", reason: AAS_HP_REASONS.omitted }
    if (!isObj(env)) return { kind: "none", reason: AAS_HP_REASONS.noEnvironment }
    const plates = submodelsOf(env).filter((sm) => exactSubmodelKind(sm) === "model")
    if (plates.length === 0) return { kind: "none", reason: AAS_HP_REASONS.noNameplate }
    const hit = plates.map(findLine).find((h) => h !== undefined)
    if (!hit) return { kind: "none", reason: AAS_HP_REASONS.noElement }
    if (isPlaceholder(hit.text)) return { kind: "none", reason: AAS_HP_REASONS.empty }
    const parsed = parseHyperparameterLine(hit.text)
    if (parsed === null) return { kind: "none", reason: AAS_HP_REASONS.unreadable }
    return { kind: "found", values: parsed.values, from: hit.from, skipped: parsed.skipped }
  } catch {
    return { kind: "none", reason: AAS_HP_REASONS.unreadable }
  }
}
