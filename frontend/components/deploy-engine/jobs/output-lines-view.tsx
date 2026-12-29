"use client"

import { memo, useLayoutEffect, useRef, useState } from "react"

import { copyText } from "@/lib/works/copy-text"
import { CHUNK_LINES, chunksOf, isErrorLine, isOmitMarker, lineNumber, lineText, plainText, timeOf, type OutputLine } from "@/lib/training/output-lines"

// 이 안쪽이면 맨 아래를 보고 있는 것으로 본다.
const BOTTOM_PX = 8
// 한 줄 높이(leading-5)
const LINE_PX = 20

// 200줄 묶음. 앞 묶음은 줄이 늘어도 다시 그리지 않고, 꽉 찬 묶음은 안 보일 때 브라우저가 배치를 건너뛴다.
// 늘고 있는 마지막 묶음은 늘 배치한다 — 크기를 어림하면 맨 아래 따라가기가 어긋난다.
const Chunk = memo(
  function Chunk({ lines, omitAt, dropped, testIdPrefix }: { lines: OutputLine[]; omitAt: number | null; dropped: number; testIdPrefix: string }) {
    return (
      <ul style={lines.length === CHUNK_LINES ? { contentVisibility: "auto", containIntrinsicSize: `auto ${CHUNK_LINES * LINE_PX}px` } : undefined}>
        {lines.map((l) =>
          isOmitMarker(l) ? (
            <li key={l.seq} data-testid={`${testIdPrefix}-line`} data-seq={l.seq} className="py-1 text-center font-sans text-amber-300">
              {lineText(l, dropped)}
            </li>
          ) : (
            <li
              key={l.seq}
              data-testid={`${testIdPrefix}-line`}
              data-seq={l.seq}
              className={`flex gap-3 px-3 hover:bg-white/5 ${isErrorLine(l) ? "bg-red-500/15 text-red-300" : l.origin === "engine" ? "text-slate-400" : "text-slate-100"}`}
            >
              <span aria-hidden className="w-10 shrink-0 select-none text-right tabular-nums text-slate-500">{lineNumber(l, omitAt)}</span>
              <span className="shrink-0 select-none tabular-nums text-slate-400">{timeOf(l.at)}</span>
              <span className="min-w-0 whitespace-pre-wrap [overflow-wrap:anywhere] [tab-size:2]">{lineText(l, dropped)}</span>
            </li>
          ),
        )}
      </ul>
    )
  },
  // 줄은 순번 순으로만 늘므로 처음 · 끝 순번과 수가 같으면 같은 묶음이다. 생략 수는 생략 줄이 든 묶음만 본다.
  (a, b) =>
    a.testIdPrefix === b.testIdPrefix &&
    a.omitAt === b.omitAt &&
    a.lines.length === b.lines.length &&
    a.lines[0].seq === b.lines[0].seq &&
    a.lines[a.lines.length - 1].seq === b.lines[b.lines.length - 1].seq &&
    (a.dropped === b.dropped || !b.lines.some(isOmitMarker)),
)

// 로그 칸(사람 12-29 「로그가 나오는 부분을 더 잘 보이도록」). 어두운 바탕에 줄 번호 · 시각 · 글을 나란히 두고, 오류 줄은 붉게 보인다.
// 줄 수만큼 커지다가 정한 높이에서 멈추고, 「크게 보기」 로 늘린다. 맨 아래를 보고 있을 때만 새 줄을 따라 내려간다.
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
  const content = useRef<HTMLDivElement>(null)
  const follow = useRef(true)
  const lastTop = useRef(0)
  const [big, setBig] = useState(false)
  const [copied, setCopied] = useState<string | null>(null)

  const down = () => {
    const el = box.current
    if (el && follow.current) el.scrollTop = el.scrollHeight
  }
  useLayoutEffect(down, [lines, big])
  // 글꼴이 늦게 실리거나 창 폭이 바뀌면 줄이 다시 꺾여 높이가 달라진다. 그때도 맨 아래를 지킨다.
  useLayoutEffect(() => {
    if (!content.current) return
    const seen = new ResizeObserver(down)
    seen.observe(content.current)
    return () => seen.disconnect()
  }, [])

  const omitAt = lines.find(isOmitMarker)?.seq ?? null
  const button = "rounded px-2 py-1 text-xs text-slate-300 hover:bg-white/10 hover:text-white"
  return (
    <div className="min-w-0 overflow-hidden rounded-lg bg-slate-950 ring-1 ring-slate-800">
      <div className="flex items-center justify-end gap-1 border-b border-slate-800 px-2 py-1">
        {copied && (
          <span role="status" className="mr-1 text-xs text-slate-400">
            {copied}
          </span>
        )}
        <button type="button" className={button} onClick={async () => setCopied((await copyText(plainText(lines, dropped))) === "failed" ? "복사하지 못했습니다" : "복사했습니다")}>
          전체 복사
        </button>
        <button type="button" className={button} aria-pressed={big} onClick={() => setBig(!big)} data-testid={`${testIdPrefix}-size`}>
          {big ? "작게 보기" : "크게 보기"}
        </button>
      </div>
      <div
        ref={box}
        className={`${big ? "max-h-[80vh]" : "max-h-96"} overflow-y-auto py-2 font-mono text-[13px] leading-5`}
        data-testid={`${testIdPrefix}-lines`}
        tabIndex={0}
        aria-label={ariaLabel}
        onScroll={(e) => {
          const el = e.currentTarget
          // 위로 올렸을 때만 따라가기를 멈춘다. 높이만 늘어난 것은 사람이 올린 것이 아니다.
          if (el.scrollHeight - el.scrollTop - el.clientHeight <= BOTTOM_PX) follow.current = true
          else if (el.scrollTop < lastTop.current) follow.current = false
          lastTop.current = el.scrollTop
        }}
      >
        <div ref={content}>
          {chunksOf(lines, CHUNK_LINES).map((c) => (
            <Chunk key={c[0].seq} lines={c} omitAt={omitAt} dropped={dropped} testIdPrefix={testIdPrefix} />
          ))}
        </div>
      </div>
    </div>
  )
}
