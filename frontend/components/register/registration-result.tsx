"use client"

import Link from "next/link"
import { useEffect, useRef, useState } from "react"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { usePrepJob } from "@/hooks/use-prep-job"
import { retryPrepare, syncTrainContract, type Registered } from "@/lib/register/client"
import { readinessView } from "@/lib/register/readiness-view"
import { trainContractText } from "@/lib/register/train-contract-text"

const JOB_WORD: Record<string, string> = { queued: "기다리는 중", running: "올리기 검사 중", succeeded: "끝남", failed: "실패" }

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4 border-b border-border py-1.5 text-sm last:border-0">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="break-all text-right font-medium">{value}</dd>
    </div>
  )
}

export function RegistrationResult({ result }: { result: Registered }) {
  const versionId = result.ai_model_version_id
  const [jobId, setJobId] = useState<number | null>(result.prepare?.job_id ?? null)
  const [prepareErr, setPrepareErr] = useState(result.prepare_error)
  const [retrying, setRetrying] = useState(false)
  const [retryMsg, setRetryMsg] = useState<string | null>(null)
  const { job, version, error, finished } = usePrepJob(jobId, versionId)
  const view = finished ? readinessView(version) : null
  const [contractMsg, setContractMsg] = useState<string | null>(null)
  const syncedJob = useRef<number | null>(null)

  // 잡이 끝난 것을 보면 그 잡 번호로 한 번만 학습 계약을 맞춘다.
  useEffect(() => {
    if (!finished || jobId === null || syncedJob.current === jobId) return
    syncedJob.current = jobId
    setContractMsg("학습 계약 맞추는 중…")
    void syncTrainContract(versionId).then((r) => setContractMsg(trainContractText(r)))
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
      setRetryMsg(`${r.error.message} (${r.error.code})`)
    }
  }

  return (
    <div className="flex flex-col gap-4" data-testid="registration-result">
      <Alert>
        <AlertTitle>등록했습니다</AlertTitle>
        <AlertDescription>
          <dl className="mt-2 w-full">
            <Row label="모델 판 번호" value={String(versionId)} />
            <Row label="모델 번호" value={String(result.ai_model_id)} />
            <Row label="짝 번호" value={String(result.aas_composition_id)} />
            <Row label="데이터셋" value={`${result.dataset.ai_dataset_id} · ${result.dataset.name}${result.dataset.reused ? " (기존 데이터셋)" : ""}`} />
            <Row label="데이터셋 판" value={`${result.dataset.aid_version_id} · ${result.dataset.version}`} />
          </dl>
        </AlertDescription>
      </Alert>

      {prepareErr && (
        <Alert variant="destructive">
          <AlertTitle>올리기 준비를 부르지 못했습니다</AlertTitle>
          <AlertDescription>
            <p>
              까닭: {prepareErr.code}
              {prepareErr.status ? ` (상태 ${prepareErr.status})` : ""}. 등록한 행은 남아 있습니다.
            </p>
            <Button size="sm" variant="outline" className="mt-2" disabled={retrying} onClick={retry}>
              {retrying ? "부르는 중…" : "다시 부르기"}
            </Button>
            {retryMsg && <p className="mt-2">{retryMsg}</p>}
          </AlertDescription>
        </Alert>
      )}

      {jobId !== null && !prepareErr && (
        <section className="rounded-lg border border-border p-4" data-testid="prep-job">
          <h3 className="text-sm font-semibold">모델 올리기 검사</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            {job ? (JOB_WORD[job.status] ?? job.status) : "상태를 읽는 중…"}
            {job?.status === "failed" && job.error?.code ? ` — ${job.error.code}${job.error.message ? `: ${job.error.message}` : ""}` : ""}
          </p>
          {error && <p className="mt-1 text-sm text-destructive">{error}</p>}
          {contractMsg && (
            <p className="mt-1 text-sm text-muted-foreground" data-testid="train-contract-sync">
              {contractMsg}
            </p>
          )}
          {view && (
            <div className="mt-3 flex flex-col gap-2 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={view.judged ? "secondary" : "outline"}>{view.stateLabel}</Badge>
                <span className="text-muted-foreground">{view.provenanceText}</span>
              </div>
              {view.scanText && <p>스캔: {view.scanText}</p>}
              {view.reasons.length > 0 && (
                <ul className="list-disc pl-5">
                  {view.reasons.map((r) => (
                    <li key={r.what}>
                      빠진 것 <code>{r.what}</code> — {r.fillText}
                    </li>
                  ))}
                </ul>
              )}
              {view.conflicts.length > 0 && (
                <ul className="list-disc pl-5">
                  {view.conflicts.map((c) => (
                    <li key={c.field}>
                      <code>{c.field}</code>: {c.text}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </section>
      )}

      <Link className="text-sm font-medium text-primary underline-offset-4 hover:underline" href={`/models/reg-${versionId}/deploy`}>
        추론 화면으로 가기
      </Link>
    </div>
  )
}
