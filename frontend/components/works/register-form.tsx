"use client"

import { Boxes, Database, Plus, X } from "lucide-react"
import { useEffect, useMemo, useState } from "react"

import { cn } from "@/lib/utils"
import type { Group } from "@/lib/data-source/contract"
import { GROUP_LABEL } from "@/lib/data-source/view"
import { aasFactsOf, categoryFromFile, checkDraft, NO_READS, readFiles, type AasFacts, type AssetText, type Draft, type DraftCheck, type FileReads, type MissingKey } from "@/lib/register/draft"
import { FIELD_NAME, NO_BASE_MODEL, WHY } from "@/lib/register/field-names"
import { originOf, type Origin } from "@/lib/register/source-line"
import { taskMismatchLine } from "@/lib/register/task-mismatch"
import { statusOf } from "@/lib/register/status-items"
import type { PickedHub } from "@/lib/works/hub-pick"
import { DETAIL_TYPES_BY_CATEGORY, KEYWORD_SUGGESTIONS, TASK_TYPES, type Visibility } from "@/lib/works/register-fields"

import { controlClass, describedBy, fieldId, FileSlot, ReadValue, ValueField } from "./register-input/fields"
import { InferenceRows } from "./register-input/inference-rows"
import { ModelMaterials } from "./register-input/model-materials"
import { PairVisibility } from "./register-input/pair-visibility"
import { StatusPanel, StatusStrip } from "./register-input/status-panel"

const GROUP_ICON = { model: Boxes, dataset: Database }
const GROUP_TILE = { model: "bg-primary text-primary-foreground", dataset: "bg-accent text-accent-foreground" }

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
export function AssetInputStep({ picked, draft, focus, onChange, onNext }: StepProps) {
  const facts = useMemo(() => aasFactsOf(picked.environment), [picked.environment])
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
      const el = document.getElementById(fieldId(scope, first.key))
      el?.scrollIntoView({ block: "center", behavior: "smooth" })
      el?.focus({ preventScroll: true })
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
      showError={(key) => attempted || touched.has(key)}
      onTouch={(key) => setTouched((prev) => (prev.has(key) ? prev : new Set(prev).add(key)))}
      onChange={onChange}
      onNext={goNext}
    />
  )
}

type ViewProps = {
  scope: number
  draft: Draft
  facts: AasFacts
  check: DraftCheck
  /** 「다음」 을 한 번 눌렀나 — 작성 현황의 빈 줄을 빨갛게 */
  attempted?: boolean
  showError: (key: MissingKey) => boolean
  onTouch: (key: MissingKey) => void
  onChange: Change
  onNext: () => void
}

type Ctx = { id: (key: MissingKey) => string; error: (key: MissingKey) => string | undefined; done: (key: MissingKey) => boolean; touch: (key: MissingKey) => void }

export function AssetInputView({ scope, draft, facts, check, attempted = false, showError, onTouch, onChange, onNext }: ViewProps) {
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
  return (
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_280px]">
    <div className="flex min-w-0 flex-col gap-6">
      <StatusStrip scope={scope} status={status} attempted={attempted} className="flex xl:hidden" />
      <GroupCard scope={scope} group="model">
        <ModelMaterials scope={scope} draft={draft} facts={facts} check={check} error={ctx.error} onChange={onChange} />
        <InferenceRows scope={scope} draft={draft} facts={facts} check={check} error={ctx.error("model.inference")} notice={notice} onChange={onChange} />
        <ModelFields scope={scope} draft={draft} facts={facts} ctx={ctx} notice={notice} onChange={onChange} />
      </GroupCard>
      <GroupCard scope={scope} group="dataset">
        <DatasetFields scope={scope} draft={draft} facts={facts} check={check} ctx={ctx} onChange={onChange} />
      </GroupCard>
      <PairVisibility
        scope={scope}
        value={draft.visibility}
        error={ctx.error("pair.visibility")}
        blocker={blocker}
        onChange={(visibility) => onChange((d) => ({ ...d, visibility }))}
        onNext={onNext}
      />
    </div>
    <StatusPanel scope={scope} status={status} attempted={attempted} onNext={onNext} className="hidden xl:sticky xl:top-24 xl:flex" />
    </div>
  )
}

