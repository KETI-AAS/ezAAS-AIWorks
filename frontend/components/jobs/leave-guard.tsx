"use client"

import { useRouter } from "next/navigation"
import { useEffect, useRef, useState } from "react"

import { useBackgroundJobs } from "@/components/jobs/background-job-provider"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { runningOf } from "@/lib/jobs/activity-store"
import { leavePrompt, navigatePrompt, pathOf, shouldGuardClick, type LeavePrompt } from "@/lib/jobs/leave-guard"

// 진행 중인 일이 있을 때만 떠나기를 알린다.
//  - 새로고침 · 탭 닫기: 브라우저의 beforeunload 경고(글은 브라우저가 정한다).
//  - 앱 안 이동(링크 · 메뉴): 화면 안 확인 대화. 브라우저 confirm() 은 쓰지 않는다. 일의 링크(data-leave-guard="skip") · 새 창 · 같은 화면 쪽 이동은 거치지 않는다.
// 뒤로 가기 단추는 가로채지 않는다(앱 안 이동 확인은 눌러서 가는 링크만).
export function LeaveGuard() {
  const { jobs } = useBackgroundJobs()
  const router = useRouter()
  const running = runningOf(jobs)
  const guarding = leavePrompt(running) !== null // 새로고침 · 탭 닫기는 진행 중인 일이 있으면 언제나 브라우저 경고
  const prompt = navigatePrompt(running) // 앱 안 이동 확인 대화의 글
  const promptRef = useRef(prompt)
  // 대화가 열린 순간의 글을 붙들어 둔다(그 사이 일이 끝나도 글이 흔들리지 않게).
  const [pending, setPending] = useState<{ href: string; prompt: LeavePrompt; open: boolean } | null>(null)

  useEffect(() => {
    promptRef.current = prompt
  }, [prompt])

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
  const go = () => {
    const to = pending?.href
    close()
    if (to) router.push(pathOf(to))
  }

  return (
    <Dialog open={pending?.open ?? false} onOpenChange={(open) => (open ? undefined : close())}>
      <DialogContent showCloseButton={false} data-testid="leave-dialog">
        <DialogHeader>
          <DialogTitle>{pending?.prompt.title ?? "다른 화면으로 이동"}</DialogTitle>
          <DialogDescription>{pending?.prompt.message ?? ""}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={close}>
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
