"use client"

import { Plus, X, ChevronRight } from "lucide-react"
import { useEffect, useMemo, useState } from "react"

import { cn } from "@/lib/utils"
import { aasFactsOf, categoryFromFile, checkDraft, NO_READS, readFiles, type AasFacts, type AssetText, type Draft, type DraftCheck, type FileReads, type MissingKey } from "@/lib/register/draft"
import { FIELD_NAME, NO_BASE_MODEL, WHY } from "@/lib/register/field-names"
import { datasetReadView } from "@/lib/register/dataset-read"
import { aasDatasetUri, loadRegisteredDatasets, reusableDataset, withReusedName, type RegisteredDataset } from "@/lib/register/dataset-reuse"
import { originOf, type Origin } from "@/lib/register/source-line"
import { taskMismatchLine } from "@/lib/register/task-mismatch"
import { truthOfFacts } from "@/lib/register/input-truth"
import { languageIssue, servedFileName } from "@/lib/register/language-gate"
import type { ModelReadOut } from "@/lib/register/serving-package"
import { initialOpen, nextIncomplete, sectionOfKey, sectionStates, SECTIONS, STEP_GUIDE, summaryOf, warningRows, type SectionKey } from "@/lib/register/step-sections"
import { statusOf } from "@/lib/register/status-items"
import type { PickedHub } from "@/lib/works/register-hub-pick"
import { DETAIL_TYPES_BY_CATEGORY, KEYWORD_SUGGESTIONS, TASK_TYPES, type Visibility } from "@/lib/works/hub-register-fields"

import { controlClass, describedBy, fieldId, FileSlot, ValueField } from "./register-input/fields"
import { DatasetRead } from "./register-input/dataset-read"
import { DatasetReuseNotice } from "./register-input/dataset-reuse-notice"
import { InferenceRows } from "./register-input/inference-rows"
import { ModelMaterials, type InputsRead } from "./register-input/model-materials"
import { ServingPackage } from "./register-input/serving-package"
import { PairVisibility } from "./register-input/pair-visibility"
import { jumpTo, RemainingPanel, RemainingStrip } from "./register-input/status-panel"
import { StepSection, stepDomId } from "./register-input/step-section"

const PYTHON_VERSIONS = ["3.8", "3.9", "3.10", "3.11", "3.12", "3.13"]

type Change = (next: (draft: Draft) => Draft) => void

type StepProps = {
  picked: PickedHub
  draft: Draft
  onChange: Change
  /** 「고치러 가기」 로 돌아왔을 때 초점을 둘 칸 */
  focus?: MissingKey
  onNext: (draft: Draft, check: DraftCheck, reads: FileReads) => void
}

/** 2단계 「자산 정보 입력」. 고른 Hub 항목의 AAS 와 초안으로 그리고, 고른 파일은 여기서 읽는다. */
export function AssetInputStep({ picked, draft: typed, focus, onChange, onNext }: StepProps) {
  const facts = useMemo(() => aasFactsOf(picked.environment), [picked.environment])
  // 이 AAS 의 데이터셋 주소로 이미 등록된 데이터셋이 있으면 알리고 이름을 그 이름으로 잠근다. 못 읽으면(null) 지금처럼 이름을 직접 적는다.
  const [registered, setRegistered] = useState<RegisteredDataset[] | null>(null)
  useEffect(() => {
    let current = true
    void loadRegisteredDatasets().then((list) => {
      if (current) setRegistered(list)
    })
    return () => {
      current = false
    }
  }, [])
  const reuse = useMemo(() => reusableDataset(registered, aasDatasetUri(picked.environment)), [registered, picked.environment])
  // 점검 · 「다음」 으로 넘기는 초안은 잠긴 이름이 얹힌 것이다 — 필수 칸 「데이터셋 이름」 은 채운 것으로 친다.
  const draft = useMemo(() => withReusedName(typed, reuse), [typed, reuse])
  const [reads, setReads] = useState<FileReads>(NO_READS)
  const { datasetFile: dataset, inputFile: input, answerFile: answer } = draft
  useEffect(() => {
    let current = true
    const of = { dataset, input, answer }
    readFiles(of, facts)
      .catch((): FileReads => ({ ...NO_READS, of }))
      .then((next) => {
        if (current) setReads(next)
      })
    return () => {
      current = false
    }
  }, [dataset, input, answer, facts])

  const [touched, setTouched] = useState<Set<MissingKey>>(() => new Set())
  const [attempted, setAttempted] = useState(false)
  const [jump, setJump] = useState<JumpRequest | null>(null)
  const check = checkDraft(draft, picked.environment, facts, reads)
  const scope = picked.item.instance_key
  useEffect(() => {
    if (!focus) return
    const el = document.getElementById(fieldId(scope, focus))
    el?.scrollIntoView({ block: "center" })
    el?.focus({ preventScroll: true })
  }, [focus, scope])

  const goNext = () => {
    const first = check.missing[0]
    if (first) {
      setAttempted(true)
      // 칸이 숨은 단계 안에 있을 수 있어 단계를 먼저 열고 초점을 둔다(AssetInputView 가 한다).
      setJump((prev) => ({ keys: [first.key], n: (prev?.n ?? 0) + 1 }))
      return
    }
    onNext(draft, check, reads)
  }

  return (
    <AssetInputView
      scope={scope}
      draft={draft}
      facts={facts}
      check={check}
      attempted={attempted}
      focus={focus}
      jump={jump}
      reads={reads}
      reuse={reuse}
      showError={(key) => attempted || touched.has(key)}
      onTouch={(key) => setTouched((prev) => (prev.has(key) ? prev : new Set(prev).add(key)))}
      onChange={onChange}
      onNext={goNext}
    />
  )
}

