"use client"

import { useEffect, useMemo, useState } from "react"
import { AlertTriangle, ChevronRight } from "lucide-react"

import { TermTip } from "@/components/ui/term-tip"
import { cn } from "@/lib/utils"

import { readDatasetHead } from "@/lib/register/bundle/auto-input"
import { problemWord } from "@/lib/register/code-words"
import { withModelFile, type AasFacts, type Draft, type DraftCheck, type MissingKey } from "@/lib/register/draft"
import { FIELD_NAME, WHY } from "@/lib/register/field-names"
import { applyMatch, initialSteps, reviewModelFile, toolLabelOf, countFiles, type RefInput, type ReviewStep } from "@/lib/register/model-review"
import type { ZipItem } from "@/lib/register/bundle/zip-top"
import type { ModelFacts, Problem } from "@/lib/register/model-read"
import type { ModelReadOut } from "@/lib/register/serving-package"
import { modelInputsOf, truthOfFacts, type ModelInputs } from "@/lib/register/input-truth"

import { buildMatch } from "@/lib/register/model-match"
import { languageIssue, languageOnnxNote, ONNX_PATH, servedFileName } from "@/lib/register/language-gate"
import type { AasLanguage } from "@/lib/register/aas-values"
import { onnxInputs, usedOutput, valueText } from "@/lib/register/onnx-read"

import { fieldId, FileSlot } from "./fields"
import { MatchTable } from "./match-table"
import { ReviewSteps } from "./review-steps"

type Props = {
  scope: number
  draft: Draft
  /** 파일이 말하는 값과 AAS 값을 맞대 보려고 받는다 */
  facts: AasFacts
  check: DraftCheck
  error: (key: MissingKey) => string | undefined
  onChange: (next: (draft: Draft) => Draft) => void
  /** 모델 파일이 말하는 입력 이름과 데이터셋 파일의 열을 읽을 때마다 알린다(② 추론 정보의 입력 맞대기가 쓴다) */
  onInputs?: (read: InputsRead) => void
  /** 올린 모델 파일(또는 묶음)을 읽은 결과를 알린다(맨 아래 「서빙 묶음」 이 쓴다) */
  onRead?: (read: ModelReadOut) => void
}

/** ① 에서 읽어 ② 로 넘기는 것. 읽지 못했거나 아직 안 읽은 쪽은 null. */
export type InputsRead = { modelInputs: ModelInputs | null; datasetColumns: string[] | null }

/** 읽은 결과는 무엇을 읽은 것인지(`of`)와 함께 둔다 — 파일이 바뀌면 다시 읽기 전까지 「읽는 중」 이다. steps 는 읽는 도중에도 갱신된다. */
type ModelRead = { of: File; steps: ReviewStep[]; facts: ModelFacts | null; items: ZipItem[] | null; refInput: RefInput | null; done: boolean }
/** columns 는 맞히는 열을 뺀 것, all 은 맞히는 열까지 파일의 열 전부 */
type ColumnsRead = { of: File; columns: string[] | null; all: string[] | null }

const PART_LABEL = { entry: "entry.py", requirements: "requirements.txt", meta: "meta.json", model: "model/", refInput: "reference/input", refOutput: "reference/output" } as const

const NAMES_SHOWN = 4

function nameList(names: string[]): string {
  const shown = names.slice(0, NAMES_SHOWN).join(" · ")
  return names.length > NAMES_SHOWN ? `${shown} 외 ${names.length - NAMES_SHOWN}개` : shown
}

