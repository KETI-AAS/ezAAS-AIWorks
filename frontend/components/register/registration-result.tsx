"use client"

import { ArrowRight, Check, X } from "lucide-react"
import Link from "next/link"
import { useEffect, useRef, useState } from "react"

import { Notice, StatePill, StepCard, type Tone } from "@/components/register/register-parts"
import { CheckLines, ValidationGroups } from "@/components/register/validation-groups"
import { Button } from "@/components/ui/button"
import { usePrepJob } from "@/hooks/use-prep-job"
import { aasxSourceText, aasxUnmatchedReasonText, attachmentNamesText } from "@/lib/register/aasx-source"
import { retryPrepare, syncTrainContract, type Registered } from "@/lib/register/client"
import { inferLinkView } from "@/lib/register/infer-link-view"
import { prepJobView } from "@/lib/register/prep-job-view"
import { cardSaveView, initialCardSave, resaveDatasetCard, type CardSaveState, type DatasetCardOutcome } from "@/lib/register/register-flow"
import { checkFieldWord, prepFailureWord } from "@/lib/register/code-words"
import { readinessView } from "@/lib/register/readiness-view"
import { prepareStartFailText } from "@/lib/register/reprepare"
import { supersededText } from "@/lib/register/superseded"
import { trainContractText } from "@/lib/register/train-contract-text"
import { parseTrainingDataset, trainingDatasetLine } from "@/lib/register/training-dataset-line"
import type { ReviewPhase } from "@/lib/review/review-text"
import { validationGroups, type ContractPhase } from "@/lib/register/validation-view"
import { cn } from "@/lib/utils"
import { deployHref } from "@/lib/registry/model-links"
import { datasetNameText } from "@/lib/registry/dataset-name"

function Row({ label, value, testId }: { label: string; value: string; testId?: string }) {
  return (
    <div className="flex justify-between gap-6 border-b border-[color:var(--reg-divider)] px-4 py-2 text-[14.5px] last:border-0" data-testid={testId}>
      <dt className="flex-none text-muted-foreground">{label}</dt>
      <dd className="break-all text-right font-semibold">{value}</dd>
    </div>
  )
}

type FlowState = "todo" | "cur" | "done" | "fail" | "warn"

// 확인 필요 잡의 마지막 칸: 관리자가 정하기 전은 노랑 「확인 필요」, 정한 뒤는 그 결과(잡 상태는 failed 그대로다).
const REVIEW_LAST: Record<ReviewPhase, { label: string; state: FlowState }> = {
  pending: { label: "확인 필요", state: "warn" },
  approved: { label: "승인됨", state: "done" },
  approved_not_ready: { label: "승인됨", state: "warn" },
  rejected: { label: "거절됨", state: "fail" },
}

/** 기다리는 중 → 추론 준비 검사 중 → 완료(또는 실패 · 확인 필요). 상태가 없으면 첫 칸이 도는 중. */
function JobFlow({ status, phase }: { status: string | undefined; phase: ReviewPhase | null }) {
  const at = status === "running" ? 1 : status === "succeeded" || status === "failed" ? 2 : 0
  const last: { label: string; state: FlowState } =
    status === "succeeded"
      ? { label: "완료", state: "done" }
      : status === "failed"
        ? phase
          ? REVIEW_LAST[phase]
          : { label: "실패", state: "fail" }
        : { label: "완료", state: "todo" }
  const steps: { label: string; state: FlowState }[] = [
    { label: "기다리는 중", state: at > 0 ? "done" : "cur" },
    { label: "추론 준비 검사 중", state: at > 1 ? "done" : at === 1 ? "cur" : "todo" },
    last,
  ]
  return (
    <ol className="my-3 flex list-none flex-wrap items-center gap-y-2 p-0" aria-label="추론 준비 검사 진행" data-testid="prep-flow">
      {steps.map((s, i) => (
        <li
          key={s.label}
          aria-current={s.state === "cur" ? "step" : undefined}
          className={cn(
            "flex items-center gap-2 text-[14.5px] font-semibold",
            s.state === "todo" && "text-muted-foreground",
            s.state === "cur" && "text-[color:var(--reg-run-fg)]",
            s.state === "fail" && "text-[color:var(--reg-err-fg)]",
            s.state === "warn" && "text-[color:var(--reg-warn-fg)]",
            i < steps.length - 1 && "after:mx-3 after:h-0.5 after:w-12 after:bg-border after:opacity-60 after:content-['']",
          )}
        >
          <span
            aria-hidden
            className={cn(
              "flex size-6 flex-none items-center justify-center rounded-full border-2",
              s.state === "todo" && "border-border bg-card",
              s.state === "cur" && "border-primary bg-card",
              s.state === "done" && "border-[color:var(--reg-ok-bd)] bg-[color:var(--reg-ok-bd)] text-white",
              s.state === "fail" && "border-[color:var(--reg-err-bd)] bg-[color:var(--reg-err-bd)] text-white",
              s.state === "warn" && "border-[color:var(--reg-warn-bd)] bg-[color:var(--reg-warn-bg)] text-[color:var(--reg-warn-fg)]",
            )}
          >
            {s.state === "done" && <Check className="size-[13px] stroke-[3.2]" />}
            {s.state === "fail" && <X className="size-[13px] stroke-[3.2]" />}
            {s.state === "warn" && <span className="text-[13px] font-bold leading-none">!</span>}
            {s.state === "cur" && <span className="size-3 animate-spin rounded-full border-[2.5px] border-[#c3d3ea] border-t-primary" />}
          </span>
          {s.label}
        </li>
      ))}
    </ol>
  )
}

