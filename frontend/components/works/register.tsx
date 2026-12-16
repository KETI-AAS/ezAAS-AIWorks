"use client"

import { AlertTriangle, ArrowLeft, Boxes, Check, CheckCircle2, Database, Layers, Loader2, Lock, Pencil, RotateCcw, X } from "lucide-react"
import { useEffect, useRef, useState } from "react"

import { NextAction, StatusTag, type Tone } from "@/components/works/primitives"
import { AssetInputStep } from "@/components/works/register-form"
import { HubList as HubListPanel, HubRow } from "@/components/works/hub-pick/hub-list"
import { HubTree } from "@/components/works/hub-pick/hub-tree"
import { useHubPick, type HubQuestions } from "@/components/works/hub-pick/use-hub-pick"
import { cn } from "@/lib/utils"
import type { AssetState, Group, HubAnswer, HubData, HubInstance, HubList } from "@/lib/data-source/contract"
import { checksOf, formatSize, GROUP_LABEL, groupsOf } from "@/lib/data-source/view"
import { aasFactsOf, newDraft, type Draft } from "@/lib/register/draft"
import type { PickedHub } from "@/lib/works/hub-pick"
import { useHandoffs, type Handoff, type Patch } from "@/lib/works/register-handoff"

type RegisterProps = HubData & HubQuestions & { initial: HubAnswer<HubList> }

