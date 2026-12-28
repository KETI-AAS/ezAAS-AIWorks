"use client"

import { AlertTriangle, ArrowRight, Check, CheckCircle2, CircleDashed, Loader2, RotateCcw } from "lucide-react"
import Link from "next/link"
import { useEffect, useRef, useState } from "react"

import { GROUP_ICON, GROUP_LABEL, type Group } from "@/components/registry-engine/register/register-form"
import { usePrepExtras } from "@/components/registry-engine/register/prep-extras"
import { StatePill } from "@/components/registry-engine/register/register-parts"
import { CheckLines } from "@/components/registry-engine/register/validation-groups"
import { usePrepJob } from "@/hooks/use-prep-job"
import { retryPrepare, syncTrainContract, type Registered } from "@/lib/register/client"
import { readinessView } from "@/lib/register/readiness-view"
import { validationGroups, type ContractPhase, type Tone } from "@/lib/register/validation-view"
import { pairEntryId } from "@/lib/registry/catalog-ids"
import { datasetNameText } from "@/lib/registry/dataset-name"
import { cn } from "@/lib/utils"

type Headline = { tone: Tone; title: string; text: string }

const HEAD_ICON = { ok: CheckCircle2, err: AlertTriangle, warn: AlertTriangle, run: Loader2, wait: CircleDashed }
const HEAD_TONE: Record<Tone, string> = { ok: "text-success", err: "text-destructive", warn: "text-warning-strong", run: "text-primary", wait: "text-muted-foreground" }

/** 큰 카드의 머리 글. 색 · 낱말은 모델 검사 줄들의 합(validationGroups)에서만 정한다 — 통과는 모든 줄이 통과일 때만이다. */
function headlineOf(tone: Tone, o: { engineUnread: boolean; notStarted: boolean; finished: boolean }): Headline {
  if (o.notStarted) return { tone: "err", title: "자산 검증을 시작하지 못했어요", text: "등록한 자산은 그대로 남아 있어요. 다시 시작해 주세요." }
  if (o.engineUnread) return { tone: "wait", title: "자산 검증 상태를 읽지 못했어요", text: "등록은 끝났어요. 잠시 뒤 이 화면을 새로고침해 주세요." }
  if (tone === "err") return { tone, title: "자산 검증을 통과하지 못했어요", text: "아래에서 문제가 된 항목을 확인해 주세요." }
  if (tone === "warn") return { tone, title: "확인이 필요한 항목이 있어요", text: "아래에서 표시된 항목을 확인해 주세요." }
  if (tone === "ok") return { tone, title: "자산 검증이 완료됐어요", text: "이제 AI 학습 조합 메뉴에서 이 자산을 보고 추론해 볼 수 있어요." }
  if (o.finished && tone === "wait") return { tone, title: "일부 검증 결과가 아직 없어요", text: "아래에서 결과가 없는 항목을 확인해 주세요." }
  return { tone: "run", title: "자산을 검증하고 있어요", text: "끝나면 결과가 바로 나와요. 이 화면을 닫아도 검증은 계속돼요." }
}

/** 검증이 도는 동안의 진행 막대: 기다리는 중 → 추론 준비 검사 중 → 완료. */
function JobFlow({ running }: { running: boolean }) {
  const at = running ? 1 : 0
  return (
    <ol className="flex flex-wrap items-center gap-x-1 gap-y-2 text-sm" aria-label="자산 검증 진행" data-testid="prep-flow">
      {["기다리는 중", "추론 준비 검사 중", "완료"].map((label, i) => (
        <li key={label} aria-current={i === at ? "step" : undefined} className="flex items-center gap-1">
          {i > 0 ? (
            <span aria-hidden className="px-1 text-muted-foreground">
              →
            </span>
          ) : null}
          <span
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 font-medium",
              i === at ? "bg-primary/10 text-primary" : i < at ? "bg-success/10 text-success" : "bg-muted text-muted-foreground",
            )}
          >
            {i === at ? <Loader2 aria-hidden className="size-3.5 animate-spin" /> : i < at ? <Check aria-hidden className="size-3.5" /> : null}
            {label}
          </span>
        </li>
      ))}
    </ol>
  )
}

const ORDER: Group[] = ["dataset", "model"]

