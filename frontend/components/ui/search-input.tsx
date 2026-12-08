"use client"

// 화면의 모든 검색 칸(0241). 단추 없이 치는 대로 onSearch 를 부른다 — 규칙은 lib/search/live-search.ts.
import { Search } from "lucide-react"
import { useEffect, useRef, useState, type ComponentProps } from "react"

import { Input } from "@/components/ui/input"
import { createLiveSearch } from "@/lib/search/live-search"
import { cn } from "@/lib/utils"

const trim = (text: string) => text.trim()

type SearchInputProps = Omit<ComponentProps<typeof Input>, "value" | "defaultValue" | "onChange" | "type"> & {
  /** 지금 걸러진 글. 바깥(초기화 단추 · 주소)에서 바뀌면 칸도 따라간다. */
  value: string
  onSearch: (query: string) => void
  /** Enter 를 눌렀을 때 더 할 일(결과 자리로 내려가기 등). */
  onEnter?: () => void
  /** 보내기 전 글 손질. 처음 한 번만 읽는다. */
  normalize?: (text: string) => string
  wrapperClassName?: string
  /** 멈춤(ms). 받아 둔 목록을 거르는 칸은 0(치는 즉시) · 서버에 묻는 칸(홈 · Hub 목록)만 LIVE_SEARCH_DELAY_MS 를 넘긴다(0241 · 검수 46). */
  delayMs?: number
}

export function SearchInput({ value, onSearch, onEnter, normalize = trim, wrapperClassName, className, onKeyDown, delayMs = 0, ...props }: SearchInputProps) {
  const [text, setText] = useState(value)
  const composing = useRef(false)
  const send = useRef(onSearch)
  const [live] = useState(() => createLiveSearch({ initial: value, normalize, delayMs, send: (q) => send.current(q) }))

  const input = useRef<HTMLInputElement>(null)
  const seen = useRef(value)

  useEffect(() => {
    send.current = onSearch
  })
  // 바깥 값이 실제로 바뀐 때만 받는다. 처음 붙을 때 받으면 방금 친 글을 덮고 보내려던 것을 버린다.
  useEffect(() => {
    if (seen.current === value) return
    seen.current = value
    const next = live.receive(value)
    if (next !== null) setText(next)
  }, [live, value])
  // 화면 스크립트가 붙기 전에 친 글(칸에는 있는데 아직 모르는 글)은 이어받아 찾는다.
  useEffect(() => {
    const typed = input.current?.value
    if (typed === undefined || typed === seen.current) return
    setText(typed)
    live.change(typed, false)
  }, [live])
  useEffect(() => live.cancel, [live])

  return (
    <div className={cn("relative", wrapperClassName)}>
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        {...props}
        ref={input}
        value={text}
        className={cn("pl-9", className)}
        onChange={(e) => {
          setText(e.target.value)
          live.change(e.target.value, composing.current)
        }}
        onCompositionStart={() => {
          composing.current = true
        }}
        onCompositionEnd={(e) => {
          composing.current = false
          live.change(e.currentTarget.value, false)
        }}
        onKeyDown={(e) => {
          onKeyDown?.(e)
          if (e.key !== "Enter") return
          live.submit(e.currentTarget.value)
          onEnter?.()
        }}
      />
    </div>
  )
}
