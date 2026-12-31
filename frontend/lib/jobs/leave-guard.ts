// 떠나기 경고의 순수 부분: 경고할지 · 글 · 어떤 눌림을 가로챌지.
// 새로고침 · 탭 닫기는 브라우저의 beforeunload 경고(글은 브라우저가 정한다), 앱 안 이동과 브라우저 뒤로 가기는 같은 화면 안 확인 대화다.
import { runningOf } from "@/lib/jobs/activity-store"
import type { BackgroundJob, JobType } from "@/lib/background-jobs"
import { isRequestType } from "@/lib/jobs/request-activity"

/** 새로 고침 · 탭 닫기가 정말 끊는 일만 브라우저 경고 대상이다. 서버에서 계속 도는 일(학습 · 검사 · 추론)은 아니다. */
export const breaksOnUnload = (jobs: readonly BackgroundJob[]): BackgroundJob[] =>
  runningOf(jobs).filter((j) => j.breaksOnLeave || isRequestType(j.type))

/** 그 일을 하는 화면. 검사(prep)는 등록 결과 화면이 「닫아도 계속된다」 고 이미 알리므로 묻지 않는다. */
const SCREENS: Partial<Record<JobType, RegExp>> = {
  training: /^\/training\/(start|runs\/[^/]+)$/,
  "train-register": /^\/training\/(start|runs\/[^/]+)$/,
  register: /^\/register(\/|$)/,
  upload: /^\/models\/[^/]+\/deploy$/,
  inference: /^\/models\/[^/]+\/deploy$/,
  serving: /^\/models\/[^/]+\/deploy$/,
}

/** 지금 화면에서 하던 일만. 마이페이지 · 목록처럼 상관없는 화면에서는 묻지 않는다. 학습 작업 화면이면 바로 그 작업만. */
export const jobsOfScreen = (jobs: readonly BackgroundJob[], pathname: string): BackgroundJob[] =>
  runningOf(jobs).filter((j) => {
    if (!SCREENS[j.type]?.test(pathname)) return false
    return !(j.type === "training" && pathname.startsWith("/training/runs/") && j.href && j.href !== pathname)
  })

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
//  - 지킴이 끝나도 지킴 칸을 스스로 치우지 않는다 — 치우는 history.go(-1) 은 그때 떠나던 이동을 끊는다. 칸은 두고, 사람이 뒤로 · 앞으로 가다
//    그 칸에 닿거나 그 칸에서 내려올 때 한 칸 더 가서 건너뛴다(「뒤로 두 번」 이 필요하지 않다).
//  - 지킴 칸 바로 아래 칸에는 바탕 표시를 둔다. 두 표시의 값은 같은 짝 번호다 — 화면 둘에서 쌓으면 쌍이 둘이 되므로,
//    「내 지킴 칸에서 내려왔다」 · 「내 바탕에서 올라왔다」 는 번호가 같을 때만 참이다(다른 쌍의 바탕은 아래가 아니라 위에 있을 수 있다).
//  - Next 는 같은 칸의 state 를 새로 쓰며 우리 표시를 버린다(router.refresh 등). 표시가 지워지면 어느 칸인지 잊으므로, 지킴이 replaceState 를
//    감싸 같은 경로에 다시 쓸 때 표시를 옮겨 적는다(keptState). Next 16.2.6 으로 확인했다 — Next 를 올리면 다시 볼 곳이다.
// Next 앱 라우터는 popstate 에서 history.state 의 __NA 가 없는 칸을 만나면 문서를 다시 읽는다 — 그래서 지킴 칸의 state 는 지금 state 를 그대로 복사해 표시만 더한다.

const GUARD_MARK = "__leaveGuard"
const BASE_MARK = "__leaveBase"

type HistoryState = Record<string, unknown> | null | undefined

/** 지킴 칸을 쌓아도 되는 state 인가: Next 라우터가 만든 state(__NA)일 때만. 아니면 쌓지 않는다(뒤로 가기만 못 지킨다). */
export function canArmGuard(state: HistoryState): boolean {
  return !!state && typeof state === "object" && state.__NA === true
}