/** 칸으로 가 달라는 부탁. n 이 바뀌면 같은 칸이어도 다시 간다. */
type JumpRequest = { keys: MissingKey[]; n: number }

type ViewProps = {
  scope: number
  draft: Draft
  facts: AasFacts
  check: DraftCheck
  /** 「다음」 을 한 번 눌렀나 — 작성 현황의 빈 줄을 빨갛게 */
  attempted?: boolean
  /** 「고치러 가기」 로 돌아온 칸 — 그 칸의 단계가 처음부터 열린다 */
  focus?: MissingKey
  jump?: JumpRequest | null
  /** 고른 파일을 읽은 결과(① 데이터셋의 「읽은 결과」 가 쓴다). 없으면 읽는 중으로 보인다. */
  reads?: FileReads
  /** 이 AAS 의 데이터셋 주소로 이미 등록된 데이터셋. 있으면 ① 에 알림이 보이고 이름 칸이 잠긴다. */
  reuse?: RegisteredDataset | null
  showError: (key: MissingKey) => boolean
  onTouch: (key: MissingKey) => void
  onChange: Change
  onNext: () => void
}

type Ctx = { id: (key: MissingKey) => string; error: (key: MissingKey) => string | undefined; done: (key: MissingKey) => boolean; touch: (key: MissingKey) => void }

