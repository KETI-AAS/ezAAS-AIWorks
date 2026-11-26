// 0168: 학습 시작 주소의 모델 미리 고르기 — 인자 읽기 · 어느 줄 · 학습 계약을 보고 고를지.
// 못 보는 것: 화면에서 실제로 고른 채 열리는지(끝 시험 e2e/train-preselect.spec.ts 가 본다).
import { describe, expect, it } from "vitest"

import type { TrainContractView } from "@/lib/de/client"
import { modelEntryId } from "@/lib/registry/catalog-ids"
import { trainHref } from "@/lib/registry/model-links"

import { REASON_TEXT } from "./contract-reasons"
import { parsePreselectArg, planPreselect, resolvePreselect } from "./preselect"

const ROWS = [
  { composition: 3, versionId: 2 },
  { composition: 33, versionId: 22 },
]

const view = (over: Partial<TrainContractView>): TrainContractView => ({
  ai_model_version_id: 22,
  trainable: true,
  reason: null,
  algorithm: "catboost",
  framework: "catboost",
  problem_type: "binary_classification",
  features: [{ name: "x", dtype: "float", unit: null, train_min: null, train_max: null, allowed_values: null, is_required: true }],
  target: { name: "y", dtype: "int", labels: ["0", "1"] },
  params: [],
  provenance: "real",
  ...over,
})

describe("주소 인자 읽기", () => {
  it("reg-N 은 모델 버전 번호 N", () => {
    expect(parsePreselectArg("reg-22")).toEqual({ kind: "version", versionId: 22 })
    expect(parsePreselectArg("  reg-2 ")).toEqual({ kind: "version", versionId: 2 })
  })
  it("없음 · 빈 값은 인자 없음(지금 그대로)", () => {
    expect(parsePreselectArg(undefined)).toEqual({ kind: "none" })
    expect(parsePreselectArg("")).toEqual({ kind: "none" })
    expect(parsePreselectArg("   ")).toEqual({ kind: "none" })
    expect(parsePreselectArg([])).toEqual({ kind: "none" })
  })
  it("숫자가 아니거나 reg-N 꼴이 아니면 bad", () => {
    for (const raw of ["22", "reg-", "reg-abc", "reg-0", "reg-2x", "regd-5", "predictive-maintenance"]) {
      expect(parsePreselectArg(raw), raw).toEqual({ kind: "bad", raw })
    }
  })
  it("인자가 여럿이면 첫째만", () => {
    expect(parsePreselectArg(["reg-22", "reg-2"])).toEqual({ kind: "version", versionId: 22 })
  })
})

describe("trainHref 와 인자 읽기는 같은 뜻", () => {
  it("만든 주소의 model 인자를 읽으면 그 버전 번호", () => {
    expect(trainHref(22)).toBe("/training/start?model=reg-22")
    const raw = new URL(trainHref(22), "http://x").searchParams.get("model")
    expect(parsePreselectArg(raw ?? undefined)).toEqual({ kind: "version", versionId: 22 })
    expect(raw).toBe(modelEntryId(22))
  })
})

describe("어느 줄을 고를지", () => {
  it("인자 없음 · 등록 서버에 못 닿음은 아무 말 없이 그대로", () => {
    expect(planPreselect({ kind: "none" }, ROWS)).toEqual({ kind: "none" })
    expect(planPreselect({ kind: "version", versionId: 22 }, null)).toEqual({ kind: "none" })
  })
  it("목록에 있는 버전은 그 줄의 짝과 버전을 가리킨다", () => {
    expect(planPreselect({ kind: "version", versionId: 22 }, ROWS)).toEqual({ kind: "check", versionId: 22, composition: "33" })
    expect(planPreselect({ kind: "version", versionId: 2 }, ROWS)).toEqual({ kind: "check", versionId: 2, composition: "3" })
  })
  it("목록에 없는 버전 · 읽지 못한 인자는 고르지 않고 까닭 한 줄", () => {
    const missing = planPreselect({ kind: "version", versionId: 99 }, ROWS)
    expect(missing).toMatchObject({ kind: "note" })
    expect(missing.kind === "note" && missing.message).toContain("reg-99")
    const bad = planPreselect({ kind: "bad", raw: "abc" }, ROWS)
    expect(bad.kind === "note" && bad.message).toContain("abc")
  })
})

describe("학습 계약을 보고 고를지", () => {
  const check = { kind: "check", versionId: 22, composition: "33" } as const

  it("계약을 읽는 동안은 고르지도 말하지도 않는다", () => {
    expect(resolvePreselect(check, { kind: "idle" })).toEqual({ composition: null, note: null })
    expect(resolvePreselect(check, { kind: "loading" })).toEqual({ composition: null, note: null })
  })
  it("학습할 수 있으면 그 짝을 고른다", () => {
    expect(resolvePreselect(check, { kind: "ok", view: view({}) })).toEqual({ composition: "33", note: null })
  })
  it("학습할 수 없으면 고르지 않고 계약 까닭 글을 그대로 쓴다", () => {
    const r = resolvePreselect(check, { kind: "ok", view: view({ trainable: false, reason: "not_tabular" }) })
    expect(r.composition).toBeNull()
    expect(r.note).toContain("not_tabular")
    expect(r.note).toContain(REASON_TEXT.not_tabular)
  })
  it("학습할 수 없는데 까닭이 비어 와도 고르지 않고 말한다", () => {
    const r = resolvePreselect(check, { kind: "ok", view: view({ trainable: false, reason: null }) })
    expect(r.composition).toBeNull()
    expect(r.note).toContain("학습할 수 없어")
  })
  it("계약을 못 읽으면 고르지 않고 까닭 한 줄", () => {
    const r = resolvePreselect(check, { kind: "fail", message: "엔진에 닿지 못했습니다", code: null })
    expect(r.composition).toBeNull()
    expect(r.note).toContain("엔진에 닿지 못했습니다")
  })
  it("계획이 이미 까닭이면 그대로 전한다", () => {
    expect(resolvePreselect({ kind: "note", message: "m" }, { kind: "idle" })).toEqual({ composition: null, note: "m" })
    expect(resolvePreselect({ kind: "none" }, { kind: "idle" })).toEqual({ composition: null, note: null })
  })
})