export function RegistrationResult({ result, modelTitle, engineUnread = false, onPassed }: { result: Registered; modelTitle: string; engineUnread?: boolean; onPassed?: (passed: boolean) => void }) {
  const versionId = result.ai_model_version_id
  const [jobId, setJobId] = useState<number | null>(result.prepare?.job_id ?? null)
  const [prepareErr, setPrepareErr] = useState(result.prepare_error)
  const [retrying, setRetrying] = useState(false)
  const [retryMsg, setRetryMsg] = useState<string | null>(null)
  const { job, version, error, finished } = usePrepJob(jobId, versionId)
  const view = finished ? readinessView(version) : null
  const [contractPhase, setContractPhase] = useState<ContractPhase>(null)
  const syncedJob = useRef<number | null>(null)

  // 잡이 끝난 것을 보면 그 잡 번호로 한 번만 학습 계약을 맞춘다.
  useEffect(() => {
    if (!finished || jobId === null || syncedJob.current === jobId) return
    syncedJob.current = jobId
    setContractPhase({ phase: "pending" })
    void syncTrainContract(versionId).then((r) => setContractPhase({ phase: "done", result: r }))
  }, [finished, jobId, versionId])

  async function retry() {
    setRetrying(true)
    setRetryMsg(null)
    const r = await retryPrepare(versionId)
    setRetrying(false)
    if (r.ok) {
      setPrepareErr(null)
      setJobId(r.data.job_id)
    } else {
      setRetryMsg(r.error.message)
    }
  }

  const below = usePrepExtras({ result, modelTitle, jobId, job, version, finished, onReprepare: retry, reprepare: { busy: retrying, error: retryMsg } })
  const groups = validationGroups({
    result,
    job: job ?? null,
    jobId,
    prepareError: prepareErr,
    finished,
    scanVerdict: version?.prepare?.scan_verdict,
    view,
    contract: contractPhase,
    review: version?.review ?? null,
  })
  const modelTone = groups.find((g) => g.key === "model")?.tone ?? "wait"
  // 잡은 끝났는데 모델 판을 아직 읽는 중이면 결과가 없는 것이 아니라 도는 중이다.
  const settling = finished && version === null && !error
  const head = headlineOf(settling ? "run" : modelTone, { engineUnread, notStarted: !!prepareErr, finished })
  const passed = head.tone === "ok"
  useEffect(() => onPassed?.(passed), [passed, onPassed])

  const HeadIcon = HEAD_ICON[head.tone]
  return (
    <div className="flex flex-col gap-6 rounded-2xl bg-card p-6 ring-1 ring-border md:p-8" data-testid="registration-result">
      <div className="flex flex-col gap-4">
        <div className="flex items-start gap-3" role={head.tone === "err" ? "alert" : "status"} data-testid="prep-job-text" data-tone={head.tone}>
          <HeadIcon aria-hidden className={cn("mt-0.5 size-6 shrink-0", HEAD_TONE[head.tone], head.tone === "run" && "animate-spin")} />
          <div className="flex min-w-0 flex-col gap-1">
            <h3 className="text-xl font-semibold">{head.title}</h3>
            <p className="text-[15px] text-muted-foreground text-pretty">{head.text}</p>
          </div>
        </div>
        {jobId !== null && !prepareErr && !finished ? <JobFlow running={job?.status === "running"} /> : null}
        {error ? <p className="text-sm font-medium text-destructive">{error}</p> : null}
        {prepareErr ? (
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={retrying}
              onClick={retry}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-4 py-2 text-[15px] font-semibold hover:bg-muted disabled:pointer-events-none disabled:opacity-50"
            >
              <RotateCcw aria-hidden className="size-4" /> {retrying ? "시작하는 중…" : "검증 다시 시작"}
            </button>
            {retryMsg ? <p className="text-sm font-medium text-destructive">{retryMsg}</p> : null}
          </div>
        ) : null}
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        {ORDER.map((key) => {
          const g = groups.find((x) => x.key === key)
          if (!g) return null
          const Icon = GROUP_ICON[key]
          return (
            <div key={key} data-testid={`validation-card-${key}`} data-tone={g.tone} className="flex min-w-0 flex-col gap-4 rounded-xl bg-muted/40 p-5">
              <div className="flex items-center justify-between gap-2">
                <h4 className="flex items-center gap-2 text-lg font-semibold">
                  <Icon aria-hidden className="size-4 text-primary" /> {GROUP_LABEL[key]} 정보
                </h4>
                <StatePill tone={g.tone} spin={g.tone === "run"}>
                  {g.word}
                </StatePill>
              </div>
              <dl className="flex min-w-0 flex-col gap-0.5">
                <dt className="text-sm text-muted-foreground">제목</dt>
                <dd className="break-words text-[15px] font-medium leading-relaxed">{key === "model" ? modelTitle : datasetNameText(result.dataset.name)}</dd>
              </dl>
              <CheckLines groupKey={key} lines={g.lines} below={key === "model" ? below : undefined} />
              {key === "model" && view && (view.reasons.length > 0 || view.conflicts.length > 0) ? (
                <ul className="flex list-disc flex-col gap-1 pl-5 text-sm">
                  {view.reasons.map((r) => (
                    <li key={r.what}>
                      빠진 것 <code>{r.what}</code> — {r.fillText}
                    </li>
                  ))}
                  {view.conflicts.map((c) => (
                    <li key={c.field}>
                      <code>{c.field}</code>: {c.text}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          )
        })}
      </div>

      <div className="flex justify-end border-t border-border pt-5">
        <Link
          href={`/pairs/${pairEntryId(result.aas_composition_id)}`}
          data-testid="result-pair-link"
          className="inline-flex h-12 items-center gap-2 rounded-lg bg-primary px-6 text-base font-semibold text-primary-foreground hover:bg-primary/90"
        >
          AI 학습 조합에서 보기 <ArrowRight aria-hidden className="size-4" />
        </Link>
      </div>
    </div>
  )
}
