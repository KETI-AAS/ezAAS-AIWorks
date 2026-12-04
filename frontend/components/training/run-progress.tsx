"use client"

import { CircleCheck, LoaderCircle, Play } from "lucide-react"
import Link from "next/link"
import { useEffect } from "react"

import { Progress } from "@/components/ui/progress"
import { useTrainEstimate } from "@/hooks/use-train-estimate"
import { useTrainReport } from "@/hooks/use-train-report"
import { useTrainRun } from "@/hooks/use-train-run"
import { type JobBody } from "@/lib/de/client"
import { attemptWord, silentWord } from "@/lib/de/job-attempt"
import { countLabel, countUnit } from "@/lib/training/intensity"
import { failureView, isTerminal, provenanceView, statusText } from "@/lib/training/run-view"

import { TrainLog } from "./train-log"

// 시작 전: 준비 그림 · 요약 · 예상 시간.
function Ready({ versionId, summary }: { versionId: number; summary: string[] }) {
  const est = useTrainEstimate(versionId)
  const text = est.kind === "loading" ? "예상 시간을 불러오는 중" : (est.text ?? "처음 학습이라 예상 시간을 알 수 없습니다.")
  return (
    <div className="flex flex-1 flex-col items-center justify-center px-6 py-12 text-center" data-testid="train-ready">
      <span className="flex size-16 items-center justify-center rounded-full bg-primary/10 text-primary">
        <Play className="size-7" />
      </span>
      <h4 className="mt-5 text-lg font-semibold">학습을 시작할 준비가 되었습니다.</h4>
      <p className="mt-2 max-w-md text-sm leading-6 text-muted-foreground">고른 설정을 확인한 뒤 아래 「학습 시작」 을 눌러 주세요.</p>
      <ul className="mt-5 w-full max-w-sm rounded-lg border border-border bg-muted/20 p-3 text-left text-sm" data-testid="train-summary">
        {summary.map((l) => (
          <li key={l}>{l}</li>
        ))}
        <li className="mt-1 text-muted-foreground" data-testid="train-estimate">
          예상 시간: {text}
        </li>
      </ul>
    </div>
  )
}

// 상태 상자: 상태 글 · 횟수 · 퍼센트 · 막대 · 작업 번호.
function StatusBox({ job, jobId, algorithm }: { job: JobBody | null; jobId: number; algorithm: string }) {
  const done = job !== null && isTerminal(job.status)
  const total = job?.total ?? null
  const processed = job?.processed ?? 0
  const pct = total !== null && total > 0 ? Math.min(100, (processed / total) * 100) : 0
  return (
    <div className="rounded-xl border border-border bg-muted/10 p-5">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="flex size-10 items-center justify-center rounded-full bg-primary/10 text-primary">
            {done ? <CircleCheck className="size-5" /> : <LoaderCircle className="size-5 animate-spin" />}
          </span>
          <div>
            <p className="font-semibold" data-testid="train-state">
              {job ? statusText(job) : "상태를 불러오는 중…"}
            </p>
            {total !== null && (
              <p className="mt-1 text-xs text-muted-foreground" data-testid="train-count">
                {countLabel(algorithm)} {processed} / {total} {countUnit(algorithm)}
              </p>
            )}
          </div>
        </div>
        <span className="font-mono text-lg font-semibold tabular-nums">{Math.round(pct)}%</span>
      </div>
      <Progress value={pct} className="mt-4" />
      <p className="mt-3 text-xs text-muted-foreground">
        작업 번호 <span data-testid="train-job-id">{jobId}</span>{" "}
        <Link href={`/training/runs/${jobId}`} className="text-primary underline" data-testid="train-run-link">
          다시 볼 주소
        </Link>
      </p>
    </div>
  )
}

// 다시 시도 · 소식 없음 · 읽기 오류 · 실패 까닭 · 대역 표시.
function Notices({ job, error }: { job: JobBody | null; error: string | null }) {
  const failure = job ? failureView(job) : null
  const prov = job ? provenanceView(job) : null
  const attempt = job ? attemptWord(job.attempt, job.restarted) : null
  const silent = job ? silentWord(job.status, job.silent_seconds) : null
  return (
    <>
      {attempt && (
        <p className="text-sm" role="status" data-testid="train-attempt">
          {attempt}
        </p>
      )}
      {silent && (
        <p className="text-sm text-muted-foreground" role="status" data-testid="train-silent">
          {silent}
        </p>
      )}
      {error && <p className="text-sm text-destructive">{error}</p>}
      {failure && (
        <div className="flex flex-col gap-1 text-sm">
          <p className="text-destructive" data-testid="train-failure-message">
            {failure.message}
          </p>
          <p>
            오류 코드 <code data-testid="train-failure-code">{failure.code ?? ""}</code>
          </p>
          {failure.deMessage && <p className="text-muted-foreground">엔진이 보낸 문구: {failure.deMessage}</p>}
        </div>
      )}
      {prov && !prov.real && (
        <p className="text-xs text-muted-foreground" data-testid="train-provenance">
          {prov.text}
        </p>
      )}
    </>
  )
}

// 시작 뒤: 상태 · 횟수 · 막대 · 실패 까닭 · 학습 기록. 끝나면 onFinished 를 부른다.
function Running({ jobId, algorithm, onFinished }: { jobId: number; algorithm: string; onFinished: (jobId: number) => void }) {
  const { job, error, finished } = useTrainRun(jobId)
  const { report } = useTrainReport(jobId, job?.status ?? null)
  useEffect(() => {
    if (finished) onFinished(jobId)
  }, [finished, jobId, onFinished])
  return (
    <div className="flex flex-1 flex-col gap-4 p-5" data-testid="train-status">
      <StatusBox job={job} jobId={jobId} algorithm={algorithm} />
      <Notices job={job} error={error} />
      {report && <TrainLog report={report} />}
      <p className="text-xs text-muted-foreground" data-testid="train-program-output-pending">
        프로그램 출력은 엔진 갱신 뒤 보입니다.
      </p>
    </div>
  )
}

// 오른쪽 칸 「학습 진행 상황」. jobId 가 없으면 시작 전 그림, 있으면 그 학습을 따라간다.
export function RunProgress({ jobId, versionId, algorithm, summary, onFinished }: { jobId: number | null; versionId: number; algorithm: string; summary: string[]; onFinished: (jobId: number) => void }) {
  return (
    <section className="overflow-hidden rounded-xl border border-border">
      <div className="border-b border-border px-5 py-4">
        <h3 className="font-semibold">학습 진행 상황</h3>
      </div>
      <div className="flex min-h-[520px] flex-col">
        {jobId === null ? <Ready versionId={versionId} summary={summary} /> : <Running key={jobId} jobId={jobId} algorithm={algorithm} onFinished={onFinished} />}
      </div>
    </section>
  )
}
