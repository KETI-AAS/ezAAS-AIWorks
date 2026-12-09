"use client"

import { AlertTriangle, ArrowLeft, Boxes, Check, CheckCircle2, Database, Layers, Loader2, Lock, Pencil, RotateCcw, Search, X } from "lucide-react"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"

import { DemoNote, KeyValues, NextAction, StatusTag, TechDetails, type Tone } from "@/components/works/primitives"
import { AssetGroupForm, FILE_KEYS, fieldId, GROUP_ICON } from "@/components/works/register-form"
import { cn } from "@/lib/utils"
import {
  BACKEND_GAP,
  checksOf,
  datasetCategory,
  failIndex,
  formatSize,
  GROUP_LABEL,
  groupsOf,
  HUB_INSTANCES,
  INITIAL_STATES,
  KIND_LABEL,
  readiness,
  sampleFilled,
  type AssetState,
  type Group,
  type HubInstance,
} from "@/lib/works/hub-instances"
import { assetOption, requiredFields } from "@/lib/works/register-fields"

const STEP_MS = 550

type Patch = Partial<AssetState> | ((s: AssetState) => Partial<AssetState>)

export function Register() {
  const [states, setStates] = useState<Record<string, AssetState>>(INITIAL_STATES)
  const [selectedId, setSelectedId] = useState("weld-qc-bundle")
  const [importedId, setImportedId] = useState<string | null>(null)
  const [query, setQuery] = useState("")
  const eligible = HUB_INSTANCES.filter((i) => i.kind === "combined")
  const instance = eligible.find((i) => i.id === selectedId) ?? eligible[0]

  const patch = useCallback(
    (id: string, next: Patch) =>
      setStates((prev) => ({ ...prev, [id]: { ...prev[id], ...(typeof next === "function" ? next(prev[id]) : next) } })),
    [],
  )

  const runningKey = Object.entries(states)
    .filter(([, s]) => s.phase === "validating" || s.phase === "registering")
    .map(([id, s]) => `${id}:${s.phase}:${s.step}`)
    .join("|")

  useEffect(() => {
    if (!runningKey) return
    const timer = setTimeout(() => {
      setStates((prev) => {
        const next = { ...prev }
        for (const inst of HUB_INSTANCES) {
          const s = prev[inst.id]
          if (s.phase === "registering") {
            next[inst.id] = { ...s, phase: "validating", step: 0 }
            continue
          }
          if (s.phase !== "validating") continue
          const total = checksOf(inst, s).length
          if (s.outcome === "fail" && s.step === failIndex(inst, s)) next[inst.id] = { ...s, phase: "failed" }
          else if (s.step + 1 >= total) next[inst.id] = { ...s, phase: "passed", step: total }
          else next[inst.id] = { ...s, step: s.step + 1 }
        }
        return next
      })
    }, STEP_MS)
    return () => clearTimeout(timer)
  }, [runningKey])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return HUB_INSTANCES
    return HUB_INSTANCES.filter((i) => i.name.toLowerCase().includes(q) || i.hubId.toLowerCase().includes(q))
  }, [query])

  const phase = states[instance.id].phase
  const current = importedId !== instance.id ? 0 : phase === "edit" ? 1 : phase === "review" ? 2 : 3

  return (
    <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-6 px-4 py-8 md:px-8">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-col gap-1.5">
          <h1 className="text-2xl font-bold tracking-tight text-balance md:text-3xl">자산 등록</h1>
          <p className="text-[15px] leading-relaxed text-muted-foreground text-pretty">ezAAS 허브에서 instance를 가져오면 AI Dataset과 AI ModelNameplate 메타데이터를 추출해요.</p>
        </div>
        <ol aria-label="등록 순서" className="flex flex-wrap items-center gap-x-1 gap-y-2 text-sm">
          {["instance 고르기", "설명·파일 채우기", "검토 후 등록", "파일 자동 검증"].map((t, i) => {
            const done = i < current || phase === "passed"
            const active = i === current && phase !== "passed"
            return (
              <li key={t} className="flex items-center gap-1" aria-current={active ? "step" : undefined}>
                {i > 0 ? (
                  <span aria-hidden className="px-1 text-muted-foreground">
                    →
                  </span>
                ) : null}
                <span
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 font-medium",
                    active ? "bg-primary text-primary-foreground" : done ? "bg-success/10 text-success" : "bg-muted text-muted-foreground",
                  )}
                >
                  {done ? <Check aria-hidden className="size-3.5" /> : <span className="tabular-nums">{i + 1}</span>}
                  {t}
                </span>
              </li>
            )
          })}
        </ol>
      </header>

      <div className="grid gap-6 lg:grid-cols-[300px_minmax(0,1fr)]">
        <nav aria-label="ezAAS 허브에서 모델 가져오기" className="flex flex-col gap-4 lg:sticky lg:top-24 lg:self-start">
          <div className="flex flex-col gap-2">
            <h2 className="text-sm font-semibold text-muted-foreground">ezAAS 허브에서 모델 가져오기</h2>
            <p className="text-sm leading-relaxed text-muted-foreground">내가 작성한 instance 목록 · 두 서브모델이 있는 항목만 가져올 수 있어요.</p>
          </div>
          <label className="relative">
            <span className="sr-only">instance 이름 또는 ID로 찾기</span>
            <Search aria-hidden className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="이름 또는 instance ID" className="h-11 w-full rounded-lg border border-border bg-card pl-9 pr-3 text-[15px] outline-none focus-visible:ring-2 focus-visible:ring-ring" />
          </label>
          <ul className="flex flex-col gap-2">
            {filtered.map((item) => {
              const canImport = item.kind === "combined"
              return (
                <li key={item.id} className={cn("rounded-xl border bg-card p-3", item.id === importedId ? "border-primary" : "border-border")}>
                  <p className="text-sm font-semibold leading-snug">{item.name}</p>
                  <p className="mt-1 break-all text-xs text-muted-foreground">{item.hubId}</p>
                  <p className={cn("mt-2 text-xs", canImport ? "text-primary" : "text-muted-foreground")}>
                    {canImport ? "AI Dataset + AI ModelNameplate" : item.kind === "dataset" ? "AI Dataset만 있음" : "AI ModelNameplate만 있음"}
                  </p>
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <span className="text-xs text-muted-foreground">{item.uploadedAt}</span>
                    <button type="button" disabled={!canImport} onClick={() => { setSelectedId(item.id); setImportedId(item.id) }} className="rounded-lg border border-primary px-3 py-1.5 text-xs font-semibold text-primary hover:bg-primary/10 disabled:cursor-not-allowed disabled:border-border disabled:text-muted-foreground disabled:opacity-60">
                      {item.id === importedId ? "가져옴 ✓" : "가져오기 →"}
                    </button>
                  </div>
                </li>
              )
            })}
          </ul>
          {filtered.length === 0 ? <p className="text-sm text-muted-foreground">검색 결과가 없어요.</p> : null}
        </nav>

        {importedId === instance.id ? (
          <Workspace key={instance.id} instance={instance} state={states[instance.id]} onPatch={(n) => patch(instance.id, n)} />
        ) : (
          <section className="flex min-h-72 flex-col items-center justify-center rounded-2xl bg-card p-8 text-center ring-1 ring-border">
            <Layers aria-hidden className="mb-4 size-9 text-primary" />
            <h2 className="text-xl font-bold">가져올 instance를 선택해 주세요</h2>
            <p className="mt-2 text-[15px] text-muted-foreground">왼쪽 목록에서 AI Dataset과 AI ModelNameplate가 모두 있는 항목을 가져오면 메타데이터를 작성할 수 있어요.</p>
          </section>
        )}
      </div>
    </div>
  )
}