const copyWithoutMarks = (state: HistoryState): Record<string, unknown> => {
  const copy: Record<string, unknown> = { ...(state && typeof state === "object" ? state : {}) }
  delete copy[GUARD_MARK]
  delete copy[BASE_MARK]
  return copy
}

/** 새 짝 번호. 새로고침 뒤에도 겹치지 않고, 나중에 쌓은 쌍(역사에서 위)이 더 크다 — 쌓기는 위의 칸을 버리고 올리기 때문이다. */
export function newPair(): number {
  return Date.now() + Math.random()
}

const pairIn = (state: HistoryState, mark: string): number | null => {
  const value = state && typeof state === "object" ? state[mark] : undefined
  return typeof value === "number" ? value : null
}

/** 지금 state 에 지킴 표시(짝 번호)를 더한 새 state(원래 값은 그대로 복사). */
export function guardStateOf(state: HistoryState, pair: number = newPair()): Record<string, unknown> {
  return { ...copyWithoutMarks(state), [GUARD_MARK]: pair }
}

/** 지킴 칸 바로 아래 칸의 state: 지금 state 에 바탕 표시(같은 짝 번호)를 더한다. */
export function baseStateOf(state: HistoryState, pair: number = newPair()): Record<string, unknown> {
  return { ...copyWithoutMarks(state), [BASE_MARK]: pair }
}

export function isBaseState(state: HistoryState): boolean {
  return pairIn(state, BASE_MARK) !== null
}

export function isGuardState(state: HistoryState): boolean {
  return pairIn(state, GUARD_MARK) !== null
}

/**
 * replaceState 로 같은 칸을 다시 쓸 때 실제로 넘길 state. 지킬 것이 없으면 next 를 그대로(같은 값) 돌려준다.
 * 옛 표시를 옮겨 적는 때는 셋이 다 맞을 때뿐이다: 지금 칸에 표시가 있다 · 새 state 에 지킴 · 바탕 표시가 둘 다 없다 · 경로가 같다
 * (경로가 다르면 새 화면이다 — 「이동」 의 router.replace). 새 state 는 고치지 않고 새로 만든다.
 */
export function keptState(current: unknown, next: unknown, url: string | URL | null | undefined, href: string): unknown {
  const now = current as HistoryState
  const guard = pairIn(now, GUARD_MARK)
  const base = pairIn(now, BASE_MARK)
  if (guard === null && base === null) return next
  if (next !== null && next !== undefined && typeof next !== "object") return next
  if (isGuardState(next as HistoryState) || isBaseState(next as HistoryState)) return next
  if (url !== null && url !== undefined && new URL(url, href).pathname !== new URL(href).pathname) return next
  const kept: Record<string, unknown> = { ...(next as Record<string, unknown> | null | undefined) }
  if (guard !== null) kept[GUARD_MARK] = guard
  if (base !== null) kept[BASE_MARK] = base
  return kept
}

/**
 * 화면은 그대로 두고 지금 칸의 주소만 바꿀 때 replaceState 에 넘길 state. Next 의 표시를 뺀다 — __NA 가 있으면 Next 는 자기가 한 일로 보고
 * usePathname 을 옛 경로로 둔다(빼면 Next 가 지금 칸의 것을 다시 채우며 경로를 맞춘다). 지킴 · 바탕 표시는 남긴다.
 */
export function movedState(state: unknown): Record<string, unknown> {
  const { __NA: _na, __PRIVATE_NEXTJS_INTERNALS_TREE: _tree, ...rest } = (state && typeof state === "object" ? state : {}) as Record<string, unknown>
  return rest
}

/** 지킴 칸이 마지막으로 있던 주소(짝 번호 → href). 지킴 칸의 주소만 바뀌면 아래 바탕 칸에는 옛 주소가 남는다. */
export type GuardAddresses = Map<number, string>

