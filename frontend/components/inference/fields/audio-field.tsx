"use client"

import { useEffect, useRef, useState } from "react"

import { useObjectUrl } from "@/hooks/use-object-url"
import { decodePeaks } from "@/lib/inference/waveform"

import { FilePicker } from "./file-picker"
import type { FilePartProps } from "./types"

const BUCKETS = 300

function Waveform({ file }: { file: File }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [state, setState] = useState<{ file: File; peaks: number[] | null } | null>(null)

  useEffect(() => {
    let live = true
    void decodePeaks(file, BUCKETS).then((peaks) => {
      if (live) setState({ file, peaks })
    })
    return () => {
      live = false
    }
  }, [file])

  const peaks = state && state.file === file ? state.peaks : undefined
  useEffect(() => {
    const c = canvas.current
    const ctx = c?.getContext("2d")
    if (!c || !ctx || !peaks) return
    ctx.clearRect(0, 0, c.width, c.height)
    ctx.fillStyle = getComputedStyle(c).color
    const w = c.width / peaks.length
    peaks.forEach((p, i) => {
      const h = Math.max(1, p * c.height)
      ctx.fillRect(i * w, (c.height - h) / 2, Math.max(1, w - 1), h)
    })
  }, [peaks])

  if (peaks === undefined) return <p className="text-xs text-muted-foreground">파형을 그리는 중입니다.</p>
  if (peaks === null) {
    return (
      <p className="text-xs text-muted-foreground" data-testid="waveform-unavailable">
        이 파일은 파형을 그리지 못합니다. 재생은 됩니다.
      </p>
    )
  }
  return (
    <canvas
      ref={canvas}
      width={600}
      height={72}
      data-testid="waveform"
      aria-label="음성 파형"
      className="h-[72px] w-full rounded-lg border border-border text-primary"
    />
  )
}

export function AudioField(props: FilePartProps) {
  const { field, file } = props
  const url = useObjectUrl(file)
  const [dur, setDur] = useState<{ url: string; sec: number } | null>(null)
  const seconds = dur && dur.url === url ? dur.sec : null
  const tooLong = seconds !== null && field.maxSeconds !== undefined && seconds > field.maxSeconds

  return (
    <FilePicker {...props}>
      {url && file ? (
        <div className="flex flex-col gap-1.5">
          <audio
            controls
            src={url}
            data-testid="audio-player"
            className="w-full"
            onLoadedMetadata={(e) => {
              const d = e.currentTarget.duration
              if (Number.isFinite(d)) setDur({ url, sec: d })
            }}
          />
          {seconds !== null ? (
            <p className="text-xs text-muted-foreground" data-testid="audio-duration">
              길이 {seconds.toFixed(1)}초{field.maxSeconds !== undefined ? ` · 모델이 받는 최대 ${field.maxSeconds}초` : ""}
            </p>
          ) : null}
          {tooLong ? (
            <p className="text-xs text-amber-700 dark:text-amber-400" data-testid="audio-too-long">
              길이가 모델이 받는 최대 {field.maxSeconds}초를 넘습니다.
            </p>
          ) : null}
          <Waveform file={file} />
        </div>
      ) : null}
    </FilePicker>
  )
}
