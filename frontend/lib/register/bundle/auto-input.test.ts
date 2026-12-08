// 데이터셋 앞 줄에서 기준 입력 만들기(순수 · 카드 0237 B-①). 값은 모두 지어낸 것이다.
import { describe, expect, it } from "vitest"

import { AUTO_NOT_CSV, AUTO_READ_BYTES, AUTO_UNREADABLE, autoTable, cellKey, readDatasetHead, tableRead } from "@/lib/register/bundle/auto-input"
import { referenceRows } from "@/lib/register/bundle/reference"

const csv = (text: string, name = "d.csv") => new File([text], name)
const read = async (text: string, target = "y") => {
  const head = await readDatasetHead(csv(text), target)
  if (!head.ok) throw new Error(head.reason)
  return head
}

describe("데이터셋 앞 줄 → 기준 입력", () => {
  it("타깃 열만 빼고 열 이름 · 순서는 그대로다", async () => {
    const head = await read("b,y,a\n1,0,2\n3,1,4\n")
    expect(head).toEqual({ ok: true, columns: ["b", "a"], rows: [["1", "2"], ["3", "4"]], targetFound: true })
    expect((await read("a,b\n1,2\n", "없는열")).targetFound).toBe(false)
  })

  it("줄 수는 기준 답을 따르고 없으면 1줄이다", async () => {
    const head = await read("a,y\n1,0\n2,0\n3,0\n")
    expect(autoTable(head, null, {}).rows).toEqual([["1"]])
    expect(autoTable(head, 2, {}).rows).toEqual([["1"], ["2"]])
    expect(autoTable(head, 0, {}).rows).toEqual([["1"]])
  })

  it("고친 칸만 바뀌고 센다 — 만든 표는 올린 csv 와 같은 규칙으로 값이 된다", async () => {
    const head = await read('a,s,y\n1.5,"가, 나",0\n')
    const t = autoTable(head, 1, { [cellKey(0, 0)]: "-2" })
    expect(t.edited).toBe(1)
    const made = tableRead(t)
    expect(made.ok && referenceRows(made.file)).toEqual([{ a: -2, s: "가, 나" }])
    const empty = tableRead({ columns: ["a"], rows: [[""]] }) // 빈 값 한 칸짜리 줄도 남는다
    expect(empty.ok && referenceRows(empty.file)).toEqual([{ a: null }])
  })

  it("CSV 가 아니거나 값 줄이 없거나 열 이름이 겹치면 까닭을 준다", async () => {
    expect(await readDatasetHead(csv("a\n1\n", "d.xlsx"), "y")).toEqual({ ok: false, reason: AUTO_NOT_CSV })
    for (const text of ["a,y\n", "a,a\n1,2\n", "a,y\n1\n", "y\n1\n"]) expect(await readDatasetHead(csv(text), "y"), text).toEqual({ ok: false, reason: AUTO_UNREADABLE })
  })

  it("큰 파일은 앞만 읽고 잘린 글자 · 잘린 줄 때문에 실패하지 않는다", async () => {
    const line = "1,가\n"
    const head = await read("a,y\n" + line.repeat(Math.ceil(AUTO_READ_BYTES / 6) + 10))
    expect(head.columns).toEqual(["a"])
  })
})