/** 지금 칸이 지킴 칸이면 주소를 적어 둔다. */
export function noteGuardAddress(book: GuardAddresses, state: unknown, href: string): void {
  const pair = pairIn(state as HistoryState, GUARD_MARK)
  if (pair !== null) book.set(pair, href)
}

/** 바탕 칸에 닿았을 때 고쳐 쓸 주소. 바탕 칸이 아니거나 이미 같으면 null. */
export function staleBaseAddress(book: GuardAddresses, state: unknown, href: string): string | null {
  const pair = pairIn(state as HistoryState, BASE_MARK)
  const latest = pair === null ? undefined : book.get(pair)
  return latest !== undefined && latest !== href ? latest : null
}

/** popstate 로 떠난 칸(left)과 닿은 칸(arrived)의 관계. */
export function pairFacts(left: HistoryState, arrived: HistoryState): Pick<PopFacts, "tagged" | "base" | "fromBase" | "newer"> {
  const leftGuard = pairIn(left, GUARD_MARK)
  const leftBase = pairIn(left, BASE_MARK)
  const toGuard = pairIn(arrived, GUARD_MARK)
  const toBase = pairIn(arrived, BASE_MARK)
  return {
    tagged: toGuard !== null,
    base: leftGuard !== null && toBase === leftGuard,
    fromBase: leftBase !== null && toGuard === leftBase,
    newer: leftGuard !== null && toBase !== null && toBase > leftGuard,
  }
}

/**
 * 지킴 칸에 서 있다고 알던 것이 아직 맞나. 경로가 달라졌어도 지금 칸이 지킴 칸이면 우리 칸이다 — 화면이 replaceState 로 같은 칸의 주소만
 * 바꾼 것이다(등록 결과 · 학습 잡 주소). 링크 · router 로 옮겨 간 칸에는 Next 가 우리 표시를 물려주지 않는다.
 * 아니라고 하면 다음 일이 같은 화면에 쌍을 하나 더 쌓아, 끝난 뒤 뒤로 가기를 두 번 눌러야 한다.
 */
export function stillArmed(f: { armed: boolean; samePath: boolean; state: HistoryState }): boolean {
  return f.armed && (f.samePath || isGuardState(f.state))
}

export type GuardStep = "push" | "none"

// 지키는 중인데 지킴 칸에 서 있지 않으면 쌓는다(push). 그 밖에는 아무것도 하지 않는다 — 지킴이 끝나도 역사를 움직이지 않는다.
export function guardStep(f: { guarding: boolean; armed: boolean; canArm: boolean }): GuardStep {
  if (f.guarding && !f.armed) return f.canArm ? "push" : "none"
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
  /** 도착한 칸이 떠난 지킴 칸의 바탕(바로 아래)인가 */
  base?: boolean
  /** 도착한 지킴 칸의 바탕에서 왔나(그러면 지킴 칸에는 앞으로 가기로 닿은 것이다) */
  fromBase?: boolean
  /** 도착한 칸이 떠난 지킴 칸보다 나중에 쌓은 쌍의 바탕인가(위에 있으니 뒤로 간 것이 아니다) */
  newer?: boolean
}
// ask: 확인 대화를 연다 · arm: 지킴 칸에 선 것으로 친다(대화가 열려 있으면 닫는다) · remove: 쓸모없는 지킴 칸이라 한 칸 더 뒤로 ·
// forward: 쓸모없는 지킴 칸에 앞으로 가기로 닿았으니 한 칸 더 앞으로 · none
export type PopAction = "ask" | "arm" | "remove" | "forward" | "none"

export function popAction(f: PopFacts): PopAction {
  if (f.own) return "none"
  if (f.tagged) return f.guarding ? "arm" : f.fromBase ? "forward" : "remove"
  if (!f.armed) return "none"
  if (f.guarding) return f.newer ? "none" : "ask"
  // 끝난 뒤 지킴 칸에서 바로 아래(같은 화면)로 내려왔다 — 한 번 누른 뒤로 가기가 앞 화면까지 가게 한 칸 더.
  return f.base ? "remove" : "none"
}
