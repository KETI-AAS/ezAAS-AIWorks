"use client"

import { ArrowLeft, Check, Lock } from "lucide-react"
import { useEffect, useRef, useState } from "react"

import { AssetInputStep } from "@/components/works/register-form"
import { HubList as HubListPanel, HubRow } from "@/components/works/register-hub/hub-list"
import { HubTree } from "@/components/works/register-hub/hub-tree"
import { useHubPick, type HubQuestions } from "@/components/works/register-hub/use-hub-pick"
import { LiveResult } from "@/components/works/register-review/live-result"
import { ReviewStep } from "@/components/works/register-review/review-step"
import { cn } from "@/lib/utils"
import type { HubAnswer, HubList, RegError, RegisterAsk, RegisterSource, RegistrationView, RegResult } from "@/lib/data-source/contract"
import type { SourceKind } from "@/lib/data-source/fields"
import { noticesBefore, type Notice } from "@/lib/register/before-register"
import { aasFactsOf, newDraft, type Draft, type DraftCheck, type FileReads, type MissingKey } from "@/lib/register/draft"
import { leaveWarning } from "@/lib/register/leave-warning"
import { registerValues, type RegisterValues } from "@/lib/register/request"
import { registerPort } from "@/lib/register/send"
import { resultView } from "@/lib/register/result-view"
import { aasReview, reviewGroups } from "@/lib/register/review-rows"
import type { PickedHub } from "@/lib/works/register-hub-pick"

type Send = (ask: RegisterAsk) => Promise<RegResult<RegistrationView>>
/** register 는 견본 출처의 서버 함수다. mode 가 real 이면 쓰지 않고 브라우저가 중계로 보낸다(lib/register/send.ts). */
type RegisterProps = HubQuestions & { initial: HubAnswer<HubList>; register: Send; mode: SourceKind }

/** 2단계를 지나며 정해진 것. 검토 화면이 보이고 「등록하기」 가 보내는 것이 이 하나다. */
type Ready = { values: RegisterValues; datasetFile: { name: string; size: number } | null; notices: Notice[]; source: RegisterSource }

type Stage =
  | { phase: "edit"; focus?: MissingKey }
  | { phase: "review"; ready: Ready; sending: boolean; error: RegError | null }
  | { phase: "done"; view: RegistrationView }

const EDIT: Stage = { phase: "edit" }
const NO_ANSWER: RegError = { status: 0, code: "registration.service_unreachable", message: "" }

