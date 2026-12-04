import { expect, test } from "vitest"

import { conflictText } from "@/lib/de/conflict-text"

import { buildSaveBody, checkDraft, parseOverrides, planConflicts, sourceLine, type Draft } from "./conflict-fix"

const CONFLICTS = {
  output_target: { target: "Torque", source: "aas", answer_keys: ["label"] },
  output_names: { declared: ["Torque"], answer_keys: ["label", "prob_P"], absent: ["Torque"] },
  output_labels: { target: "label", labels: ["a", "b"] },
  modality: { aas: "image", registry: "tabular", chosen: "aas" }, // 엔진 실제 꼴: AAS 값 ↔ 등록 2단계 값
  ai_framework: { aas: "torch", file: "sklearn", chosen: "file" },
  python_version: { aas: "3.11", registry: "3.12", chosen: "registry" },
}
const plan = (c: unknown) => planConflicts(c, conflictText)

test("어긋남이 있는 칸만 열리고 칸 대응은 서비스와 같다 — 출력 이름 둘은 한 칸, 파일 쪽은 까닭만", () => {
  const p = plan(CONFLICTS)
  expect(p.fix.map((f) => [f.field, f.conflictKey])).toEqual([
    ["output_target", "output_target"],
    ["outputs", "output_names"],
    ["class_labels", "output_labels"],
    ["modality", "modality"],
    ["ai_framework", "ai_framework"], // 도구 칸은 0197 부터 고칠 수 있다
  ])
  expect(p.locked.map((l) => l.conflictKey)).toEqual(["python_version"])
  expect(p.locked.every((l) => l.reason.includes("고"))).toBe(true)
  expect(plan(null)).toEqual({ fix: [], locked: [] }) // 어긋남이 없으면 열리는 칸이 없다
  expect(plan({ output_dimensions: { declared: ["x"] }, output_names: { declared: ["y"] } }).fix).toHaveLength(1)
})

test("AAS 값 ↔ 실제 값을 나란히 읽고, 입력칸은 엔진이 준 실제 값으로 미리 채운다", () => {
  const by = Object.fromEntries(plan(CONFLICTS).fix.map((f) => [f.field, f]))
  expect([by.output_target.aasText, by.output_target.actualText]).toEqual(["Torque", "label"])
  expect(by.output_target.initial).toEqual({ field: "output_target", value: "label" }) // 답의 열쇠가 하나면 그대로
  expect(by.outputs.initial).toEqual({ field: "outputs", rows: [{ name: "label", meaning: "" }, { name: "prob_P", meaning: "" }] })
  expect(by.modality.initial).toEqual({ field: "modality", value: "tabular" })
  expect(by.class_labels.actualText).toBeNull() // 엔진이 실제 값을 안 준 칸은 지어내지 않는다(AAS 값으로 채울 뿐)
  expect(by.class_labels.initial).toEqual({ field: "class_labels", text: "a\nb" })
  // 엔진의 실제 꼴(output_dimensions · class_labels 는 {aas, registry, chosen}): 미리 채움은 registry, 안내는 실제 값이 없는 칸에만
  const real = plan({
    output_dimensions: { aas: ["Torque"], registry: ["label", "prob_P"], chosen: "aas" },
    class_labels: { aas: ["x"], registry: ["a", "b"], chosen: "aas" },
  })
  expect(real.fix.map((f) => [f.field, f.aasText, f.actualText, f.note])).toEqual([
    ["outputs", "Torque", "label, prob_P", null],
    ["class_labels", "x", "a, b", null],
  ])
  expect(real.fix[0].initial).toEqual({ field: "outputs", rows: [{ name: "label", meaning: "" }, { name: "prob_P", meaning: "" }] })
  expect(real.fix[1].initial).toEqual({ field: "class_labels", text: "a\nb" })
  expect(by.class_labels.note).toContain("실제 값을 알려 주지 않았습니다") // output_labels 는 실제 라벨이 안 온다
  const two = plan({ output_target: { target: "T", source: "aas", answer_keys: ["a", "b"] } }).fix[0]
  expect(two.initial).toEqual({ field: "output_target", value: "" }) // 열쇠가 여럿이면 사람이 고른다
  expect(two.options).toEqual(["a", "b"])
})