export function Register({ instances, initialStates, initial, search, tree }: RegisterProps) {
  const [picked, setPicked] = useState<PickedHub | null>(null)
  // 초안은 고른 항목 번호마다 하나다. 다른 항목을 보고 돌아와도 남는다.
  const [drafts, setDrafts] = useState<Record<number, Draft>>({})
  const [data] = useState<HubData>(() => ({ instances, initialStates }))
  const handoffs = useHandoffs(data)
  const hub = useHubPick(initial, { search, tree })
  const key = picked?.item.instance_key
  const draft = key === undefined ? undefined : drafts[key]
  const run = key === undefined ? undefined : handoffs.runs[key]

  const pick = (next: PickedHub) => {
    const picking = next.item.instance_key
    setDrafts((prev) => (prev[picking] ? prev : { ...prev, [picking]: newDraft(aasFactsOf(next.environment)) }))
    setPicked(next)
  }

  const phase = picked ? (run?.state.phase ?? "edit") : undefined
  const current = !phase ? 0 : phase === "edit" ? 1 : phase === "review" ? 2 : 3

  return (
    <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-6 px-4 py-8 md:px-8">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-col gap-1.5">
          <h1 className="text-2xl font-bold tracking-tight text-balance md:text-3xl">자산 등록</h1>
          <p className="text-[15px] leading-relaxed text-muted-foreground text-pretty">ezAAS Model Hub에서 작성한 Instance를 가져와 AI 자산으로 등록해요.</p>
        </div>
        <ol aria-label="등록 순서" className="flex flex-wrap items-center gap-x-1 gap-y-2 text-sm">
          {["Instance 선택", "자산 정보 입력", "검토 및 등록", "자산 검증"].map((t, i) => {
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
        <nav aria-label="내 Instance 목록" className="flex flex-col gap-4 lg:sticky lg:top-24 lg:self-start">
          <h2 className="text-base font-semibold text-muted-foreground">내 Instance 목록</h2>
          {picked ? (
            <>
              <ul className="flex flex-col gap-2">
                <HubRow item={picked.item} open fetched />
              </ul>
              {phase === "edit" ? (
                <button type="button" onClick={() => setPicked(null)} className="inline-flex items-center gap-1.5 self-start rounded-lg px-3 py-2 text-sm font-medium text-primary hover:bg-primary/10">
                  <ArrowLeft aria-hidden className="size-4" /> 다른 항목 고르기
                </button>
              ) : null}
            </>
          ) : (
            <HubListPanel
              query={hub.query}
              view={hub.list}
              openKey={hub.opened?.item.instance_key ?? null}
              fetchedKey={hub.opened?.view.kind === "ok" ? hub.opened.item.instance_key : null}
              onQuery={hub.type}
              onFetch={hub.open}
              onRetry={hub.retryList}
            />
          )}
        </nav>

        {picked && draft && key !== undefined ? (
          <Workspace
            key={key}
            picked={picked}
            draft={draft}
            run={run}
            onDraft={(next) => setDrafts((prev) => ({ ...prev, [key]: next(prev[key]) }))}
            onStart={(ready, category) => handoffs.start(picked, ready, category)}
            onPatch={(next) => handoffs.patch(key, next)}
          />
        ) : hub.opened ? (
          <HubTree item={hub.opened.item} view={hub.opened.view} onRetry={() => hub.open(hub.opened!.item)} onContinue={pick} />
        ) : (
          <section className="flex min-h-72 flex-col items-center justify-center rounded-2xl bg-card p-8 text-center ring-1 ring-border">
            <Layers aria-hidden className="mb-4 size-9 text-primary" />
            <h2 className="text-xl font-bold">{initial.state === "ok" && initial.data.items.length > 0 ? "가져올 Instance를 선택해 주세요" : "등록할 Instance가 없어요"}</h2>
          </section>
        )}
      </div>
    </div>
  )
}

type WorkspaceProps = {
  picked: PickedHub
  draft: Draft
  /** 3 · 4단계의 상태. 「다음」 을 누르기 전에는 없다. */
  run: Handoff | undefined
  onDraft: (next: (draft: Draft) => Draft) => void
  onStart: (draft: Draft & { visibility: "공개" | "비공개" }, category: string) => void
  onPatch: (next: Patch) => void
}

function Workspace({ picked, draft, run, onDraft, onStart, onPatch }: WorkspaceProps) {
  const headingRef = useRef<HTMLHeadingElement>(null)
  const phase = run?.state.phase ?? "edit"

  useEffect(() => {
    if (phase !== "edit") headingRef.current?.focus()
  }, [phase])

  return (
    <section aria-labelledby="ws-title" className="flex min-w-0 flex-col gap-6">
      <InstanceSummary picked={picked} headingRef={headingRef} />

      {!run || run.state.phase === "edit" ? (
        <AssetInputStep
          picked={picked}
          draft={draft}
          onChange={onDraft}
          onNext={(ready, category) => {
            onStart(ready, category)
            window.scrollTo({ top: 0, behavior: "smooth" })
          }}
        />
      ) : run.state.phase === "review" ? (
        <ReviewPanel instance={run.instance} state={run.state} onEdit={() => onPatch({ phase: "edit" })} onRegister={() => onPatch({ phase: "registering" })} />
      ) : (
        <AfterRegister
          instance={run.instance}
          state={run.state}
          onCorrect={(group, field) => onPatch((current) => {
            const mismatch = run.instance.failure.mismatches?.find((item) => item.group === group && item.field === field)
            if (!mismatch) return {}
            return { corrections: { ...current.corrections, [`${group}.${field}`]: mismatch.fileValue } }
          })}
          onRecheck={() => onPatch({ phase: "validating", step: 0, outcome: "pass" })}
          onRetry={(group) => {
            onDraft((d) => (group === "model" ? { ...d, modelFile: null } : { ...d, datasetFile: null }))
            onPatch({ phase: "edit", step: 0, outcome: "pass", corrections: {} })
          }}
        />
      )}
    </section>
  )
}

function InstanceSummary({ picked, headingRef }: { picked: PickedHub; headingRef: React.RefObject<HTMLHeadingElement | null> }) {
  const items = [
    { label: "작성자", value: picked.item.uploader_login || "—" },
    { label: "Hub에서 고친 날", value: picked.item.updated_at?.slice(0, 10) || "—" },
  ]
  return (
    <div className="flex flex-col overflow-hidden rounded-2xl bg-card ring-1 ring-border">
      <div className="flex flex-col gap-2 px-5 py-5 md:px-7">
        <p className="text-sm font-semibold text-muted-foreground">선택한 Instance</p>
        <h2 id="ws-title" ref={headingRef} tabIndex={-1} className="text-2xl font-bold tracking-tight text-balance outline-none md:text-[28px]">
          {picked.item.name}
        </h2>
      </div>
      <div className="flex flex-col gap-3 border-t border-border bg-muted/40 px-5 py-4 md:px-7">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold text-muted-foreground">
          <Lock aria-hidden className="size-3.5" /> ModelHub 연동 정보
        </p>
        <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
          {items.map((it) => (
            <div key={it.label} className="flex min-w-0 flex-col gap-0.5">
              <dt className="text-[13px] text-muted-foreground">{it.label}</dt>
              <dd className="break-all text-[15px] font-semibold">{it.value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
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

function groupSummary(s: AssetState, g: Group) {
  if (g === "dataset") {
    const d = s.dataset
    return {
      fields: [
        { label: "제목", value: d.title, span: true },
        { label: "데이터 카테고리", value: s.dataCategory || "미선택" },
        { label: "적용 Task", value: d.task, span: true },
        { label: "개요", value: d.summary, span: true },
        { label: "키워드", value: d.keywords.join(", ") },
        { label: "공개 범위", value: d.visibility },
      ],
      file: s.files.dataset ? `${s.files.dataset.name} · ${formatSize(s.files.dataset.size)}` : undefined,
    }
  }
  const m = s.model
  return {
    fields: [
      { label: "제목", value: m.title, span: true },
      { label: "적용 Task", value: m.task, span: true },
      { label: "개요", value: m.summary, span: true },
      { label: "키워드", value: m.keywords.join(", ") },
      { label: "공개 범위", value: m.visibility },

    ],
    file: s.files.model ? `${s.files.model.name} · ${formatSize(s.files.model.size)}` : undefined,
  }
}

function ReviewPanel({ instance, state, onEdit, onRegister }: { instance: HubInstance; state: AssetState; onEdit: () => void; onRegister: () => void }) {
  const groups = groupsOf(instance)
  return (
    <div className="flex flex-col gap-6 rounded-2xl bg-card p-6 ring-1 ring-border md:p-8">
      <div className="flex flex-col gap-1">
        <h3 className="text-xl font-semibold">이대로 등록할까요?</h3>
        <p className="text-[15px] text-muted-foreground">업로드한 파일은 검증 후 등록돼요.</p>
      </div>
      <div className={cn("grid gap-6", groups.length > 1 && "xl:grid-cols-2")}>
        {groups.map((g) => {
          const sum = groupSummary(state, g)
          const Icon = g === "model" ? Boxes : Database
          return (
            <div key={g} className="flex min-w-0 flex-col gap-4 rounded-xl bg-muted/40 p-5">
              <h4 className="flex items-center gap-2 text-lg font-semibold">
                <Icon aria-hidden className="size-4 text-primary" /> {GROUP_LABEL[g]} 정보
              </h4>
              <SummaryList items={sum.fields} />
              {sum.file ? (
                <p className="mt-auto flex items-center gap-2 rounded-lg bg-card px-3 py-2.5 text-[15px]">
                  <Check aria-hidden className="size-4 text-success" /> <span className="shrink-0 font-semibold">올릴 파일</span>
                  <span className="min-w-0 truncate">{sum.file}</span>
                </p>
              ) : null}
            </div>
          )
        })}
      </div>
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
    </div>
  )
}

function AfterRegister({ instance, state, onRetry, onCorrect, onRecheck }: { instance: HubInstance; state: AssetState; onRetry: (g: Group) => void; onCorrect: (group: Group, field: string) => void; onRecheck: () => void }) {
  const checks = checksOf(instance)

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
  const checks = checksOf(instance)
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
        const fileName = g === "model" ? state.files.model?.name : state.files.dataset?.name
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
