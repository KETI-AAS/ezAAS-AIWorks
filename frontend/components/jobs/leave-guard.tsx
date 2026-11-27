"use client"

import { usePathname, useRouter } from "next/navigation"
import { useEffect, useRef, useState } from "react"

import { useBackgroundJobs } from "@/components/jobs/background-job-provider"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { runningOf } from "@/lib/jobs/activity-store"
import {
  canArmGuard,
  guardStateOf,
  guardStep,
  isGuardState,
  leavePrompt,
  navigatePrompt,
  pathOf,
  popAction,
  shouldGuardClick,
  type LeavePrompt,
} from "@/lib/jobs/leave-guard"

// 진행 중인 일이 있을 때만 떠나기를 알린다.
//  - 새로고침 · 탭 닫기: 브라우저의 beforeunload 경고(글은 브라우저가 정한다).
//  - 앱 안 이동(링크 · 메뉴): 화면 안 확인 대화. 브라우저 confirm() 은 쓰지 않는다. 일의 링크(data-leave-guard="skip") · 새 창 · 같은 화면 쪽 이동은 거치지 않는다.
//  - 브라우저 뒤로 가기: 같은 대화(같은 글). popstate 는 막을 수 없어 지키는 동안 같은 주소의 지킴 칸을 역사 맨 위에 하나만 쌓아 두고,
//    뒤로 가기가 그 아래로 내려오면 대화를 연다. 「이동」 은 진짜 한 칸 더 뒤로, 「머무르기」 는 한 칸 앞으로 지킴 칸에 다시 선다.
//    지킴이 끝나면 지킴 칸을 치운다. 어느 칸에 있고 무엇을 할지는 lib/jobs/leave-guard.ts 의 순수 함수가 정한다(여기는 역사 호출만).
export function LeaveGuard() {
  const { jobs } = useBackgroundJobs()
  const router = useRouter()
  const running = runningOf(jobs)
  const guarding = leavePrompt(running) !== null // 새로고침 · 탭 닫기는 진행 중인 일이 있으면 언제나 브라우저 경고
  const prompt = navigatePrompt(running) // 앱 안 이동 확인 대화의 글
  const promptRef = useRef(prompt)
  // 대화가 열린 순간의 글을 붙들어 둔다(그 사이 일이 끝나도 글이 흔들리지 않게).
  // href 가 null 이면 브라우저 뒤로 가기가 연 대화.
  const [pending, setPending] = useState<{ href: string | null; prompt: LeavePrompt; open: boolean } | null>(null)
  const pathname = usePathname()
  const guardingRef = useRef(guarding)
  const armedRef = useRef(false) // 지금 지킴 칸에 서 있나
  const armedPathRef = useRef<string | null>(null)
  const ownUntil = useRef(0) // 우리가 부른 history.go 가 일으킬 popstate 를 기다리는 마감(없으면 0)
  const afterOwn = useRef<(() => void) | null>(null)

  useEffect(() => {
    promptRef.current = prompt
    guardingRef.current = guarding
  }, [prompt, guarding])

  const ownGo = (delta: number) => {
    ownUntil.current = Date.now() + 1000
    window.history.go(delta)
  }

  // 새로고침 뒤 지킴 칸에 서 있으면 그 칸을 우리 것으로 이어받는다(아래 효과가 필요 없으면 치운다).
  useEffect(() => {
    if (isGuardState(window.history.state)) {
      armedRef.current = true
      armedPathRef.current = window.location.pathname
    }
  }, [])

  // 지키는 동안 지킴 칸을 하나 쌓고, 지킴이 끝나면 치운다. 다른 화면으로 옮겨 갔으면 옛 칸은 더 우리 것이 아니다.
  useEffect(() => {
    if (armedRef.current && armedPathRef.current !== window.location.pathname) armedRef.current = false
    const step = guardStep({ guarding, armed: armedRef.current, canArm: canArmGuard(window.history.state) })
    if (step === "push") {
      window.history.pushState(guardStateOf(window.history.state), "", window.location.href)
      armedRef.current = true
      armedPathRef.current = window.location.pathname
    } else if (step === "remove") {
      armedRef.current = false
      ownGo(-1)
    }
  }, [guarding, pathname])

  // 화면이 바뀌면 뒤로 가기 대화는 닫는다(다른 화면에 남지 않게).
  useEffect(() => {
    setPending((p) => (p && p.open ? { ...p, open: false } : p))
  }, [pathname])

  useEffect(() => {
    const onPop = (e: PopStateEvent) => {
      const own = ownUntil.current > Date.now()
      ownUntil.current = 0
      const tagged = isGuardState(e.state)
      if (own) {
        // 우리가 부른 이동: 도착한 칸이 지킴 칸인지로 서 있는 자리를 다시 안다. 이어 할 일이 있으면 한다.
        armedRef.current = tagged
        if (tagged) armedPathRef.current = window.location.pathname
        const next = afterOwn.current
        afterOwn.current = null
        next?.()
        return
      }
      const act = popAction({ guarding: guardingRef.current, armed: armedRef.current, tagged, own: false })
      if (act === "ask") {
        // 지킴 칸에서 한 칸 내려왔다. 이미 내려온 칸은 같은 화면이다 — 대화를 연다.
        armedRef.current = false
        const current = promptRef.current
        if (current) setPending({ href: null, prompt: current, open: true })
      } else if (act === "arm") {
        // 앞으로 가기 등으로 지킴 칸에 다시 섰다. 열려 있던 뒤로 가기 대화는 닫는다.
        armedRef.current = true
        armedPathRef.current = window.location.pathname
        setPending((p) => (p && p.href === null && p.open ? { ...p, open: false } : p))
      } else if (act === "remove") {
        armedRef.current = false
        ownGo(-1)
      } else {
        armedRef.current = tagged
      }
    }
    window.addEventListener("popstate", onPop)
    return () => window.removeEventListener("popstate", onPop)
  }, [])

  useEffect(() => {
    if (!guarding) return
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ""
    }
    window.addEventListener("beforeunload", onBeforeUnload)
    return () => window.removeEventListener("beforeunload", onBeforeUnload)
  }, [guarding])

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
      setPending({ href: a.href, prompt: current, open: true })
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
    if (armedRef.current) {
      // 지킴 칸을 먼저 벗어나(한 칸 뒤로) 그 자리에서 이동한다 — 옛 지킴 칸이 역사에 남아 쌓이지 않는다.
      afterOwn.current = () => router.push(to)
      setTimeout(() => {
        const next = afterOwn.current
        afterOwn.current = null
        next?.() // popstate 가 끝내 오지 않아도 이동은 한다
      }, 500)
      ownGo(-1)
    } else {
      router.push(to)
    }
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
