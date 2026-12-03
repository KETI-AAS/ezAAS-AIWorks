import { expect, test } from "vitest"

import type { BackgroundJob } from "@/lib/background-jobs"
import {
  baseStateOf,
  canArmGuard,
  guardStateOf,
  guardStep,
  isBaseState,
  isGuardState,
  keptState,
  leavePrompt,
  navigatePrompt,
  pairFacts,
  pathOf,
  popAction,
  shouldGuardClick,
  stillArmed,
  type ClickFacts,
  type PopFacts,
} from "@/lib/jobs/leave-guard"

const job = (o: Partial<BackgroundJob>): BackgroundJob => ({ id: "train-1", type: "training", status: "running", title: "학습", updatedAt: 1, ...o })
const click = (o: Partial<ClickFacts>): ClickFacts => ({
  href: "http://x.test/models", current: "http://x.test/", button: 0, modified: false, target: "", download: false, skip: false, ...o,
})

test("떠나기 경고는 진행 중인 일이 있을 때만 나오고, 글에 개수가 들어간다", () => {
  expect(leavePrompt([])).toBeNull()
  expect(leavePrompt([job({ status: "completed" }), job({ id: "b", status: "failed" })])).toBeNull()
  const one = leavePrompt([job({}), job({ id: "b", status: "completed" })])
  expect(one).toMatchObject({ count: 1, severe: false })
  expect(one?.message).toBe("진행 중인 일 1 개 — 이동해도 계속 진행됩니다. 이동할까요?")
  expect(leavePrompt([job({}), job({ id: "b" })])?.message).toContain("2 개")
})

test("올리는 중(끊김 칸이 켜진 일)이 섞이면 「끊깁니다」 로 더 세게 쓴다", () => {
  const p = leavePrompt([job({}), job({ id: "u", type: "upload", breaksOnLeave: true })])
  expect(p?.severe).toBe(true)
  expect(p?.message).toBe("올리는 중인 일 1 개 — 이동하면 끊깁니다. 그래도 이동할까요?")
})

test("앱 안에서 다른 화면으로 가는 왼쪽 눌림만 가로챈다", () => {
  expect(shouldGuardClick(click({}))).toBe(true)
  expect(shouldGuardClick(click({ href: "http://x.test/models?a=1#top" }))).toBe(true)
  expect(shouldGuardClick(click({ target: "_blank" }))).toBe(false)
  expect(shouldGuardClick(click({ modified: true }))).toBe(false)
  expect(shouldGuardClick(click({ button: 1 }))).toBe(false)
  expect(shouldGuardClick(click({ download: true }))).toBe(false)
  expect(shouldGuardClick(click({ skip: true }))).toBe(false)
})

test("같은 화면의 쪽 · 검색 이동, 다른 출처, 깨진 주소는 가로채지 않는다", () => {
  expect(shouldGuardClick(click({ current: "http://x.test/models", href: "http://x.test/models#a" }))).toBe(false)
  expect(shouldGuardClick(click({ current: "http://x.test/models", href: "http://x.test/models?x=1" }))).toBe(false)
  expect(shouldGuardClick(click({ href: "http://other.test/models" }))).toBe(false)
  expect(shouldGuardClick(click({ href: "not a url" }))).toBe(false)
  expect(pathOf("http://x.test/models/3?job=1#r")).toBe("/models/3?job=1#r")
})

test("앱 안 이동 대화: 새로고침이 끊는 일(등록 · 올리기)도 앱 안 이동에는 보통 글 — 이동하면 다음 걸음이 안 나가는 일이 섞일 때만 사실대로 세게 쓴다", () => {
  expect(navigatePrompt([])).toBeNull()
  const reg = navigatePrompt([job({ id: "r", type: "register", breaksOnLeave: true })])
  expect(reg).toMatchObject({ severe: false, count: 1 })
  expect(reg?.message).toBe("진행 중인 일 1 개 — 이동해도 계속 진행됩니다. 이동할까요?")
  const up = navigatePrompt([job({}), job({ id: "u", type: "upload", breaksOnLeave: true, stopsOnNavigate: true })])
  expect(up).toMatchObject({ severe: true, count: 2, title: "이동하면 추론은 다시 실행해야 합니다" })
  expect(up?.message).toBe("올리는 중인 일 1 개 — 이동하면 올리기까지만 끝나고 추론은 다시 실행해야 합니다. 그래도 이동할까요?")
  // 새로고침 · 탭 닫기 경고(leavePrompt 가 null 이 아닌 것)는 이 둘 모두에 그대로 켜진다
  expect(leavePrompt([job({ id: "r", type: "register", breaksOnLeave: true })])).not.toBeNull()
})

