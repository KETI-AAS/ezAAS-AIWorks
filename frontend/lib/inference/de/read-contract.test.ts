// 엔진 명세 → 화면 계약. 출력 칸의 표시 종류(확률 %) · 낱값 짝짓기(answer-shape.ts)도 여기서 같이 본다 —
// 둘 다 명세를 읽은 출력 칸에서만 쓰이므로 같은 명세로 한 번에 본다.
import { expect, test } from "vitest"

import type { InputContractView, ModelVersionStatus } from "@/lib/de/client"
import { displayKindOf, recordsOf } from "../answer-shape"
import { formatOutput } from "../result-registry"
import { NEEDS_REVIEW_REASON, readContractFromDe } from "./read-contract"

const feat = (name: string, dtype = "float", extra: object = {}) => ({ name, dtype, is_required: true, ...extra })
const spec = (over: Partial<InputContractView> = {}): InputContractView => ({
  ai_model_version_id: 2,
  prepared: true,
  modality: "tabular",
  problem_type: "classification",
  features: [
    feat("Air temperature [K]", "float", { unit: "K", train_min: 295.3, train_max: 304.5 }),
    feat("Process temperature [K]"),
    feat("Rotational speed [rpm]", "int"),
    feat("Torque [Nm]"),
    feat("Tool wear [min]"),
    feat("Type", "string", { allowed_values: ["L", "M", "H"] }),
  ],
  output_contract: { element: "number", outputs: [{ name: "Machine failure", meaning: "고장 여부(0/1)", labels: ["0", "1"] }] },
  provenance: "real",
  ...over,
})
const version = (over: Partial<ModelVersionStatus> = {}): ModelVersionStatus => ({
  ai_model_version_id: 2,
  prepare: null,
  serving: { state: "on", desired_state: "on", changed_at: null },
  readiness: null,
  ...over,
})
const problemsOf = (r: ReturnType<typeof readContractFromDe>) => (r.ok ? [] : r.problems)

test("준비된 표 명세는 같은 순서 · 같은 이름의 입력이 되고, 출력은 표시 종류(확률 %)를 싣고, 낱값 답은 출력 이름에 짝지어진다", () => {
  const r = readContractFromDe(spec(), version(), 2)
  if (!r.ok) throw new Error("ok 여야 한다")
  const c = r.contract
  expect(c.inputs.map((f) => f.name)).toEqual([
    "Air temperature [K]", "Process temperature [K]", "Rotational speed [rpm]", "Torque [Nm]", "Tool wear [min]", "Type",
  ])
  expect(c.inputs[0]).toEqual({ name: "Air temperature [K]", dtype: "float", required: true, unit: "K", trainMin: 295.3, trainMax: 304.5 })
  expect(c.inputs[2].dtype).toBe("int")
  expect(c.inputs[5]).toMatchObject({ dtype: "string", allowedValues: ["L", "M", "H"] })
  expect(c.outputs).toEqual([{ name: "Machine failure", kind: "value", description: "고장 여부(0/1)", labels: ["0", "1"] }])
  expect([c.source, c.provenance, c.versionId, c.answerShape]).toEqual(["engine", "real", 2, "scalar"])
  expect(recordsOf([0, 1], c.outputs, c.answerShape)).toEqual([{ "Machine failure": 0 }, { "Machine failure": 1 }])
  const two = [...c.outputs, { name: "b", kind: "value" }]
  expect(recordsOf([0, 1], two, "scalar")).toEqual([0, 1])
  expect(recordsOf([0, 1], c.outputs, null)).toEqual([0, 1])

  // 확률 칸: 이름이 probability 이거나 뜻에 「확률」이 들면 % 로 보이고 값은 그대로, 그 밖은 값 그대로.
  expect(displayKindOf("probability", null)).toBe("probability")
  expect(displayKindOf("score", "고장 확률")).toBe("probability")
  expect(displayKindOf("machine_failure", "고장 여부 0/1")).toBe("value")
  expect(displayKindOf("Machine failure", "Machine failure prediction (0/1)")).toBe("value")
  expect(displayKindOf("probability_raw", null)).toBe("value")
  // 판 50 꼴 명세: 출력 둘(machine_failure · probability). 읽은 계약이 표시 종류를 그대로 실어 나른다.
  const pv50 = readContractFromDe(
    spec({
      output_contract: {
        element: "object",
        outputs: [
          { name: "machine_failure", meaning: "고장 여부(0/1)" },
          { name: "probability", meaning: "고장 확률" },
        ],
      },
    }),
    null,
    50,
  )
  if (!pv50.ok) throw new Error("ok 여야 한다")
  expect(pv50.contract.outputs.map((o) => [o.name, o.kind])).toEqual([
    ["machine_failure", "value"],
    ["probability", "probability"],
  ])
  expect(formatOutput(pv50.contract.outputs[1], 0.0123)).toBe("1.2%")
  expect(formatOutput(pv50.contract.outputs[0], 1)).toBe("1")
})

