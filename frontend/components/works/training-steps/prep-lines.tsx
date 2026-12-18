import { CheckCircle2, Circle, CircleAlert, LoaderCircle } from "lucide-react"

import { genericLine, humanLines, koreanOr } from "@/lib/text/plain-issue"
import type { PrepLine, PrepOp, PrepProblem } from "@/lib/works/train/prep-state"

/** 엔진이 돌려준 줄별 진행. 실제 응답을 받은 만큼만 「끝」 으로 그린다. */
export function PrepLines({ lines, op }: { lines: PrepLine[]; op: PrepOp }) {
  const mine = lines.filter((l) => l.op === op)
  if (mine.length === 0) return null
  return (
    <ol aria-label="진행 줄" aria-live="polite" className="flex flex-col gap-2">
      {mine.map((l) => (
        <li key={l.key} className="flex items-center gap-3 text-[15px]">
          {l.status === "done" ? (
            <CheckCircle2 aria-hidden className="size-5 shrink-0 text-success" />
          ) : l.status === "running" ? (
            <LoaderCircle aria-hidden className="size-5 shrink-0 animate-spin text-primary" />
          ) : l.status === "failed" ? (
            <CircleAlert aria-hidden className="size-5 shrink-0 text-destructive" />
          ) : (
            <Circle aria-hidden className="size-5 shrink-0 text-muted-foreground" />
          )}
          <span className={l.status === "waiting" ? "text-muted-foreground" : "font-medium"}>{l.label}</span>
          {l.detail ? <span className="text-sm tabular-nums text-muted-foreground">{l.detail}</span> : null}
        </li>
      ))}
    </ol>
  )
}

/** 엔진이 막은 까닭. 글은 엔진이 준 그대로 싣되, 영어 코드는 화면에 내지 않는다(data-problem-code 에만). */
export function PrepProblemBox({ problem }: { problem: PrepProblem }) {
  return (
    <div role="alert" data-problem-code={problem.code} className="flex flex-col gap-2 rounded-lg bg-destructive/10 p-3 text-[15px] text-destructive">
      <p>
        {koreanOr(problem.message, genericLine(true))}
      </p>
      {problem.issues.length > 0 ? (
        <ul aria-label="엔진이 막은 까닭" className="list-disc space-y-1 pl-5 text-sm">
          {humanLines(problem.issues).map((line, i) => (
            <li key={i}>{line}</li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
