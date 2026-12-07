"use client"

import { useState, type MouseEvent } from "react"

import { getTrainRunReport, trainRunModelFileUrl, type TrainRunReport } from "@/lib/de/client"
import { downloadView, foundByText, valueText } from "@/lib/training/report-view"

// 모델 파일 내려받기. 7단계 결과 · 다시 보기 화면(train-result-panel)이 함께 쓴다.
export function Download({ jobId, report, below }: { jobId: number; report: TrainRunReport; below: boolean }) {
  // 누를 때 다시 읽어 바뀐 판정은 그 보고(report)에만 묶는다 — 보고가 새로 오면 새 보고를 따른다.
  const [override, setOverride] = useState<{ base: TrainRunReport; view: ReturnType<typeof downloadView> } | null>(null)
  const view = override?.base === report ? override.view : downloadView(report)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const f = report.model_file

  // 누를 때 엔진 상태를 다시 읽는다 — 화면을 연 뒤 파일이 정리돼도 오류 몸통이 파일로 받아지지 않게.
  const onClick = async (e: MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setFailure(null)
    try {
      const res = await getTrainRunReport(jobId)
      if (res.kind !== "ok") {
        setFailure(res.message)
        return
      }
      const fresh = downloadView(res.data)
      if (fresh.kind !== "ready") {
        setOverride({ base: report, view: fresh })
        return
      }
      const a = document.createElement("a")
      a.href = trainRunModelFileUrl(jobId)
      a.download = ""
      document.body.appendChild(a)
      a.click()
      a.remove()
    } catch (err) {
      setFailure(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  if (view.kind !== "ready" || typeof f !== "object" || f === null) {
    return (
      <p
        className="text-sm text-muted-foreground"
        data-testid={view.kind === "none" ? "train-download-none" : "train-download-state"}
        data-kind={view.kind}
      >
        {view.text}
      </p>
    )
  }
  return (
    <div className="flex flex-col gap-1 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <a
          href={trainRunModelFileUrl(jobId)}
          download
          onClick={onClick}
          aria-disabled={busy}
          className={`rounded-md border border-border px-3 py-1 font-medium hover:bg-muted ${busy ? "pointer-events-none opacity-50" : ""}`}
          data-testid="train-download"
        >
          모델 파일 내려받기
        </a>
        {below && <span className="text-muted-foreground">합격 임계값에 못 미쳐 모델을 만들지 않았습니다.</span>}
        {failure && (
          <span className="text-destructive" data-testid="train-download-error">
            {failure}
          </span>
        )}
      </div>
      <p className="text-muted-foreground">
        {valueText(f.file_name).text} · {valueText(f.size_bytes).text} 바이트 · 찾은 길 {foundByText(f.found_by)}
      </p>
      <p className="break-all text-muted-foreground">
        파일 검사 값 <code className="text-xs">{valueText(f.content_hash).text}</code>
      </p>
    </div>
  )
}