/** 파일에서 알아낸 것을 칸 이름 · 값 쌍으로. 알아내지 못한 것은 줄을 만들지 않는다. */
export function factRows(read: ModelFacts): { label: string; value: string }[] {
  switch (read.kind) {
    case "zip":
      return [
        { label: "묶음 안", value: (Object.keys(PART_LABEL) as (keyof typeof PART_LABEL)[]).filter((k) => read.has[k]).map((k) => PART_LABEL[k]).join(" · ") || "맨 위 자리 부품이 없어요" },
        ...(read.tool ? [{ label: "프레임워크", value: read.tool }] : []),
      ]
    case "tool-only":
      return read.tool ? [{ label: "프레임워크", value: `${read.tool} (${read.ext})` }] : [{ label: "파일 꼴", value: read.ext || "확장자 없음" }]
    case "unreadable":
      return []
    case "onnx": {
      const ins = onnxInputs(read)
      const used = usedOutput(read)
      const list = (values: typeof read.inputs) => (values.length > NAMES_SHOWN ? [...values.slice(0, NAMES_SHOWN).map(valueText), `외 ${values.length - NAMES_SHOWN}개`] : values.map(valueText)).join(" / ")
      return [
        { label: "프레임워크", value: "ONNX" },
        ...(read.producer ? [{ label: "내보낸 도구 (Producer)", value: [read.producer, read.producerVersion].filter(Boolean).join(" ") }] : []),
        ...(read.opsets.length ? [{ label: "연산자 버전 (Opset)", value: read.opsets.join(" · ") }] : []),
        { label: `입력 (Inputs) ${read.inputs.length}개`, value: list(read.inputs) || "없음" },
        { label: "입력 넣는 법", value: ins.kind === "stacked" ? `칸 ${ins.count ?? "?"}개를 한 줄로 쌓아 넣어요` : ins.kind === "named" ? "칸마다 입력 이름으로 넣어요" : ins.why },
        { label: `출력 (Outputs) ${read.outputs.length}개`, value: list(read.outputs) },
        ...(used && read.outputs.length > 1 ? [{ label: "쓰는 출력", value: `${used.name} (첫 tensor 출력)` }] : []),
      ]
    }
    default:
      return [
        { label: "프레임워크", value: read.kind === "lightgbm" ? "LightGBM" : "XGBoost" },
        ...(read.problem ? [{ label: FIELD_NAME.problem, value: problemWord(read.problem) }] : []),
        ...(read.classes ? [{ label: "클래스 수", value: `${read.classes}개` }] : []),
        ...(read.featureCount !== null ? [{ label: "입력 칸", value: `${read.featureCount}개${read.features ? ` (${nameList(read.features)})` : ""}` }] : []),
      ]
  }
}

/** 파일이 말하는 문제 유형과 지금 값(AAS 또는 사람이 고른 것)이 다를 때의 한 줄. 같거나 한쪽이 없으면 null. */
export function problemWarning(fileProblem: Problem | null, aasProblem: string, chosen: string): string | null {
  if (!fileProblem) return null
  const current = chosen || aasProblem
  if (!current || current === fileProblem) return null
  return `${chosen ? "고른 값은" : "AAS 는"} ${problemWord(current)}, 파일은 ${problemWord(fileProblem)}로 읽혀요 — 확인해 주세요`
}

/** 파일이 말하는 입력 칸 이름과 데이터셋 파일의 열(맞히는 열 뺀)이 다를 때의 한 줄. 같거나 맞댈 수 없으면 null. */
export function columnsWarning(features: string[] | null, featureCount: number | null, columns: string[] | null): string | null {
  if (!columns) return null
  if (features) {
    const gone = features.filter((n) => !columns.includes(n))
    const extra = columns.filter((n) => !features.includes(n))
    if (gone.length === 0 && extra.length === 0) return null
    return `모델 파일의 입력 칸 ${features.length}개와 데이터셋 파일의 열 ${columns.length}개가 달라요${gone.length ? ` — 데이터셋에 없는 것: ${nameList(gone)}` : ""}${extra.length ? ` — 모델에 없는 것: ${nameList(extra)}` : ""}`
  }
  if (featureCount !== null && featureCount !== columns.length) return `모델 파일의 입력 칸은 ${featureCount}개, 데이터셋 파일의 열은 ${columns.length}개예요 — 확인해 주세요`
  return null
}

