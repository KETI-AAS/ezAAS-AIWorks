// 세 칸의 재료 + 실행 코드 본 → 엔진 묶음 zip 하나(카드 0226). React 없음.
// 묶음 꼴은 학습 묶음과 같다: entry.py · meta.json · requirements.txt · model/model.<확장자> · reference/input.json · output.json.
// 등록 요청은 이 zip 을 지금의 모델 묶음 그대로 싣는다(요청 몸통 · 머리글 바뀜 없음).
import type { Materials } from "@/lib/register/bundle/materials"
import { storeZip } from "@/lib/register/bundle/store-zip"
import { repackZip, type ZipSeen } from "@/lib/register/bundle/zip-map"
type RegError = { status: number; code: string; message: string; reason?: string }
import { taskOfProblem } from "@/lib/register/task-of-problem"

/** 화면 서버가 실행 코드 본(assets/bundle/entry.py)을 그대로 내주는 길. */
export const ENTRY_URL = "/api/bundle-entry"
/** 주석만 있는 requirements — 엔진이 「짓기 필요 없음」으로 보고 그 도구의 기준 이미지를 쓴다. */
export const REQUIREMENTS = "# no extra packages: the base image of the tool is used\n"
export const ENTRY_FAILED = "실행 코드를 받지 못해 묶음을 만들지 못했습니다. 잠시 뒤 다시 시도해 주세요."

// 요청의 과제 낱말(X-Task-Type)과 같은 낱말을 쓴다 — 한 곳(task-of-problem)에서 만든다
const problemType = (classes: Materials["classes"]) => taskOfProblem(classes ? "classification" : "regression", classes ?? [])

/** 우리 실행 코드는 학습 묶음처럼 model/model.<확장자> 를 읽고, 사람이 준 실행 코드는 원래 이름을 읽는다. */
export const modelFileInBundle = (m: Materials, originalName: string) => (m.tool ? `model${m.tool.extension}` : originalName)

export function metaJson(m: Materials, originalName: string): string {
  return JSON.stringify({
    algorithm: m.tool?.algorithm,
    model_file: modelFileInBundle(m, originalName),
    columns: m.columns,
    classes: m.classes,
    target: m.target,
    problem_type: problemType(m.classes),
    outputs: m.outputs,
    original_file: originalName,
  })
}

/** 묶음 이름: 모델 파일 이름의 확장자만 .zip 으로. */
export const bundleName = (modelFileName: string) => `${modelFileName.replace(/\.[^.]*$/, "") || "model"}.zip`

const text = (value: string) => new Blob([value])

/** entry: 우리 실행 코드 본의 글(사람이 준 실행 코드면 쓰지 않는다 — 그때 meta.json 도 만들지 않는다). */
export async function assembleBundle(model: File, m: Materials, entry: string): Promise<File> {
  const code = m.own
    ? [
        { name: "entry.py", data: m.own.entry },
        ...(m.own.requirements ? [{ name: "requirements.txt", data: m.own.requirements }] : []),
      ]
    : [
        { name: "entry.py", data: text(entry) },
        { name: "meta.json", data: text(metaJson(m, model.name)) },
        { name: "requirements.txt", data: text(REQUIREMENTS) },
      ]
  const zip = await storeZip([
    ...code,
    { name: `model/${modelFileInBundle(m, model.name)}`, data: model },
    { name: "reference/input.json", data: text(m.inputJson) },
    ...(m.answerJson === null ? [] : [{ name: "reference/output.json", data: text(m.answerJson) }]),
  ])
  return new File([zip], bundleName(model.name), { type: "application/zip" })
}

export type Built = { ok: true; file: File } | { ok: false; error: RegError }

export const REPACK_FAILED = "고른 zip 을 다시 묶지 못했습니다. zip 을 새로 만들어 올려 주세요."

/** 「등록」 때(zip 을 고른 길): 바꿀 것이 없으면 고른 파일 그대로, 있으면 표준 이름으로 다시 묶는다. */
export async function repackPicked(zip: File, seen: ZipSeen | null): Promise<Built> {
  if (!seen?.items || !seen.changed) return { ok: true, file: zip }
  try {
    return { ok: true, file: await repackZip(zip, seen.items, seen) }
  } catch {
    return { ok: false, error: { status: 0, code: "registration.bundle_repack_failed", message: REPACK_FAILED } }
  }
}

const entryFailed = (status: number): { ok: false; error: RegError } => ({ ok: false, error: { status, code: "registration.bundle_entry_unavailable", message: ENTRY_FAILED } })

/** 화면 서버에서 실행 코드 본(entry.py)의 글을 받는다. 못 받으면 오류 하나(status 0 = 연결 못 함). 부르는 쪽이 get 을 바꿔 끼울 수 있다. */
export async function fetchEntry(get: typeof fetch = fetch): Promise<{ ok: true; text: string } | { ok: false; error: RegError }> {
  try {
    const res = await get(ENTRY_URL, { cache: "no-store" })
    return res.ok ? { ok: true, text: await res.text() } : entryFailed(res.status)
  } catch {
    return entryFailed(0)
  }
}

/** 「등록」 때: 실행 코드 본을 받아 묶음을 짓는다. 못 받으면 등록 요청을 보내지 않는다. */
export async function buildBundle(model: File, m: Materials): Promise<Built> {
  try {
    if (m.own) return { ok: true, file: await assembleBundle(model, m, "") }
    const entry = await fetchEntry()
    if (!entry.ok) return entry
    return { ok: true, file: await assembleBundle(model, m, entry.text) }
  } catch {
    return entryFailed(0)
  }
}
