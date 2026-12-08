"use client"

import { ArrowRight, FileWarning, Plus, ShieldAlert, X } from "lucide-react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"

import { Button, buttonVariants } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { StatusTag } from "@/components/works/primitives"
import { getModelVersion } from "@/lib/de/client"
import { conflictText } from "@/lib/de/conflict-text"
import { retryPrepare, saveOverrides } from "@/lib/register/client"
import { checkFieldWord } from "@/lib/register/code-words"
import { candidatesOf, fixedSummary, otherModelReason, sameChoice, type Candidate, type DatasetHints } from "@/lib/register/conflict-candidates"
import {
  buildSaveBody,
  FIELD_LABEL,
  MODALITIES,
  MODALITY_LABEL,
  parseOverrides,
  planConflicts,
  sourceLine,
  valueText,
  type ConflictPlan,
  type Draft,
  type FixField,
  type FixItem,
  type SavedOverride,
} from "@/lib/register/conflict-fix"
import { SOURCE_WORDS } from "@/lib/register/field-names"
import { AI_FRAMEWORK_OPTIONS } from "@/lib/register/inference-fields"
import { readinessView } from "@/lib/register/readiness-view"
import { prepareStartFailText } from "@/lib/register/reprepare"
import { cn } from "@/lib/utils"

// 모델 상세의 「엔진이 찾은 어긋남」 자리(0152). 엔진 판정(real)에 어긋남이 있을 때만 보인다 — 없고 고친 칸도 없으면 아무것도 그리지 않는다.
// 고칠 수 있는 칸은 AAS 값 ↔ 실제 값을 나란히 보이고, 우리가 가진 후보를 출처와 함께 고르게 한다(직접 입력은 마지막). 저장하면 같은 자리에서 다시 준비를 부르고 진행을 보인다.
// 올린 파일이 다른 모델 같으면 칸을 잠그고 다시 등록하는 길만 연다(0243). 고친 뒤 추론 가능이 되면 접힌 한 줄만 남는다.
// 고칠 수 없는 칸(파일 · 환경 쪽)은 접어 두고 까닭만 말한다. AAS 원본은 바뀌지 않는다 — 고친 값은 Registry 에만 남는다.

const POLL_MS = 3000
const POLL_MAX = 100 // 약 5분

type Phase = "idle" | "saving" | "preparing" | "failed"
type Verdict =
  | { kind: "loading" }
  | { kind: "none" }
  | { kind: "plan"; plan: ConflictPlan; stateLabel: string; ready: boolean; conflicts: unknown; otherModel: string | null }

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