function GroupCard({ scope, group, children }: { scope: number; group: Group; children: React.ReactNode }) {
  const Icon = GROUP_ICON[group]
  const titleId = `register-${scope}-${group}-group`
  return (
    <section aria-labelledby={titleId} className="flex flex-col overflow-hidden rounded-2xl bg-card ring-1 ring-border">
      <header className="flex items-center gap-3 border-b border-border px-5 py-4 md:px-7">
        <span className={cn("flex size-10 items-center justify-center rounded-xl", GROUP_TILE[group])}>
          <Icon aria-hidden className="size-5" />
        </span>
        <h3 id={titleId} className="text-xl font-bold tracking-tight">
          {GROUP_LABEL[group]} 정보
        </h3>
      </header>
      <div className="flex flex-col gap-8 px-5 py-6 md:px-7">{children}</div>
    </section>
  )
}

function patchText(onChange: Change, group: Group, patch: Partial<AssetText>) {
  onChange((d) => ({ ...d, [group]: { ...d[group], ...patch } }))
}

function ModelFields({ scope, draft, facts, ctx, notice, onChange }: { scope: number; draft: Draft; facts: AasFacts; ctx: Ctx; notice: string | null; onChange: Change }) {
  const model = draft.model
  const none = draft.baseModel === NO_BASE_MODEL
  const baseId = `register-${scope}-model-base`
  const pythonId = `register-${scope}-model-python`
  return (
    <div className="flex flex-col gap-5">
      <h4 className="text-base font-semibold">모델 설명</h4>
      <div className="grid gap-x-6 gap-y-6 md:grid-cols-2">
        <TextField className="md:col-span-2" k="model.title" label={FIELD_NAME.title} ctx={ctx} value={model.title} placeholder="예: 용접 비드 불량 분류 v1" onChange={(title) => patchText(onChange, "model", { title })} />
        <SelectField className="md:col-span-2" k="model.task" label={FIELD_NAME.task} ctx={ctx} value={model.task} origin={originOf(model.task, { aas: facts.task || null })} options={TASK_TYPES} notice={notice} onChange={(task) => patchText(onChange, "model", { task })} />
        <SummaryField className="md:col-span-2" k="model.summary" ctx={ctx} value={model.summary} placeholder="무엇을 판단하는 모델이고 어디에 쓰는지 적어 주세요" onChange={(summary) => patchText(onChange, "model", { summary })} />
        <KeywordField k="model.keywords" ctx={ctx} value={model.keywords} onChange={(keywords) => patchText(onChange, "model", { keywords })} />
        <div className="hidden md:block" />
        {facts.python ? (
          <ValueField id={pythonId} label={FIELD_NAME.python} control={false} origin={{ kind: "aas", aas: facts.python }}>
            <ReadValue>{facts.python}</ReadValue>
          </ValueField>
        ) : (
          <ValueField id={pythonId} label={FIELD_NAME.python} origin={originOf(draft.pythonVersion, { aas: null })}>
            <p className="text-sm leading-relaxed text-muted-foreground">{WHY.python}</p>
            <select id={pythonId} value={draft.pythonVersion} onChange={(e) => onChange((d) => ({ ...d, pythonVersion: e.target.value }))} className={cn(controlClass(false), "h-11", !draft.pythonVersion && "text-muted-foreground")}>
              <option value="">고르지 않음</option>
              {PYTHON_VERSIONS.map((version) => (
                <option key={version} value={version} className="text-foreground">
                  {version}
                </option>
              ))}
            </select>
          </ValueField>
        )}
        {facts.baseModel ? (
          <ValueField id={baseId} label={FIELD_NAME.baseModel} control={false} origin={{ kind: "aas", aas: facts.baseModel }}>
            <ReadValue>{facts.baseModel}</ReadValue>
          </ValueField>
        ) : (
          <ValueField id={baseId} label={FIELD_NAME.baseModel} origin={originOf(draft.baseModel, { aas: null })}>
            <p className="text-sm leading-relaxed text-muted-foreground">{WHY.baseModel}</p>
            <input id={baseId} value={none ? "" : draft.baseModel} disabled={none} maxLength={200} placeholder="바탕이 된 모델 이름" onChange={(e) => onChange((d) => ({ ...d, baseModel: e.target.value }))} className={cn(controlClass(false), "h-11 disabled:bg-muted/50")} />
            <label className="flex items-center gap-2 text-sm font-medium">
              <input type="checkbox" checked={none} onChange={(e) => onChange((d) => ({ ...d, baseModel: e.target.checked ? NO_BASE_MODEL : "" }))} />
              없음 — 처음부터
            </label>
          </ValueField>
        )}
      </div>
    </div>
  )
}

