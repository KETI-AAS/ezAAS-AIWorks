"use client"

import { useRef } from "react"

import { useObjectUrl } from "@/hooks/use-object-url"
import { clockText, parseSegments } from "@/lib/inference/box-format"

import { JsonResult } from "./json-result"
import { RoundingNote, TIME_NOTE } from "./rounding-note"
import type { ResultPartProps } from "./types"


// 구간별 글. 이번 실행에서 보낸 음성이 있으면 줄을 눌러 그 구간부터 듣는다.
export function SegmentsResult({ value, inputFile }: ResultPartProps) {
  const url = useObjectUrl(inputFile)
  const audio = useRef<HTMLAudioElement>(null)
  const segments = parseSegments(value)

  if (!segments) {
    return (
      <div className="flex flex-col gap-2">
        <p data-testid="output-shape-note" className="text-xs text-muted-foreground">
          결과 모양이 모델의 출력 정보와 달라 받은 그대로 보입니다.
        </p>
        <JsonResult value={value} />
      </div>
    )
  }

  const seek = (start: number) => {
    const a = audio.current
    if (!a) return
    a.currentTime = start
    void a.play().catch(() => {})
  }

  return (
    <div className="flex flex-col gap-2" data-testid="result-segments">
      {url ? (
        <audio ref={audio} controls src={url} className="w-full" data-testid="segments-audio" />
      ) : (
        <p className="text-xs text-muted-foreground" data-testid="no-input-file">
          보낸 음성 파일이 이 화면에 없어 들으면서 볼 수 없습니다. 값만 보입니다.
        </p>
      )}
      {segments.length === 0 ? (
        <p className="text-sm text-muted-foreground" data-testid="segments-empty">
          찾은 구간이 없습니다.
        </p>
      ) : null}
      <ul className="flex flex-col divide-y divide-border rounded-lg border border-border empty:hidden">
        {segments.map((s, i) => (
          <li key={i}>
            <button
              type="button"
              disabled={!url}
              data-testid="segment-row"
              onClick={() => seek(s.start)}
              className="flex w-full items-baseline gap-3 px-3 py-2 text-left text-sm enabled:hover:bg-muted/50 disabled:cursor-default"
            >
              <span className="shrink-0 font-mono text-xs text-muted-foreground" title={`${s.start} – ${s.end}`}>
                {clockText(s.start)} – {clockText(s.end)}
              </span>
              <span title={s.text ? undefined : String(s.end - s.start)}>{s.text || `${(s.end - s.start).toFixed(1)}초`}</span>
            </button>
          </li>
        ))}
      </ul>
      {segments.length > 0 ? <RoundingNote>{TIME_NOTE}</RoundingNote> : null}
    </div>
  )
}
