"use client"

import { useState, type MouseEvent } from "react"

import { getTrainRunReport, probeTrainRunArtifact, trainRunArtifactUrl } from "@/lib/deploy-engine/client"
import { messageForError } from "@/lib/deploy-engine/messages"
import type { RegisterView } from "@/lib/training/register-view"

function saveFrom(href: string) {
  const a = document.createElement("a")
  a.href = href
  a.download = ""
  document.body.appendChild(a)
  a.click()
  a.remove()
}

function BundleLink({ jobId }: { jobId: number }) {
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)

  // 누를 때 보고를 다시 읽고 머리글만 확인한다 — 화면을 연 뒤 파일이 정리돼도 오류 몸통이 파일로 받아지지 않게.
  const onClick = async (e: MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setFailure(null)
    try {
      const res = await getTrainRunReport(jobId)
      if (res.kind !== "ok") return setFailure(res.message)
      const still = res.data.result?.bundle_storage_object_id
      if (typeof still !== "number") return setFailure(messageForError("training.artifact_missing", 404))
      const probe = await probeTrainRunArtifact(jobId, "bundle")
      if (probe.kind !== "ok") return setFailure(probe.message)
      saveFrom(trainRunArtifactUrl(jobId, "bundle"))
    } catch (err) {
      setFailure(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-1">
      <a
        href={trainRunArtifactUrl(jobId, "bundle")}
        download
        onClick={onClick}
        aria-disabled={busy}
        className={`w-fit rounded-md border border-border px-3 py-1 font-medium hover:bg-muted ${busy ? "pointer-events-none opacity-50" : ""}`}
        data-testid="train-artifact-bundle"
      >
        모델 묶음 받기 (zip)
      </a>
      {failure && (
        <span className="text-destructive" data-testid="train-artifact-bundle-error">
          {failure}
        </span>
      )}
    </div>
  )
}

// 학습한 모델 묶음 받기. 켜질지 · 무슨 글이 붙는지는 view(register-view)가 정한다.
// AASX 받기는 두지 않는다(사람 12-29 「학습된 것을 AASX 로 제공하지 않는다」). 엔진은 그대로 만든다.
export function TrainArtifacts({ jobId, view }: { jobId: number; view: RegisterView }) {
  if (view.lines.length === 0 && !view.bundle) return null
  return (
    <div className="flex flex-col gap-1 text-sm" data-testid="train-artifacts" data-kind={view.kind}>
      {view.bundle && <BundleLink jobId={jobId} />}
      {view.lines.map((line) => (
        <p key={line} className="text-muted-foreground">
          {line}
        </p>
      ))}
    </div>
  )
}