// ---- 브라우저 뒤로 가기 ----
const pop = (o: Partial<PopFacts>): PopFacts => ({ guarding: true, armed: true, tagged: false, own: false, ...o })

test("뒤로 가기: 지키는 동안 지킴 칸에서 한 칸 내려오면 대화를 연다(앱 안 이동과 같은 글을 쓴다)", () => {
  expect(popAction(pop({}))).toBe("ask")
  // 대화 글은 앱 안 이동과 같은 함수에서 나온다
  expect(navigatePrompt([job({})])?.message).toBe("진행 중인 일 1 개 — 이동해도 계속 진행됩니다. 이동할까요?")
})

test("뒤로 가기: 진행 중인 일이 없으면 아무 일도 하지 않는다", () => {
  expect(popAction(pop({ guarding: false, armed: false }))).toBe("none")
  expect(popAction(pop({ guarding: false }))).toBe("none")
  expect(guardStep({ guarding: false, armed: false, canArm: true })).toBe("none")
})

test("뒤로 가기: 우리가 부른 이동(머무르기 · 이동 · 지킴 칸 치우기)이 일으킨 popstate 는 다시 묻지 않는다", () => {
  expect(popAction(pop({ own: true }))).toBe("none")
  expect(popAction(pop({ own: true, tagged: true }))).toBe("none")
})

test("뒤로 가기: 지킴 칸에 서 있지 않던 중의 popstate(이미 대화가 열려 있거나 다른 화면 도착)는 다시 묻지 않는다", () => {
  expect(popAction(pop({ armed: false }))).toBe("none")
})

test("뒤로 가기: 앞으로 가기로 지킴 칸에 다시 서면 지킴 칸에 선 것으로 치고, 지킴이 끝난 뒤 남은 지킴 칸은 치운다", () => {
  expect(popAction(pop({ armed: false, tagged: true }))).toBe("arm")
  expect(popAction(pop({ guarding: false, armed: false, tagged: true }))).toBe("remove")
})

test("지킴 칸: 지키기 시작하면 한 번 쌓고, 이미 서 있으면 더 쌓지 않는다(껐다 켜도 쌓이지 않는다)", () => {
  expect(guardStep({ guarding: true, armed: false, canArm: true })).toBe("push")
  expect(guardStep({ guarding: true, armed: true, canArm: true })).toBe("none")
  // 일이 여럿이어도 지킴은 하나(guarding 은 켜짐 · 꺼짐뿐)
  let armed = false
  let pushed = 0
  for (const guarding of [true, true, true]) {
    if (guardStep({ guarding, armed, canArm: true }) === "push") {
      pushed += 1
      armed = true
    }
  }
  expect(pushed).toBe(1)
})

test("지킴 칸: 지킴이 끝나도 역사를 움직이지 않는다(떠나던 이동을 끊지 않는다). 껐다 켜기를 되풀이해도 칸은 하나다", () => {
  expect(guardStep({ guarding: false, armed: true, canArm: true })).toBe("none")
  let armed = false
  let pushed = 0
  for (const guarding of [true, false, true, false, true, false]) {
    if (guardStep({ guarding, armed, canArm: true }) === "push") {
      pushed += 1
      armed = true
    }
  }
  expect(pushed).toBe(1)
})