export function AssetInputView({ scope, draft, facts, check, attempted = false, focus, jump = null, reads = NO_READS, reuse = null, showError, onTouch, onChange, onNext }: ViewProps) {
  const messageOf = (key: MissingKey) => check.missing.find((m) => m.key === key)?.message
  const ctx: Ctx = {
    id: (key) => fieldId(scope, key),
    error: (key) => (showError(key) ? messageOf(key) : undefined),
    done: (key) => !messageOf(key),
    touch: onTouch,
  }
  const notice = taskMismatchLine(draft.model.task, check.inference.ok ? check.inference.body.problem.value : draft.problem || facts.prefill.problem.value)
  // 화면에서 못 푸는 까닭(추론 정보)이 있으면 그것부터 말한다.
  const blocker = (check.missing.find((m) => m.key === "model.inference") ?? check.missing[0])?.message ?? null
  const status = statusOf(draft, check)
  const states = sectionStates(status)
  // ① 에서 읽은 모델 파일의 입력 이름 · 데이터셋 열을 ② 의 입력 맞대기와 「남은 입력 항목」 이 함께 쓴다.
  const [inputsRead, setInputsRead] = useState<InputsRead>({ modelInputs: null, datasetColumns: null })
  // ② 에서 읽은 모델 파일(zip 이면 안의 목록)을 맨 아래 「서빙 묶음」 이 쓴다.
  const [modelRead, setModelRead] = useState<ModelReadOut | null>(null)
  const truth = useMemo(() => truthOfFacts(facts, inputsRead.modelInputs, inputsRead.datasetColumns), [facts, inputsRead])
  // 묶음(zip)이면 안의 model/ 파일로 본다 — 읽기가 끝나기 전에는 zip 이름이다
  const served = servedFileName(draft.modelFile?.name, draft.modelFile && modelRead?.of === draft.modelFile ? modelRead.facts : null)
  const warnings = warningRows(truth, facts.language, served)
  // 0343: 파이썬이 아닌 AAS 는 ② 모델 파일에 「확인할 것」 — 막지 않는다(등록은 받고 서빙만 막기). ONNX 파일을 골랐으면 돌아가므로 알리지 않는다.
  const languageWarning = languageIssue(facts.language, served)

  // 처음 열려 있는 단계는 들어올 때 한 번만 정한다: 이미 된 단계는 접고, 처음으로 덜 된 단계를 연다. 그 뒤는 사람이 정한다.
  const [open, setOpen] = useState<SectionKey | null>(() => initialOpen(states, focus))
  const [pending, setPending] = useState<MissingKey[] | null>(null)
  const scrollTo = (key: SectionKey) => requestAnimationFrame(() => document.getElementById(stepDomId(scope, key))?.scrollIntoView({ block: "start", behavior: "smooth" }))
  const show = (key: SectionKey) => {
    setOpen(key)
    scrollTo(key)
  }
  const advance = (from: SectionKey) => {
    const to = nextIncomplete(states, from)
    setOpen(to)
    if (to) scrollTo(to)
  }
  // 숨은 칸에는 초점을 둘 수 없다 — 단계를 먼저 열고, 그려진 뒤(effect)에 초점을 둔다.
  const goTo = (keys: MissingKey[]) => {
    setOpen(sectionOfKey(keys[0]))
    setPending(keys)
  }
  useEffect(() => {
    if (pending) {
      jumpTo(scope, pending)
      setPending(null)
    }
  }, [pending, scope])
  useEffect(() => {
    if (jump) goTo(jump.keys)
  }, [jump]) // eslint-disable-line react-hooks/exhaustive-deps

  const bodies: Record<SectionKey, React.ReactNode> = {
    model: <ModelMaterials scope={scope} draft={draft} facts={facts} check={check} error={ctx.error} onChange={onChange} onInputs={setInputsRead} onRead={setModelRead} />,
    inference: <InferenceRows scope={scope} draft={draft} facts={facts} check={check} notice={notice} truth={truth} onChange={onChange} />,
    info: <ModelFields scope={scope} draft={draft} facts={facts} ctx={ctx} notice={notice} onChange={onChange} />,
    dataset: <DatasetFields scope={scope} draft={draft} facts={facts} check={check} reads={reads} reuse={reuse} ctx={ctx} onChange={onChange} />,
    visibility: (
      <PairVisibility
        scope={scope}
        value={draft.visibility}
        error={ctx.error("pair.visibility")}
        blocker={blocker}
        onChange={(visibility) => onChange((d) => ({ ...d, visibility }))}
        onNext={onNext}
      />
    ),
  }
  const last = SECTIONS.length - 1
  // 단계 안 파일 칸이 오류면 그 단계는 「문제 있음」 — 완료로 치지 않고 「다음」 을 막는다.
  const problemOf = (key: SectionKey): string | null => {
    const s = check.states
    const bad = key === "dataset" ? [s.dataset] : key === "model" ? [s.model, s.input, s.answer] : []
    const hit = bad.find((f) => f.kind === "error")
    return hit && hit.kind === "error" ? hit.message : null
  }

  return (
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
      <div className="flex min-w-0 flex-col gap-4">
        <RemainingStrip status={status} attempted={attempted} warnings={warnings} onGo={(row) => goTo(row.jump)} onNext={onNext} className="flex xl:hidden" />
        {SECTIONS.map(({ key, title }, index) => (
          <StepSection
            key={key}
            scope={scope}
            sectionKey={key}
            index={index}
            title={title}
            done={states[index].done}
            open={open === key}
            summary={summaryOf(key, draft, check, facts)}
            guide={STEP_GUIDE[key]}
            problem={problemOf(key)}
            warning={key === "model" ? languageWarning : null}
            onOpen={() => show(key)}
            onNext={index === last ? undefined : () => advance(key)}
          >
            {bodies[key]}
          </StepSection>
        ))}
        <ServingPackage scope={scope} draft={draft} check={check} read={draft.modelFile && modelRead?.of === draft.modelFile ? modelRead : null} />
      </div>
      <RemainingPanel status={status} attempted={attempted} warnings={warnings} onGo={(row) => goTo(row.jump)} onNext={onNext} className="hidden xl:sticky xl:top-24 xl:flex" />
    </div>
  )
}

function patchText(onChange: Change, group: "model" | "dataset", patch: Partial<AssetText>) {
  onChange((d) => ({ ...d, [group]: { ...d[group], ...patch } }))
}

