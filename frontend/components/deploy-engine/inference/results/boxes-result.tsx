"use client"

import { useState } from "react"

import { useObjectUrl } from "@/hooks/use-object-url"
import { parseBoxes, toPixelBoxes } from "@/lib/inference/box-format"

import { JsonResult } from "./json-result"
import { PERCENT_NOTE_NO_CSV, RoundingNote } from "./rounding-note"
import type { ResultPartProps } from "./types"

const pct = (s: number | null) => (s === null ? "" : `${(s * 100).toFixed(1)}%`)

// 상자 결과. 이번 실행에서 보낸 이미지가 있으면 그 위에 그리고, 없으면 값만 보인다.
export function BoxesResult({ value, inputFile }: ResultPartProps) {
  const url = useObjectUrl(inputFile)
  const [size, setSize] = useState<{ url: string; w: number; h: number } | null>(null)
  const parsed = parseBoxes(value)

  if (!parsed.ok) {
    return (
      <div className="flex flex-col gap-2">
        <p data-testid="output-shape-note" className="text-xs text-muted-foreground">
          결과 모양이 모델의 출력 정보와 달라 받은 그대로 보입니다.
        </p>
        <JsonResult value={value} />
      </div>
    )
  }

  const natural = size && size.url === url ? size : null
  const drawn = natural ? toPixelBoxes(parsed, natural.w, natural.h) : []
  const stroke = Math.max(2, Math.round((natural?.w ?? 640) / 300))

  return (
    <div className="flex flex-col gap-2" data-testid="result-boxes">
      {url ? (
        <div className="relative w-fit max-w-full">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={url}
            alt="상자를 그린 입력 이미지"
            className="block max-h-96 max-w-full rounded-lg border border-border"
            onLoad={(e) => setSize({ url, w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
          />
          {natural ? (
            <svg viewBox={`0 0 ${natural.w} ${natural.h}`} className="absolute inset-0 size-full" data-testid="boxes-overlay">
              {drawn.map((b, i) => (
                <g key={i} data-testid="box-drawn">
                  <rect
                    x={Math.min(b.x1, b.x2)}
                    y={Math.min(b.y1, b.y2)}
                    width={Math.abs(b.x2 - b.x1)}
                    height={Math.abs(b.y2 - b.y1)}
                    fill="none"
                    stroke="var(--destructive)"
                    strokeWidth={stroke}
                  />
                  <text
                    x={Math.min(b.x1, b.x2)}
                    y={Math.max(stroke * 5, Math.min(b.y1, b.y2) - stroke)}
                    fill="var(--destructive)"
                    fontSize={stroke * 5}
                    fontWeight={700}
                    stroke="white"
                    strokeWidth={stroke / 2}
                    paintOrder="stroke"
                  >
                    {`${b.label} ${pct(b.score)}`.trim()}
                  </text>
                </g>
              ))}
            </svg>
          ) : null}
        </div>
      ) : (
        <p className="text-xs text-muted-foreground" data-testid="no-input-file">
          보낸 이미지 파일이 이 화면에 없어 상자를 그리지 못합니다. 값만 보입니다.
        </p>
      )}
      {parsed.boxes.length === 0 ? (
        <p className="text-sm text-muted-foreground">검출된 상자가 없습니다.</p>
      ) : (
        <ul className="flex flex-col gap-0.5 text-xs" data-testid="box-list">
          {parsed.boxes.map((b, i) => (
            <li key={i} className="font-mono" title={`score ${b.score ?? "-"} · ${[b.x1, b.y1, b.x2, b.y2].join(", ")}`}>
              {i + 1}. {b.label || "(이름 없음)"} {pct(b.score)} · {[b.x1, b.y1, b.x2, b.y2].map((n) => Number(n.toFixed(3))).join(", ")}
              {parsed.relative ? " (이미지 대비 비율)" : ""}
            </li>
          ))}
        </ul>
      )}
      {parsed.boxes.length > 0 ? (
        <RoundingNote>{`${PERCENT_NOTE_NO_CSV} 좌표는 소수 셋째 자리까지만 보입니다.`}</RoundingNote>
      ) : null}
    </div>
  )
}