function Workspace({ instance, state, onPatch }: { instance: HubInstance; state: AssetState; onPatch: (n: Patch) => void }) {
  const headingRef = useRef<HTMLHeadingElement>(null)
  const [touched, setTouched] = useState<Set<string>>(() => new Set())
  const [attempted, setAttempted] = useState(false)

  useEffect(() => {
    if (state.phase !== "edit") headingRef.current?.focus()
  }, [state.phase])

  const showError = (g: Group, k: string) => attempted || touched.has(`${g}.${k}`)
  const touch = (g: Group, k: string) => setTouched((prev) => (prev.has(`${g}.${k}`) ? prev : new Set(prev).add(`${g}.${k}`)))
  const r = readiness(instance, state)

  const jump = (g: Group, key: string) => {
    const el = document.getElementById(fieldId(instance.id, g, key))
    if (!el) return
    el.scrollIntoView({ block: "center", behavior: "smooth" })
    el.focus({ preventScroll: true })
  }

  const goReview = () => {
    if (!r.ready) {
      setAttempted(true)
      const first = r.groups.find((g) => g.missing.length)
      if (first) jump(first.group, first.missing[0].key)
      return
    }
    onPatch({ phase: "review" })
    window.scrollTo({ top: 0, behavior: "smooth" })
  }

  const statusProps = { instance, state, attempted, onReview: goReview, onJump: jump }

  return (
    <section aria-labelledby="ws-title" className="flex min-w-0 flex-col gap-6">
      <InstanceSummary instance={instance} state={state} headingRef={headingRef} />

      {state.phase === "edit" ? (
        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
          <div className="flex min-w-0 flex-col gap-6">
            <CompletionStrip {...statusProps} className="xl:hidden" />
            {groupsOf(instance).map((g) => (
              <AssetGroupForm
                key={g}
                inst={instance}
                group={g}
                state={state}
                showError={showError}
                onTouch={touch}
                onPatch={onPatch}
                onSample={() => onPatch((s) => sampleFilled(instance, g, s))}
              />
            ))}
            <StatusPanel {...statusProps} className="flex xl:hidden" />
          </div>
          <StatusPanel {...statusProps} className="hidden xl:sticky xl:top-24 xl:flex" />
        </div>
      ) : state.phase === "review" ? (
        <ReviewPanel instance={instance} state={state} onEdit={() => onPatch({ phase: "edit" })} onRegister={() => onPatch({ phase: "registering" })} />
      ) : (
        <AfterRegister
          instance={instance}
          state={state}
          onCorrect={(group, field) => onPatch((current) => {
            const mismatch = instance.failure.mismatches?.find((item) => item.group === group && item.field === field)
            if (!mismatch) return {}
            return { corrections: { ...current.corrections, [`${group}.${field}`]: mismatch.fileValue } }
          })}
          onRecheck={() => onPatch({ phase: "validating", step: 0, outcome: "pass" })}
          onRetry={(group) => {
            const files = { ...state.files }
            delete files[group]
            setAttempted(false)
            onPatch({ phase: "edit", step: 0, files, outcome: "pass", corrections: {} })
          }}
        />
      )}

      <TechDetails title="Model Hub 항목 정보 (기술 정보)" hint="instance ID, AAS 메타데이터, 업로드 날짜">
        <KeyValues
          items={[
            { label: "instance ID", value: instance.hubId },
            { label: "Model Hub 업로드", value: instance.uploadedAt },
            ...(instance.imported.datasetFileType ? [{ label: "AAS Metadata.Filetype", value: instance.imported.datasetFileType }] : []),
            ...instance.meta,
          ]}
        />
      </TechDetails>

      <TechDetails title="백엔드에 필요한 변경" hint="지금은 화면에서만 처리되는 부분" defaultOpen={instance.prototype}>
        <ul className="flex list-disc flex-col gap-1.5 pl-5 text-[15px] leading-relaxed">
          {BACKEND_GAP.map((g) => (
            <li key={g}>{g}</li>
          ))}
        </ul>
      </TechDetails>
    </section>
  )
}

