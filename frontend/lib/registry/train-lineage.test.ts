// registry 0272: 학습으로 생긴 모델 버전의 계보 한 줄 — 서비스 응답 꼴(lineage · ancestry) → 고른 버전 → 글.
import { describe, expect, it } from "vitest"

import { parseModelDetail } from "./catalog-parse"
import { parseAncestry, parseTrainLineage, trainLineageFor, trainLineageSegments, trainLineageText } from "./train-lineage"

// 서비스 catalog_view.lineage_item · ancestry_item 꼴 그대로
const lineageRow = (vid: number, run: number, base: { id: number; name: string | null } | null) => ({
  ai_model_version_id: vid, train_run_id: run,
  base: base === null ? null : { ai_model_version_id: base.id, model_name: base.name },
  ai_ready_dataset_id: 1, dataset_name: "d", trained_by: 1,
})
const ancestryRow = (vid: number, generation: number, root: { id: number; name: string | null }, broken = false, parent?: { id: number; name: string | null }) => ({
  ai_model_version_id: vid, generation,
  parent: parent ? { ai_model_version_id: parent.id, model_name: parent.name } : null,
  root: { ai_model_version_id: root.id, model_name: root.name },
  base_model: null, from_scratch: false, broken,
})

const lineageOf = (vid: number, lineage: unknown, ancestry: unknown) => trainLineageFor(vid, parseTrainLineage(lineage), parseAncestry(ancestry))

describe("trainLineageFor · trainLineageText", () => {
  it("한 번 학습(2대째): 바탕 모델 이름 · 버전 · 학습 실행 — 맨 처음 · 세대는 안 붙인다", () => {
    const l = lineageOf(3, [lineageRow(3, 1, { id: 2, name: "PCB" })], [ancestryRow(3, 2, { id: 2, name: "PCB" }, false, { id: 2, name: "PCB" })])
    expect(l).toEqual({ trainRunId: 1, base: { versionId: 2, modelName: "PCB" }, generation: 2, root: null, broken: false })
    expect(trainLineageText(l!)).toBe("바탕 모델 PCB (버전 2) · 학습 실행 1")
    // 바탕 모델 이름은 그 모델 상세로 가는 링크
    expect(trainLineageSegments(l!)[0]).toContainEqual({ text: "PCB", href: "/models/reg-2" })
  })

  it("두 번 학습(3대째, 맨 처음 ≠ 바로 위): 맨 처음 모델 버전과 세대를 더 보인다", () => {
    const l = lineageOf(
      5,
      [lineageRow(5, 4, { id: 3, name: "PCB 학습 1" }), lineageRow(3, 1, { id: 2, name: "PCB" })],
      [ancestryRow(5, 3, { id: 2, name: "PCB" }, false, { id: 3, name: "PCB 학습 1" }), ancestryRow(3, 2, { id: 2, name: "PCB" })],
    )
    expect(trainLineageText(l!)).toBe("바탕 모델 PCB 학습 1 (버전 3) · 학습 실행 4 · 맨 처음 PCB (버전 2) · 3대째")
  })

  it("고른 버전 줄을 고른다(목록 첫 줄이 아니라)", () => {
    const lineage = [lineageRow(5, 4, { id: 3, name: "B" }), lineageRow(3, 1, { id: 2, name: "A" })]
    expect(lineageOf(3, lineage, [])?.trainRunId).toBe(1)
    expect(lineageOf(5, lineage, [])?.trainRunId).toBe(4)
  })

  it("바탕 모델이 지워졌으면 이름 대신 「지워진 모델」, 링크 없음", () => {
    const l = lineageOf(3, [lineageRow(3, 1, { id: 2, name: null })], [])
    expect(trainLineageText(l!)).toBe("바탕 모델 지워진 모델 (버전 2) · 학습 실행 1")
    expect(trainLineageSegments(l!)[0].some((p) => p.href)).toBe(false)
  })

  it("바탕 모델 없이 학습한 버전은 「바탕 모델 없음(처음부터 학습)」", () => {
    expect(trainLineageText(lineageOf(3, [lineageRow(3, 1, null)], [])!)).toBe("바탕 모델 없음(처음부터 학습) · 학습 실행 1")
  })

  it("위 기록이 끊겼으면 세대에 「이상」 을 붙인다", () => {
    const l = lineageOf(3, [lineageRow(3, 1, { id: 2, name: "PCB" })], [ancestryRow(3, 2, { id: 2, name: "PCB" }, true)])
    expect(trainLineageText(l!)).toBe("바탕 모델 PCB (버전 2) · 학습 실행 1 · 2대째 이상(위 기록 끊김)")
  })

  it("학습으로 생긴 버전이 아니면(lineage 에 그 버전 줄 없음) 줄이 없다", () => {
    expect(lineageOf(2, [lineageRow(3, 1, { id: 2, name: "PCB" })], [ancestryRow(2, 1, { id: 2, name: "PCB" })])).toBeNull()
    expect(lineageOf(2, [], [])).toBeNull()
  })

  it("꼴이 틀린 줄은 버린다(번호가 글 · 0 · 빠짐)", () => {
    expect(parseTrainLineage([{ ai_model_version_id: "3", train_run_id: 1 }, { ai_model_version_id: 3, train_run_id: 0 }, null, 7])).toEqual([])
    expect(parseAncestry([{ ai_model_version_id: 3, generation: 0, root: { ai_model_version_id: 2 } }, { ai_model_version_id: 3, generation: 2 }])).toEqual([])
  })
})

describe("parseModelDetail — lineage · ancestry 열쇠", () => {
  const detail = (extra: Record<string, unknown>) => ({
    ai_model_id: 9, first_version_id: 3, name: "PCB 학습", task_type: null, license: null, description: null, tags: [], created_at: null,
    version_count: 1, latest_version: null, metrics: {}, framework: null, algorithm: null, input_notes: [], output_notes: [],
    dataset: null, pair: null, serving: null, versions: [], pairs: [], environment: null, ...extra,
  })

  it("옛 응답(열쇠 없음)도 상세를 읽고 계보는 빈 목록", () => {
    const d = parseModelDetail(detail({}))
    expect(d).not.toBeNull()
    expect(d!.train_lineage).toEqual([])
    expect(d!.ancestry).toEqual([])
  })

  it("서비스 꼴을 그대로 읽는다", () => {
    const d = parseModelDetail(detail({
      lineage: [lineageRow(3, 1, { id: 2, name: "PCB" })],
      ancestry: [ancestryRow(3, 2, { id: 2, name: "PCB" })],
    }))
    expect(d!.train_lineage).toEqual([{ versionId: 3, trainRunId: 1, base: { versionId: 2, modelName: "PCB" } }])
    expect(d!.ancestry).toEqual([{ versionId: 3, generation: 2, root: { versionId: 2, modelName: "PCB" }, broken: false }])
  })
})
