// 2단계 맨 아래 「서빙 묶음 (Serving package)」: 화면이 등록 때 짓는(또는 올린 zip 에 든) 파일 나무와 줄마다 「어디서 왔나 · 상태」. React 없음.
// 12-23 사람: 「우리가 모델을 서빙하기 위해서 필요한 파일을 실제로 ZIP 으로 만들어서 올리지 않나? 이거 만들어진 거를 보여주는 화면 … 전체적으로 흐르면서 만들어진 문서라서 검수를 실시간으로 … 아래쪽, 끝 단계에서」.
// 위 칸(데이터셋 · 모델 파일 · 직접 올리기)이 바뀌면 draft · check 가 바뀌어 이 표도 바로 바뀐다. 「남은 입력 항목」 필수 판정에는 넣지 않는다 — 보이기만 한다.
// 파일 이름은 bundle/assemble.ts 가 짓는 그대로다(entry.py · requirements.txt · meta.json · model/<파일> · reference/input.json · reference/output.json).
import { modelFileInBundle } from "@/lib/register/bundle/assemble"
import { toolOf, torchBundleSay } from "@/lib/register/bundle/tools"
import type { ZipItem } from "@/lib/register/bundle/zip-top"
import type { Draft, DraftCheck } from "@/lib/register/draft"
import type { ModelFacts } from "@/lib/register/model-read"

/** ready 준비됨 · waiting 기다림(어느 단계를 채우면 생김) · problem 문제(무엇이 틀렸나) · none 없어도 돼요(선택) */
export type PartStatus = "ready" | "waiting" | "problem" | "none"

export type PackageRow = {
  /** 줄에 보이는 이름. 폴더 줄은 끝에 / */
  path: string
  /** 나무 깊이(폴더 안이면 1) */
  depth: 0 | 1
  dir: boolean
  /** 어디서 왔나 */
  origin: string
  status: PartStatus
  /** 기다리는 까닭 · 문제의 내용 · 덧붙일 말 */
  note: string | null
}

/** 모델 파일(또는 묶음)을 읽은 결과. ModelMaterials 가 읽고 화면이 위로 올려 보낸다. */
export type ModelReadOut = { of: File; done: boolean; facts: ModelFacts | null; items: readonly ZipItem[] | null; failNote: string | null }

export type PackageView = { rows: PackageRow[]; ready: number; waiting: number; problem: number; /** 있거나 생길 파일(폴더 줄 · 없어도 되는 줄 말고) 수 */ files: number; kind: "none" | "zip" | "built" }

const WAIT_MODEL = "② 모델 파일을 올리면 생겨요"
const WAIT_DATASET = "① 데이터셋을 올리면 생겨요"

const dirRow = (path: string, note: string | null = null): PackageRow => ({ path, depth: 0, dir: true, origin: "", status: "ready", note })
const part = (path: string, origin: string, status: PartStatus, note: string | null = null, depth: 0 | 1 = 0): PackageRow => ({ path, depth, dir: false, origin, status, note })

export function packageView(draft: Pick<Draft, "path" | "modelFile" | "datasetFile" | "inputFile" | "answerFile">, check: Pick<DraftCheck, "materials" | "passThrough" | "autoInput" | "states" | "missing">, read: ModelReadOut | null): PackageView {
  const file = draft.modelFile
  const rows = !file ? emptyRows(draft) : check.passThrough ? zipRows(file, read) : builtRows(draft, check, read)
  const parts = rows.filter((r) => !r.dir)
  return {
    rows,
    ready: parts.filter((r) => r.status === "ready").length,
    waiting: parts.filter((r) => r.status === "waiting").length,
    problem: parts.filter((r) => r.status === "problem").length,
    files: parts.filter((r) => r.status !== "none").length,
    kind: !file ? "none" : check.passThrough ? "zip" : "built",
  }
}

