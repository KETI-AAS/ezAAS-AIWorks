"use client"

import { memo, useLayoutEffect, useRef } from "react"

import { useTrainOutput, type TrainOutputView } from "@/hooks/use-train-output"
import { CHUNK_LINES, chunksOf, isOmitMarker, lineText, timeOf, type OutputLine } from "@/lib/training/output-lines"

// 이 안쪽이면 맨 아래를 보고 있는 것으로 본다.
const BOTTOM_PX = 8

// 200줄 묶음. 앞 묶음은 줄이 늘어도 다시 그리지 않고, 꽉 찬 묶음은 안 보일 때 브라우저가 배치를 건너뛴다.
// 늘고 있는 마지막 묶음은 늘 배치한다 — 크기를 어림하면 맨 아래 따라가기가 어긋난다.
const Chunk = memo(
  function Chunk({ lines, dropped }: { lines: OutputLine[]; dropped: number }) {
    return (
      <ul style={lines.length === CHUNK_LINES ? { contentVisibility: "auto", containIntrinsicSize: `auto ${CHUNK_LINES * 16}px` } : undefined}>
        {lines.map((l) => (
          <li
            key={l.seq}
            data-testid="train-output-line"
            data-seq={l.seq}
            className={`whitespace-pre-wrap break-all ${isOmitMarker(l) ? "py-1 text-center font-sans text-amber-700" : l.origin === "engine" ? "text-muted-foreground" : ""}`}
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
    a.lines.length === b.lines.length &&
    a.lines[0].seq === b.lines[0].seq &&
    a.lines[a.lines.length - 1].seq === b.lines[b.lines.length - 1].seq &&
    (a.dropped === b.dropped || !b.lines.some(isOmitMarker)),
)

function emptyText(phase: TrainOutputView["phase"]): string {
  if (phase === "loading") return "출력 줄을 읽는 중…"
  if (phase === "expired") return "보존 기간이 지나 줄이 지워졌습니다"
  if (phase === "done") return "프로그램이 남긴 출력 줄이 없습니다."
  return "아직 출력이 없습니다."
}

// 「프로그램 출력」 칸. 학습 프로그램이 찍은 줄(원문 그대로)을 고정 높이 안에서 보인다.
// 맨 아래를 보고 있을 때만 새 줄을 따라 내려간다.
export function TrainOutput({ jobId }: { jobId: number }) {
  const { lines, dropped, truncated, phase, error } = useTrainOutput(jobId)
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
    <section className="flex min-w-0 flex-col gap-1" data-testid="train-output" data-phase={phase}>
      <h4 className="text-sm font-semibold">프로그램 출력</h4>
      <p className="text-xs text-muted-foreground">학습 프로그램이 찍은 줄 그대로입니다. 비밀번호 꼴은 가려지고, 끝난 뒤 30일까지 남습니다.</p>
      {error && (
        <p className="text-xs text-destructive" role="status" data-testid="train-output-error">
          출력 줄을 읽지 못했습니다. {error}
        </p>
      )}
      {lines.length === 0 ? (
        <p className="text-xs text-muted-foreground/70" data-testid="train-output-empty">
          {emptyText(phase)}
        </p>
      ) : (
        <>
          <p className="text-xs text-muted-foreground" data-testid="train-output-count">
            {lines.length}줄{truncated && dropped > 0 ? ` · 가운데 ${dropped}줄 생략` : ""}
          </p>
          <div
            ref={box}
            className="h-64 overflow-y-auto rounded-md border border-border bg-muted/30 p-2 font-mono text-xs leading-4"
            data-testid="train-output-lines"
            tabIndex={0}
            aria-label="프로그램 출력 줄"
            onScroll={(e) => {
              const el = e.currentTarget
              follow.current = el.scrollHeight - el.scrollTop - el.clientHeight <= BOTTOM_PX
            }}
          >
            {chunksOf(lines, CHUNK_LINES).map((c) => (
              <Chunk key={c[0].seq} lines={c} dropped={dropped} />
            ))}
          </div>
        </>
      )}
    </section>
  )
}