test("뒤로 가기: 끝난 뒤 남은 지킴 칸은 지나갈 때 건너뛴다 — 내려오면 한 칸 더 뒤로, 아래에서 올라오면 한 칸 더 앞으로", () => {
  // 지킴 칸에서 바로 아래 바탕 칸으로: 한 번 누른 뒤로 가기가 앞 화면까지 간다
  expect(popAction(pop({ guarding: false, base: true }))).toBe("remove")
  // 지킴 칸에서 바탕이 아닌 칸(앞으로 가기 등)으로: 그대로 둔다
  expect(popAction(pop({ guarding: false, base: false }))).toBe("none")
  // 바탕 칸에서 지킴 칸으로 = 앞으로 가기
  expect(popAction(pop({ guarding: false, armed: false, tagged: true, fromBase: true }))).toBe("forward")
  // 지키는 중에는 어디서 올라왔든 지킴 칸에 선다
  expect(popAction(pop({ armed: false, tagged: true, fromBase: true }))).toBe("arm")
  // 지킴 칸에 서 있지 않았으면 바탕 칸에 닿아도 아무것도 하지 않는다
  expect(popAction(pop({ guarding: false, armed: false, base: true }))).toBe("none")
})

// 쌍이 둘인 역사(화면 둘에서 일을 하나씩 본 뒤)를 화면의 popstate 처리 그대로 걷는다: [홈, /models 바탕1 · 지킴1, /training 바탕2 · 지킴2]
function twoPairs(start: number) {
  const next = { __NA: true }
  const entries = [
    { screen: "/", state: next },
    { screen: "/models", state: baseStateOf(next, 1) },
    { screen: "/models", state: guardStateOf(next, 1) },
    { screen: "/training", state: baseStateOf(next, 2) },
    { screen: "/training", state: guardStateOf(next, 2) },
  ]
  let at = start
  let armed = isGuardState(entries[at].state)
  const move = (delta: number, own: boolean) => {
    if (!entries[at + delta]) return
    const facts = pairFacts(entries[at].state, entries[at + delta].state)
    at += delta
    if (own) {
      armed = facts.tagged
      return
    }
    const act = popAction({ guarding: false, armed, own, ...facts })
    if (act === "remove") {
      armed = false
      move(-1, true)
    } else if (act === "forward") {
      armed = true
      move(1, true)
    } else armed = facts.tagged
  }
  const go = (delta: number) => () => {
    move(delta, false)
    return entries[at].screen
  }
  return { back: go(-1), forward: go(1) }
}

test("쌍이 둘 쌓여도 일이 끝난 뒤 뒤로 · 앞으로가 제자리로 되돌아오지 않는다", () => {
  const h = twoPairs(4) // 맨 끝(/training 지킴2)
  expect([h.back(), h.back()]).toEqual(["/models", "/"])
  expect([h.forward(), h.forward()]).toEqual(["/models", "/training"])
  expect([h.back(), h.forward()]).toEqual(["/models", "/training"])
  const stayed = twoPairs(3) // 대화에서 「머무르기」 를 눌러 /training 바탕2 에 남은 자리
  expect([stayed.back(), stayed.back()]).toEqual(["/models", "/"])
  // 모든 자리에서: 뒤로는 앞 화면으로, 앞으로는 다음 화면으로(끝에서만 그대로)
  const before = ["/", "/", "/", "/models", "/models"]
  const after = ["/models", "/training", "/training", "/training", "/training"]
  for (const at of [0, 1, 2, 3, 4]) {
    expect(twoPairs(at).back(), `뒤로 @${at}`).toBe(before[at])
    expect(twoPairs(at).forward(), `앞으로 @${at}`).toBe(after[at])
  }
})

test("지키는 중: 나중에 쌓은 다른 쌍의 바탕에 닿으면(앞으로 가기) 묻지 않고, 그보다 아래로 내려가면 묻는다", () => {
  const first = guardStateOf({ __NA: true }, 1)
  expect(popAction({ guarding: true, armed: true, own: false, ...pairFacts(first, baseStateOf({}, 2)) })).toBe("none")
  expect(popAction({ guarding: true, armed: true, own: false, ...pairFacts(first, baseStateOf({}, 1)) })).toBe("ask")
  expect(popAction({ guarding: true, armed: true, own: false, ...pairFacts(guardStateOf({}, 2), baseStateOf({}, 1)) })).toBe("ask")
})

