import { describe, expect, it } from "vitest"

import type { DeResult, ModelVersionStatus } from "@/lib/de/client"
import { datasetItem, modelItem, pairLine } from "@/lib/registry/catalog-fixtures"

import { buildRows, countText, failedCount, needsAttention, stateOfVersion, UNREAD_CATALOG, type VersionRead } from "./admin-rows"
import { versionLines } from "./version-lines"
import { readOf, readVersions } from "./version-reads"

const view = (over: Partial<ModelVersionStatus> = {}): ModelVersionStatus => ({
  ai_model_version_id: 61,
  prepare: { job_id: 9, status: "succeeded", error: null, provenance: "real" },
  readiness: { state: "ready", missing: null, conflicts: null },
  serving: { state: "off", desired_state: "off", changed_at: null },
  review: null,
  ...over,
})
const ok = (over: Partial<ModelVersionStatus> = {}): VersionRead => ({ kind: "ok", view: view(over) })
const failedPrep = (code: string, message = "") => ({ job_id: 9, status: "failed", error: { code, message }, provenance: "real" })
const label = (read: VersionRead | undefined) => {
  const s = stateOfVersion(read)
  return [s.key, s.label, needsAttention(s)]
}

describe("표 줄", () => {
  it("목록 셋의 줄 수 그대로이고 모델은 마지막 버전을 가리킨다", () => {
    const rows = buildRows({ models: [modelItem()], datasets: [datasetItem()], pairs: [pairLine()] })
    expect(rows.map((r) => [r.type, r.id, r.version, r.registeredAt, r.href])).toEqual([
      ["dataset", 4, "1.0", "2026-11-10", "/datasets/regd-4"],
      ["model", 61, "train-50", "2026-11-10", "/models/reg-61"],
      ["pair", 49, "1.0", "2026-11-10", "/pairs/regp-49"],
    ])
    expect(buildRows(UNREAD_CATALOG)).toEqual([])
  })

  it("타일 수: 못 읽으면 「—」, 상한까지 받으면 「200 이상」", () => {
    expect([countText(null), countText([]), countText(Array(199)), countText(Array(200))]).toEqual(["—", "0", "199", "200 이상"])
  })
})

describe("모델 버전의 상태", () => {
  it("판정 낱말 · 검토 · 실패 · 판정 아님을 가르고, 확인됨이 아닌 것만 「확인 필요」 에 든다", () => {
    expect(label(ok())).toEqual(["ready", "확인됨", false])
    expect(label(ok({ readiness: { state: "risk", missing: null, conflicts: null } }))).toEqual(["attention", "엇갈림이 있음", true])
    expect(label(ok({ readiness: { state: "degraded", missing: null, conflicts: null } }))).toEqual(["attention", "빠진 것이 있음", true])
    expect(label(ok({ readiness: { state: "blocked", missing: null, conflicts: null } }))).toEqual(["failed", "쓸 수 없음", true])
    expect(label(ok({ prepare: failedPrep("prep.needs_review", "— 의심: executable_name reference/run.sh") }))).toEqual(["pending", "검토 대기", true])
    expect(label(ok({ prepare: failedPrep("prep.trial_failed") }))).toEqual(["failed", "검사 실패", true])
    expect(label(ok({ review: { decision: "rejected", by: 1, at: null, reason: "안 됨" } }))).toEqual(["failed", "거절됨", true])
    // real 이 아닌 판정은 확인됨으로 읽지 않는다
    expect(label(ok({ prepare: { job_id: 9, status: "succeeded", error: null, provenance: "simulated" } }))).toEqual(["unjudged", "판정 없음", true])
    expect(label({ kind: "missing" })).toEqual(["missing", "AI 엔진에 없음", true])
    // 아직 모르는 것은 문제로 세지 않는다
    expect(label(undefined)).toEqual(["loading", "읽는 중", false])
    expect(label({ kind: "unreadable" })).toEqual(["unreadable", "읽지 못함", false])
    expect(label(ok({ prepare: { job_id: 9, status: "running", error: null, provenance: null } }))).toEqual(["checking", "검사 중", false])
  })

  it("어떤 문제인지 글로 남긴다", () => {
    const s = stateOfVersion(ok({ readiness: { state: "degraded", missing: [{ what: "reference_input", fill: "file" }], conflicts: null } }))
    expect(s.problems).toEqual(["빠진 것 reference_input — 파일을 고쳐 다시 올림"])
    expect(stateOfVersion(ok({ prepare: failedPrep("prep.needs_review", "— 의심: executable_name reference/run.sh") })).problems[0]).toContain("reference/run.sh")
  })

  it("「검증 실패」 수는 하나라도 모르면 null 이다(0 으로 세지 않는다)", () => {
    const rows = buildRows({ models: [modelItem(), modelItem({ ai_model_id: 48, latest_version: { ai_model_version_id: 70, version: "1.0", created_at: null } })], datasets: null, pairs: null })
    const bad = ok({ prepare: failedPrep("prep.trial_failed") })
    expect(failedCount(rows, { 61: bad, 70: ok() }, true)).toBe(1)
    expect(failedCount(rows, { 61: bad }, true)).toBeNull()
    expect(failedCount(rows, { 61: bad, 70: { kind: "unreadable" } }, true)).toBeNull()
    expect(failedCount([], {}, false)).toBeNull()
  })
})

describe("모델 버전 읽기", () => {
  const fail = (status: number): DeResult<ModelVersionStatus> => ({ kind: "error", status, code: "x", message: "x", retryable: false, deMessage: null })

  it("404 만 「없음」, 그 밖의 실패는 「못 읽음」", () => {
    expect(readOf({ kind: "ok", status: 200, data: view() }).kind).toBe("ok")
    expect(readOf(fail(404)).kind).toBe("missing")
    expect(readOf(fail(500)).kind).toBe("unreadable")
  })

  it("한 번에 정한 수까지만 보내고, 하나가 던져도 모두 답을 남긴다", async () => {
    let live = 0
    let most = 0
    const got: Record<number, string> = {}
    await readVersions(
      [1, 2, 3, 4, 5],
      async (id) => {
        most = Math.max(most, ++live)
        await Promise.resolve()
        live -= 1
        if (id === 3) throw new Error("끊김")
        return { kind: "ok", status: 200, data: view() }
      },
      (id, r) => (got[id] = r.kind),
      2,
    )
    expect(most).toBe(2)
    expect(got).toEqual({ 1: "ok", 2: "ok", 3: "unreadable", 4: "ok", 5: "ok" })
  })

  it("버전 기록 본문: 꼴이 틀리면 null(빈 기록이 아니다)", () => {
    expect(versionLines({ versions: [{ version: "1.0", created_at: "2026-11-26T01:00:00Z" }, { version: "0.9" }] })?.map((v) => [v.version, v.date])).toEqual([
      ["1.0", "2026-11-26"],
      ["0.9", "—"],
    ])
    expect(versionLines({})).toBeNull()
    expect(versionLines({ versions: [{}] })).toBeNull()
  })
})