function StageTrack({ phase }: { phase: AssetState["phase"] }) {
  const registered = !["edit", "review", "registering"].includes(phase)
  const reg: { label: string; tone: Tone } =
    phase === "edit" ? { label: "작성 중", tone: "warning" } : phase === "review" ? { label: "검토 중", tone: "progress" } : phase === "registering" ? { label: "등록 중", tone: "progress" } : { label: "등록 완료", tone: "success" }
  const val: { label: string; tone: Tone } =
    phase === "passed" ? { label: "파일 검증 완료", tone: "success" } : phase === "failed" ? { label: "파일 검증 실패", tone: "danger" } : phase === "validating" ? { label: "파일 검증 중", tone: "progress" } : { label: "검증 전", tone: "neutral" }
  return (
    <span className="flex items-center gap-2" aria-label="진행 상태">
      <StatusTag tone={reg.tone}>{reg.label}</StatusTag>
      <span aria-hidden className="text-muted-foreground">
        →
      </span>
      <StatusTag tone={registered ? val.tone : "neutral"}>{val.label}</StatusTag>
    </span>
  )
}

function InstanceSummary({ instance, state, headingRef }: { instance: HubInstance; state: AssetState; headingRef: React.RefObject<HTMLHeadingElement | null> }) {
  const groups = groupsOf(instance)
  const phase = state.phase
  const items = [
    { label: "작성자", value: instance.imported.author },
    { label: "버전", value: instance.imported.version },
    ...(groups.includes("model") ? [{ label: "AAS Framework", value: instance.imported.framework ?? "—" }] : []),
    ...(groups.includes("dataset") ? [{ label: "AAS 파일 유형", value: instance.imported.datasetFileType ?? "—" }] : []),
    { label: "Model Hub 업로드", value: instance.uploadedAt },
  ]
  return (
    <div className="flex flex-col overflow-hidden rounded-2xl bg-card ring-1 ring-border">
      <div className="flex flex-col gap-2 px-5 py-5 md:px-7">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-md bg-muted px-2.5 py-1 text-sm font-semibold">{KIND_LABEL[instance.kind]}</span>
          <StageTrack phase={phase} />
          {instance.prototype ? <span className="rounded-full border border-dashed border-warning px-2 py-0.5 text-xs text-warning-foreground">프로토타입</span> : null}
        </div>
        <h2 id="ws-title" ref={headingRef} tabIndex={-1} className="text-2xl font-bold tracking-tight text-balance outline-none md:text-[28px]">
          {instance.name}
        </h2>
        <p className="max-w-3xl text-[15px] leading-relaxed text-muted-foreground text-pretty">{instance.purpose}</p>
      </div>
      <div className="flex flex-col gap-3 border-t border-border bg-muted/40 px-5 py-4 md:px-7">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold text-muted-foreground">
          <Lock aria-hidden className="size-3.5" /> ModelHub에서 가져온 정보
          <span className="font-normal">· 파일 검사 후 실제 값과 비교해요</span>
          <span className="font-mono text-xs font-normal">{instance.hubId}</span>
        </p>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3 2xl:grid-cols-5">
          {items.map((it) => (
            <div key={it.label} className="flex min-w-0 flex-col gap-0.5">
              <dt className="text-[13px] text-muted-foreground">{it.label}</dt>
              <dd className="truncate text-[15px] font-semibold">
                {it.value}
                {"note" in it && it.note ? <span className="ml-1.5 font-mono text-xs font-normal text-muted-foreground">{it.note}</span> : null}
              </dd>
            </div>
          ))}
        </dl>
      </div>
      {instance.prototype ? (
        <div className="border-t border-border px-5 py-3 md:px-7">
          <DemoNote>모델과 데이터셋을 한 번에 등록하는 프로토타입이에요. 두 그룹을 모두 채워야 등록할 수 있어요.</DemoNote>
        </div>
      ) : null}
    </div>
  )
}

