"use client"

import { usePathname, useRouter } from "next/navigation"
import { useEffect, useRef, useState } from "react"

import { useBackgroundJobs } from "@/components/deploy-engine/jobs/background-job-provider"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import {
  baseStateOf,
  breaksOnUnload,
  canArmGuard,
  guardStateOf,
  guardStep,
  isGuardState,
  jobsOfScreen,
  keptState,
  movedState,
  navigatePrompt,
  newPair,
  noteGuardAddress,
  pairFacts,
  pathOf,
  popAction,
  shouldGuardClick,
  staleBaseAddress,
  stillArmed,
  type GuardAddresses,
  type LeavePrompt,
} from "@/lib/jobs/leave-guard"

// 진행 중인 일이 있을 때만 떠나기를 알린다.
//  - 새로고침 · 탭 닫기: 끊기는 일(올리기 · 등록 요청)이 있을 때만 브라우저의 beforeunload 경고(글은 브라우저가 정한다).
//  - 앱 안 이동(링크 · 메뉴): 그 일을 하던 화면을 떠날 때만 화면 안 확인 대화. 브라우저 confirm() 은 쓰지 않는다. 일의 링크(data-leave-guard="skip") · 새 창 · 같은 화면 쪽 이동은 거치지 않는다.
//  - 브라우저 뒤로 가기: 같은 대화(같은 글). popstate 는 막을 수 없어 지키는 동안 같은 주소의 지킴 칸을 역사 맨 위에 하나만 쌓아 두고,
//    뒤로 가기가 그 아래로 내려오면 대화를 연다. 「이동」 은 진짜 한 칸 더 뒤로, 「머무르기」 는 한 칸 앞으로 지킴 칸에 다시 선다.
//    지킴이 끝나도 역사를 움직이지 않는다(그때 떠나던 이동이 끊긴다) — 남은 지킴 칸은 사람이 지나갈 때 건너뛴다.
//    어느 칸에 있고 무엇을 할지는 lib/jobs/leave-guard.ts 의 순수 함수가 정한다(여기는 역사 호출만).
// 같은 칸을 다시 쓰는 일(router.refresh 등)은 모두 history.replaceState 를 지난다 — 한 자리에서 지킴 · 바탕 표시를 지키려고 전역 함수를 감싼다.
// 지킴 칸의 주소만 바뀌면(학습 시작) 그 주소도 여기서 적어 둔다 — 아래 바탕 칸은 거기 닿을 때 이 주소로 맞춘다.
// 창마다 한 번만 감싸고 되돌리지 않는다: Next(16.2.6)도 같은 함수를 감싸므로, 되돌리면 그 사이에 겹친 것을 덮을 수 있다.
const guardAddresses: GuardAddresses = new Map()

function keepMarksOnReplace() {
  const w = window as unknown as { __leaveKeepsMarks?: boolean }
  if (w.__leaveKeepsMarks) return
  const original = window.history.replaceState
  window.history.replaceState = function replaceState(this: History, ...args: Parameters<History["replaceState"]>) {
    let passed = args
    try {
      const kept = keptState(window.history.state, args[0], args[2], window.location.href)
      if (kept !== args[0]) passed = [kept, args[1], args[2]]
    } catch {
      // 우리 계산이 틀려도 원래 호출은 그대로 한다.
    }
    original.apply(this, passed)
    noteGuardAddress(guardAddresses, window.history.state, window.location.href)
  }
  w.__leaveKeepsMarks = true
}

