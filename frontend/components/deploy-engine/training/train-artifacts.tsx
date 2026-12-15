"use client"

import { useState, type MouseEvent } from "react"

import {
  getTrainRunReport,
  probeTrainRunArtifact,
  trainRunArtifactUrl,
  type TrainArtifactKind,
} from "@/lib/deploy-engine/client"
import { messageForError } from "@/lib/deploy-engine/messages"
import type { RegisterView } from "@/lib/training/register-view"

const LABEL: Record<TrainArtifactKind, string> = { bundle: "묶음 받기", aasx: "AASX 받기" }
const FIELD: Record<TrainArtifactKind, string> = { bundle: "bundle_storage_object_id", aasx: "aasx_storage_object_id" }

function saveFrom(href: string) {
  const a = document.createElement("a")
  a.href = href
  a.download = ""
  document.body.appendChild(a)
  a.click()
  a.remove()
}

function ArtifactLink({ jobId, kind }: { jobId: number; kind: TrainArtifactKind }) {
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
      const still = res.data.result?.[FIELD[kind]]
      if (typeof still !== "number") return setFailure(messageForError("training.artifact_missing", 404))
      const probe = await probeTrainRunArtifact(jobId, kind)
      if (probe.kind !== "ok") return setFailure(probe.message)
      saveFrom(trainRunArtifactUrl(jobId, kind))
    } catch (err) {
      setFailure(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-1">
      <a
        href={trainRunArtifactUrl(jobId, kind)}
        download
        onClick={onClick}
        aria-disabled={busy}
        className={`w-fit rounded-md border border-border px-3 py-1 font-medium hover:bg-muted ${busy ? "pointer-events-none opacity-50" : ""}`}
        data-testid={`train-artifact-${kind}`}
      >
        {LABEL[kind]}
      </a>
      {failure && (
        <span className="text-destructive" data-testid={`train-artifact-${kind}-error`}>
          {failure}
        </span>
      )}
    </div>
  )
}

// 「다시 올릴 묶음」 줄. 어떤 단추가 켜지는지 · 무슨 글이 붙는지는 view(register-view)가 정한다.
export function TrainArtifacts({ jobId, view }: { jobId: number; view: RegisterView }) {
  if (view.lines.length === 0 && !view.bundle && !view.aasx) return null
  return (
    <div className="flex flex-col gap-1 text-sm" data-testid="train-artifacts" data-kind={view.kind}>
      {(view.bundle || view.aasx) && <h4 className="font-semibold">다시 올릴 묶음</h4>}
      {(view.bundle || view.aasx) && (
        <div className="flex flex-wrap items-start gap-2">
          {view.bundle && <ArtifactLink jobId={jobId} kind="bundle" />}
          {view.aasx && <ArtifactLink jobId={jobId} kind="aasx" />}
        </div>
      )}
      {view.lines.map((line) => (
        <p key={line} className="text-muted-foreground">
          {line}
        </p>
      ))}
    </div>
  )
}