type StatusProps = { instance: HubInstance; state: AssetState; attempted: boolean; onReview: () => void; onJump: (g: Group, key: string) => void; className?: string }

function useMissing(instance: HubInstance, state: AssetState) {
  const r = readiness(instance, state)
  const multi = r.groups.length > 1
  const missing = r.groups.flatMap((g) => g.missing.map((m) => ({ group: g.group, key: m.key, name: `${multi ? `${GROUP_LABEL[g.group]} · ` : ""}${m.label}` })))
  return { r, missing }
}

function Progress({ done, total }: { done: number; total: number }) {
  const ready = done === total
  return (
    <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} aria-label="필수 항목 진행">
      <div className={cn("h-full rounded-full transition-all", ready ? "bg-success" : "bg-primary")} style={{ width: `${Math.max((done / total) * 100, 4)}%` }} />
    </div>
  )
}

function CompletionStrip({ instance, state, attempted, onJump, className }: StatusProps) {
  const { r, missing } = useMissing(instance, state)
  return (
    <div className={cn("flex flex-col gap-3 rounded-2xl bg-card p-5 ring-1 ring-border", className)}>
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-lg font-bold tabular-nums" aria-live="polite">
          필수 항목 {r.done}/{r.total}개 완료
        </p>
        <span className={cn("text-sm font-medium", r.ready ? "text-success" : "text-muted-foreground")}>{r.ready ? "검토할 수 있어요" : `${missing.length}개 남음`}</span>
      </div>
      <Progress done={r.done} total={r.total} />
      {missing.length ? (
        <ul aria-label="남은 항목" className="flex flex-wrap gap-2">
          {missing.map((m) => (
            <li key={`${m.group}-${m.key}`}>
              <button
                type="button"
                onClick={() => onJump(m.group, m.key)}
                className={cn("rounded-full border px-3 py-1 text-sm font-medium hover:bg-muted", attempted ? "border-destructive/50 text-destructive" : "border-border")}
              >
                {m.name}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}

function StatusPanel({ instance, state, attempted, onReview, onJump, className }: StatusProps) {
  const { r, missing } = useMissing(instance, state)
  const shortList = missing.slice(0, 3).map((m) => m.name).join(", ") + (missing.length > 3 ? ` 외 ${missing.length - 3}개` : "")
  return (
    <aside aria-label="작성 현황과 등록" className={cn("flex-col gap-5 rounded-2xl bg-card p-5 ring-1 ring-border md:p-6", className)}>
      <div className="flex flex-col gap-2">
        <p className="text-sm font-semibold text-muted-foreground">작성 현황</p>
        <p className="text-xl font-bold tabular-nums" aria-live="polite">
          필수 항목 {r.done}/{r.total}개 완료
        </p>
        <Progress done={r.done} total={r.total} />
      </div>

      <div className={cn("grid gap-5", r.groups.length > 1 && "sm:grid-cols-2 xl:grid-cols-1")}>
        {r.groups.map((g) => {
          const Icon = GROUP_ICON[g.group]
          return (
            <div key={g.group} className="flex flex-col gap-1.5">
              <p className="flex items-center justify-between gap-2 text-sm font-semibold">
                <span className="flex items-center gap-1.5">
                  <Icon aria-hidden className="size-4 text-muted-foreground" />
                  {GROUP_LABEL[g.group]} 정보
                </span>
                <span className={cn("tabular-nums", g.done === g.total ? "text-success" : "text-muted-foreground")}>
                  {g.done}/{g.total}
                </span>
              </p>
              <ul className="flex flex-col">
                {requiredFields(g.group, state.model).map((f) => {
                  const ok = !g.errors[f.key]
                  return (
                    <li key={f.key}>
                      <button type="button" onClick={() => onJump(g.group, f.key)} className="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-[15px] hover:bg-muted">
                        {ok ? (
                          <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-success text-success-foreground">
                            <Check aria-hidden className="size-3" />
                          </span>
                        ) : (
                          <span aria-hidden className={cn("size-5 shrink-0 rounded-full border-2", attempted ? "border-destructive" : "border-border")} />
                        )}
                        <span className={cn("min-w-0 truncate", ok ? "text-muted-foreground" : "font-medium", !ok && attempted && "text-destructive")}>
                          {FILE_KEYS.has(f.key) && f.key === "file" ? `${f.label} 업로드` : f.label}
                        </span>
                        <span className="sr-only">{ok ? " 완료" : " 남음"}</span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            </div>
          )
        })}
      </div>

      <div className="flex flex-col gap-3 border-t border-border pt-5">
        <button
          type="button"
          onClick={onReview}
          aria-disabled={!r.ready}
          aria-describedby={`${instance.id}-review-reason`}
          className={cn("h-12 w-full rounded-lg px-6 text-base font-semibold", r.ready ? "bg-primary text-primary-foreground hover:bg-primary/90" : "bg-muted text-muted-foreground hover:bg-muted/80")}
        >
          다음: 등록 내용 확인하기 →
        </button>
        <p id={`${instance.id}-review-reason`} role="status" className={cn("flex items-start gap-1.5 text-sm leading-relaxed", !r.ready && attempted ? "font-medium text-destructive" : "text-muted-foreground")}>
          {r.ready ? (
            "다음 화면에서 한 번 더 확인하고 등록해요."
          ) : (
            <>
              {attempted ? <AlertTriangle aria-hidden className="mt-0.5 size-3.5 shrink-0" /> : null}
              <span>
                {missing.length}개를 더 채우면 검토할 수 있어요: {shortList}
              </span>
            </>
          )}
        </p>
      </div>

      <div className="flex flex-col gap-1.5 rounded-xl bg-muted/50 px-4 py-3">
        <p className="text-sm font-semibold">등록한 다음에는</p>
        <ol className="flex flex-col gap-1 text-sm leading-relaxed text-muted-foreground">
          <li>올린 파일을 자동으로 검증해요.</li>
          <li>통과하면 바로 추론에 쓸 수 있어요.</li>
          <li>실패하면 그 파일만 바꿔 다시 올려요.</li>
        </ol>
      </div>
    </aside>
  )
}

function SummaryList({ items }: { items: { label: string; value: string; span?: boolean }[] }) {
  return (
    <dl className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
      {items.map((it) => (
        <div key={it.label} className={cn("flex min-w-0 flex-col gap-0.5", it.span && "sm:col-span-2")}>
          <dt className="text-sm text-muted-foreground">{it.label}</dt>
          <dd className="text-[15px] font-medium leading-relaxed text-pretty">{it.value || "—"}</dd>
        </div>
      ))}
    </dl>
  )
}

function groupSummary(inst: HubInstance, s: AssetState, g: Group) {
  if (g === "dataset") {
    const d = s.dataset
    return {
      fields: [
        { label: "제목", value: d.title, span: true },
        { label: "데이터 카테고리", value: s.dataCategory ?? datasetCategory(inst) },
        { label: "세부 유형", value: d.detailType },
        { label: "적용 Task", value: d.task, span: true },
        { label: "개요", value: d.summary, span: true },
        { label: "키워드", value: d.keywords.join(", ") },
        { label: "공개 범위", value: d.visibility },
      ],
      file: s.files.dataset ? `${s.files.dataset.name} · ${formatSize(s.files.dataset.size)}` : undefined,
    }
  }
  const m = s.model
  const opt = assetOption(m.assetType)
  return {
    fields: [
      { label: "제목", value: m.title, span: true },
      { label: "모델 자산 유형", value: `${opt.label} · ${opt.examples}`, span: true },
      { label: "적용 Task", value: m.task, span: true },
      { label: "개요", value: m.summary, span: true },
      { label: "키워드", value: m.keywords.join(", ") },
      { label: "공개 범위", value: m.visibility },
      ...(opt.source === "reference" ? [{ label: opt.referenceLabel ?? "모델 참조", value: m.artifactReference }] : []),
      ...(opt.dependencyLabel ? [{ label: opt.dependencyLabel, value: m.dependencyReference }] : []),
    ],
    file: opt.source === "file" && s.files.model ? `${s.files.model.name} · ${formatSize(s.files.model.size)}` : undefined,
  }
}

function ReviewPanel({ instance, state, onEdit, onRegister }: { instance: HubInstance; state: AssetState; onEdit: () => void; onRegister: () => void }) {
  const groups = groupsOf(instance)
  return (
    <div className="flex flex-col gap-6 rounded-2xl bg-card p-6 ring-1 ring-border md:p-8">
      <div className="flex flex-col gap-1">
        <h3 className="text-xl font-semibold">이대로 등록할까요?</h3>
        <p className="text-[15px] text-muted-foreground">
          {groups.length > 1 ? "모델과 데이터셋이 하나의 등록으로 함께 올라가요. " : ""}등록이 끝나면 올린 파일을 자동으로 검증해요.
        </p>
      </div>
      {groups.map((g) => {
        const sum = groupSummary(instance, state, g)
        const Icon = g === "model" ? Boxes : Database
        return (
          <div key={g} className="flex flex-col gap-4 rounded-xl bg-muted/40 p-5">
            <h4 className="flex items-center gap-2 text-lg font-semibold">
              <Icon aria-hidden className="size-4 text-primary" /> {GROUP_LABEL[g]} 정보
            </h4>
            <SummaryList items={sum.fields} />
            {sum.file ? (
              <p className="flex items-center gap-2 rounded-lg bg-card px-3 py-2.5 text-[15px]">
                <Check aria-hidden className="size-4 text-success" /> <span className="font-semibold">올릴 파일</span>
                <span className="min-w-0 truncate">{sum.file}</span>
              </p>
            ) : null}
          </div>
        )
      })}
      <div className="flex flex-col gap-4 border-t border-border pt-5 md:flex-row md:items-center md:justify-between">
        <button type="button" onClick={onEdit} className="inline-flex items-center gap-2 self-start rounded-lg px-4 py-3 text-[15px] font-semibold hover:bg-muted">
          <ArrowLeft aria-hidden className="size-4" /> <Pencil aria-hidden className="size-4" /> 수정하기
        </button>
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:gap-5">
          <button type="button" onClick={onRegister} className="h-12 rounded-lg bg-accent px-6 text-base font-semibold text-accent-foreground hover:bg-accent/85">
            등록하기
          </button>
        </div>
      </div>
      <DemoNote>현재는 화면 시연용입니다. 파일 내용은 서버로 보내지지 않으며, 등록 후 정적 검사·로드 검사와 AAS 값 비교 화면에 예시 결과가 표시됩니다.</DemoNote>
    </div>
  )
}

function AfterRegister({ instance, state, onRetry, onCorrect, onRecheck }: { instance: HubInstance; state: AssetState; onRetry: (g: Group) => void; onCorrect: (group: Group, field: string) => void; onRecheck: () => void }) {
  const checks = checksOf(instance, state)

  if (state.phase === "registering") {
    return (
      <div className="flex items-center gap-4 rounded-2xl bg-card p-6 ring-1 ring-border md:p-8" aria-live="polite">
        <Loader2 aria-hidden className="size-8 animate-spin text-primary" />
        <div className="flex flex-col gap-1">
          <h3 className="text-2xl font-bold">등록하고 있어요</h3>
          <p className="text-[15px] text-muted-foreground">등록이 끝나야 파일 검증이 시작돼요.</p>
        </div>
      </div>
    )
  }

  const registeredBanner = (
    <div className="flex items-center gap-3 rounded-xl bg-success/10 px-4 py-3 text-[15px]">
      <CheckCircle2 aria-hidden className="size-5 shrink-0 text-success" />
      <span>
        <span className="font-semibold">등록 완료</span>
        <span className="text-muted-foreground"> · {groupsOf(instance).map((g) => GROUP_LABEL[g]).join(" + ")} 정보와 파일이 등록됐어요</span>
      </span>
    </div>
  )

  if (state.phase === "validating") {
    const pct = Math.round((state.step / checks.length) * 100)
    const cur = checks[Math.min(state.step, checks.length - 1)]
    return (
      <div className="flex flex-col gap-5 rounded-2xl bg-card p-6 ring-1 ring-border md:p-8" aria-live="polite">
        {registeredBanner}
        <div className="flex items-center gap-4">
          <Loader2 aria-hidden className="size-8 animate-spin text-primary" />
          <h3 className="text-2xl font-bold">
            {GROUP_LABEL[cur.group]} · {cur.name} 확인 중 ({state.step + 1}/{checks.length})
          </h3>
        </div>
        <div className="h-2.5 overflow-hidden rounded-full bg-muted">
          <div className="h-full rounded-full bg-primary transition-all duration-700" style={{ width: `${Math.max(pct, 6)}%` }} />
        </div>
        <ValidationByGroup instance={instance} state={state} />
        <p className="text-[15px] text-muted-foreground">다른 항목을 보고 와도 검증은 계속 진행돼요.</p>
      </div>
    )
  }

  if (state.phase === "passed") {
    return (
      <>
        {registeredBanner}
        <div className="flex flex-col gap-4 rounded-2xl bg-success/10 p-6 md:flex-row md:items-center md:gap-6 md:p-8">
          <CheckCircle2 aria-hidden className="size-12 shrink-0 text-success" />
          <div className="flex flex-col gap-1.5">
            <h3 className="text-2xl font-bold">파일 검증까지 끝났어요. 이제 사용할 수 있어요</h3>
            <p className="text-[15px] leading-relaxed">{checks.length}가지 확인을 모두 통과했어요.</p>
            <p className="text-sm text-muted-foreground">“형식이 맞다”는 뜻이에요. 우리 데이터에서 얼마나 잘 맞는지는 추론으로 직접 확인해 보세요.</p>
          </div>
        </div>
        <NextAction
          title="등록한 모델과 데이터셋의 Asset Pair를 확인해 보세요"
          primary={{ href: "/pairs", label: "AI Asset Pair 보기" }}
        />
        <ValidationByGroup instance={instance} state={state} />
      </>
    )
  }

  const failedGroup = checks[state.step]?.group ?? instance.failure.group
  const mismatches = instance.failure.mismatches ?? []
  const allCorrected = mismatches.length > 0 && mismatches.every((item) => state.corrections?.[`${item.group}.${item.field}`] === item.fileValue)
  return (
    <>
      {registeredBanner}
      <div className={cn("flex flex-col gap-5 rounded-2xl bg-card p-6 ring-1 md:p-8", allCorrected ? "ring-border" : "ring-destructive/40")}>
        <div className="flex items-start gap-4">
          <AlertTriangle aria-hidden className={cn("mt-1 size-7 shrink-0", allCorrected ? "text-muted-foreground" : "text-destructive")} />
          <div className="flex flex-col gap-2">
            <p className="text-sm font-medium text-muted-foreground">등록은 됐지만 파일 검증에서 확인이 필요해요</p>
            <h3 className="text-2xl font-bold">{instance.failure.title}</h3>
            <p className="text-[15px] leading-relaxed">{instance.failure.detail}</p>
          </div>
        </div>
        {groupsOf(instance).map((group) => {
          const rows = mismatches.filter((item) => item.group === group)
          if (rows.length === 0) return null
          const Icon = group === "model" ? Boxes : Database
          return (
            <section key={group} aria-label={`${GROUP_LABEL[group]} 메타데이터 불일치`} className="flex flex-col gap-3 rounded-xl border border-border bg-muted/20 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="flex items-center gap-2 text-base font-semibold"><Icon aria-hidden className="size-4 text-primary" /> {GROUP_LABEL[group]} 메타데이터</h4>
                <span className="text-sm text-muted-foreground">{state.files[group]?.name ?? "첨부파일"}</span>
              </div>
              <div className="overflow-x-auto rounded-lg border border-border bg-card">
                <table className="w-full min-w-[560px] border-collapse text-left text-[15px]">
                  <caption className="sr-only">{GROUP_LABEL[group]} AAS와 첨부 파일의 값이 다른 항목</caption>
                  <thead className="bg-muted/60 text-sm text-muted-foreground">
                    <tr>
                      <th scope="col" className="w-[20%] px-4 py-3 font-semibold">항목</th>
                      <th scope="col" className="w-[27%] px-4 py-3 font-semibold">AAS</th>
                      <th scope="col" className="w-[33%] px-4 py-3 font-semibold">첨부파일 값</th>
                      <th scope="col" className="w-[20%] px-4 py-3 font-semibold">수정</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((item) => {
                      const corrected = state.corrections?.[`${group}.${item.field}`] === item.fileValue
                      return (
                        <tr key={item.field} className="border-t border-border">
                          <th scope="row" className="px-4 py-3 font-semibold">{item.field}</th>
                          <td className="px-3 py-2.5"><div className="rounded-lg border border-border bg-card px-3 py-2.5 font-medium">{item.aasValue}</div></td>
                          <td className="px-3 py-2.5"><div className={cn("rounded-lg border px-3 py-2.5 font-medium transition-colors", corrected ? "border-success/30 bg-success/10" : "border-border bg-card")}><HighlightedFileValue aasValue={item.aasValue} fileValue={item.fileValue} corrected={corrected} /></div></td>
                          <td className="px-4 py-3">
                            {corrected ? (
                              <span className="inline-flex items-center gap-1.5 rounded-lg bg-muted px-3 py-2 text-sm font-medium text-muted-foreground"><Check aria-hidden className="size-4" /> 수정 완료</span>
                            ) : (
                              <button type="button" onClick={() => onCorrect(group, item.field)} className="inline-flex items-center gap-1.5 rounded-lg border border-primary/40 bg-card px-3 py-2 text-sm font-semibold text-primary hover:bg-primary/10">
                                <Check aria-hidden className="size-4" /> 수정하기
                                <span className="sr-only">: {GROUP_LABEL[group]} {item.field}을(를) {item.fileValue}(으)로</span>
                              </button>
                            )}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
              <button type="button" onClick={() => onRetry(group)} className="inline-flex items-center gap-1.5 self-start rounded-lg px-3 py-2 text-sm font-medium text-primary hover:bg-primary/10"><RotateCcw aria-hidden className="size-4" /> {GROUP_LABEL[group]} 파일 바꾸기</button>
            </section>
          )
        })}
        {allCorrected ? <button type="button" onClick={onRecheck} className="self-start rounded-lg bg-primary px-5 py-3 text-[15px] font-semibold text-primary-foreground hover:bg-primary/90">수정한 값으로 다시 확인하기 →</button> : null}
        {mismatches.length === 0 ? <button type="button" onClick={() => onRetry(failedGroup)} className="inline-flex items-center gap-2 self-start rounded-lg bg-primary px-5 py-3 text-[15px] font-semibold text-primary-foreground hover:bg-primary/90"><RotateCcw aria-hidden className="size-4" /> {GROUP_LABEL[failedGroup]} 파일 바꾸기</button> : null}
        <p className="text-sm text-muted-foreground">각 항목의 수정하기를 누르면 첨부파일 값을 적용합니다. 현재는 예시 결과이며 실제 AAS 수정과 재검사는 백엔드 연결 후 동작합니다.</p>
        <ValidationByGroup instance={instance} state={state} />
      </div>
    </>
  )
}

function HighlightedFileValue({ aasValue, fileValue, corrected }: { aasValue: string; fileValue: string; corrected: boolean }) {
  const original = aasValue.split(/(,\s*)/)
  return <>{fileValue.split(/(,\s*)/).map((part, index) => <span key={index} className={!corrected && part !== original[index] ? "font-semibold text-primary" : undefined}>{part}</span>)}</>
}

function ValidationByGroup({ instance, state }: { instance: HubInstance; state: AssetState }) {
  const checks = checksOf(instance, state)
  const groups = groupsOf(instance)
  return (
    <div className={cn("grid gap-4", groups.length > 1 && "md:grid-cols-2")}>
      {groups.map((g) => {
        const idx = checks.map((c, i) => ({ ...c, i })).filter((c) => c.group === g)
        const base = idx[0]?.i ?? 0
        const end = base + idx.length
        const groupMismatches = instance.failure.mismatches?.filter((item) => item.group === g) ?? []
        const needsReview = state.phase === "failed" && groupMismatches.length > 0
        const corrected = needsReview && groupMismatches.every((item) => state.corrections?.[`${g}.${item.field}`] === item.fileValue)
        const failed = state.phase === "failed" && (needsReview || (groupMismatches.length === 0 && !instance.failure.mismatches?.length && state.step >= base && state.step < end))
        const passed = !failed && (state.phase === "passed" || state.step >= end)
        const tone: Tone = failed ? corrected ? "warning" : "danger" : passed ? "success" : state.phase === "validating" && state.step >= base ? "progress" : "neutral"
        const label = failed ? corrected ? "재확인 필요" : "검증 실패" : passed ? "검증 통과" : tone === "progress" ? "검증 중" : state.phase === "failed" ? "검증 안 함" : "대기"
        const fileName = g === "model" ? (assetOption(state.model.assetType).source === "file" ? state.files.model?.name : state.model.artifactReference) : state.files.dataset?.name
        return (
          <div key={g} className="flex flex-col gap-3 rounded-xl bg-muted/40 p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="min-w-0 truncate text-[15px] font-semibold">
                {GROUP_LABEL[g]} · {fileName ?? "—"}
              </span>
              <StatusTag tone={tone}>{label}</StatusTag>
            </div>
            <ol className="flex flex-col gap-1.5">
              {idx.map((c) => {
                const failedHere = state.phase === "failed" && !corrected && (groupMismatches.length > 0 ? c.name === "AAS 값 비교" : c.i === state.step && !instance.failure.mismatches?.length)
                const awaitingAasComparison = state.phase === "failed" && groupMismatches.length > 0 && c.name === "AAS 값 비교"
                const done = !awaitingAasComparison && (state.phase === "passed" || c.i < state.step)
                const active = state.phase === "validating" && c.i === state.step
                return (
                  <li key={c.name} className={cn("flex items-center gap-2.5 rounded-lg px-3 py-2 text-[15px]", failedHere ? "bg-destructive/10 font-semibold text-destructive" : "bg-card")}>
                    {failedHere ? (
                      <X aria-hidden className="size-4" />
                    ) : done ? (
                      <Check aria-hidden className="size-4 text-success" />
                    ) : active ? (
                      <Loader2 aria-hidden className="size-4 animate-spin text-primary" />
                    ) : (
                      <span aria-hidden className="size-4 rounded-full border border-border" />
                    )}
                    {c.name}
                    <span className="sr-only">{failedHere ? " 실패" : done ? " 통과" : active ? " 확인 중" : " 대기"}</span>
                  </li>
                )
              })}
            </ol>
          </div>
        )
      })}
    </div>
  )
}