export function LeaveGuard() {
  const { jobs } = useBackgroundJobs()
  const router = useRouter()
  const pathname = usePathname()
  const unloadBreaks = breaksOnUnload(jobs).length > 0 // 새로고침 · 탭 닫기는 정말 끊기는 일이 있을 때만 브라우저 경고
  const prompt = navigatePrompt(jobsOfScreen(jobs, pathname)) // 앱 안 이동 확인 대화의 글 — 이 화면에서 하던 일만
  const guarding = prompt !== null
  const promptRef = useRef(prompt)
  // 대화가 열린 순간의 글을 붙들어 둔다(그 사이 일이 끝나도 글이 흔들리지 않게).
  // href 가 null 이면 브라우저 뒤로 가기가 연 대화. from 은 대화를 연 화면의 경로.
  const [pending, setPending] = useState<{ href: string | null; prompt: LeavePrompt; open: boolean; from: string } | null>(null)
  const guardingRef = useRef(guarding)
  const armedRef = useRef(false) // 지금 지킴 칸에 서 있나
  const armedPathRef = useRef<string | null>(null)
  const ownUntil = useRef(0) // 우리가 부른 history.go 가 일으킬 popstate 를 기다리는 마감(없으면 0)
  const hereRef = useRef<Record<string, unknown> | null>(null) // 지금 서 있는 칸의 state — popstate 때 「떠난 칸」 이 된다

  useEffect(() => {
    promptRef.current = prompt
    guardingRef.current = guarding
  }, [prompt, guarding])

  const ownGo = (delta: number) => {
    ownUntil.current = Date.now() + 1000
    window.history.go(delta)
  }

  // 새로고침 뒤 지킴 칸에 서 있으면 그 칸을 우리 것으로 이어받는다. 저장해 둔 일이 살아나기 전(guarding 꺼짐)에도 그대로 둔다.
  useEffect(() => {
    keepMarksOnReplace()
    hereRef.current = window.history.state
    if (isGuardState(window.history.state)) {
      noteGuardAddress(guardAddresses, window.history.state, window.location.href)
      armedRef.current = true
      armedPathRef.current = window.location.pathname
    }
  }, [])

  // 지키기 시작하면 지금 칸에 바탕 표시를 두고 지킴 칸을 하나 쌓는다. 다른 화면의 칸으로 옮겨 갔으면 옛 칸은 더 우리 것이 아니다.
  useEffect(() => {
    const path = window.location.pathname
    armedRef.current = stillArmed({ armed: armedRef.current, samePath: armedPathRef.current === path, state: window.history.state })
    if (armedRef.current) armedPathRef.current = path
    const step = guardStep({ guarding, armed: armedRef.current, canArm: canArmGuard(window.history.state) })
    if (step === "push") {
      const state = window.history.state
      const pair = newPair()
      window.history.replaceState(baseStateOf(state, pair), "", window.location.href)
      window.history.pushState(guardStateOf(state, pair), "", window.location.href)
      noteGuardAddress(guardAddresses, window.history.state, window.location.href)
      armedRef.current = true
      armedPathRef.current = window.location.pathname
    }
    hereRef.current = window.history.state // 링크 이동 · 쌓기 뒤에 서 있는 칸
  }, [guarding, pathname])

  // 화면이 바뀌면 뒤로 가기 대화는 닫는다(다른 화면에 남지 않게). 라우터가 대화를 연 화면의 경로를 뒤늦게 따라온 것은 바뀐 것이 아니다.
  useEffect(() => {
    setPending((p) => (p && p.open && p.from !== pathname ? { ...p, open: false } : p))
  }, [pathname])

  useEffect(() => {
    const onPop = (e: PopStateEvent) => {
      // 바탕 칸에 옛 주소가 남아 있으면 먼저 맞춘다 — 두면 화면은 그대로인데 주소만 옛것이 된다.
      const address = staleBaseAddress(guardAddresses, e.state, window.location.href)
      if (address !== null) window.history.replaceState(movedState(e.state), "", address)
      const own = ownUntil.current > Date.now()
      ownUntil.current = 0
      const facts = pairFacts(hereRef.current, e.state)
      const { tagged } = facts
      hereRef.current = e.state
      if (own) {
        // 우리가 부른 이동: 도착한 칸이 지킴 칸인지로 서 있는 자리를 다시 안다.
        armedRef.current = tagged
        if (tagged) armedPathRef.current = window.location.pathname
        return
      }
      const act = popAction({ guarding: guardingRef.current, armed: armedRef.current, own: false, ...facts })
      if (act === "ask") {
        // 지킴 칸에서 한 칸 내려왔다. 이미 내려온 칸은 같은 화면이다 — 대화를 연다.
        armedRef.current = false
        const current = promptRef.current
        if (current) setPending({ href: null, prompt: current, open: true, from: window.location.pathname })
      } else if (act === "arm") {
        // 앞으로 가기 등으로 지킴 칸에 다시 섰다. 열려 있던 뒤로 가기 대화는 닫는다.
        armedRef.current = true
        armedPathRef.current = window.location.pathname
        setPending((p) => (p && p.href === null && p.open ? { ...p, open: false } : p))
      } else if (act === "remove") {
        armedRef.current = false
        ownGo(-1)
      } else if (act === "forward") {
        // 지금은 지킴 칸에 서 있다. 앞에 칸이 없으면 그대로 머문다(같은 화면이다).
        armedRef.current = true
        armedPathRef.current = window.location.pathname
        const nav = (window as unknown as { navigation?: { canGoForward?: boolean } }).navigation
        if (nav?.canGoForward !== false) ownGo(1)
      } else {
        armedRef.current = tagged
      }
    }
    window.addEventListener("popstate", onPop)
    return () => window.removeEventListener("popstate", onPop)
  }, [])

  useEffect(() => {
    if (!unloadBreaks) return
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ""
    }
    window.addEventListener("beforeunload", onBeforeUnload)
    return () => window.removeEventListener("beforeunload", onBeforeUnload)
  }, [unloadBreaks])

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const current = promptRef.current
      if (!current || !(e.target instanceof Element)) return
      const a = e.target.closest("a[href]")
      if (!(a instanceof HTMLAnchorElement)) return
      const guard = shouldGuardClick({
        href: a.href,
        current: window.location.href,
        button: e.button,
        modified: e.metaKey || e.ctrlKey || e.shiftKey || e.altKey,
        target: a.target,
        download: a.hasAttribute("download"),
        skip: a.dataset.leaveGuard === "skip",
      })
      if (!guard) return
      // Next 의 링크가 보기 전에(문서 캡처 단계) 막고 사람에게 묻는다.
      e.preventDefault()
      e.stopPropagation()
      setPending({ href: a.href, prompt: current, open: true, from: window.location.pathname })
    }
    document.addEventListener("click", onClick, true)
    return () => document.removeEventListener("click", onClick, true)
  }, [])

  // 닫는 동안에도 글을 남겨 사라지는 움직임 중에 비지 않게 한다.
  const close = () => setPending((p) => (p ? { ...p, open: false } : p))
  const stay = () => {
    const fromBack = pending?.href === null && pending.open
    close()
    // 뒤로 가기에서 머무르기: 한 칸 앞(지킴 칸)으로 돌아 선다. 칸을 새로 쌓지 않는다. 그 사이 지킴이 끝났으면 그대로 둔다.
    if (fromBack && guardingRef.current && !armedRef.current) ownGo(1)
  }
  const go = () => {
    const p = pending
    close()
    if (!p) return
    if (p.href === null) {
      // 뒤로 가기에서 이동: 이미 지킴 칸 아래에 서 있으니 한 칸 더 뒤로 가면 진짜 뒤로 간다.
      ownGo(-1)
      return
    }
    const to = pathOf(p.href)
    // 지킴 칸에 서 있으면 그 칸을 가려던 화면으로 바꾼다 — 옛 지킴 칸이 남아 쌓이지 않는다.
    // 먼저 history.go(-1) 로 벗어나면 그 popstate 를 Next 가 뒤따라 처리하며 방금 낸 이동을 버린다(그래서 기다릴 popstate 도, 안전망 타이머도 없다).
    if (armedRef.current) router.replace(to)
    else router.push(to)
  }

  return (
    <Dialog open={pending?.open ?? false} onOpenChange={(open) => (open ? undefined : stay())}>
      <DialogContent showCloseButton={false} data-testid="leave-dialog">
        <DialogHeader>
          <DialogTitle>{pending?.prompt.title ?? "다른 화면으로 이동"}</DialogTitle>
          <DialogDescription>{pending?.prompt.message ?? ""}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={stay}>
            머무르기
          </Button>
          <Button variant={pending?.prompt.severe ? "destructive" : "default"} onClick={go}>
            이동
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