test("판정 degraded 와 risk 는 실패이고 까닭 줄이 path 별로 나온다", () => {
  const degraded = readContractFromDe(
    spec({ prepared: false }),
    version({
      prepare: { job_id: 1, status: "succeeded", error: null },
      readiness: { state: "degraded", missing: [{ what: "input_unit", fill: "aas" }, { what: "latency", fill: "engine" }], conflicts: null },
    }),
    2,
  )
  expect(degraded).toMatchObject({ ok: false, source: "engine" })
  expect(problemsOf(degraded)).toEqual([
    { path: "readiness", message: "판정: 빠진 것이 있음 — 추론은 확인된 모델만 받습니다." },
    { path: "readiness.missing.input_unit", message: "AAS 를 고쳐 다시 올린다." },
    { path: "readiness.missing.latency", message: "AI 엔진이 재야 하는 값이다(사용자가 고칠 수 없다)." },
  ])
  const risk = readContractFromDe(
    spec({ prepared: false }),
    version({ readiness: { state: "risk", missing: null, conflicts: { "Torque [Nm]": { aas: "float", file: "int", chosen: "file" } } } }),
    2,
  )
  expect(problemsOf(risk).map((p) => p.path)).toEqual(["readiness", "readiness.conflicts.Torque [Nm]"])
  expect(problemsOf(risk)[1].message).toBe("AAS 신고값과 파일 실측이 다르다 — AAS: float · 파일: int · 채택: 파일.")
})

test("모델 올리기 없음 · 진행 중 · 실패는 엔진 문구를 그대로 까닭으로 준다", () => {
  const off = spec({ prepared: false })
  expect(problemsOf(readContractFromDe(off, version(), 2))).toEqual([{ path: "prepare", message: "모델 올리기를 하지 않은 판이다." }])
  const running = version({ prepare: { job_id: 1, status: "running", error: null } })
  expect(problemsOf(readContractFromDe(off, running, 2))[0].message).toBe("모델 올리기가 진행 중이다(추론 준비 검사 중).")
  const failed = version({ prepare: { job_id: 1, status: "failed", error: { code: "prepare.scan_rejected", message: "pickle 금지" } } })
  expect(problemsOf(readContractFromDe(off, failed, 2))[0]).toEqual({
    path: "prepare",
    message: "모델 올리기가 실패했다. prepare.scan_rejected pickle 금지",
  })
})

test("image 는 파일 칸 하나와 출력 없음 안내, 빈 표와 모르는 종류는 실패다", () => {
  const img = readContractFromDe(spec({ modality: "image", features: [], output_contract: null }), version(), 2)
  if (!img.ok) throw new Error("ok 여야 한다")
  expect(img.contract.inputs).toEqual([{ name: "image", dtype: "image", required: true }])
  expect(img.contract.outputs).toEqual([])
  expect(img.notes).toEqual([{ path: "output_contract", message: "AI 엔진 명세에 출력 이름이 없어 받은 값을 그대로 보입니다." }])
  expect(problemsOf(readContractFromDe(spec({ features: [] }), version(), 2))[0].message).toBe("AI 엔진 명세에 입력 칸이 없다.")
  expect(problemsOf(readContractFromDe(spec({ modality: "video" }), version(), 2))[0].message).toBe("모르는 입력 종류: video")
})

