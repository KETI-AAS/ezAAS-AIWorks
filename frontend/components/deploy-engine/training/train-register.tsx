"use client"

import Link from "next/link"

import { useEffect, useId, useState } from "react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useTrainRegister } from "@/hooks/use-train-register"
import type { RegError, RegisteredTrain } from "@/lib/register/client"
import { TITLE_MAX } from "@/lib/register/draft"
import { loadModelNames } from "@/lib/register/model-names"
import { deployHref, type RegisterView } from "@/lib/training/register-view"

type RegisterState = ReturnType<typeof useTrainRegister>

// 등록이 끝난 뒤의 줄. 준비 시작이 안 받아졌으면 다시 준비 단추가 붙는다.
function Registered({ versionId, result, s }: { versionId: number; result: RegisteredTrain | null; s: RegisterState }) {
  const started = result !== null && result.prepare != null && !result.prepare_error
  return (
    <div className="flex flex-col gap-1 border-t border-border pt-2 text-sm" data-testid="train-registered">
      <p className="font-medium">
        {`등록했습니다 — 모델 버전 ${versionId}`}
        {started ? " · 추론 준비를 시작했습니다" : ""}
      </p>
      {result?.prepare_error && (
        <div className="flex flex-col gap-1" data-testid="train-register-prepare-error">
          <p className="text-destructive">준비를 시작하지 못했습니다 <span className="text-xs">({result.prepare_error.code})</span>. 등록한 모델 버전은 남아 있습니다.</p>
          <Button className="w-fit" size="sm" variant="outline" disabled={s.retrying} onClick={() => void s.retry()} data-testid="train-register-retry">
            {s.retrying ? "시작하는 중…" : "다시 준비"}
          </Button>
          {s.retryError && <ErrorText error={s.retryError} />}
        </div>
      )}
      <Link href={deployHref(versionId)} className="w-fit text-primary underline" data-testid="train-register-deploy">
        추론 화면으로 가기
      </Link>
    </div>
  )
}

function ErrorText({ error }: { error: RegError }) {
  return (
    <p className="text-destructive" data-testid="train-register-error">
      {error.message} <code className="text-xs">({error.code})</code>
    </p>
  )
}

// 「등록」 한 번. 단추를 켜고 끄는 판단은 view(register-view)가 하고, 이 부품은 누름 · 결과만 보인다.
export function TrainRegister({ jobId, view, onRegistered }: { jobId: number; view: RegisterView; onRegistered: () => void }) {
  const s = useTrainRegister(jobId, onRegistered)
  const nameId = useId()
  const [typed, setTyped] = useState<string | null>(null) // null = 고치지 않음(정해 둔 이름)
  // 이미 있는 모델 이름. 못 읽으면 빈 목록이고 알리지 않는다. 같은 이름도 등록은 된다(등록 2단계와 같다).
  const [names, setNames] = useState<readonly string[]>([])
  const asks = view.register === "on"
  useEffect(() => {
    if (!asks) return
    let alive = true
    void loadModelNames().then((list) => {
      if (alive) setNames(list)
    })
    return () => {
      alive = false
    }
  }, [asks])

  // 이번에 누른 결과가 있으면 그것이, 없으면 엔진 보고가 말하는 「등록됨」이 먼저다.
  const versionId = s.result?.ai_model_version_id ?? view.versionId
  if (versionId !== null) return <Registered versionId={versionId} result={s.result} s={s} />
  if (view.register === "none") return null

  const name = (typed ?? view.draft?.name ?? "").trim()
  const tooLong = name.length > TITLE_MAX
  const draft = view.draft && name && !tooLong ? { ...view.draft, name } : null
  return (
    <div className="flex flex-col gap-1 border-t border-border pt-2 text-sm">
      <h4 className="font-semibold">등록</h4>
      {view.register === "on" && view.draft && (
        <div className="flex max-w-md flex-col gap-1">
          <label htmlFor={nameId}>등록할 모델 이름</label>
          <Input id={nameId} value={typed ?? view.draft.name} disabled={s.busy} onChange={(e) => setTyped(e.target.value)} data-testid="train-register-name" />
          {!name && <p className="text-xs text-destructive">이름을 적어 주세요.</p>}
          {tooLong && <p className="text-xs text-destructive">이름은 {TITLE_MAX}자 이내로 적어 주세요.</p>}
          {names.includes(name) && <p className="text-xs text-muted-foreground" data-testid="train-register-same-name">같은 이름의 모델이 이미 있어요. 그대로 등록하면 목록에서 둘을 구분하기 어려워요.</p>}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          disabled={view.register === "off" || draft === null || s.busy}
          onClick={() => draft && void s.register(draft)}
          data-testid="train-register"
        >
          {s.busy ? "등록하는 중…" : "등록"}
        </Button>
        {view.register === "on" && !s.busy && !s.error && (
          <span className="text-muted-foreground">누르면 위에서 받는 것과 같은 모델 · 묶음 · AASX 가 등록되고 추론 준비가 시작됩니다.</span>
        )}
        {view.register === "off" && view.offReason && (
          <span className="text-muted-foreground" data-testid="train-register-off-reason">
            {view.offReason}
          </span>
        )}
      </div>
      {s.error && <ErrorText error={s.error} />}
    </div>
  )
}
