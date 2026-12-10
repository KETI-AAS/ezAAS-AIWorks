// registry 0299 — 등록 묶음 기준 입력을 화면 줄로 바꿀 때 낱말 · 출발 판 번호 · 정답 열 빼기. 칸 이름은 지어낸 것만 쓴다.
import { describe, expect, it, vi } from "vitest"

const reply = vi.hoisted(() => ({ value: null as unknown }))
vi.mock("@/lib/registry/registrations", () => ({ getReferenceInput: async () => reply.value }))

import type { InputField } from "./contract"
import { loadReferenceRows } from "./reference-source"

const inputs: InputField[] = [{ name: "alpha", dtype: "float", required: true }]

describe("loadReferenceRows", () => {
  it("계약에 없는 칸(정답 열)은 빼고 알리며, 출발 판에서 읽었으면 그 번호를 넘긴다", async () => {
    reply.value = { kind: "ready", rows: [{ alpha: 1.5, label: 1 }], readFrom: 3 }
    const s = await loadReferenceRows(9, inputs)
    expect(s.origin).toBe("reference")
    expect(s.rows).toEqual([{ alpha: "1.5" }])
    expect(s.readFrom).toBe(3)
    expect(s.note).toBe("등록 때 담은 기준 입력 · 모델이 받지 않아 뺀 칸: label")
  })

  it("묶음에 기준 입력이 없으면 까닭을 「기준 입력」 낱말로 준다(예시 · 실제 아님 낱말 없음)", async () => {
    reply.value = { kind: "missing" }
    const s = await loadReferenceRows(9, inputs)
    expect(s.unavailable).toBe("등록 때 기준 입력이 담기지 않았습니다")
    expect(s.rows).toEqual([])
  })
})