test("이름 표 · 확률 대상 두 열쇠를 옮기고, null 과 열쇠 없음(옛 판)은 넣지 않는다", () => {
  const names = { "0": { und: "no failure", ko: "정상" }, "1": { und: "machine failure", ko: "고장" } }
  const r = readContractFromDe(
    spec({
      output_contract: {
        element: "object",
        outputs: [
          { name: "machine_failure", labels: ["0", "1"], label_names: names, probability_of: null },
          { name: "probability", label_names: null, probability_of: "1" },
          { name: "old_style" },
        ],
      },
    }),
    version(),
    2,
  )
  if (!r.ok) throw new Error("ok 여야 한다")
  const [target, prob, old] = r.contract.outputs
  expect(target.labelNames).toEqual(names)
  expect("probabilityOf" in target).toBe(false)
  expect(prob.probabilityOf).toBe("1")
  expect("labelNames" in prob).toBe(false)
  expect("labelNames" in old || "probabilityOf" in old).toBe(false)
})

test("확인 필요 판은 실패라 하지 않는다 — 결정 전은 승인 안내 · 결정 뒤는 상세 위 줄과 같은 글", () => {
  const off = spec({ prepared: false })
  const pending = version({
    prepare: { job_id: 5, status: "failed", error: { code: "prep.needs_review", message: "모든 관문을 지났으나 … — 의심: executable_name reference/run.sh" } },
  })
  expect(problemsOf(readContractFromDe(off, pending, 2))[0]).toEqual({ path: "prepare", message: NEEDS_REVIEW_REASON })
  expect(problemsOf(readContractFromDe(off, pending, 2))[0].message).not.toContain("실패")
  const rejected = version({
    prepare: { job_id: 5, status: "failed", error: { code: "prep.needs_review", message: "…" } },
    review: { decision: "rejected", reason: "실행 파일", at: "2026-11-28T00:00:00Z", by: 1 },
  } as never)
  expect(problemsOf(readContractFromDe(off, rejected, 2))[0].message).toBe("관리자가 거절했습니다 — 실행 파일")
  const approvedNotReady = version({
    prepare: { job_id: 5, status: "failed", error: { code: "prep.needs_review", message: "…" } },
    review: { decision: "approved", reason: null, at: "2026-11-28T00:00:00Z", by: 1 },
    readiness: { state: "degraded", missing: [], conflicts: null },
  } as never)
  expect(problemsOf(readContractFromDe(off, approvedNotReady, 2))[0].message).toBe("승인됨 — 빠진 정보가 있어 아직 추론 못 함")
})

test("올리기 검사 실패는 아는 코드면 쉬운 말 + 코드(엔진 원문 「…했다」 대신)", () => {
  const off = spec({ prepared: false })
  const trial = version({ prepare: { job_id: 7, status: "failed", error: { code: "prep.trial_failed", message: "시험 띄우기가 실패했다" } } })
  expect(problemsOf(readContractFromDe(off, trial, 2))[0]).toEqual({
    path: "prepare",
    message: "올리기 검사가 실패했습니다 — 시험으로 띄워 보지 못했습니다(prep.trial_failed)",
  })
})

test("image 의 입력 크기 · 색은 input_contract 에서 옮기고, 동적 크기는 싣지 않는다", () => {
  const field = (input_contract: Record<string, unknown>) => {
    const r = readContractFromDe(spec({ modality: "image", features: [], output_contract: null, input_contract }), version(), 2)
    if (!r.ok) throw new Error("ok 여야 한다")
    return r.contract.inputs[0]
  }
  expect(field({ input_size: [224, 320], color_mode: "rgb" })).toMatchObject({ inputSize: [224, 320], colorMode: "rgb" })
  expect(field({ input_size: [-1, -1] }).inputSize).toBeUndefined()
})

test("문제 종류와 정답 출력 표시를 옮긴다 · 정답 표시가 없으면 칸을 만들지 않는다 · AAS 견본은 문제 종류가 없다", () => {
  const outputs = [
    { name: "load_ratio", meaning: "부하율", is_target: true },
    { name: "score", meaning: "점수", is_target: false },
    { name: "old", meaning: "옛 판" },
  ]
  const r = readContractFromDe(spec({ problem_type: "regression", output_contract: { element: "object", outputs } }), version(), 2)
  if (!r.ok) throw new Error("ok 여야 한다")
  expect(r.contract.problemType).toBe("regression")
  expect(r.contract.outputs.map((o) => o.isTarget)).toEqual([true, undefined, undefined])
  expect("isTarget" in r.contract.outputs[1]).toBe(false)
  const none = readContractFromDe(spec({ problem_type: null }), version(), 2)
  expect(none.ok && none.contract.problemType).toBeNull()
})