function ModelFields({ scope, draft, facts, ctx, notice, onChange }: { scope: number; draft: Draft; facts: AasFacts; ctx: Ctx; notice: string | null; onChange: Change }) {
  const model = draft.model
  const none = draft.baseModel === NO_BASE_MODEL
  const baseId = `register-${scope}-model-base`
  const pythonId = `register-${scope}-model-python`
  // AAS 가 말한 버전이 목록에 없어도 고른 칸에 보이게 한다(3.14 같은 것).
  const pythonOptions = draft.pythonVersion && !PYTHON_VERSIONS.includes(draft.pythonVersion) ? [...PYTHON_VERSIONS, draft.pythonVersion] : PYTHON_VERSIONS
  return (
    <div className="flex flex-col gap-5">
      <h4 className="text-base font-semibold">모델 설명</h4>
      <div className="grid gap-x-6 gap-y-6 md:grid-cols-2">
        <TextField className="md:col-span-2" k="model.title" label={FIELD_NAME.title} ctx={ctx} value={model.title} placeholder="예: 용접 비드 불량 분류 v1" onChange={(title) => patchText(onChange, "model", { title })} />
        <SelectField className="md:col-span-2" k="model.task" label={FIELD_NAME.task} ctx={ctx} value={model.task} origin={originOf(model.task, { aas: facts.task || null, editable: true })} options={TASK_TYPES} notice={notice} onChange={(task) => patchText(onChange, "model", { task })} />
        <SummaryField className="md:col-span-2" k="model.summary" ctx={ctx} value={model.summary} placeholder="무엇을 판단하는 모델이고 어디에 쓰는지 적어 주세요" onChange={(summary) => patchText(onChange, "model", { summary })} />
        <KeywordField k="model.keywords" ctx={ctx} value={model.keywords} onChange={(keywords) => patchText(onChange, "model", { keywords })} />
      </div>
      <details data-advanced className="group rounded-xl border border-border bg-muted/20 px-4 py-3">
        <summary className="flex cursor-pointer list-none items-center gap-1.5 text-[15px] font-semibold [&::-webkit-details-marker]:hidden">
          <ChevronRight aria-hidden className="size-4 text-muted-foreground transition-transform group-open:rotate-90" />
          고급 (Advanced)
        </summary>
        <p className="mt-1 text-sm text-muted-foreground">선택 항목이에요. 비워 두어도 등록할 수 있어요.</p>
        <div className="mt-4 grid gap-x-6 gap-y-6 md:grid-cols-2">
        <ValueField id={pythonId} label={FIELD_NAME.python} origin={originOf(draft.pythonVersion, { aas: facts.python, editable: true })}>
          <p className="text-sm leading-relaxed text-muted-foreground">{WHY.python}</p>
          <select id={pythonId} value={draft.pythonVersion} onChange={(e) => onChange((d) => ({ ...d, pythonVersion: e.target.value }))} className={cn(controlClass(false), "h-11", !draft.pythonVersion && "text-muted-foreground")}>
            <option value="">고르지 않음</option>
            {pythonOptions.map((version) => (
              <option key={version} value={version} className="text-foreground">
                {version}
              </option>
            ))}
          </select>
        </ValueField>
        <ValueField id={baseId} label={FIELD_NAME.baseModel} origin={originOf(draft.baseModel, { aas: facts.baseModel, editable: true })}>
          <p className="text-sm leading-relaxed text-muted-foreground">{WHY.baseModel}</p>
          <input id={baseId} value={none ? "" : draft.baseModel} disabled={none} maxLength={200} placeholder="바탕이 된 모델 이름" onChange={(e) => onChange((d) => ({ ...d, baseModel: e.target.value }))} className={cn(controlClass(false), "h-11 disabled:bg-muted/50")} />
          <label className="flex items-center gap-2 text-sm font-medium">
            <input type="checkbox" checked={none} onChange={(e) => onChange((d) => ({ ...d, baseModel: e.target.checked ? NO_BASE_MODEL : facts.baseModel ?? "" }))} />
            없음 — 처음부터
          </label>
        </ValueField>
        </div>
      </details>
    </div>
  )
}

