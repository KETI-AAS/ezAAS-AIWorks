import { describe, expect, it, test, vi } from "vitest"

import { countLines, deletePair, parseDeletePlan, readDeletePlan, servingToSleep, sleepThenReadPlan, type DeletePlan, type PlanResult } from "./pair-delete"
import { parsePairLine } from "@/lib/registry/catalog-parse"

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

describe("켜진 서빙 끄기", () => {
  const serving = { code: "serving_on", message: "서빙이 켜져 있다", items: ["7"] }
  const on: DeletePlan = { ...PLAN, blockers: [serving] }
  const read = (...plans: DeletePlan[]) => vi.fn(async (): Promise<PlanResult> => ({ kind: "ok", plan: plans.length > 1 ? plans.shift()! : plans[0] }))
  const pause = async () => {}

  it("막는 것이 서빙뿐일 때만 끌 버전을 낸다", () => {
    expect(servingToSleep(on)).toEqual([7])
    expect(servingToSleep(PLAN)).toEqual([])
    expect(servingToSleep({ ...on, blockers: [serving, { code: "inference_running", message: "x", items: ["1"] }] })).toEqual([])
  })

  it("끄기를 부르고 서빙 막힘이 없어질 때까지 미리보기를 다시 읽는다", async () => {
    const sleep = vi.fn(async () => ({ kind: "ok" as const, status: 202, data: {} }))
    const again = read(on, on, PLAN)
    expect(await sleepThenReadPlan(7, [7], { sleep, read: again, pause })).toEqual({ kind: "ok", plan: PLAN, notice: "서빙을 껐습니다." })
    expect(sleep).toHaveBeenCalledWith(7)
    expect(again).toHaveBeenCalledTimes(3)
    const never = await sleepThenReadPlan(7, [7], { sleep, read: read(on), pause }, 3)
    expect(never.notice).toContain("아직 서빙이 꺼지는 중")
  })

  it("끄기가 실패하면 까닭을 알리고 지금 미리보기를 둔다", async () => {
    const sleep = async () => ({ kind: "wait" as const, retryAfterSeconds: 5, code: "relay.de_unreachable", message: "AI 엔진에 닿지 못했다" })
    const r = await sleepThenReadPlan(7, [7], { sleep, read: read(on), pause })
    expect(r.kind === "ok" && r.plan).toEqual(on)
    expect(r.notice).toContain("AI 엔진에 닿지 못했다")
  })
})

test("목록의 짝 줄은 삭제가 부를 모델 버전 번호를 싣는다", () => {
  const line = { aas_composition_id: 1, ai_model_id: 2, ai_dataset_id: 3, model_name: "m", dataset_name: "d" }
  expect(parsePairLine({ ...line, ai_model_version_id: 7 })?.ai_model_version_id).toBe(7)
  expect(parsePairLine(line)?.ai_model_version_id).toBeNull()
})
