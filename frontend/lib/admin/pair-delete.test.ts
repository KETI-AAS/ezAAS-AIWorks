import { describe, expect, it, vi } from "vitest"

import { countLines, deletePair, parseDeletePlan, readDeletePlan } from "./pair-delete"

const PLAN = { whole_pair: true, counts: { model_version: 1, aas_instance: 1, new_table: 2 }, total: 4, kept_dataset: false, blockers: [], fingerprint: "a".repeat(64) }
const answer = (status: number, body: unknown) => vi.fn(async () => Response.json(body, { status })) as unknown as typeof fetch

describe("AI 페어 삭제", () => {
  it("표마다 행 수를 보이고 모르는 표도 빠뜨리지 않는다", () => {
    expect(countLines(PLAN.counts).map((c) => [c.label, c.count])).toEqual([["모델 버전", 1], ["AAS", 1], ["new_table", 2]])
  })

  it("막는 까닭의 꼴이 틀리면 미리보기를 못 읽은 것으로 본다", () => {
    expect(parseDeletePlan(PLAN)?.fingerprint).toBe(PLAN.fingerprint)
    expect(parseDeletePlan({ ...PLAN, blockers: [{ code: "x" }] })).toBeNull()
    expect(parseDeletePlan({ ...PLAN, blockers: undefined })).toBeNull()
  })

  it("지우기는 지문을 실은 DELETE 이고 409 바뀜 · 막힘은 새 미리보기를 부른다", async () => {
    const send = answer(200, { restore_file: "r.sql", total: 4 })
    expect(await deletePair(7, PLAN.fingerprint, send)).toEqual({ kind: "ok", restoreFile: "r.sql", total: 4 })
    expect(send).toHaveBeenCalledWith(`/api/admin/pairs/7?fingerprint=${PLAN.fingerprint}`, { method: "DELETE", cache: "no-store" })
    for (const code of ["registration.delete_plan_changed", "registration.delete_blocked"]) {
      expect(await deletePair(7, "f", answer(409, { error: { code, message: "바뀜" } }))).toEqual({ kind: "stale", message: "바뀜" })
    }
    expect(await deletePair(7, "f", answer(409, { error: { code: "registration.delete_busy", message: "도는 중" } }))).toEqual({ kind: "failed", message: "도는 중" })
  })

  it("403 은 서버의 글을 그대로 보이고, 끊기면 지워졌는지 모른다고 말한다", async () => {
    expect(await readDeletePlan(7, answer(403, { error: { code: "registration.admin_only", message: "관리자만 지울 수 있다" } }))).toEqual({ kind: "failed", message: "관리자만 지울 수 있다" })
    const broken = vi.fn(async () => { throw new Error("x") }) as unknown as typeof fetch
    const r = await deletePair(7, "f", broken)
    expect(r.kind === "failed" && r.message).toContain("알 수 없습니다")
  })
})