function stateTone(view: NonNullable<ReturnType<typeof readinessView>>): Tone {
  if (!view.judged) return "wait"
  if (view.state === "ready") return "ok"
  if (view.state === "blocked") return "err"
  return "warn"
}

// 등록은 됐고 데이터셋 개요 · 키워드 · 공개 범위만 못 남겼을 때의 한 줄과 「다시 저장」. 같은 몸통을 그대로 다시 보낸다(상태 · 글은 lib/register/register-flow.ts).
// 주소로 다시 연 결과(from_row)에는 몸통이 없어 아무것도 보이지 않는다. 처음부터 잘 남겼으면 보일 것이 없다.
function DatasetCardSave({ versionId, outcome }: { versionId: number; outcome: DatasetCardOutcome | null | undefined }) {
  const [state, setState] = useState<CardSaveState | null>(() => initialCardSave(outcome))
  if (!state || !outcome) return null
  const view = cardSaveView(state)
  async function save() {
    if (!outcome) return
    setState({ phase: "saving", message: null })
    setState(await resaveDatasetCard(versionId, outcome.body))
  }
  return (
    <div className="flex flex-col gap-2 rounded-xl border-[1.5px] border-[color:var(--reg-warn-bd)] bg-[color:var(--reg-warn-bg)] px-4 py-3 text-sm" data-testid="dataset-card-save" role="status">
      <p className="font-semibold text-[color:var(--reg-warn-fg)]" data-testid="dataset-card-line">{view.line}</p>
      {view.message && <p className="text-muted-foreground" data-testid="dataset-card-message">{view.message}</p>}
      {view.button && (
        <Button size="sm" variant="outline" className="h-9 w-fit border-[1.5px] bg-card px-3.5 text-sm font-semibold" disabled={view.button.disabled} onClick={save} data-testid="dataset-card-retry">
          {view.button.label}
        </Button>
      )}
    </div>
  )
}