test("저장 몸통: 채운 칸만 서비스 꼴로 담고, 빈 칸은 빼고, 틀린 칸이 있으면 몸통 없이 칸 이름과 까닭을 준다", () => {
  const ok: Partial<Record<string, Draft>> = {
    output_target: { field: "output_target", value: " label " },
    outputs: { field: "outputs", rows: [{ name: "label", meaning: "예측" }, { name: "prob_P", meaning: "" }] },
    class_labels: { field: "class_labels", text: "a, b\nc" },
    modality: { field: "modality", value: "" }, // 비어 있음 → 뺀다
  }
  expect(buildSaveBody(ok).body).toEqual({
    fields: {
      output_target: "label",
      outputs: [{ name: "label", meaning: "예측" }, { name: "prob_P" }],
      class_labels: ["a", "b", "c"],
    },
  })
  const bad = buildSaveBody({
    output_target: { field: "output_target", value: "label" },
    outputs: { field: "outputs", rows: [{ name: "a", meaning: "" }, { name: "a", meaning: "" }] },
    class_labels: { field: "class_labels", text: "x;y" },
  })
  expect(bad.body).toBeNull()
  expect(Object.keys(bad.errors).sort()).toEqual(["class_labels", "outputs"])
  // 엔진 0153 의 출력 이름 꼴: : ; ： 없음 · 128자 이하(꼴이 틀린 칸은 엔진이 버린다)
  expect(buildSaveBody({ output_target: { field: "output_target", value: "a：b" } }).errors.output_target).toContain("쓸 수 없습니다")
  expect(buildSaveBody({ output_target: { field: "output_target", value: "x".repeat(129) } }).body).toBeNull()
  expect(buildSaveBody({ modality: { field: "modality", value: "" } }).body).toBeNull() // 채운 것이 없으면 저장할 것이 없다
})

test("저장된 고침을 안전하게 읽고 출처 줄에 AAS 값 · 고친 사람 · 시각을 싣는다 — 모르는 꼴은 건너뛴다", () => {
  const at = "2026-11-25T17:05:00+09:00"
  const saved = parseOverrides({
    output_target: { value: "label", source: "user", aas_value: "Torque", conflict: "output_target", actor: 7, at },
    outputs: { value: [{ name: "label" }], source: "user", aas_value: ["Torque"], conflict: "output_names", actor: 7, at },
    modality: { value: "tabular", source: "aas" }, // 사람이 고친 것이 아님
    unknown_field: { value: 1, source: "user" },
  })
  expect(saved.map((s) => s.field)).toEqual(["outputs", "output_target"]) // 칸 순서 · 사람이 고친 것만
  expect(sourceLine(saved.find((s) => s.field === "output_target")!)).toMatch(/^직접 고침 · AAS 값은 Torque · 사용자 7 · \d\d-\d\d \d\d:\d\d$/)
  expect(sourceLine(saved.find((s) => s.field === "outputs")!)).toContain("AAS 값은 Torque")
  expect(parseOverrides(null)).toEqual([])
  expect(sourceLine({ field: "modality", value: "x", aasValue: null, conflict: "", actor: null, at: "나쁜 시각" })).toBe("직접 고침 · AAS 값은 —")
})

test("도구 칸: 244 꼴 판정(AAS 는 scikit-learn 1.7, 실제 파일은 catboost)은 고칠 칸 하나로 열리고 실제 도구로 미리 채운다", () => {
  const p = plan({ ai_framework: { aas: "scikit-learn 1.7", file: "catboost", chosen: "file" } })
  expect(p.locked).toEqual([])
  expect(p.fix).toHaveLength(1)
  const [item] = p.fix
  expect([item.field, item.label, item.aasText, item.actualText]).toEqual(["ai_framework", "도구", "scikit-learn 1.7", "catboost"])
  expect(item.initial).toEqual({ field: "ai_framework", value: "catboost" })
  expect(buildSaveBody({ ai_framework: item.initial }).body).toEqual({ fields: { ai_framework: "catboost" } })
  // 엔진이 여덟 낱말 밖의 값을 주면 미리 채우지 않고 사람이 고른다
  expect(plan({ ai_framework: { aas: "torch", file: "Torch 2", chosen: "file" } }).fix[0].initial).toEqual({ field: "ai_framework", value: "" })
})

test("도구 칸 검사: 여덟 낱말과 글자까지 같아야 하고(대소문자 · 앞뒤 공백 · 별칭은 거절) 비어 있으면 저장에서 뺀다", () => {
  const check = (value: string) => checkDraft({ field: "ai_framework", value })
  expect(check("catboost")).toEqual({ ok: true, value: "catboost" })
  expect(check("")).toEqual({ ok: "empty" })
  for (const bad of ["CatBoost", " catboost", "torch"]) expect(check(bad)).toEqual({ ok: false, reason: "도구를 골라 주세요." })
  expect(buildSaveBody({ ai_framework: { field: "ai_framework", value: "" } }).body).toBeNull()
})

test("도구 칸 저장된 고침도 출처 줄로 읽는다", () => {
  const saved = parseOverrides({
    ai_framework: { value: "catboost", source: "user", aas_value: "scikit-learn 1.7", conflict: "ai_framework", actor: 7, at: "2026-12-04T12:00:00+00:00" },
  })
  expect(saved).toEqual([{ field: "ai_framework", value: "catboost", aasValue: "scikit-learn 1.7", conflict: "ai_framework", actor: 7, at: "2026-12-04T12:00:00+00:00" }])
  expect(sourceLine(saved[0])).toMatch(/^직접 고침 · AAS 값은 scikit-learn 1.7 · 사용자 7 · \d\d-\d\d \d\d:\d\d$/)
})
