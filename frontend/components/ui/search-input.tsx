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
}

export function SearchInput({ value, onSearch, onEnter, normalize = trim, wrapperClassName, className, onKeyDown, ...props }: SearchInputProps) {
  const [text, setText] = useState(value)
  const composing = useRef(false)
  const send = useRef(onSearch)
  const [live] = useState(() => createLiveSearch({ initial: value, normalize, send: (q) => send.current(q) }))

  useEffect(() => {
    send.current = onSearch
  })
  useEffect(() => {
    const next = live.receive(value)
    if (next !== null) setText(next)
  }, [live, value])
  useEffect(() => live.cancel, [live])

  return (
    <div className={cn("relative", wrapperClassName)}>
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        {...props}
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