export function Register({ initial, search, tree, register, mode }: RegisterProps) {
  const [picked, setPicked] = useState<PickedHub | null>(null)
  // 초안과 진행 자리는 고른 항목 번호마다 하나다. 다른 항목을 보고 돌아와도 남는다.
  const [drafts, setDrafts] = useState<Record<number, Draft>>({})
  const [stages, setStages] = useState<Record<number, Stage>>({})
  const inFlight = useRef(new Set<number>())
  const hub = useHubPick(initial, { search, tree })
  const key = picked?.item.instance_key
  const draft = key === undefined ? undefined : drafts[key]
  const stage = key === undefined ? undefined : (stages[key] ?? EDIT)

  const sending = Object.values(stages).some((s) => s.phase === "review" && s.sending)
  useEffect(() => leaveWarning(window, sending), [sending])

  const pick = (next: PickedHub) => {
    const picking = next.item.instance_key
    setDrafts((prev) => (prev[picking] ? prev : { ...prev, [picking]: newDraft(aasFactsOf(next.environment)) }))
    setPicked(next)
  }

  const move = (at: number, next: Stage) => setStages((prev) => ({ ...prev, [at]: next }))

  const send = async (at: number, ready: Ready) => {
    if (inFlight.current.has(at)) return
    inFlight.current.add(at)
    move(at, { phase: "review", ready, sending: true, error: null })
    let answer: RegResult<RegistrationView>
    try {
      answer = await registerPort(mode, register)({ values: ready.values, datasetFile: ready.datasetFile, source: ready.source })
    } catch {
      answer = { ok: false, error: NO_ANSWER }
    } finally {
      inFlight.current.delete(at)
    }
    move(at, answer.ok ? { phase: "done", view: answer.data } : { phase: "review", ready, sending: false, error: answer.error })
  }

  const phase = stage?.phase
  const current = !phase ? 0 : phase === "edit" ? 1 : phase === "review" ? 2 : 3
  const finished = stage?.phase === "done" && resultView(stage.view).state === "ready"
  // 처음 화면: 고른 것도 열어 둔 AAS 도 없을 때만 목록을 넓게 보인다.
  const wide = !picked && !hub.opened

  return (
    <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-6 px-4 py-8 md:px-8">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-col gap-1.5">
          <h1 className="text-2xl font-bold tracking-tight text-balance md:text-3xl">자산 등록</h1>
          <p className="text-[15px] leading-relaxed text-muted-foreground text-pretty">ezAAS Model Hub에서 작성한 Instance를 가져와 AI 자산으로 등록해요.</p>
        </div>
        <ol aria-label="등록 순서" className="flex flex-wrap items-center gap-x-1 gap-y-2 text-sm">
          {["Instance 선택", "자산 정보 입력", "검토 및 등록", "자산 검증"].map((t, i) => {
            const done = i < current || finished
            const active = i === current && !finished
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

      {wide ? (
        // 아직 아무 AAS 도 열지 않음: 빈 오른쪽 칸 없이 목록을 넓게. 「가져오기」 를 누르면 아래 두 칸 화면으로 바뀐다.
        <nav aria-label="내 Instance 목록" className="mx-auto flex w-full max-w-5xl flex-col gap-4">
          <h2 className="text-base font-semibold text-muted-foreground">내 Instance 목록</h2>
          <HubListPanel
            wide
            query={hub.query}
            view={hub.list}
            openKey={null}
            fetchedKey={null}
            onQuery={hub.type}
            onFetch={hub.open}
            onRetry={hub.retryList}
          />
        </nav>
      ) : (
      <div className="grid gap-6 lg:grid-cols-[300px_minmax(0,1fr)]">
        <nav aria-label="내 Instance 목록" className="flex flex-col gap-4 duration-300 animate-in fade-in lg:sticky lg:top-24 lg:self-start">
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

        {picked && draft && stage && key !== undefined ? (
          <Workspace
            key={key}
            picked={picked}
            draft={draft}
            stage={stage}
            onDraft={(next) => setDrafts((prev) => ({ ...prev, [key]: next(prev[key]) }))}
            onStage={(next) => move(key, next)}
            onSend={(ready) => send(key, ready)}
            onLeave={() => setPicked(null)}
            mode={mode}
          />
        ) : hub.opened ? (
          <div className="min-w-0 duration-300 animate-in fade-in slide-in-from-right-8">
            <HubTree item={hub.opened.item} view={hub.opened.view} onRetry={() => hub.open(hub.opened!.item)} onContinue={pick} />
          </div>
        ) : null}
      </div>
      )}
    </div>
  )
}

type WorkspaceProps = {
  picked: PickedHub
  draft: Draft
  stage: Stage
  onDraft: (next: (draft: Draft) => Draft) => void
  onStage: (next: Stage) => void
  onSend: (ready: Ready) => void
  /** 1단계(Instance 고르기)로 */
  onLeave: () => void
  /** 결과 화면이 엔진을 지켜볼지(real)를 가른다. */
  mode: SourceKind
}

function Workspace({ picked, draft, stage, onDraft, onStage, onSend, onLeave, mode }: WorkspaceProps) {
  const headingRef = useRef<HTMLHeadingElement>(null)
  const phase = stage.phase

  useEffect(() => {
    if (phase !== "edit") headingRef.current?.focus()
  }, [phase])

  const toReview = (ready: Draft, check: DraftCheck, reads: FileReads) => {
    const facts = aasFactsOf(picked.environment)
    const planned = registerValues(picked, ready, facts, check)
    if (!planned.ok) return
    const file = ready.datasetFile
    onStage({ phase: "review", sending: false, error: null, ready: { values: planned.values, datasetFile: file ? { name: file.name, size: file.size } : null, notices: noticesBefore(ready, facts, check, reads), source: { picked, draft: ready, facts, reads } } })
    window.scrollTo({ top: 0, behavior: "smooth" })
  }
  const fix = (field: MissingKey) => onStage({ phase: "edit", focus: field })

  return (
    <section aria-labelledby="ws-title" className="flex min-w-0 flex-col gap-6">
      <InstanceSummary picked={picked} headingRef={headingRef} />

      {stage.phase === "edit" ? (
        <AssetInputStep picked={picked} draft={draft} focus={stage.focus} onChange={onDraft} onNext={toReview} />
      ) : stage.phase === "review" ? (
        <ReviewStep
          groups={reviewGroups(stage.ready.values, stage.ready.datasetFile?.name ?? null)}
          aas={aasReview(stage.ready.source.picked.item, stage.ready.source.facts)}
          notices={stage.ready.notices}
          error={stage.error}
          sending={stage.sending}
          onEdit={() => onStage(EDIT)}
          onRegister={() => onSend(stage.ready)}
          onFix={fix}
          onPickOther={onLeave}
        />
      ) : (
        <LiveResult view={stage.view} mode={mode} address={`/register/result/${stage.view.registered.ai_model_version_id}`} onReplace={() => fix("model.file")} onAgain={onLeave} onFix={fix} />
      )}
    </section>
  )
}

function InstanceSummary({ picked, headingRef }: { picked: PickedHub; headingRef: React.RefObject<HTMLHeadingElement | null> }) {
  const items = [
    { label: "작성자", value: picked.item.uploader_login || "—" },
    { label: "최종 수정일", value: picked.item.updated_at?.slice(0, 10) || "—" },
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
