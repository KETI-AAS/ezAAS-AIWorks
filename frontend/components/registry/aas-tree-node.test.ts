import { isValidElement, type ReactElement, type ReactNode } from "react"
import { beforeEach, describe, expect, it, vi } from "vitest"

import type { TreeNode } from "@/lib/aas/aas-types"

import { AasTree } from "./aas-tree"
import { AasTreeNode } from "./aas-tree-node"

// 0137: 이 리포 시험은 DOM 없이 node 에서 돈다(jsdom · testing-library 없음). 그래서 부품의 useState 하나만
// 마디 자리(키)별 저장소로 바꿔 끼우고, 부품 함수를 그대로 불러 돌려준 요소 나무를 읽는다 — 누름은 그 요소의
// onClick 을 직접 부른다. 진짜 화면에서의 누름은 e2e(register-old-flow.spec.ts)가 본다.
const state = vi.hoisted(() => ({ store: new Map<string, boolean>(), cursor: [] as string[] }))

vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>()
  return {
    ...actual,
    useState: <T,>(initial: T) => {
      const key = state.cursor.join("/")
      if (!state.store.has(key)) state.store.set(key, initial as unknown as boolean)
      const value = state.store.get(key) as unknown as T
      const set = (next: T | ((prev: T) => T)) => {
        const resolved = typeof next === "function" ? (next as (p: T) => T)(state.store.get(key) as unknown as T) : next
        state.store.set(key, resolved as unknown as boolean)
      }
      return [value, set]
    },
  }
})

const leaf = (id: string): TreeNode => ({ id, label: id, type: "Property" })
const parent = (id: string, children: TreeNode[]): TreeNode => ({ id, label: id, type: "SubmodelElementCollection", children })

// 환경 → 셸 → 서브모델 둘(각각 속성) 꼴 — 실제 트리와 같은 깊이.
const ROOT: TreeNode = parent("env", [
  parent("shell", [parent("sm-a", [leaf("a-1"), leaf("a-2")]), parent("sm-b", [leaf("b-1")])]),
])

type El = ReactElement<Record<string, unknown>>
const asEl = (n: ReactNode): El | null => (isValidElement(n) ? (n as El) : null)

type Row = { id: string; label: string; ariaExpanded: boolean | null; toggle: (() => void) | null }

// 부품을 뿌리부터 불러 보이는 줄을 모은다. 자식 부품 요소를 만나면 같은 방식으로 이어 그린다.
function render(node: TreeNode, path: string[], depth: number): Row[] {
  state.cursor = path
  const out = AasTreeNode({ node, depth }) as ReactElement
  const rows: Row[] = []
  let button: El | null = null
  let childBox: El | null = null
  const walk = (n: ReactNode) => {
    const el = asEl(n)
    if (!el) {
      if (Array.isArray(n)) n.forEach(walk)
      return
    }
    if (el.type === "button" && el.props["aria-expanded"] !== undefined) button = el
    const kids = el.props.children as ReactNode
    if (el.type === "div" && typeof el.props.className === "string" && el.props.className.includes("pt-0.5")) childBox = el
    else if (kids !== undefined) walk(kids)
  }
  walk(out)
  const b = button as El | null
  rows.push({
    id: node.id,
    label: node.label,
    ariaExpanded: b ? (b.props["aria-expanded"] as boolean) : null,
    toggle: b ? () => (b.props.onClick as (e: { stopPropagation: () => void }) => void)({ stopPropagation: () => undefined }) : null,
  })
  const box = childBox as El | null
  if (box) {
    const kids = box.props.children as ReactNode
    for (const c of Array.isArray(kids) ? kids : [kids]) {
      const el = asEl(c)
      if (el && el.type === AasTreeNode) {
        const child = (el.props as { node: TreeNode }).node
        rows.push(...render(child, [...path, child.id], depth + 1))
      }
    }
  }
  return rows
}

const view = () => render(ROOT, ["env"], 0)
const ids = () => view().map((r) => r.id)
const press = (id: string) => view().find((r) => r.id === id)!.toggle!()

beforeEach(() => state.store.clear())

describe("AasTreeNode 기본 닫힘 (0137)", () => {
  it("처음엔 뿌리 줄만 보이고 아래 마디는 하나도 안 그려진다 — 뿌리는 펼침 표시(aria-expanded=false)만", () => {
    const rows = view()
    expect(rows.map((r) => r.id)).toEqual(["env"])
    expect(rows[0].ariaExpanded).toBe(false)
  })

  it("깊이 0 · 1 이 열려 있던 9월 값(depth < 2)이 아니다 — 깊이 1 마디도 닫힌 채 시작한다", () => {
    press("env")
    const rows = view()
    expect(rows.map((r) => r.id)).toEqual(["env", "shell"])
    expect(rows.find((r) => r.id === "shell")!.ariaExpanded).toBe(false)
  })

  it("누르면 그 마디만 한 단 펼쳐지고, 다시 누르면 접힌다", () => {
    press("env")
    press("shell")
    expect(ids()).toEqual(["env", "shell", "sm-a", "sm-b"]) // 서브모델은 아직 닫힘 — 속성 줄 없음
    press("sm-a")
    expect(ids()).toEqual(["env", "shell", "sm-a", "a-1", "a-2", "sm-b"])
    press("sm-a")
    expect(ids()).toEqual(["env", "shell", "sm-a", "sm-b"])
  })

  it("펼친 · 접은 상태는 다른 마디를 눌러도 그대로다", () => {
    press("env")
    press("shell")
    press("sm-a")
    press("sm-b") // 다른 마디를 펼침 — sm-a 는 열린 채
    expect(ids()).toEqual(["env", "shell", "sm-a", "a-1", "a-2", "sm-b", "b-1"])
    press("sm-b") // sm-b 를 접음 — sm-a 는 그대로 열림
    expect(ids()).toEqual(["env", "shell", "sm-a", "a-1", "a-2", "sm-b"])
    expect(view().find((r) => r.id === "sm-a")!.ariaExpanded).toBe(true)
  })

  it("자식이 없는 마디는 펼침 단추가 없다", () => {
    press("env")
    press("shell")
    press("sm-a")
    const a1 = view().find((r) => r.id === "a-1")!
    expect(a1.toggle).toBeNull()
  })
})

describe("AasTree 뿌리 (0137)", () => {
  it("뿌리 마디에 defaultOpen 을 주지 않는다 — 부품 기본값(닫힘)을 그대로 따른다", () => {
    const out = AasTree({ root: ROOT }) as El
    const rootEl = asEl(out.props.children as ReactNode)!
    expect(rootEl.type).toBe(AasTreeNode)
    expect(rootEl.props.defaultOpen).toBeUndefined()
    expect(rootEl.props.depth).toBe(0)
  })
})