function DatasetFields({ scope, draft, facts, check, reads, reuse, ctx, onChange }: { scope: number; draft: Draft; facts: AasFacts; check: DraftCheck; reads: FileReads; reuse: RegisteredDataset | null; ctx: Ctx; onChange: Change }) {
  const dataset = draft.dataset
  const fromFile = categoryFromFile(draft.datasetFile)
  const categoryOrigin: Origin = originOf(check.category, { aas: facts.category || null, derived: fromFile ? { value: fromFile, kind: "datasetFile" } : null, editable: true })
  const details = DETAIL_TYPES_BY_CATEGORY[check.category] ?? []
  const detailId = `register-${scope}-dataset-detail`
  const needsFirstRow = draft.path === "files" && !check.passThrough && !draft.inputFile
  return (
    <>
      <DatasetReuseNotice reuse={reuse} />
      <FileSlot
        id={ctx.id("dataset.file")}
        label={FIELD_NAME.datasetFile}
        why={needsFirstRow ? WHY.datasetFileNeeded : WHY.datasetFile}
        file={draft.datasetFile}
        state={check.states.dataset}
        error={ctx.error("dataset.file")}
        onChange={(datasetFile) => onChange((d) => ({ ...d, datasetFile }))}
      />
      <DatasetRead view={datasetReadView(draft.datasetFile, reads, facts, check.states.dataset, check.autoInput?.narrowed)} />
      <div className="flex flex-col gap-5">
        <h4 className="text-base font-semibold">데이터셋 설명</h4>
        <div className="grid gap-x-6 gap-y-6 md:grid-cols-2">
          <TextField className="md:col-span-2" k="dataset.title" label={FIELD_NAME.datasetName} ctx={ctx} value={dataset.title} locked={reuse?.name} placeholder="예: 용접 비드 이미지 6천 장" onChange={(title) => patchText(onChange, "dataset", { title })} />
          <SelectField k="dataset.category" label={FIELD_NAME.category} ctx={ctx} value={check.category} origin={categoryOrigin} options={Object.keys(DETAIL_TYPES_BY_CATEGORY)} onChange={(category) => onChange((d) => ({ ...d, category, detailType: "" }))} />
          <ValueField id={detailId} label={FIELD_NAME.detailType} origin={originOf(draft.detailType, {})}>
            <select id={detailId} value={details.includes(draft.detailType) ? draft.detailType : ""} onChange={(e) => onChange((d) => ({ ...d, detailType: e.target.value }))} className={cn(controlClass(false), "h-11", !draft.detailType && "text-muted-foreground")}>
              <option value="">고르지 않음</option>
              {details.map((o) => (
                <option key={o} value={o} className="text-foreground">
                  {o}
                </option>
              ))}
            </select>
          </ValueField>
          <SelectField className="md:col-span-2" k="dataset.task" label={FIELD_NAME.task} ctx={ctx} value={dataset.task} origin={originOf(dataset.task, { aas: facts.task || null, editable: true })} options={TASK_TYPES} onChange={(task) => patchText(onChange, "dataset", { task })} />
          <SummaryField className="md:col-span-2" k="dataset.summary" ctx={ctx} value={dataset.summary} placeholder="어떤 데이터이고 어디에 쓰는지 적어 주세요" onChange={(summary) => patchText(onChange, "dataset", { summary })} />
          <KeywordField k="dataset.keywords" ctx={ctx} value={dataset.keywords} onChange={(keywords) => patchText(onChange, "dataset", { keywords })} />
        </div>
      </div>
    </>
  )
}

function TextField({ k, label, ctx, value, locked, placeholder, className, onChange }: { k: MissingKey; label: string; ctx: Ctx; value: string; /** 있으면 이 글로 잠긴 칸(읽기 전용) */ locked?: string; placeholder: string; className?: string; onChange: (v: string) => void }) {
  const id = ctx.id(k)
  const error = ctx.error(k)
  const isLocked = locked !== undefined
  return (
    <ValueField id={id} label={label} done={ctx.done(k)} error={error} origin={isLocked ? { kind: "reused" } : originOf(value, {})} className={className}>
      <input
        id={id}
        value={isLocked ? locked : value}
        maxLength={120}
        placeholder={placeholder}
        readOnly={isLocked}
        aria-readonly={isLocked || undefined}
        aria-invalid={!!error}
        aria-describedby={describedBy(id, error)}
        onBlur={() => ctx.touch(k)}
        onChange={(e) => onChange(e.target.value)}
        className={cn(controlClass(!!error), "h-11", isLocked && "bg-muted/50 text-muted-foreground")}
      />
    </ValueField>
  )
}

