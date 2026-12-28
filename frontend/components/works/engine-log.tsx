"use client"

// 엔진 로그 보기. 학습(진행 중 · 끝난 뒤 · 기록 쪽)과 큰 추론이 같이 쓴다. 줄마다 시각 · 출처 이름표 · 본문(그대로).
// 타이머를 쓰지 않는다 — 새 줄이 오면 줄 수가 바뀌는 때 한 번 끝으로 가고, 사람이 위로 올려 보면 자리를 지키며 새 줄만 센다.
import { useLayoutEffect, useMemo, useRef, useState } from "react"

import { atBottom, copyTextOf, foldOf, followStep, notesOf, rowsOf, unseenText, type LogKind } from "@/lib/training/engine-log"
import type { OutputState } from "@/lib/training/output-lines"
import { cn } from "@/lib/utils"
import { copyText } from "@/lib/works/copy-text"

const TONE: Record<string, string> = {
  engine: "bg-primary/10 text-primary",
  container: "bg-success/10 text-success",
  build: "bg-warning/15 text-warning-foreground",
  trial: "bg-success/10 text-success",
}
const NOUN: Record<LogKind, string> = { train: "학습 로그", inference: "추론 로그", prep: "준비 로그" }

/** 준비 로그의 JSON 한 줄(모델 서버가 남긴 영어 기록). 본문은 접어 둔다 — 복사에는 그대로 들어간다. */
const isJsonLine = (text: string): boolean => {
  if (!text.trimStart().startsWith("{")) return false
  try {
    JSON.parse(text)
    return true
  } catch {
    return false
  }
}

type PaneProps = {
  logs: OutputState
  kind: LogKind
  /** 새 줄이 오면 끝으로 따라간다(돌고 있는 동안). 아니면 처음부터 보인다. */
  follow: boolean
  /** 높이 상한(보이는 줄 수 쯤). */
  height: string
  copy?: boolean
}

function Pane({ logs, kind, follow, height, copy = false }: PaneProps) {
  const rows = useMemo(() => rowsOf(logs, kind), [logs, kind])
  const notes = notesOf(logs)
  const box = useRef<HTMLDivElement>(null)
  const following = useRef(true)
  const shown = useRef(0)
  const [unseen, setUnseen] = useState(0)
  const [copied, setCopied] = useState<"idle" | "done" | "failed">("idle")

  // 줄 수가 바뀔 때만: 끝에 있으면 따라가고, 위로 올라가 있으면 새 줄만 센다.
  useLayoutEffect(() => {
    if (!follow) return
    const prevCount = shown.current
    shown.current = rows.length
    const step = followStep({ following: following.current, unseen: 0, prevCount, nextCount: rows.length })
    if (step.scroll && box.current) box.current.scrollTop = box.current.scrollHeight
    setUnseen((u) => followStep({ following: following.current, unseen: u, prevCount, nextCount: rows.length }).unseen)
  }, [rows.length, follow])

  const onScroll = (e: React.UIEvent<HTMLDivElement>) => {
    if (!follow) return
    const el = e.currentTarget
    const at = atBottom(el.scrollTop, el.clientHeight, el.scrollHeight)
    following.current = at
    if (at) setUnseen(0)
  }
  const toEnd = () => {
    if (box.current) box.current.scrollTop = box.current.scrollHeight
    following.current = true
    setUnseen(0)
  }
  const copyAll = () => {
    const text = copyTextOf(logs, kind)
    void copyText(text).then((outcome) => setCopied(outcome === "failed" ? "failed" : "done"))
  }

  return (
    <div className="flex flex-col gap-2">
      {notes.map((n) => <p key={n} className="text-sm text-muted-foreground">{n}</p>)}
      {copy ? (
        <div className="flex items-center gap-3">
          <button type="button" onClick={copyAll} className="rounded-lg border border-border px-3 py-1.5 text-sm font-semibold hover:bg-muted">전체 복사</button>
          {copied === "done" ? <span role="status" className="text-sm text-muted-foreground">복사했어요</span> : null}
          {copied === "failed" ? <span role="status" className="text-sm text-destructive">복사하지 못했어요</span> : null}
        </div>
      ) : null}
      <div ref={box} onScroll={onScroll} role="log" aria-label={NOUN[kind]} tabIndex={0} className={cn("overflow-auto rounded-lg bg-muted/60 p-3 font-mono text-xs leading-5", height)}>
        <ol className="flex flex-col">
          {rows.map((r) => (
            <li key={r.seq} data-origin={r.origin} className="flex items-start gap-2">
              {r.time ? <span className="shrink-0 tabular-nums text-muted-foreground">{r.time}</span> : null}
              <span className={cn("shrink-0 rounded px-1.5 font-sans text-[11px] leading-5", TONE[r.origin] ?? "bg-muted text-muted-foreground")}>{r.badge}</span>
              {kind === "prep" && isJsonLine(r.text) ? (
                <details className="min-w-0">
                  <summary className="cursor-pointer font-sans text-muted-foreground">자세히</summary>
                  <span className="whitespace-pre-wrap break-all">{r.text}</span>
                </details>
              ) : (
                <span className={cn("min-w-0 whitespace-pre-wrap break-words", r.omitted && "italic text-muted-foreground")}>{r.text}</span>
              )}
            </li>
          ))}
        </ol>
      </div>
      {follow && unseen > 0 ? (
        <button type="button" onClick={toEnd} className="self-start rounded-full bg-primary px-3 py-1 text-sm font-semibold text-primary-foreground hover:bg-primary/90">{unseenText(unseen)}</button>
      ) : null}
    </div>
  )
}

/** 돌고 있는 일의 로그. 늘 펼쳐 있고, 새 줄을 따라간다(약 16줄 높이). */
export function EngineLogLive({ logs, kind }: { logs: OutputState; kind: LogKind }) {
  return <Pane logs={logs} kind={kind} follow height="max-h-80" />
}

/**
 * 끝난 일(또는 큰 추론)의 접힌 로그. 처음에는 닫혀 있고 「학습 로그 (n줄)」 한 줄이다. 열면 약 24줄 높이로 스크롤된다.
 * logs: undefined = 이 출처는 줄을 주지 않음 → 그리지 않음. null = 읽지 못함.
 * live: 아직 도는 중이면 열어 둔 채 새 줄을 따라가고, 읽지 못했다 · 없다는 말은 끝난 뒤에만 한다.
 */
export function EngineLogFold({ logs, kind, live = false, defaultOpen = false }: { logs: OutputState | null | undefined; kind: LogKind; live?: boolean; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen)
  const fold = foldOf(logs, kind)
  if (fold.kind === "hidden") return null
  if (fold.kind === "message") return live ? null : <p role="status" className="text-[15px] text-muted-foreground">{fold.text}</p>
  if (!logs) return null
  return (
    <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)} className="rounded-xl border border-border p-5">
      <summary className="cursor-pointer font-semibold">{fold.summary}</summary>
      {open ? (
        <div className="mt-4">
          <Pane logs={logs} kind={kind} follow={live} height={live ? "max-h-80" : "max-h-[30rem]"} copy />
        </div>
      ) : null}
    </details>
  )
}