/** 모델 파일을 아직 안 올렸다: 아무것도 만들어지지 않았다. */
function emptyRows(draft: Pick<Draft, "datasetFile">): PackageRow[] {
  return [
    part("entry.py", "자동 생성(우리 실행 코드)", "waiting", WAIT_MODEL),
    part("requirements.txt", "자동 생성", "waiting", WAIT_MODEL),
    part("meta.json", "자동 생성", "waiting", WAIT_MODEL),
    dirRow("model/"),
    part("model/(모델 파일)", "② 모델 파일", "waiting", "② 모델 파일을 올려 주세요", 1),
    dirRow("reference/"),
    part("reference/input.json", draft.datasetFile ? "① 데이터셋 앞 줄" : "① 데이터셋 앞 줄(또는 직접 올림)", "waiting", draft.datasetFile ? WAIT_MODEL : WAIT_DATASET, 1),
    part("reference/output.json", "직접 올림(선택)", "none", "없어도 등록돼요", 1),
  ]
}

/** 화면이 짓는 길(모델 파일 하나): 실행 코드 · 패키지 목록 · 설명은 우리가 만들고, 모델 파일과 기준 입력은 위 칸에서 온다. */
function builtRows(draft: Pick<Draft, "modelFile" | "datasetFile" | "inputFile" | "answerFile">, check: Pick<DraftCheck, "materials" | "autoInput" | "states" | "missing">, read: ModelReadOut | null): PackageRow[] {
  const file = draft.modelFile!
  const m = check.materials
  const modelState = check.states.model
  const gap = (key: string) => check.missing.find((x) => x.key === key)?.message ?? null

  // 실행 코드 · 패키지 목록 · 설명: 모델 파일이 알려진 도구의 것이고 위 칸이 막히지 않았을 때 생긴다.
  // 파일을 읽어 보니 잘못 올린 파일(꼴이 다름 · 읽지 못함)이면 위 칸의 빨간 안내와 같은 말을 줄에도 적는다.
  const wrong = read && read.of === file && read.done ? read.failNote : null
  const codeStatus: { status: PartStatus; note: string | null } = wrong
    ? { status: "problem", note: wrong }
    : m
    ? { status: "ready", note: null }
    : modelState.kind === "error"
      ? { status: "problem", note: modelState.message }
      : { status: "waiting", note: gap("model.input") ?? gap("model.answer") ?? WAIT_MODEL }
  const modelName = m ? modelFileInBundle(m, file.name) : toolOf(file.name) ? `model${toolOf(file.name)!.extension}` : file.name

  const input: { origin: string; status: PartStatus; note: string | null } = draft.inputFile
    ? { origin: `직접 올림(${draft.inputFile.name})`, status: check.states.input.kind === "ok" ? "ready" : check.states.input.kind === "error" ? "problem" : "waiting", note: check.states.input.kind === "error" ? check.states.input.message : null }
    : check.autoInput
      ? { origin: `① 데이터셋 앞 ${check.autoInput.rows}줄 · 입력 열 ${check.autoInput.columns}개`, status: "ready", note: null }
      : draft.datasetFile
        ? { origin: "① 데이터셋 앞 줄", status: check.states.input.kind === "checking" ? "waiting" : "problem", note: gap("model.input") }
        : { origin: "① 데이터셋 앞 줄(또는 직접 올림)", status: "waiting", note: WAIT_DATASET }

  const out: PackageRow = draft.answerFile
    ? part("reference/output.json", `직접 올림(${draft.answerFile.name})`, check.states.answer.kind === "ok" ? "ready" : check.states.answer.kind === "error" ? "problem" : "waiting", check.states.answer.kind === "error" ? check.states.answer.message : null, 1)
    : part("reference/output.json", "직접 올림(선택)", "none", "없어도 등록돼요", 1)

  return [
    part("entry.py", "자동 생성(우리 실행 코드)", codeStatus.status, codeStatus.note),
    part("requirements.txt", "자동 생성", codeStatus.status, codeStatus.note),
    part("meta.json", "자동 생성", codeStatus.status, codeStatus.note),
    dirRow("model/"),
    part(`model/${modelName}`, `② 모델 파일(${file.name})`, wrong ? "problem" : modelState.kind === "ok" ? "ready" : modelState.kind === "error" ? "problem" : "waiting", wrong ?? (modelState.kind === "error" ? modelState.message : null), 1),
    dirRow("reference/"),
    part("reference/input.json", input.origin, input.status, input.note, 1),
    out,
  ]
}