function DatasetFields({ scope, draft, facts, check, ctx, onChange }: { scope: number; draft: Draft; facts: AasFacts; check: DraftCheck; ctx: Ctx; onChange: Change }) {
  const dataset = draft.dataset
  const fromFile = categoryFromFile(draft.datasetFile)
  const categoryOrigin: Origin = originOf(check.category, { aas: facts.category || null, derived: fromFile ? { value: fromFile, kind: "datasetFile" } : null })
  const details = DETAIL_TYPES_BY_CATEGORY[check.category] ?? []
  const detailId = `register-${scope}-dataset-detail`
  const needsFirstRow = draft.path === "files" && !check.passThrough && !draft.inputFile
  return (
    <>
      <FileSlot
        id={ctx.id("dataset.file")}
        label={FIELD_NAME.datasetFile}
        why={needsFirstRow ? WHY.datasetFileNeeded : WHY.datasetFile}
        file={draft.datasetFile}
        state={check.states.dataset}
        error={ctx.error("dataset.file")}
        onChange={(datasetFile) => onChange((d) => ({ ...d, datasetFile }))}
      />
      <div className="flex flex-col gap-5">
        <h4 className="text-base font-semibold">데이터셋 설명</h4>
        <div className="grid gap-x-6 gap-y-6 md:grid-cols-2">
          <TextField className="md:col-span-2" k="dataset.title" label={FIELD_NAME.datasetName} ctx={ctx} value={dataset.title} placeholder="예: 용접 비드 이미지 6천 장" onChange={(title) => patchText(onChange, "dataset", { title })} />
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
          <SelectField className="md:col-span-2" k="dataset.task" label={FIELD_NAME.task} ctx={ctx} value={dataset.task} origin={originOf(dataset.task, { aas: facts.task || null })} options={TASK_TYPES} onChange={(task) => patchText(onChange, "dataset", { task })} />
          <SummaryField className="md:col-span-2" k="dataset.summary" ctx={ctx} value={dataset.summary} placeholder="어떤 데이터이고 어디에 쓰는지 적어 주세요" onChange={(summary) => patchText(onChange, "dataset", { summary })} />
          <KeywordField k="dataset.keywords" ctx={ctx} value={dataset.keywords} onChange={(keywords) => patchText(onChange, "dataset", { keywords })} />
        </div>
      </div>
    </>
  )
}

function TextField({ k, label, ctx, value, placeholder, className, onChange }: { k: MissingKey; label: string; ctx: Ctx; value: string; placeholder: string; className?: string; onChange: (v: string) => void }) {
  const id = ctx.id(k)
  const error = ctx.error(k)
  return (
    <ValueField id={id} label={label} done={ctx.done(k)} error={error} origin={originOf(value, {})} className={className}>
      <input
        id={id}
        value={value}
        maxLength={120}
        placeholder={placeholder}
        aria-invalid={!!error}
        aria-describedby={describedBy(id, error)}
        onBlur={() => ctx.touch(k)}
        onChange={(e) => onChange(e.target.value)}
        className={cn(controlClass(!!error), "h-11")}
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