/** 모델 파일 한 칸 + 파일에서 알아낸 것(빠진 칸은 오른쪽 「남은 입력 항목」 한 곳에서만 — 사람 12-23). 묶음(zip)이든 모델 파일이든 같은 칸에 올린다. */
export function ModelMaterials({ scope, draft, facts, check, error, onChange, onInputs, onRead }: Props) {
  const id = (key: MissingKey) => fieldId(scope, key)
  const file = draft.modelFile
  const dataset = draft.datasetFile
  const target = facts.prefill.outputTarget.value
  const aasProblem = facts.prefill.problem.value

  const [read, setRead] = useState<ModelRead | null>(null)
  useEffect(() => {
    if (!file) return
    let current = true
    reviewModelFile(file, (steps) => {
      if (current) setRead({ of: file, steps, facts: null, items: null, refInput: null, done: false })
    })
      .catch((): Awaited<ReturnType<typeof reviewModelFile>> => ({ steps: initialSteps(file.name).map((st, i) => (i === 0 ? { ...st, state: "fail", note: "파일을 읽지 못했어요." } : { ...st, state: "skip" })), facts: { kind: "unreadable", reason: "파일을 읽지 못했어요." }, items: null }))
      .then((next) => {
        if (current) setRead({ of: file, steps: next.steps, facts: next.facts, items: next.items, refInput: next.refInput ?? null, done: true })
      })
    return () => {
      current = false
    }
  }, [file])

  useEffect(() => {
    if (!file || !onRead) return
    const mine = read?.of === file ? read : null
    onRead({ of: file, done: !!mine?.done, facts: mine?.done ? mine.facts : null, items: mine?.done ? mine.items : null, failNote: mine?.done ? (mine.steps.find((s) => s.state === "fail")?.note ?? null) : null })
  }, [file, read]) // eslint-disable-line react-hooks/exhaustive-deps

  // 데이터셋 파일의 열은 파일이 입력 칸 이름을 줄 때만 맞대 본다.
  const [columnsRead, setColumnsRead] = useState<ColumnsRead | null>(null)
  useEffect(() => {
    if (!dataset) return
    let current = true
    readDatasetHead(dataset, target)
      .then((head) => (head.ok ? { columns: head.columns, all: head.targetFound ? [...head.columns, target.trim()] : head.columns } : null))
      .catch(() => null)
      .then((read) => {
        if (current) setColumnsRead({ of: dataset, columns: read?.columns ?? null, all: read?.all ?? null })
      })
    return () => {
      current = false
    }
  }, [dataset, target])

  const here = file && read?.of === file ? read : null
  const got = here?.done ? here.facts : null
  const reading = !!file && !here?.done
  const tabular = got && (got.kind === "lightgbm" || got.kind === "xgboost") ? got : null
  const fileProblem = tabular?.problem ?? null

  // 파일이 문제 유형을 말하고 AAS 에 없으면 채운다. 사람이 이미 골랐으면 건드리지 않는다.
  useEffect(() => {
    if (fileProblem && !aasProblem) onChange((d) => (d.problem ? d : { ...d, problem: fileProblem }))
  }, [fileProblem, aasProblem]) // eslint-disable-line react-hooks/exhaustive-deps

  const columns = dataset && columnsRead?.of === dataset ? columnsRead.columns : null
  const modelInputs = useMemo(() => (got ? modelInputsOf(got, here?.refInput ?? null) : null), [got, here?.refInput])
  const allColumns = dataset && columnsRead?.of === dataset ? columnsRead.all : null
  const truth = useMemo(() => truthOfFacts(facts, modelInputs, allColumns), [facts, modelInputs, allColumns])
  useEffect(() => {
    onInputs?.({ modelInputs, datasetColumns: allColumns })
  }, [modelInputs, allColumns]) // eslint-disable-line react-hooks/exhaustive-deps
  // 「AAS 와 대조」 는 실제로 맞댄 항목의 표다. 데이터셋 열을 읽는 중이면 아직 진행 중으로 둔다.
  const columnsPending = !!tabular && !!dataset && columnsRead?.of !== dataset
  const table = file && got && got.kind !== "unreadable" ? buildMatch({ fileName: file.name, got, facts, chosenProblem: draft.problem, truth, modelInputs, datasetColumns: columns }) : null
  const steps = here ? (here.done ? applyMatch(here.steps, table, columnsPending) : here.steps) : file ? initialSteps(file.name) : []
  // 잘못 올린 파일(꼴이 다름 · 읽지 못함)은 칸 바로 아래에 빨간 한 줄로 무엇이 틀렸는지 말한다.
  const wrong = here?.done ? (here.steps.find((s) => s.state === "fail")?.note ?? null) : null
  const chip = file ? toolLabelOf(got, file.name) : null
  const extra = got?.kind === "zip" && here?.items ? `파일 ${countFiles(here.items)}개 감지됨` : null

  return (
    <div className="flex flex-col gap-6">
      <LanguageNotice language={facts.language} fileName={servedFileName(file?.name, got)} />
      <FileSlot
        id={id("model.file")}
        label={FIELD_NAME.modelFile}
        why={WHY.modelFile}
        file={file}
        state={wrong ? { kind: "error", message: wrong } : check.states.model}
        done={check.states.model.kind === "ok" && !wrong}
        error={error("model.file")}
        chip={chip}
        extra={extra}
        fileIcon
        onChange={(modelFile) => onChange((d) => withModelFile(d, modelFile))}
      />

      {file ? (
        <section aria-label="파일에서 알아낸 것" data-model-read={reading ? "reading" : "done"} className="flex flex-col gap-3 rounded-xl border border-border bg-muted/30 p-4 md:p-5">
          <ReviewSteps steps={steps} reading={reading} />
          {reading ? (
            <p role="status" className="text-sm text-muted-foreground">
              파일을 읽는 중이에요
            </p>
          ) : (
            <>
              <details data-model-facts className="group rounded-lg border border-border bg-card">
                <summary className="flex cursor-pointer list-none items-center gap-1.5 px-3 py-2 text-[15px] font-semibold">
                  <ChevronRight aria-hidden className="size-4 text-muted-foreground transition-transform group-open:rotate-90" />
                  파일에서 알아낸 것
                </summary>
                <div className="flex flex-col gap-2 border-t border-border px-3 py-3">
              {got?.kind === "unreadable" ? (
                <p className="text-sm leading-relaxed text-muted-foreground">이 파일은 읽지 못했어요. 위 빨간 안내를 확인하고 다른 파일로 바꿔 올려 주세요.</p>
              ) : (
                <dl className="grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-[max-content_1fr]">
                  {got
                    ? factRows(got).map((row) => (
                        <div key={row.label} className="contents">
                          <dt className="text-muted-foreground">{row.label}</dt>
                          <dd className="min-w-0 break-words font-medium">{row.value}</dd>
                        </div>
                      ))
                    : null}
                </dl>
              )}
              {got?.kind === "zip" && got.missing.length ? <p className="text-sm text-muted-foreground">묶음에 없는 것: {got.missing.join(" · ")}</p> : null}
              {got?.kind === "tool-only" ? <p className="text-sm text-muted-foreground">이 파일은 안을 읽지 못해요. 파일 꼴(확장자)만 봤어요.</p> : null}
              {got?.kind === "onnx" ? <p className="text-sm text-muted-foreground">ONNX 파일의 머리 · 입력 · 출력만 읽었어요. 숫자 표 입력(Tabular) 모델만 돼요 — 이미지 · 소리 입력 ONNX 는 아직 안 돼요.</p> : null}
                </div>
              </details>
              {table ? <MatchTable table={table} /> : null}
            </>
          )}
        </section>
      ) : null}

      {draft.path === "files" && !check.passThrough ? <ReferenceFiles scope={scope} draft={draft} check={check} error={error} onChange={onChange} /> : null}
    </div>
  )
}

