"use client"

import { useEffect, useMemo, useState } from "react"

import type { HubAnswer, HubEnvironment, HubItem, HubList } from "@/lib/data-source/contract"
import { latestOnly, listViewOf, SEARCH_DELAY_MS, treeViewOf, type ListView, type TreeView } from "@/lib/works/register-hub-pick"

export type HubQuestions = {
  search: (q: string) => Promise<HubAnswer<HubList>>
  tree: (instanceKey: number) => Promise<HubAnswer<HubEnvironment | null>>
}

/** 찾기 칸 · 목록 · 열어 둔 AAS 의 상태. 첫 목록은 페이지가 읽어 `initial` 로 준다. */
export function useHubPick(initial: HubAnswer<HubList>, { search, tree }: HubQuestions) {
  const [query, setQuery] = useState("")
  const [list, setList] = useState<ListView>(() => listViewOf(initial))
  const [opened, setOpened] = useState<{ item: HubItem; view: TreeView } | null>(null)

  const searcher = useMemo(() => latestOnly(search), [search])
  const loader = useMemo(() => latestOnly(tree), [tree])
  useEffect(
    () => () => {
      searcher.cancel()
      loader.cancel()
    },
    [searcher, loader],
  )

  const ask = (q: string, delayMs: number) =>
    searcher.run(q, delayMs, { start: () => setList({ kind: "loading" }), done: (answer) => setList(listViewOf(answer)) })

  return {
    query,
    list,
    opened,
    type: (q: string) => {
      setQuery(q)
      ask(q, q.trim() ? SEARCH_DELAY_MS : 0)
    },
    retryList: () => ask(query, 0),
    open: (item: HubItem) => {
      setOpened({ item, view: { kind: "loading" } })
      loader.run(item.instance_key, 0, { done: (answer) => setOpened({ item, view: treeViewOf(answer) }) })
    },
  }
}
