// 떠나기 경고의 순수 부분: 경고할지 · 글 · 어떤 눌림을 가로챌지.
// 새로고침 · 탭 닫기는 브라우저의 beforeunload 경고(글은 브라우저가 정한다), 앱 안 이동과 브라우저 뒤로 가기는 같은 화면 안 확인 대화다.
import { runningOf } from "@/lib/jobs/activity-store"
import type { BackgroundJob } from "@/lib/background-jobs"

export type LeavePrompt = { count: number; title: string; message: string; severe: boolean }

// 진행 중인 일이 하나라도 있을 때만 글을 준다(없으면 null — 경고하지 않는다).
// 올리는 중처럼 떠나면 끊기는 일이 섞여 있으면 「끊깁니다」 로 더 세게 쓴다.
export function leavePrompt(jobs: readonly BackgroundJob[]): LeavePrompt | null {
  const running = runningOf(jobs)
  if (running.length === 0) return null
  const breaking = running.filter((j) => j.breaksOnLeave).length
  if (breaking > 0) {
    return {
      count: running.length,
      title: "이동하면 끊깁니다",
      message: `올리는 중인 일 ${breaking} 개 — 이동하면 끊깁니다. 그래도 이동할까요?`,
      severe: true,
    }
  }
  return {
    count: running.length,
    title: "다른 화면으로 이동",
    message: `진행 중인 일 ${running.length} 개 — 이동해도 계속 진행됩니다. 이동할까요?`,
    severe: false,
  }
}

// 앱 안 이동 확인 대화의 글. 새로고침 · 탭 닫기(브라우저 경고)와 달리 앱 안 이동은 등록 요청 같은 일을 끊지 않는다 —
// 그래서 보통 글이고, 이동하면 다음 걸음이 안 나가는 일(입력 파일 올리기: stopsOnNavigate)이 섞였을 때만 그 사실대로 더 세게 쓴다.
export function navigatePrompt(jobs: readonly BackgroundJob[]): LeavePrompt | null {
  const running = runningOf(jobs)
  if (running.length === 0) return null
  const stopping = running.filter((j) => j.stopsOnNavigate).length
  if (stopping > 0) {
    return {
      count: running.length,
      title: "이동하면 추론은 다시 실행해야 합니다",
      message: `올리는 중인 일 ${stopping} 개 — 이동하면 올리기까지만 끝나고 추론은 다시 실행해야 합니다. 그래도 이동할까요?`,
      severe: true,
    }
  }
  return {
    count: running.length,
    title: "다른 화면으로 이동",
    message: `진행 중인 일 ${running.length} 개 — 이동해도 계속 진행됩니다. 이동할까요?`,
    severe: false,
  }
}

export type ClickFacts = {
  /** 링크가 가리키는 절대 주소(a.href) */
  href: string
  /** 지금 주소(location.href) */
  current: string
  button: number
  modified: boolean
  target: string
  download: boolean
  /** 일의 링크처럼 경고 없이 보내야 하는 링크(data-leave-guard="skip") */
  skip: boolean
}

// 앱 안에서 다른 화면(경로가 다름)으로 가는 왼쪽 단순 눌림만 가로챈다. 새 창 · 내려받기 · 같은 화면의 쪽 이동 · 다른 출처는 그대로 둔다.
export function shouldGuardClick(c: ClickFacts): boolean {
  if (c.skip || c.button !== 0 || c.modified || c.download) return false
  if (c.target !== "" && c.target !== "_self") return false
  try {
    const to = new URL(c.href)
    const from = new URL(c.current)
    if (to.origin !== from.origin) return false
    return to.pathname !== from.pathname
  } catch {
    return false
  }
}

// 확인한 뒤 router.push 에 넘길 경로(출처 뗌).
export function pathOf(href: string): string {
  const u = new URL(href)
  return `${u.pathname}${u.search}${u.hash}`
}

// ---- 브라우저 뒤로 가기 ----
// popstate 는 막을 수 없다. 그래서 지키는 동안 같은 주소의 「지킴 칸」 을 역사 맨 위에 하나만 쌓아 두고(사용자는 그 칸에 서 있다),
// 뒤로 가기가 그 아래 칸으로 내려오면 앱 안 이동과 같은 확인 대화를 연다. 칸을 쌓고 치우는 결정은 모두 아래 순수 함수가 한다.
//  - 머무르기: 한 칸 앞으로(history.go(1)) 다시 지킴 칸에 선다 — 칸을 새로 쌓지 않는다.
//  - 이동: 한 칸 더 뒤로(history.go(-1)) — 진짜 뒤로 간다.
//  - 지킴이 끝났는데 지킴 칸에 서 있으면 한 칸 뒤로 물러 서서 「뒤로 두 번」 이 필요하지 않게 한다.
// Next 앱 라우터는 popstate 에서 history.state 의 __NA 가 없는 칸을 만나면 문서를 다시 읽는다 — 그래서 지킴 칸의 state 는 지금 state 를 그대로 복사해 표시만 더한다.

const GUARD_MARK = "__leaveGuard"

type HistoryState = Record<string, unknown> | null | undefined

/** 지킴 칸을 쌓아도 되는 state 인가: Next 라우터가 만든 state(__NA)일 때만. 아니면 쌓지 않는다(뒤로 가기만 못 지킨다). */
export function canArmGuard(state: HistoryState): boolean {
  return !!state && typeof state === "object" && state.__NA === true
}

/** 지금 state 에 지킴 표시를 더한 새 state(원래 값은 그대로 복사). */
export function guardStateOf(state: HistoryState): Record<string, unknown> {
  return { ...(state && typeof state === "object" ? state : {}), [GUARD_MARK]: true }
}

export function isGuardState(state: HistoryState): boolean {
  return !!state && typeof state === "object" && state[GUARD_MARK] === true
}

export type GuardStep = "push" | "remove" | "none"

// 지키는 중인데 지킴 칸에 서 있지 않으면 쌓고(push), 지킴이 끝났는데 서 있으면 치운다(remove). 그 밖에는 아무것도 하지 않는다.
export function guardStep(f: { guarding: boolean; armed: boolean; canArm: boolean }): GuardStep {
  if (f.guarding && !f.armed) return f.canArm ? "push" : "none"
  if (!f.guarding && f.armed) return "remove"
  return "none"
}

export type PopFacts = {
  guarding: boolean
  /** popstate 전에 지킴 칸에 서 있었나 */
  armed: boolean
  /** 도착한 칸이 지킴 칸인가(state 표시) */
  tagged: boolean
  /** 우리가 부른 history.go 가 일으킨 popstate 인가 */
  own: boolean
}
// ask: 확인 대화를 연다 · arm: 지킴 칸에 선 것으로 친다(대화가 열려 있으면 닫는다) · remove: 쓸모없는 지킴 칸이라 한 칸 더 뒤로 · none
export type PopAction = "ask" | "arm" | "remove" | "none"

export function popAction(f: PopFacts): PopAction {
  if (f.own) return "none"
  if (f.tagged) return f.guarding ? "arm" : "remove"
  return f.guarding && f.armed ? "ask" : "none"
}