function SelectField({ k, label, ctx, value, origin, options, notice, className, onChange }: { k: MissingKey; label: string; ctx: Ctx; value: string; origin: Origin; options: readonly string[]; notice?: string | null; className?: string; onChange: (v: string) => void }) {
  const id = ctx.id(k)
  const error = ctx.error(k)
  return (
    <ValueField id={id} label={label} done={ctx.done(k)} error={error} origin={origin} className={className}>
      <select
        id={id}
        value={value}
        aria-invalid={!!error}
        aria-describedby={describedBy(id, error)}
        onBlur={() => ctx.touch(k)}
        onChange={(e) => onChange(e.target.value)}
        className={cn(controlClass(!!error), "h-11", !value && "text-muted-foreground")}
      >
        <option value="" disabled>
          선택해 주세요
        </option>
        {options.map((o) => (
          <option key={o} value={o} className="text-foreground">
            {o}
          </option>
        ))}
      </select>
      {notice ? (
        <p role="status" data-task-mismatch className="text-sm font-medium leading-relaxed">
          {notice}
        </p>
      ) : null}
    </ValueField>
  )
}

function SummaryField({ k, ctx, value, placeholder, className, onChange }: { k: MissingKey; ctx: Ctx; value: string; placeholder: string; className?: string; onChange: (v: string) => void }) {
  const id = ctx.id(k)
  const error = ctx.error(k)
  return (
    <ValueField id={id} label={FIELD_NAME.summary} done={ctx.done(k)} error={error} origin={originOf(value, {})} className={className}>
      <textarea
        id={id}
        value={value}
        rows={3}
        placeholder={placeholder}
        aria-invalid={!!error}
        aria-describedby={describedBy(id, error)}
        onBlur={() => ctx.touch(k)}
        onChange={(e) => onChange(e.target.value)}
        className={cn(controlClass(!!error), "resize-y py-3 leading-relaxed")}
      />
    </ValueField>
  )
}

function KeywordField({ k, ctx, value, onChange }: { k: MissingKey; ctx: Ctx; value: string[]; onChange: (v: string[]) => void }) {
  const id = ctx.id(k)
  const [draft, setDraft] = useState("")
  const error = ctx.error(k)
  const add = (word: string) => {
    const w = word.trim().replace(/,$/, "")
    if (w && !value.includes(w)) onChange([...value, w])
    setDraft("")
  }
  const suggestions = KEYWORD_SUGGESTIONS.filter((s) => !value.includes(s))
  return (
    <ValueField id={id} label={FIELD_NAME.keywords} done={ctx.done(k)} error={error} origin={originOf(value.join(", "), {})}>
      <div className={cn(controlClass(!!error), "flex min-h-11 flex-wrap items-center gap-1.5 px-2 py-1.5 focus-within:border-primary focus-within:ring-2 focus-within:ring-ring/40")}>
        {value.map((word) => (
          <span key={word} className="inline-flex items-center gap-1 rounded-md bg-primary/10 py-1 pl-2.5 pr-1 text-sm font-medium text-primary">
            {word}
            <button type="button" onClick={() => onChange(value.filter((v) => v !== word))} aria-label={`키워드 ${word} 빼기`} className="rounded p-0.5 hover:bg-primary/15">
              <X aria-hidden className="size-3.5" />
            </button>
          </span>
        ))}
        <input
          id={id}
          value={draft}
          aria-invalid={!!error}
          aria-describedby={describedBy(id, error)}
          placeholder={value.length ? "" : "예: 검사, 불량"}
          onBlur={() => {
            if (draft.trim()) add(draft)
            ctx.touch(k)
          }}
          onChange={(e) => (e.target.value.endsWith(",") ? add(e.target.value) : setDraft(e.target.value))}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing || e.keyCode === 229) return
            if (e.key === "Enter") {
              e.preventDefault()
              add(draft)
            } else if (e.key === "Backspace" && !draft && value.length) onChange(value.slice(0, -1))
          }}
          className="h-8 min-w-24 flex-1 bg-transparent px-1.5 text-[15px] outline-none"
        />
      </div>
      <p className="text-sm leading-relaxed text-muted-foreground">입력 후 Enter로 추가해요.</p>
      {suggestions.length ? (
        <div className="flex flex-wrap items-center gap-1.5">
          {suggestions.map((s) => (
            <button key={s} type="button" onClick={() => onChange([...value, s])} className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-2.5 py-1 text-sm hover:bg-muted">
              <Plus aria-hidden className="size-3" /> {s}
            </button>
          ))}
        </div>
      ) : null}
    </ValueField>
  )
}
