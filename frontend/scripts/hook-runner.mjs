// 함수 부품 하나를 DOM 없이 얕게 실행하는 작은 hook 실행기(시험 전용). React 의 dispatcher 를 잠깐 바꿔 끼운다.
// 자식 함수 부품은 펼치지 않는다 — 얻은 엘리먼트 트리에서 부품을 찾아 props 의 콜백을 직접 부르고, 다시 그려진 props 를 본다.
//   const view = mount(Component, props);  view.find(Child).props.onChange("x");  await view.settle()
// 흉내 내는 것: useState · useReducer · useEffect · useLayoutEffect · useMemo · useCallback · useRef · useContext(기본값) · useId.
import { createRequire } from "node:module"

const React = createRequire(import.meta.url)("react")
const internals = React.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE

const MAX_RENDERS_IN_ROW = 50
const sameDeps = (a, b) => !!a && !!b && a.length === b.length && a.every((v, i) => Object.is(v, b[i]))
const pause = (ms) => new Promise((done) => setTimeout(done, ms))

export function mount(Component, props = {}) {
  const cells = []
  let at = 0
  let tree = null
  let dirty = true
  let busy = false
  let alive = true
  let renders = 0
  let pending = { layout: [], passive: [] }
  let failure = null

  const cell = (make) => {
    const i = at++
    if (i === cells.length) cells.push(make())
    return cells[i]
  }

  const schedule = () => {
    dirty = true
    queueMicrotask(() => {
      try {
        flush()
      } catch (e) {
        failure = e // 마이크로태스크에서 난 오류는 다음 settle · find 에서 던진다
      }
    })
  }

  const useReducer = (reducer, initial, init) => {
    const c = cell(() => {
      const made = { value: init ? init(initial) : initial }
      made.dispatch = (action) => {
        if (!alive) return
        const next = made.reducer(made.value, action)
        if (Object.is(next, made.value)) return
        made.value = next
        schedule()
      }
      return made
    })
    c.reducer = reducer
    return [c.value, c.dispatch]
  }

  const effect = (kind) => (run, deps) => {
    const c = cell(() => ({ effect: true, deps: undefined, cleanup: undefined }))
    if (!sameDeps(c.deps, deps)) pending[kind].push({ c, run })
    c.deps = deps
  }

  const useMemo = (make, deps) => {
    const c = cell(() => ({ deps: undefined, value: undefined }))
    if (!sameDeps(c.deps, deps)) {
      c.value = make()
      c.deps = deps
    }
    return c.value
  }

  const dispatcher = {
    useState: (initial) => useReducer((old, next) => (typeof next === "function" ? next(old) : next), initial, (v) => (typeof v === "function" ? v() : v)),
    useReducer,
    useEffect: effect("passive"),
    useLayoutEffect: effect("layout"),
    useMemo,
    useCallback: (fn, deps) => useMemo(() => fn, deps),
    useRef: (initial) => cell(() => ({ current: initial })),
    useContext: (context) => context._currentValue,
    useId: () => cell(() => ({ id: `:h${at}:` })).id,
    useDebugValue: () => {},
  }

  function render() {
    at = 0
    dirty = false
    pending = { layout: [], passive: [] }
    const before = internals.H
    internals.H = dispatcher
    try {
      tree = Component(props)
    } finally {
      internals.H = before
    }
    for (const list of [pending.layout, pending.passive]) {
      for (const { c } of list) c.cleanup?.()
      for (const { c, run } of list) {
        const cleanup = run()
        c.cleanup = typeof cleanup === "function" ? cleanup : undefined
      }
    }
  }

  function flush() {
    if (busy || !alive) return
    busy = true
    try {
      for (let n = 0; dirty; n++) {
        if (n === MAX_RENDERS_IN_ROW) throw new Error("hook-runner: 다시 그리기가 끝나지 않습니다(deps 를 확인하세요)")
        renders++
        render()
      }
    } finally {
      busy = false
    }
  }

  const current = () => {
    if (failure) throw failure
    flush()
    return tree
  }

  /** children 만이 아니라 엘리먼트를 담은 모든 prop(예: notices={<X/>})을 훑는다. */
  const findAll = (match) => {
    const test = typeof match === "function" && match.matcher ? match.matcher : (el) => el.type === match
    const out = []
    const walk = (node) => {
      if (Array.isArray(node)) return node.forEach(walk)
      if (!React.isValidElement(node)) return
      if (test(node)) out.push(node)
      Object.values(node.props).forEach(walk)
    }
    walk(current())
    return out
  }

  /** 조용해질 때까지(몇 번의 틈 동안 다시 그리지 않음) 기다린다. 붙잡아 둔 비동기는 기다리지 않는다. */
  async function settle() {
    for (let quiet = 0; quiet < 5; ) {
      const before = renders
      await pause(2)
      current()
      quiet = renders === before ? quiet + 1 : 0
    }
  }

  /** condition() 이 참이 될 때까지. 시간이 지나면 what 을 담아 던진다. */
  async function until(condition, what = "조건", ms = 1000) {
    const end = Date.now() + ms
    for (;;) {
      current()
      const got = condition()
      if (got) return got
      if (Date.now() > end) throw new Error(`hook-runner: 기다려도 오지 않음 — ${what}`)
      await pause(2)
    }
  }

  function unmount() {
    alive = false
    for (const c of cells) if (c.effect) c.cleanup?.()
  }

  flush()
  return { findAll, find: (match) => findAll(match)[0], settle, until, unmount }
}

/** find 에 부품 종류 대신 조건 함수를 줄 때. */
export const where = (matcher) => Object.assign(() => {}, { matcher })