/**
 * AAS 프로그래밍 언어가 파이썬이 아니면 ② 맨 위에 늘 보이는 알림(0343 12-23). 모델 파일을 올리기 전에도 보인다 — 엔진은 파일을 보기 전에 언어로 멈춘다.
 * 「등록은 받고 서빙만 막기」 라 「다음」 · 등록은 막지 않는다. 파이썬이거나 알 수 없으면 그리지 않는다.
 * ONNX 파일을 골랐으면 경고 대신 「언어와 상관없이 ONNX 런타임으로 돌려요」 를 알린다(엔진 NOTICE_ONNX_NOT_PYTHON).
 */
export function LanguageNotice({ language, fileName = null }: { language: AasLanguage | null | undefined; fileName?: string | null }) {
  const onnx = language?.kind === "not-python" ? languageOnnxNote(language, fileName) : null
  if (onnx) {
    return (
      <div role="note" aria-label="알림 — 프로그래밍 언어" data-language-notice="onnx" className="flex items-start gap-3 rounded-xl border border-border bg-muted/30 px-4 py-3.5">
        <div className="flex min-w-0 flex-col gap-1 text-sm leading-relaxed">
          <p className="text-[15px] font-semibold">ONNX 파일이라 추론할 수 있어요</p>
          <p className="flex flex-wrap items-center gap-1">
            <span>{onnx}</span>
            <TermTip k="onnxExport" />
          </p>
        </div>
      </div>
    )
  }
  const issue = languageIssue(language, fileName)
  if (!issue) return null
  return (
    <div role="note" aria-label="확인할 것 — 프로그래밍 언어" data-language-notice className="flex items-start gap-3 rounded-xl border border-warning/60 bg-warning/10 px-4 py-3.5">
      <AlertTriangle aria-hidden className="mt-0.5 size-5 shrink-0" />
      <div className="flex min-w-0 flex-col gap-1 text-sm leading-relaxed">
        <p className="text-[15px] font-semibold">확인할 것 — 이 모델은 등록은 되지만 추론은 안 돼요</p>
        <p>{issue}</p>
        <p className="flex flex-wrap items-center gap-1">
          <span>{ONNX_PATH}</span>
          <TermTip k="onnxExport" />
        </p>
      </div>
    </div>
  )
}

