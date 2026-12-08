"use client"

import { ArrowRight } from "lucide-react"
import Link from "next/link"

import { Button, buttonVariants } from "@/components/ui/button"
import { useBaseModelName } from "@/hooks/use-base-model-name"
import { usePrepJob } from "@/hooks/use-prep-job"
import { useTrainRegister } from "@/hooks/use-train-register"
import type { RegError, RegisteredTrain } from "@/lib/register/client"
import { prepJobView } from "@/lib/register/prep-job-view"
import { readinessView } from "@/lib/register/readiness-view"
import { deployHref, type RegisterView } from "@/lib/training/register-view"
import { trainedName } from "@/lib/training/trained-name"
import { cn } from "@/lib/utils"

type RegisterState = ReturnType<typeof useTrainRegister>

// 등록이 끝난 뒤의 줄. 준비 시작이 안 받아졌으면 다시 준비 단추가 붙는다.
function Registered({ versionId, result, s }: { versionId: number; result: RegisteredTrain | null; s: RegisterState }) {
  const started = result !== null && result.prepare != null && !result.prepare_error
  // 준비 잡을 끝까지 따라가 판정을 보인다(등록 결과 화면과 같은 훅 · 12-07 서버1 바퀴: 「시작했습니다」 에서 멈춰 보이던 것)
  const { job, version, finished } = usePrepJob(started ? (result?.prepare?.job_id ?? null) : null, started ? versionId : null)
  const view = finished ? readinessView(version) : null
  const progress = started ? (view ? view.stateLabel : prepJobView(job, { review: version?.review ?? null }).word) : null
  return (
    <div className="flex flex-col gap-1 border-t border-border pt-2 text-sm" data-testid="train-registered">
      <p className="font-medium">
        {`등록했습니다 — 모델 버전 ${versionId}`}
        {started ? " · 추론 준비를 시작했습니다" : ""}
      </p>
      {progress && <p className="text-muted-foreground" data-testid="train-register-readiness">{`추론 준비: ${progress}`}</p>}
      {result?.prepare_error && (
        <div className="flex flex-col gap-1" data-testid="train-register-prepare-error">
          <p className="text-destructive">준비를 시작하지 못했습니다. 등록한 모델 버전은 남아 있습니다.</p>
          <Button className="w-fit" size="sm" variant="outline" disabled={s.retrying} onClick={() => void s.retry()} data-testid="train-register-retry">
            {s.retrying ? "시작하는 중…" : "다시 준비"}
          </Button>
          {s.retryError && <ErrorText error={s.retryError} />}
        </div>
      )}
      {/* 다음에 할 일(0255): 등록한 새 모델 버전으로 추론하러 가는 것이 시나리오의 다음 걸음이라 주 단추로 둔다. */}
      <Link href={deployHref(versionId)} className={cn(buttonVariants(), "mt-1 w-fit")} data-testid="train-register-deploy">
        추론 화면으로 가기
        <ArrowRight />
      </Link>
    </div>
  )
}

function ErrorText({ error }: { error: RegError }) {
  return (
    <p className="text-destructive" data-testid="train-register-error">
      {error.message}
    </p>
  )
}

// 「등록」 한 번. 단추를 켜고 끄는 판단은 view(register-view)가 하고, 이 부품은 누름 · 결과만 보인다.
export function TrainRegister({ jobId, view, onRegistered }: { jobId: number; view: RegisterView; onRegistered: () => void }) {
  const s = useTrainRegister(jobId, onRegistered)
  const base = useBaseModelName(view.register === "on" ? (view.draft?.baseVersionId ?? null) : null)

  // 이번에 누른 결과가 있으면 그것이, 없으면 엔진 보고가 말하는 「등록됨」이 먼저다.
  const versionId = s.result?.ai_model_version_id ?? view.versionId
  if (versionId !== null) return <Registered versionId={versionId} result={s.result} s={s} />
  if (view.register === "none") return null

  const draft = view.draft && base.name !== null ? { ...view.draft, name: trainedName(base.name, jobId) } : view.draft
  return (
    <div className="flex flex-col gap-1 border-t border-border pt-2 text-sm">
      <h4 className="font-semibold">등록</h4>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          disabled={view.register === "off" || draft === null || !base.ready || s.busy}
          onClick={() => draft && void s.register(draft)}
          data-testid="train-register"
        >
          {s.busy ? "등록하는 중…" : "등록"}
        </Button>
        {view.register === "on" && !s.busy && !s.error && (
          <span className="text-muted-foreground">누르면 모델 버전이 만들어지고 추론 준비가 시작됩니다.</span>
        )}
        {view.register === "off" && view.offReason && (
          <span className="text-muted-foreground" data-testid="train-register-off-reason">
            {view.offReason}
          </span>
        )}
      </div>
      {s.error && <ErrorText error={s.error} />}
      <Link href="/register" className="w-fit text-xs text-muted-foreground underline" data-testid="train-register-manual">
        받은 파일을 직접 올리려면
      </Link>
    </div>
  )
}