/** 묶음 안 requirements.txt 줄. PyTorch 는 따로 기준 환경이 없어 requirements 로 설치해야 한다 — 없거나 비었으면 문제, 있으면 알림을 단다. 다른 도구는 없어도 된다. */
function requirementsRow(from: string, facts: Extract<ModelFacts, { kind: "zip" }>): PackageRow {
  const say = torchBundleSay(facts.tool, { entry: facts.has.entry, requirementsUsable: facts.requirementsUsable })
  if (say.problem) return part("requirements.txt", from, "problem", say.problem)
  if (facts.has.requirements) return part("requirements.txt", from, "ready", say.note)
  return part("requirements.txt", from, "none", "없어도 돼요 — 없으면 도구의 기본 환경을 써요")
}

/** 이미 묶인 zip 을 올린 길: 안에 든 것을 그대로 보인다. */
function zipRows(file: File, read: ModelReadOut | null): PackageRow[] {
  const from = "올린 묶음 안"
  const ready = read && read.of === file && read.done ? read : null
  if (!ready) {
    return ["entry.py", "requirements.txt", "meta.json"].map((p) => part(p, from, "waiting", "묶음을 읽는 중이에요")).concat([dirRow("model/"), part("model/…", from, "waiting", "묶음을 읽는 중이에요", 1), dirRow("reference/"), part("reference/input.*", from, "waiting", "묶음을 읽는 중이에요", 1)])
  }
  const facts = ready.facts
  if (!facts || facts.kind !== "zip") {
    const why = ready.failNote ?? (facts?.kind === "unreadable" ? facts.reason : "묶음을 읽지 못했어요")
    return [part("묶음(zip)", from, "problem", why)]
  }
  const files = (ready.items ?? []).map((i) => i.name).filter((n) => !n.endsWith("/") && !n.startsWith("__MACOSX/") && n.split("/").pop() !== ".DS_Store")
  const innerModel = files.filter((n) => n.startsWith("model/"))
  const innerInput = files.filter((n) => /^reference\/input\.[^/]+$/.test(n))
  const innerOutput = files.filter((n) => /^reference\/output\.[^/]+$/.test(n))
  const have = facts.has
  return [
    have.entry ? part("entry.py", from, "ready") : part("entry.py", from, "problem", "묶음에 실행 코드(entry.py)가 없어요 — AI 엔진이 모델을 띄울 수 없어요"),
    requirementsRow(from, facts),
    have.meta ? part("meta.json", from, "ready") : part("meta.json", from, "none", "없어도 돼요"),
    dirRow("model/"),
    ...(innerModel.length ? innerModel.map((n) => part(n, from, "ready", null, 1)) : [part("model/…", from, "problem", "묶음에 모델 파일(model/)이 없어요", 1)]),
    dirRow("reference/"),
    innerInput.length ? part(innerInput[0], from, "ready", null, 1) : part("reference/input.*", from, "none", "묶음에 없어요 — 없으면 등록 때 서빙 시험에 넣어 볼 입력이 없어요", 1),
    innerOutput.length ? part(innerOutput[0], from, "ready", null, 1) : part("reference/output.*", from, "none", "없어도 등록돼요", 1),
  ]
}

export const STATUS_WORD: Record<PartStatus, string> = { ready: "준비됨", waiting: "기다림", problem: "문제", none: "없어도 돼요" }

export function packageHeadline(view: PackageView): string {
  if (view.kind === "none") return "모델 파일을 올리면 AI 엔진이 받을 묶음이 여기에 만들어져요."
  const bits = [`준비됨 ${view.ready}`, view.waiting ? `기다림 ${view.waiting}` : null, view.problem ? `문제 ${view.problem}` : null].filter(Boolean)
  return `${view.kind === "zip" ? "올린 묶음(zip)" : "등록할 때 만드는 묶음"} — 파일 ${view.files}개 중 ${bits.join(" · ")}`
}
