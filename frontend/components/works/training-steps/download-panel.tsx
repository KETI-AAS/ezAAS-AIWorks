"use client"

import { useState } from "react"

import { requestDownload, saveBlob, type DownloadKind } from "@/lib/training/download"

export const KEPT_LINE = "학습에 쓴 데이터 · 설정 · 로그 · 결과는 AI Works 에 저장돼 있어요."
export const AFTER_SUCCESS_LINE = "학습이 성공으로 끝나면 여기에서 모델을 내려받을 수 있어요."

const BUTTONS: { kind: DownloadKind; label: string }[] = [
  { kind: "bundle", label: "모델 묶음 받기 (zip)" },
  { kind: "aasx", label: "모델 AASX 받기" },
]

/** 학습 모델 내려받기. 성공한 학습에서만 단추 둘이 보이고, 파일은 화면 서버 길로만 받는다. ask 는 시험이 바꿔 끼우는 자리(기본은 브라우저 fetch). */
export function DownloadPanel({ jobId, succeeded, ask }: { jobId: number; succeeded: boolean; ask?: typeof fetch }) {
  const [busy, setBusy] = useState<DownloadKind | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const press = async (kind: DownloadKind) => {
    if (busy) return
    setBusy(kind)
    setMessage(null)
    const got = await requestDownload(ask ?? ((input, init) => fetch(input, init)), jobId, kind)
    setBusy(null)
    if (got.ok) saveBlob(got.blob, got.name)
    else setMessage(got.message)
  }
  return (
    <div className="flex flex-col gap-3 rounded-2xl bg-card p-6 ring-1 ring-border">
      <h3 className="text-lg font-semibold">학습 모델 다운로드</h3>
      {succeeded ? (
        <div className="flex flex-wrap gap-3">
          {BUTTONS.map((b) => (
            <button key={b.kind} type="button" onClick={() => void press(b.kind)} disabled={busy !== null} className="h-12 rounded-lg bg-primary px-6 font-semibold text-primary-foreground hover:bg-primary/90 disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground">
              {busy === b.kind ? "받는 중…" : b.label}
            </button>
          ))}
        </div>
      ) : (
        <p className="text-[15px] text-muted-foreground">{AFTER_SUCCESS_LINE}</p>
      )}
      {message ? <p role="status" className="text-[15px] text-destructive">{message}</p> : null}
      <p className="text-sm text-muted-foreground">{KEPT_LINE}</p>
    </div>
  )
}