/**
 * 기준 입력 · 기준 답. 보통은 ① 데이터셋에서 자동으로 채우므로 파일 칸은 접어 두고 한 줄만 보인다(사람 12-23: 모델만 올리는 사용자가 많고 입력 · 출력 문서를 만들어 올리기는 어렵다).
 * 직접 올리는 길은 「직접 올리기 (고급)」 안에 남긴다. 직접 올렸거나 자동으로 못 채워 오류가 있으면 펼쳐 둔다.
 */
export function ReferenceFiles({ scope, draft, check, error, onChange }: { scope: number; draft: Draft; check: DraftCheck; error: (key: MissingKey) => string | undefined; onChange: Props["onChange"] }) {
  const id = (key: MissingKey) => fieldId(scope, key)
  const input = check.states.input
  const answer = check.states.answer
  // 데이터셋을 올렸는데 기준 입력이 비어 있으면(읽는 중이 아니라) 앞 줄을 못 읽은 것이다.
  const failed = !draft.inputFile && (input.kind === "error" || (input.kind === "empty" && !!draft.datasetFile))
  const manual = !!draft.inputFile || !!draft.answerFile || failed || answer.kind === "error"
  const auto = check.autoInput
  const inputText = draft.inputFile
    ? `직접 올린 파일(${draft.inputFile.name})을 써요`
    : failed
      ? "데이터셋에서 채우지 못했어요 — 아래 「직접 올리기」 에서 파일을 올려 주세요"
      : auto
        ? `데이터셋 앞 ${auto.rows}줄 · 입력 열 ${auto.columns}개로 채웠어요`
        : input.kind === "checking"
          ? "데이터셋을 읽는 중이에요"
          : "① 데이터셋을 올리면 자동으로 채워져요"
  const answerText = draft.answerFile ? `직접 올린 파일(${draft.answerFile.name})을 써요` : "선택이에요 — 없어도 등록 · 추론은 되지만, 모델이 낸 값이 맞는지는 확인하지 않아요"
  // 접힌 동안은 한 줄이 칸 id 를 갖는다(「이동 →」 가 닿게). 펼쳐지면 파일 칸이 갖는다.
  const inputSlotId = manual ? id("model.input") : `${id("model.input")}-direct`
  const answerSlotId = manual ? id("model.answer") : `${id("model.answer")}-direct`
  return (
    <div data-reference-files className="flex flex-col gap-3">
      <p id={manual ? undefined : id("model.input")} tabIndex={manual ? undefined : -1} data-reference-line="input" className="text-sm leading-relaxed outline-none">
        <span className="inline-flex items-center gap-1 font-semibold">
          {FIELD_NAME.refInput}
          <TermTip k="refInput" />
        </span>
        : <span className={cn(failed && "font-medium text-destructive")}>{inputText}</span>
      </p>
      <p data-reference-line="answer" className="text-sm leading-relaxed">
        <span className="inline-flex items-center gap-1 font-semibold">
          {FIELD_NAME.refAnswer}
          <TermTip k="refAnswer" />
        </span>
        : {answerText}
      </p>
      <details open={manual} data-direct-upload className="group rounded-xl border border-border bg-muted/20 px-4 py-3">
        <summary className="flex cursor-pointer list-none items-center gap-1.5 text-sm font-semibold [&::-webkit-details-marker]:hidden">
          <ChevronRight aria-hidden className="size-4 text-muted-foreground transition-transform group-open:rotate-90" />
          직접 올리기 (고급)
        </summary>
        <div className="mt-4 flex flex-col gap-6">
          <FileSlot
            id={inputSlotId}
            label={FIELD_NAME.refInput}
            why={WHY.refInput}
            file={draft.inputFile}
            state={input}
            done={input.kind === "ok"}
            error={error("model.input")}
            okText="데이터셋 파일 첫 줄로 채웠어요"
            onChange={(inputFile) => onChange((d) => ({ ...d, inputFile }))}
          />
          <FileSlot
            id={answerSlotId}
            label={FIELD_NAME.refAnswer}
            why={WHY.refAnswer}
            file={draft.answerFile}
            state={answer}
            error={error("model.answer")}
            onChange={(answerFile) => onChange((d) => ({ ...d, answerFile }))}
          />
        </div>
      </details>
    </div>
  )
}