// versionNote: 고른 판이 등록한 판이 아닐 때 부르는 쪽이 주는 한 줄(어느 판 기준인지). 없으면 아무것도 더 그리지 않는다.
export function EngineConflictPanel({
  versionId,
  savedOverrides,
  versionNote,
  shownBelow = [],
  hints,
}: {
  versionId: number
  savedOverrides: unknown
  versionNote?: string | null
  // 고친 값 · 출처 줄을 같은 화면의 「지원 환경」이 이미 보이는 칸. 여기서는 무엇을 고쳤는지만 적는다.
  shownBelow?: FixField[]
  // 후보에 쓸 데이터셋 값
  hints?: DatasetHints
}) {
  const router = useRouter()
  const alive = useRef(true)
  const [verdict, setVerdict] = useState<Verdict>({ kind: "loading" })
  const [drafts, setDrafts] = useState<Partial<Record<FixField, Draft>>>({})
  const [phase, setPhase] = useState<Phase>("idle")
  const [message, setMessage] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<FixField, string>>>({})
  // 방금 저장한 칸은 서버가 새로 읽은 고친 칸(savedOverrides 가 다른 값으로 바뀜)이 올 때까지 이 목록으로 보인다
  const [justSaved, setJustSaved] = useState<{ base: unknown; list: SavedOverride[] } | null>(null)
  const saved = useMemo(
    () => (justSaved && justSaved.base === savedOverrides ? justSaved.list : parseOverrides(savedOverrides)),
    [justSaved, savedOverrides],
  )

  const load = useCallback(async () => {
    const r = await getModelVersion(versionId)
    if (!alive.current) return
    if (r.kind !== "ok") return setVerdict({ kind: "none" }) // 엔진에 닿지 못하면 목록 줄이 이미 그 말을 한다 — 이 자리는 비운다
    const view = readinessView(r.data)
    if (!view.judged) return setVerdict({ kind: "none" })
    const conflicts = r.data.readiness?.conflicts
    const plan = planConflicts(conflicts, conflictText)
    setVerdict({ kind: "plan", plan, stateLabel: view.stateLabel, ready: view.state === "ready", conflicts, otherModel: otherModelReason(conflicts) })
    setDrafts(Object.fromEntries(plan.fix.map((f) => [f.field, f.initial])))
  }, [versionId])

  useEffect(() => {
    alive.current = true
    void load()
    return () => {
      alive.current = false
    }
  }, [load])

  const waitPrepared = useCallback(
    async (jobId: number): Promise<"succeeded" | "failed" | "timeout"> => {
      for (let i = 0; i < POLL_MAX && alive.current; i++) {
        await sleep(POLL_MS)
        const r = await getModelVersion(versionId)
        const p = r.kind === "ok" ? r.data.prepare : null
        if (p && p.job_id === jobId && (p.status === "succeeded" || p.status === "failed")) return p.status
      }
      return "timeout"
    },
    [versionId],
  )

  async function save(plan: ConflictPlan) {
    const { body, errors } = buildSaveBody(drafts)
    setFieldErrors(errors)
    if (!body) {
      setMessage(Object.keys(errors).length ? "틀린 칸을 먼저 고쳐 주세요." : "저장할 값이 없습니다 — 고칠 값을 채워 주세요.")
      return
    }
    setMessage(null)
    setPhase("saving")
    const s = await saveOverrides(versionId, body)
    if (!s.ok) {
      setPhase("failed")
      return setMessage(`저장하지 못했습니다 — ${s.error.message}`)
    }
    setJustSaved({
      base: savedOverrides,
      list: plan.fix
        .filter((f) => f.field in body.fields)
        .map((f) => ({ field: f.field, value: body.fields[f.field], aasValue: f.aasText, conflict: f.conflictKey, actor: null, at: new Date().toISOString() })),
    })
    setPhase("preparing")
    const p = await retryPrepare(versionId)
    if (!p.ok) {
      setPhase("failed")
      const why = prepareStartFailText(p.error, "「다시 준비만」 을")
      const again = why === p.error.message ? " 「다시 준비만」 을 눌러 한 번 더 시도해 주세요." : ""
      return setMessage(`고친 값은 저장했지만 다시 준비를 시작하지 못했습니다 — ${why}${again}`)
    }
    const end = await waitPrepared(p.data.job_id)
    if (!alive.current) return
    if (end !== "succeeded") {
      setPhase("failed")
      setMessage(end === "failed" ? "다시 준비가 실패했습니다 — AI 엔진의 판정을 아래에서 확인해 주세요." : "다시 준비가 오래 걸립니다 — 잠시 뒤 이 화면을 다시 열어 주세요.")
    } else {
      setPhase("idle")
    }
    await load()
    router.refresh() // 서버가 읽은 고친 칸(출처 줄) · 추론 가능 배지를 새로 읽는다
  }

  async function prepareOnly() {
    setMessage(null)
    setPhase("preparing")
    const p = await retryPrepare(versionId)
    if (!p.ok) {
      setPhase("failed")
      return setMessage(`다시 준비를 시작하지 못했습니다 — ${prepareStartFailText(p.error, "「다시 준비만」 을")}`)
    }
    const end = await waitPrepared(p.data.job_id)
    if (!alive.current) return
    setPhase(end === "succeeded" ? "idle" : "failed")
    if (end !== "succeeded") setMessage("다시 준비가 끝나지 않았습니다 — AI 엔진의 판정을 아래에서 확인해 주세요.")
    await load()
    router.refresh()
  }

  if (verdict.kind === "loading") return null
  const plan = verdict.kind === "plan" ? verdict.plan : null
  const fixCount = plan?.fix.length ?? 0
  const lockedCount = plan?.locked.length ?? 0
  if (fixCount === 0 && lockedCount === 0 && saved.length === 0) return null
  const busy = phase === "saving" || phase === "preparing"
  const conflicts = verdict.kind === "plan" ? verdict.conflicts : null
  const otherModel = verdict.kind === "plan" ? verdict.otherModel : null

  const savedList = (
    <ul data-testid="conflict-saved" className="mt-5 flex flex-col gap-2 border-t border-border pt-4">
      {saved.map((o) => (
        <li key={o.field} data-testid={`conflict-source-${o.field}`} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm">
          <span className="font-medium">{FIELD_LABEL[o.field]}</span>
          {shownBelow.includes(o.field) ? (
            <span className="text-xs text-muted-foreground">직접 고침 — 값과 출처는 「지원 환경」에 있습니다</span>
          ) : (
            <>
              <span className="text-foreground">{valueText(o.value)}</span>
              <span className="text-xs text-muted-foreground">{sourceLine(o)}</span>
            </>
          )}
        </li>
      ))}
    </ul>
  )

  // 고친 값으로 추론 가능이 됐으면 상자를 남기지 않는다 — 접힌 한 줄(펼치면 누가 언제)
  if (verdict.kind === "plan" && verdict.ready && fixCount + lockedCount === 0 && phase !== "failed") {
    return (
      <details data-testid="engine-conflict-panel" className="rounded-xl border border-border bg-muted/40 px-4 py-3">
        <summary data-testid="conflict-fixed-line" className="cursor-pointer break-words text-sm text-muted-foreground">
          {fixedSummary(saved)}
        </summary>
        {versionNote && (
          <p className="mt-2 text-sm leading-6 text-muted-foreground" data-testid="conflict-version-note">
            {versionNote}
          </p>
        )}
        {savedList}
      </details>
    )
  }

  return (
    <section
      data-testid="engine-conflict-panel"
      aria-label="AI 엔진이 찾은 어긋남"
      className="rounded-3xl border border-border bg-card p-6 md:p-8"
    >
      <header className="flex flex-wrap items-center gap-3">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-warning/18 text-warning-foreground dark:text-warning">
          <ShieldAlert className="size-4" aria-hidden />
        </span>
        <h2 className="text-lg font-semibold tracking-tight">{fixCount + lockedCount > 0 ? "AI 엔진이 찾은 어긋남" : "직접 고친 칸"}</h2>
        {fixCount + lockedCount > 0 && (
          <span data-testid="conflict-count">
            <StatusTag tone="warning">{`어긋난 칸 ${fixCount + lockedCount}개`}</StatusTag>
          </span>
        )}
        {verdict.kind === "plan" && <span className="text-sm text-muted-foreground">AI 엔진 판정: {verdict.stateLabel}</span>}
      </header>
      {versionNote && (
        <p className="mt-2 text-sm leading-6 text-muted-foreground" data-testid="conflict-version-note">
          {versionNote}
        </p>
      )}
      {otherModel && (
        <div role="alert" data-testid="conflict-other-model" className="mt-4 rounded-2xl border border-destructive/50 bg-destructive/5 p-4">
          <p className="text-base font-semibold">이 파일은 이 AAS 의 모델이 아닌 것 같습니다</p>
          <p className="mt-1 break-words text-sm leading-6">{otherModel}</p>
          <p className="mt-1 text-sm text-muted-foreground">칸을 고치면 AAS 와 더 어긋나므로 잠갔습니다.</p>
          <Link href="/register" data-testid="conflict-reregister" className={cn(buttonVariants(), "mt-3")}>
            올바른 파일로 다시 등록
          </Link>
        </div>
      )}
      {fixCount + lockedCount > 0 && !otherModel && (
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          AAS 에 적힌 값과 모델이 실제로 하는 일이 다른 칸입니다. 어긋난 칸만 고칠 수 있고, 고친 값은 Registry 에만 남으며 AAS 원본은 바뀌지 않습니다.
        </p>
      )}

      {plan && plan.fix.length > 0 && (
        <ul className="mt-5 flex flex-col gap-4">
          {plan.fix.map((item) => (
            <FixRow
              key={item.field}
              item={item}
              candidates={candidatesOf(item.field, conflicts, hints)}
              columns={hints?.columns ?? []}
              locked={otherModel !== null}
              draft={drafts[item.field] ?? item.initial}
              error={fieldErrors[item.field]}
              disabled={busy}
              onChange={(d) => setDrafts((cur) => ({ ...cur, [item.field]: d }))}
            />
          ))}
        </ul>
      )}

      {plan && plan.fix.length > 0 && !otherModel && (
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <Button type="button" data-testid="conflict-save" disabled={busy} onClick={() => void save(plan)}>
            저장하고 다시 준비
          </Button>
          {phase === "idle" && <span className="text-sm text-muted-foreground">저장하면 이 자리에서 곧바로 다시 준비합니다(보통 1 ~ 2분).</span>}
          {busy && (
            <span data-testid="conflict-progress" role="status">
              <StatusTag tone="progress">{phase === "saving" ? "고친 값을 저장하는 중" : "다시 준비하는 중 — AI 엔진이 새 값으로 판정합니다"}</StatusTag>
            </span>
          )}
        </div>
      )}
      {phase === "failed" && (
        <div role="alert" data-testid="conflict-error" className="mt-3 flex flex-wrap items-center gap-3 text-sm text-destructive">
          <span>{message}</span>
          <Button type="button" variant="outline" size="sm" data-testid="conflict-retry-prepare" onClick={() => void prepareOnly()}>
            다시 준비만
          </Button>
        </div>
      )}
      {phase !== "failed" && message && (
        <p role="alert" data-testid="conflict-message" className="mt-3 text-sm text-destructive">
          {message}
        </p>
      )}

      {saved.length > 0 && savedList}

      {plan && plan.locked.length > 0 && (
        <details data-testid="conflict-locked" className="mt-5 rounded-xl border border-border bg-muted/40 px-4 py-3">
          <summary className="flex cursor-pointer items-center gap-2 text-sm font-medium">
            <FileWarning className="size-4 text-muted-foreground" aria-hidden />
            고칠 수 없는 어긋남 {plan.locked.length}개 — 모델 파일 · 환경 쪽
          </summary>
          <ul className="mt-3 flex flex-col gap-3 text-sm">
            {plan.locked.map((l) => (
              <li key={l.conflictKey} data-testid={`conflict-locked-${l.conflictKey}`}>
                <p className="font-medium">{checkFieldWord(l.conflictKey)}</p>
                <p className="text-muted-foreground">{l.text}</p>
                <p className="mt-0.5">{l.reason}</p>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  )
}

function FixRow({
  item,
  candidates,
  columns,
  locked,
  draft,
  error,
  disabled,
  onChange,
}: {
  item: FixItem
  candidates: Candidate[]
  columns: string[]
  locked: boolean
  draft: Draft
  error: string | undefined
  disabled: boolean
  onChange: (d: Draft) => void
}) {
  const [typing, setTyping] = useState(false)
  const direct = typing || candidates.length === 0
  return (
    <li
      data-testid={`conflict-row-${item.field}`}
      className="rounded-2xl border border-warning/50 bg-warning/6 p-4 dark:border-warning/40 dark:bg-warning/8"
    >
      <div className="flex flex-wrap items-baseline gap-x-3">
        <h3 className="text-base font-semibold">{item.label}</h3>
        <p className="text-sm text-muted-foreground">{item.hint}</p>
      </div>
      <div className="mt-3 grid grid-cols-1 items-start gap-3 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1.3fr)]">
        <div className="min-w-0 rounded-xl border border-border bg-muted/60 px-3 py-2">
          <p className="text-xs font-medium text-muted-foreground">AAS 에 적힌 값</p>
          <p data-testid={`conflict-aas-${item.field}`} className="mt-1 break-words text-sm">
            {item.aasText}
          </p>
        </div>
        <ArrowRight className="mt-6 hidden size-4 text-muted-foreground md:block" aria-hidden />
        <div className="min-w-0">
          <p className="text-xs font-medium text-muted-foreground">
            {locked ? "고칠 수 없음 — 파일부터 확인" : "고를 값"}
            {item.actualText !== null && <span className="ml-2 font-normal">AI 엔진이 본 값: {item.actualText}</span>}
          </p>
          {!locked && (
            <div className="mt-1 flex flex-col items-start gap-2">
              {candidates.map((c, i) => (
                <button
                  key={i}
                  type="button"
                  aria-pressed={!typing && sameChoice(c.draft, draft)}
                  disabled={disabled}
                  data-testid={`conflict-candidate-${item.field}-${i}`}
                  onClick={() => {
                    setTyping(false)
                    onChange(c.draft)
                  }}
                  className={cn(CHOICE, !typing && sameChoice(c.draft, draft) ? CHOICE_ON : CHOICE_OFF)}
                >
                  <span className="break-all font-medium">{c.text}</span>
                  <span className="text-xs opacity-80">{c.sources.join(" · ")}</span>
                </button>
              ))}
              {item.field === "output_target" && columns.length > 0 && (
                <label className="flex w-full flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  {SOURCE_WORDS.datasetFile} 열 고르기
                  <select
                    data-testid="conflict-column-select"
                    disabled={disabled}
                    value={draft.field === "output_target" && columns.includes(draft.value) ? draft.value : ""}
                    onChange={(e) => {
                      if (!e.target.value) return
                      setTyping(false)
                      onChange({ field: "output_target", value: e.target.value })
                    }}
                    className="max-w-full rounded-md border border-border bg-background px-2 py-1 text-sm text-foreground"
                  >
                    <option value="">열 선택</option>
                    {columns.map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {candidates.length > 0 && (
                <button
                  type="button"
                  aria-pressed={typing}
                  disabled={disabled}
                  data-testid={`conflict-direct-${item.field}`}
                  onClick={() => setTyping(true)}
                  className={cn(CHOICE, typing ? CHOICE_ON : CHOICE_OFF)}
                >
                  {SOURCE_WORDS.typed}
                </button>
              )}
              {direct && (
                <div className="w-full">
                  <Editor item={item} draft={draft} disabled={disabled} onChange={onChange} />
                </div>
              )}
            </div>
          )}
        </div>
      </div>
      {item.note && !locked && (
        <p data-testid={`conflict-note-${item.field}`} className="mt-2 text-sm text-muted-foreground">
          {item.note}
        </p>
      )}
      {error && (
        <p role="alert" data-testid={`conflict-field-error-${item.field}`} className="mt-2 text-sm text-destructive">
          {error}
        </p>
      )}
    </li>
  )
}

const CHOICE = "flex max-w-full flex-wrap items-baseline gap-x-2 rounded-xl border px-3 py-1.5 text-left text-sm transition-colors disabled:opacity-50"
const CHOICE_ON = "border-primary bg-primary text-primary-foreground"
const CHOICE_OFF = "border-border bg-background hover:bg-muted"

function Chip({ active, disabled, onClick, children, testId }: { active: boolean; disabled: boolean; onClick: () => void; children: React.ReactNode; testId?: string }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      disabled={disabled}
      data-testid={testId}
      onClick={onClick}
      className={cn(
        "rounded-full border px-3 py-1 text-sm transition-colors disabled:opacity-50",
        active ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background hover:bg-muted",
      )}
    >
      {children}
    </button>
  )
}

function Editor({ item, draft, disabled, onChange }: { item: FixItem; draft: Draft; disabled: boolean; onChange: (d: Draft) => void }) {
  const id = `conflict-input-${item.field}`
  if (draft.field === "modality") {
    return (
      <div className="flex flex-wrap gap-2" role="group" aria-label={item.label}>
        {MODALITIES.map((m) => (
          <Chip key={m} testId={`${id}-${m}`} active={draft.value === m} disabled={disabled} onClick={() => onChange({ field: "modality", value: m })}>
            {MODALITY_LABEL[m]}
          </Chip>
        ))}
      </div>
    )
  }
  if (draft.field === "output_target") {
    return <Input id={id} data-testid={id} aria-label={item.label} value={draft.value} disabled={disabled} onChange={(e) => onChange({ field: "output_target", value: e.target.value })} />
  }
  if (draft.field === "outputs") {
    const set = (rows: typeof draft.rows) => onChange({ field: "outputs", rows })
    return (
      <div className="flex flex-col gap-2" id={id} data-testid={id}>
        {draft.rows.map((r, i) => (
          <div key={i} className="flex items-center gap-2">
            <Input aria-label={`출력 이름 ${i + 1}`} data-testid={`${id}-name-${i}`} placeholder="이름" value={r.name} disabled={disabled} onChange={(e) => set(draft.rows.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
            <Input aria-label={`뜻 ${i + 1}`} placeholder="뜻(선택)" value={r.meaning} disabled={disabled} onChange={(e) => set(draft.rows.map((x, j) => (j === i ? { ...x, meaning: e.target.value } : x)))} />
            <Button type="button" variant="ghost" size="icon-sm" aria-label={`출력 이름 ${i + 1} 지우기`} disabled={disabled || draft.rows.length <= 1} onClick={() => set(draft.rows.filter((_, j) => j !== i))}>
              <X />
            </Button>
          </div>
        ))}
        <Button type="button" variant="outline" size="sm" className="self-start" disabled={disabled} onClick={() => set([...draft.rows, { name: "", meaning: "" }])}>
          <Plus /> 이름 더하기
        </Button>
      </div>
    )
  }
  if (draft.field === "ai_framework") {
    return (
      <div className="flex flex-wrap gap-2" role="group" aria-label={item.label}>
        {AI_FRAMEWORK_OPTIONS.map((o) => (
          <Chip key={o.value} testId={`${id}-${o.value}`} active={draft.value === o.value} disabled={disabled} onClick={() => onChange({ field: "ai_framework", value: o.value })}>
            {o.label}
          </Chip>
        ))}
      </div>
    )
  }
  return (
    <Textarea
      id={id}
      data-testid={id}
      aria-label={item.label}
      className="min-h-20"
      placeholder="한 줄에 하나(쉼표도 됩니다)"
      value={draft.text}
      disabled={disabled}
      onChange={(e) => onChange({ field: "class_labels", text: e.target.value })}
    />
  )
}
