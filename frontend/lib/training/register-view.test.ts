// 이 시험이 못 보는 것: 실제 엔진 몸통 모양 · 화면 그리기(끝 시험이 본다). 단추 상태 판단 한 함수만 본다.
import { describe, expect, it } from "vitest"

import type { ReportRecord, TrainRunReport } from "./report-body"
import { BELOW_TEXT, NOT_SET_NOTE, NO_CANDIDATE_TEXT, REFERENCE_NOTICE, RUNNING_TEXT, registerView, type RegisterKind } from "./register-view"

type Case = {
  name: string
  status: string | null
  result: ReportRecord | null
  recipe?: ReportRecord
  kind: RegisterKind
  bundle: boolean
  aasx: boolean
  register: "none" | "on" | "off"
  text?: string
  version?: number
  task?: string
}

const cand = { bundle_storage_object_id: 11, aasx_storage_object_id: 12 }
const res = (over: ReportRecord): ReportRecord => ({ validation_verdict: "passed", produced_model_version_id: null, ...cand, ...over })
const report = (c: Case): TrainRunReport => ({
  run: { train_run_id: 9 },
  recipe: { algorithm: "random_forest", problem_type: "binary_classification", ...c.recipe },
  result: c.result,
  model_file: null,
  events: [],
  container: null,
  log: null,
})

const CASES: Case[] = [
  { name: "학습이 아직 돈다", status: "running", result: null, kind: "running", bundle: false, aasx: false, register: "none", text: RUNNING_TEXT },
  { name: "잡 상태를 아직 모른다", status: null, result: null, kind: "running", bundle: false, aasx: false, register: "none", text: RUNNING_TEXT },
  { name: "끝났는데 결과 행 없음", status: "failed", result: null, kind: "no_result", bundle: false, aasx: false, register: "none", text: "결과가 기록되지 않았습니다" },
  { name: "통과", status: "succeeded", result: res({}), kind: "ready", bundle: true, aasx: true, register: "on", text: REFERENCE_NOTICE, task: "binary_classification" },
  { name: "다중 분류는 엔진 낱말 그대로", status: "succeeded", result: res({}), recipe: { problem_type: "multiclass_classification" }, kind: "ready", bundle: true, aasx: true, register: "on", task: "multiclass_classification" },
  { name: "회귀는 엔진 낱말 그대로", status: "succeeded", result: res({}), recipe: { problem_type: "regression" }, kind: "ready", bundle: true, aasx: true, register: "on", task: "regression" },
  { name: "판정 안 함", status: "succeeded", result: res({ validation_verdict: "not_set" }), kind: "not_set", bundle: true, aasx: true, register: "on", text: NOT_SET_NOTE },
  { name: "미달", status: "succeeded", result: res({ validation_verdict: "below_threshold" }), kind: "below_threshold", bundle: true, aasx: true, register: "off", text: BELOW_TEXT },
  { name: "이미 이어짐", status: "succeeded", result: res({ produced_model_version_id: 12 }), kind: "linked", bundle: true, aasx: true, register: "none", text: "등록했습니다 — 모델 버전 12", version: 12 },
  { name: "후보 없음(옛 학습)", status: "succeeded", result: res({ bundle_storage_object_id: null, aasx_storage_object_id: null }), kind: "no_candidate", bundle: false, aasx: false, register: "none", text: NO_CANDIDATE_TEXT },
  { name: "모르는 판정", status: "succeeded", result: res({ validation_verdict: "maybe" }), kind: "blocked", bundle: true, aasx: true, register: "off" },
  { name: "묶음 칸만 참", status: "succeeded", result: res({ aasx_storage_object_id: null }), kind: "blocked", bundle: true, aasx: false, register: "off" },
  { name: "AASX 칸만 참", status: "succeeded", result: res({ bundle_storage_object_id: null }), kind: "blocked", bundle: false, aasx: true, register: "off" },
  { name: "문제 종류를 못 옮김", status: "succeeded", result: res({}), recipe: { problem_type: "clustering" }, kind: "blocked", bundle: true, aasx: true, register: "off" },
]

describe("registerView", () => {
  it.each(CASES)("$name", (c) => {
    const v = registerView(report(c), c.status)
    expect({ kind: v.kind, bundle: v.bundle, aasx: v.aasx, register: v.register }).toEqual({
      kind: c.kind, bundle: c.bundle, aasx: c.aasx, register: c.register,
    })
    if (c.text) expect([...v.lines, v.offReason, v.registeredText].join("\n")).toContain(c.text)
    expect(v.versionId).toBe(c.version ?? null)
    // 받기가 켜지면 기준 줄 안내가 먼저, 등록이 눌리는 경우에만 이름 · 종류가 있다.
    if (v.bundle || v.aasx) expect(v.lines[0]).toBe(REFERENCE_NOTICE)
    expect(v.draft !== null).toBe(v.register === "on")
    if (c.task) expect(v.draft).toEqual({ name: "random_forest 학습 9", taskType: c.task })
    if (v.register === "off") expect(v.offReason).toBeTruthy()
  })

  it("바탕 판 번호가 있으면 이름을 고를 때 쓰도록 싣는다", () => {
    const base = report(CASES[3])
    expect(registerView({ ...base, run: { train_run_id: 9, base_ai_model_version_id: 3 } }, "succeeded").draft).toEqual({
      name: "random_forest 학습 9",
      taskType: "binary_classification",
      baseVersionId: 3,
    })
  })
})
