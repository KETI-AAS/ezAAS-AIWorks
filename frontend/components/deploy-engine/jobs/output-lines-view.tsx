"use client"

import { memo, useLayoutEffect, useRef } from "react"

import { CHUNK_LINES, chunksOf, isOmitMarker, lineText, timeOf, type OutputLine } from "@/lib/training/output-lines"

// 이 안쪽이면 맨 아래를 보고 있는 것으로 본다.
const BOTTOM_PX = 8

// 200줄 묶음. 앞 묶음은 줄이 늘어도 다시 그리지 않고, 꽉 찬 묶음은 안 보일 때 브라우저가 배치를 건너뛴다.
// 늘고 있는 마지막 묶음은 늘 배치한다 — 크기를 어림하면 맨 아래 따라가기가 어긋난다.
const Chunk = memo(
  function Chunk({ lines, dropped, testIdPrefix }: { lines: OutputLine[]; dropped: number; testIdPrefix: string }) {
    return (
      <ul style={lines.length === CHUNK_LINES ? { contentVisibility: "auto", containIntrinsicSize: `auto ${CHUNK_LINES * 16}px` } : undefined}>
        {lines.map((l) => (
          <li
            key={l.seq}
            data-testid={`${testIdPrefix}-line`}
            data-seq={l.seq}
            className={`whitespace-pre-wrap break-all ${isOmitMarker(l) ? "py-1 text-center font-sans text-warning-strong" : l.origin === "engine" ? "text-muted-foreground" : ""}`}
          >
            {isOmitMarker(l) ? null : <span className="mr-2 text-muted-foreground/70">{timeOf(l.at)}</span>}
            {lineText(l, dropped)}
          </li>
        ))}
      </ul>
    )
  },
  // 줄은 순번 순으로만 늘므로 처음 · 끝 순번과 수가 같으면 같은 묶음이다. 생략 수는 생략 줄이 든 묶음만 본다.
  (a, b) =>
    a.testIdPrefix === b.testIdPrefix &&
    a.lines.length === b.lines.length &&
    a.lines[0].seq === b.lines[0].seq &&
    a.lines[a.lines.length - 1].seq === b.lines[b.lines.length - 1].seq &&
    (a.dropped === b.dropped || !b.lines.some(isOmitMarker)),
)

// 줄 칸. 고정 높이 안에서 줄을 보이고, 맨 아래를 보고 있을 때만 새 줄을 따라 내려간다.
// 이름표는 `${testIdPrefix}-lines` · `${testIdPrefix}-line`(학습: train-output, 추론: job-log).
export function OutputLinesView({
  lines,
  dropped,
  testIdPrefix,
  ariaLabel,
}: {
  lines: OutputLine[]
  dropped: number
  testIdPrefix: string
  ariaLabel: string
}) {
  const box = useRef<HTMLDivElement>(null)
  const follow = useRef(true)

  useLayoutEffect(() => {
    const down = () => {
      const el = box.current
      if (el && follow.current) el.scrollTop = el.scrollHeight
    }
    down()
    // 묶음의 어림 크기가 실제로 바뀌는 다음 그리기 뒤에 한 번 더.
    const frame = requestAnimationFrame(down)
    return () => cancelAnimationFrame(frame)
  }, [lines])

  return (
    <div
      ref={box}
      className="h-64 overflow-y-auto rounded-md border border-border bg-muted/30 p-2 font-mono text-xs leading-4"
      data-testid={`${testIdPrefix}-lines`}
      tabIndex={0}
      aria-label={ariaLabel}
      onScroll={(e) => {
        const el = e.currentTarget
        follow.current = el.scrollHeight - el.scrollTop - el.clientHeight <= BOTTOM_PX
      }}
    >
      {chunksOf(lines, CHUNK_LINES).map((c) => (
        <Chunk key={c[0].seq} lines={c} dropped={dropped} testIdPrefix={testIdPrefix} />
      ))}
    </div>
  )
}