test("지킴 칸: 같은 칸의 주소만 바뀌면(replaceState) 계속 서 있는 것이고, 표시 없는 새 칸으로 옮겨 갔으면 아니다", () => {
  const guard = guardStateOf({ __NA: true }, 1)
  expect(stillArmed({ armed: true, samePath: false, state: guard })).toBe(true) // 등록 결과 · 학습 잡 주소로 바뀜
  expect(stillArmed({ armed: true, samePath: false, state: { __NA: true } })).toBe(false) // 링크 · router 로 옮겨 간 칸
  expect(stillArmed({ armed: true, samePath: true, state: { __NA: true } })).toBe(true) // 전과 같음
  expect(stillArmed({ armed: false, samePath: false, state: guard })).toBe(false)
})

test("같은 칸 다시 쓰기: 경로가 같고 새 state 에 표시가 하나도 없을 때만 옛 표시를 옮겨 적는다", () => {
  const href = "http://x/models/reg-22?job=5"
  const guard = guardStateOf({ __NA: true }, 7)
  const base = baseStateOf({ __NA: true }, 7)
  const fresh = Object.freeze({ __NA: true, tree: 2 }) // 얼려 둔다 — 제자리에서 고치면 던진다
  for (const url of ["/models/reg-22", "?page=2", "reg-22#a", new URL("http://x/models/reg-22"), undefined, null, ""]) {
    expect(keptState(guard, fresh, url, href), String(url)).toEqual({ __NA: true, tree: 2, __leaveGuard: 7 })
  }
  expect(keptState(base, fresh, undefined, href)).toEqual({ __NA: true, tree: 2, __leaveBase: 7 })
  expect(keptState(guard, null, undefined, href)).toEqual({ __leaveGuard: 7 })
  expect(keptState(guard, fresh, "/models", href)).toBe(fresh) // 다른 경로 = 새 화면
  expect(keptState({ __NA: true }, fresh, undefined, href)).toBe(fresh) // 지킴이 선 적 없는 칸
  expect(keptState(null, null, "/models", href)).toBeNull()
  const marked = baseStateOf({}, 9)
  expect(keptState(guard, marked, undefined, href)).toBe(marked) // 표시가 이미 있으면 손대지 않는다 — 한 칸에 둘이 안 생긴다
  expect(keptState(base, guard, undefined, href)).toBe(guard)
})

test("지워질 뻔한 지킴 칸에서 내려옴: Next 가 state 를 새로 써도 한 번의 뒤로 가기가 앞 화면까지 간다", () => {
  const guard = guardStateOf({ __NA: true }, 7)
  const base = baseStateOf({ __NA: true }, 7)
  const rewritten = keptState(guard, { __NA: true }, "/models/reg-22", "http://x/models/reg-22") // router.refresh
  const facts = pairFacts(rewritten as Record<string, unknown>, base)
  expect(popAction({ guarding: false, armed: true, own: false, ...facts })).toBe("remove")
})

test("지킴 칸: Next 라우터 state(__NA)가 아니면 쌓지 않는다(뒤로 가기만 못 지키고 나머지는 그대로). 쌓을 때는 지금 state 를 그대로 복사해 표시만 더한다", () => {
  expect(canArmGuard({ __NA: true, __PRIVATE_NEXTJS_INTERNALS_TREE: [] })).toBe(true)
  expect(canArmGuard(null)).toBe(false)
  expect(canArmGuard({})).toBe(false)
  expect(guardStep({ guarding: true, armed: false, canArm: false })).toBe("none")
  const base = { __NA: true, tree: ["a"] }
  const g = guardStateOf(base)
  expect(g).toMatchObject({ __NA: true, tree: ["a"] })
  expect(isGuardState(g)).toBe(true)
  expect(isGuardState(base)).toBe(false)
  expect(isGuardState(null)).toBe(false)
  expect(base).not.toHaveProperty("__leaveGuard")
  // 바탕 표시와 지킴 표시는 한 칸에 함께 있지 않는다
  const under = baseStateOf(g)
  expect([isBaseState(under), isGuardState(under)]).toEqual([true, false])
  expect(isBaseState(guardStateOf(under))).toBe(false)
  expect(under).toMatchObject({ __NA: true, tree: ["a"] })
})