export function RegistrationResult({ result, datasetCard }: { result: Registered; datasetCard?: DatasetCardOutcome | null }) {
  const versionId = result.ai_model_version_id
  const sourceText = aasxSourceText(result.aasx_source, result.hub_attachments)
  const unmatchedText = aasxUnmatchedReasonText(result.hub_attachments)
  const namesText = attachmentNamesText(result.hub_attachment_names)
  const replacedText = supersededText(result.superseded)
  const trainingDataset = parseTrainingDataset(result.training_dataset)
  const trainingLine = trainingDatasetLine(trainingDataset, versionId)
  const [jobId, setJobId] = useState<number | null>(result.prepare?.job_id ?? null)
  const [prepareErr, setPrepareErr] = useState(result.prepare_error)
  const [retrying, setRetrying] = useState(false)
  const [retryMsg, setRetryMsg] = useState<string | null>(null)
  const { job, version, error, finished } = usePrepJob(jobId, versionId)
  const view = finished ? readinessView(version) : null
  const [contractMsg, setContractMsg] = useState<string | null>(null)
  const [contractPhase, setContractPhase] = useState<ContractPhase>(null) // 추론 준비 검사 카드의 학습 계약 줄이 읽는 같은 맞추기의 상태(글은 contractMsg 와 같은 함수에서 나온다)
  const syncedJob = useRef<number | null>(null)

  // 잡이 끝난 것을 보면 그 잡 번호로 한 번만 학습 계약을 맞춘다.
  useEffect(() => {
    if (!finished || jobId === null || syncedJob.current === jobId) return
    syncedJob.current = jobId
    setContractMsg("학습에 필요한 입력 · 출력 정보를 맞추는 중…")
    setContractPhase({ phase: "pending" })
    void syncTrainContract(versionId).then((r) => {
      setContractMsg(trainContractText(r))
      setContractPhase({ phase: "done", result: r })
    })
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
      setRetryMsg(prepareStartFailText(r.error, "「다시 시작」 을"))
    }
  }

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
  const modelGroup = groups.find((g) => g.key === "model")
  const link = inferLinkView(view?.state)
  const jobStatus = job?.status
  // 확인 필요 잡은 결정 뒤에도 failed 로 남는다 — 모델 판의 review · 판정을 먼저 본다(모르면 결정 전 「확인 필요」).
  const jobView = prepJobView(job, { review: version?.review ?? null, readinessState: view?.state })
  const jobPill = job ? (
    <StatePill tone={jobView.tone} spin={job.status === "running"}>
      {jobView.word}
    </StatePill>
  ) : (
    <StatePill tone="wait">기다리는 중</StatePill>
  )

  return (
    <div className="flex flex-col gap-4" data-testid="registration-result">
      <Notice tone="ok" title="등록했습니다">
        <dl className="mt-2 w-full overflow-hidden rounded-[10px] border border-[#9fcdb0] bg-card text-foreground">
          <Row label="모델 버전 번호" value={String(versionId)} />
          <Row label="모델 번호" value={String(result.ai_model_id)} />
          <Row label="AI 페어 번호" value={String(result.aas_composition_id)} />
          <Row label="데이터셋" value={`${result.dataset.ai_dataset_id} · ${datasetNameText(result.dataset.name)}${result.dataset.reused ? " (이미 등록된 데이터셋)" : ""}`} />
          {/* 다시 붙은 결과(주소로 연 화면)에서 데이터셋 버전이 아직 정해지지 않았으면 번호 0 이 아니라 「미정」 */}
          <Row label="데이터셋 등록 버전 (Registry version)" value={result.dataset.aid_version_id > 0 ? `${result.dataset.aid_version_id} · ${result.dataset.version}` : "미정"} />
          {sourceText && <Row label="AASX 출처" value={sourceText} testId="aasx-source" />}
          {namesText && <Row label="담은 첨부" value={namesText} testId="aasx-attachment-names" />}
          {unmatchedText && <Row label="못 담은 첨부" value={unmatchedText} testId="aasx-unmatched" />}
        </dl>
        {replacedText && <p className="mt-2.5 text-sm font-medium text-foreground" data-testid="register-superseded">{replacedText}</p>}
        {trainingLine && (
          <p className={`mt-2.5 text-sm font-medium ${trainingDataset?.state === "linked" ? "text-foreground" : "rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-amber-950"}`} data-testid="register-training-dataset" data-state={trainingDataset?.state}>
            {trainingLine}
          </p>
        )}
      </Notice>

      {!result.from_row && <DatasetCardSave versionId={versionId} outcome={datasetCard} />}

      {prepareErr && (
        <Notice tone="err" title="추론 준비를 시작하지 못했습니다">
          <p>
            {prepFailureWord(prepareErr.code) ? `까닭: ${prepFailureWord(prepareErr.code)}` : "AI 엔진에 추론 준비를 맡기지 못했습니다"}
            {prepareErr.status ? ` (상태 ${prepareErr.status})` : ""}. 등록한 모델은 남아 있습니다.
          </p>
          <Button size="sm" variant="outline" className="mt-2.5 h-9 border-[1.5px] bg-card px-3.5 text-sm font-semibold" disabled={retrying} onClick={retry}>
            {retrying ? "시작하는 중…" : "다시 시작"}
          </Button>
          {retryMsg && <p className="mt-2">{retryMsg}</p>}
        </Notice>
      )}

      {jobId !== null && !prepareErr && (
        <div data-testid="prep-job">
          <StepCard n={3} title="추론 준비 검사" status={jobPill}>
            <JobFlow status={jobStatus} phase={jobView.phase} />
            <p
              className={cn(
                "mt-2.5 text-sm",
                jobView.phase ? "font-medium" : "text-muted-foreground",
                jobView.phase && jobView.tone === "warn" && "text-[color:var(--reg-warn-fg)]",
                jobView.phase && jobView.tone === "ok" && "text-[color:var(--reg-ok-fg)]",
                jobView.phase && jobView.tone === "err" && "text-[color:var(--reg-err-fg)]",
              )}
              data-testid="prep-job-text"
              data-tone={jobView.tone}
            >
              {job ? (jobView.phase ? jobView.detail : `${jobView.word}${jobView.detail ? ` — ${jobView.detail}` : ""}`) : "상태를 읽는 중…"}
            </p>
            {error && <p className="mt-1 text-sm font-medium text-[color:var(--reg-err-fg)]">{error}</p>}
            {contractMsg && (
              <p className="mt-1 text-sm text-muted-foreground" data-testid="train-contract-sync">
                {contractMsg}
              </p>
            )}
            {view && (
              <div className="mt-3.5 flex flex-col gap-2 text-sm">
                <div className="flex flex-wrap items-center gap-2.5">
                  <StatePill tone={stateTone(view)} className="px-3.5 py-1 text-[14.5px]">
                    {view.stateLabel}
                  </StatePill>
                  <StatePill tone="wait" className="text-sm">
                    {view.provenanceText}
                  </StatePill>
                </div>
                {view.reasons.length > 0 && (
                  <ul className="list-disc pl-5">
                    {view.reasons.map((r) => (
                      <li key={r.what}>
                        빠진 것 <b className="font-semibold">{checkFieldWord(r.what)}</b> — {r.fillText}
                      </li>
                    ))}
                  </ul>
                )}
                {view.conflicts.length > 0 && (
                  <ul className="list-disc pl-5">
                    {view.conflicts.map((c) => (
                      <li key={c.field}>
                        <b className="font-semibold">{checkFieldWord(c.field)}</b>: {c.text}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
            {/* 올리기 검사 · 스캔 판정 · 명판 판정 · 학습 계약 — 예전 「묶음 검증」 의 모델 카드 줄들(같은 값 · 같은 줄 testid) */}
            {modelGroup && (
              <div className="mt-4 flex flex-col gap-2.5 border-t border-[color:var(--reg-divider)] pt-3.5" data-testid="validation-card-model" data-tone={modelGroup.tone}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[15.5px] font-semibold">검사 결과</span>
                  <StatePill tone={modelGroup.tone} spin={modelGroup.tone === "run"}>
                    {modelGroup.word}
                  </StatePill>
                </div>
                <CheckLines groupKey="model" lines={modelGroup.lines} />
              </div>
            )}
          </StepCard>
        </div>
      )}

      {/* 묶음 검증에는 데이터셋 카드만 남는다(모델 줄은 위 「추론 준비 검사」 카드 안) */}
      <ValidationGroups groups={groups.filter((g) => g.key === "dataset")} />

      <div className="flex flex-col gap-1.5">
        {/* 판정이 ready 일 때만 주 단추 「추론해 보기」. 그 밖(검사 중 · 확인 필요 · 실패 · 판정 없음)은 같은 곳으로 가는 옅은 링크와 까닭 한 줄 — 리뷰 11-26 */}
        <Link
          className={
            link.ready
              ? "inline-flex h-11 w-fit items-center gap-2 rounded-[10px] border-[1.5px] border-primary bg-primary px-5 text-[15.5px] font-semibold text-primary-foreground"
              : "inline-flex h-11 w-fit items-center gap-2 rounded-[10px] border-[1.5px] border-border bg-background px-5 text-[15.5px] font-semibold text-foreground"
          }
          href={deployHref(versionId)}
          data-testid="result-infer-link"
          data-ready={link.ready ? "true" : "false"}
        >
          {link.label}
          <ArrowRight className="size-[18px]" aria-hidden />
        </Link>
        {link.hint && <p className="text-sm text-muted-foreground">{link.hint}</p>}
      </div>
    </div>
  )
}
