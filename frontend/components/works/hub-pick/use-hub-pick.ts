"use client"

import { useEffect, useMemo, useState } from "react"

import { getHubEnvironment, listHubInstances, type HubItem } from "@/lib/register/hub-client"
import { latestOnly, listViewOf, SEARCH_DELAY_MS, treeViewOf, type ListView, type TreeView } from "@/lib/works/hub-pick"

const search = (q: string) => listHubInstances({ q: q.trim(), includeDeleted: false, limit: 50, offset: 0 })
const tree = (instanceKey: number) => getHubEnvironment(instanceKey)

/** 찾기 칸 · 목록 · 열어 둔 AAS 의 상태. 첫 목록은 화면이 뜨면 읽는다. */
export function useHubPick() {
  const [query, setQuery] = useState("")
  const [list, setList] = useState<ListView>({ kind: "loading" })
  const [opened, setOpened] = useState<{ item: HubItem; view: TreeView } | null>(null)

  const searcher = useMemo(() => latestOnly(search), [])
  const loader = useMemo(() => latestOnly(tree), [])

  const ask = (q: string, delayMs: number) =>
    searcher.run(q, delayMs, { start: () => setList({ kind: "loading" }), done: (answer) => setList(listViewOf(answer)) })

  useEffect(() => {
    searcher.run("", 0, { done: (answer) => setList(listViewOf(answer)) })
    return () => {
      searcher.cancel()
      loader.cancel()
    }
  }, [searcher, loader])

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
