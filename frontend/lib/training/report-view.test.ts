// 이 시험이 못 보는 것: 실제 엔진 몸통 모양(끝 시험이 본다)
import { describe, expect, it } from "vitest"
import type { ReportRecord, TrainRunReport } from "./report-body"
import { GROUP_ORDER, REPORT_FIELDS, fieldPath, type ReportGroup } from "./report-fields"
import { MISSING_KEY, NO_RECORD, downloadView, reportRows, verdictView, type RowsGroupView } from "./report-view"

const BASE: Record<ReportGroup, number> = {
  run: 100, recipe: 200, result: 300, model_file: 400, events: 500, container: 600, log: 700,
}
const COUNTS: Record<ReportGroup, number> = {
  run: 32, recipe: 19, result: 25, model_file: 15, events: 7, container: 17, log: 1,
}

const event = (reason: string): ReportRecord => ({
  train_run_event_id: 1, from_status: "queued", to_status: "running", reason, detail: null, created_at: "2026-11-10T01:00:00Z",
})

function body(verdict: string | null, over: Partial<TrainRunReport> = {}): TrainRunReport {
  const result: ReportRecord | null =
    verdict === null
      ? null
      : { train_result_id: 7, primary_metric_value: 0.912345678, higher_is_better: true, validation_verdict: verdict, metrics: {}, random_seed: 42, provenance: null }
  return {
    run: { train_run_id: 1, status: "succeeded", cancel_requested: false, attempt: 1, elapsed_seconds: 12.5, error_detail: null },
    recipe: { train_recipe_id: 3, random_seed: 7 },
    result, model_file: null, container: null, log: null,
    events: [event("접수"), event("시작")],
    ...over,
  }
}

const rowsOf = (r: TrainRunReport, g: ReportGroup) => reportRows(r).find((x) => x.group === g) as RowsGroupView

describe("학습 결과 칸 목록과 몸통 → 줄", () => {
  it("칸 목록이 번호 규칙을 지킨다", () => {
    const nos = REPORT_FIELDS.map((f) => f.no)
    expect(nos.length).toBeGreaterThan(0)
    expect(new Set(nos).size).toBe(nos.length)
    for (const g of GROUP_ORDER) {
      const fs = REPORT_FIELDS.filter((f) => f.group === g)
      expect(fs.length).toBe(COUNTS[g])
      expect(new Set(fs.map((f) => f.key)).size).toBe(fs.length)
      for (const f of fs) {
        expect(f.no).toBeGreaterThan(BASE[g])
        expect(f.no).toBeLessThan(BASE[g] + 100)
      }
    }
    expect(fieldPath("run", "status")).toBe("run.status")
    expect(fieldPath("events", "reason")).toBe("events[].reason")
    expect(fieldPath("log", "log")).toBe("log")
  })

  it("몸통 넷을 줄과 판정 글로 바꾼다", () => {
    const four = [body("passed"), body("below_threshold"), body("not_set"), body(null)]
    expect(four.map((r) => verdictView(r).kind)).toEqual(["passed", "below_threshold", "not_set", "no_result"])
    expect(four.map((r) => verdictView(r).text)).toEqual([
      "판정 통과 — 문턱을 넘었다.",
      "판정 미달 — 문턱에 못 미쳤다. 만든 모델 판이 없다.",
      "판정 안 함 — 접수 때 문턱을 적지 않았다.",
      "결과 행 없음 — 엔진이 결과를 쓰지 않았다.",
    ])
    expect(verdictView(body("weird")).text).toBe("모르는 판정: weird")

    const ok = rowsOf(body("passed"), "result").rows
    expect(ok.length).toBe(25)
    expect(ok.find((r) => r.path === "result.primary_metric_value")?.text).toBe("0.912345678")
    expect(ok.find((r) => r.path === "result.higher_is_better")?.text).toBe("예")
    expect(ok.find((r) => r.path === "result.metrics")?.text).toBe("{}")
    expect(ok.find((r) => r.path === "result.metrics")?.empty).toBe(false)
    expect(ok.find((r) => r.path === "result.provenance")?.text).toBe(NO_RECORD)
    expect(ok.find((r) => r.path === "result.provenance")?.empty).toBe(true)

    const run = rowsOf(body("passed"), "run").rows
    expect(run.find((r) => r.path === "run.cancel_requested")?.text).toBe("아니오")
    expect(run.find((r) => r.path === "run.elapsed_seconds")?.text).toBe("12.5초")
    expect(run.find((r) => r.path === "run.error_detail")?.empty).toBe(true)

    const none = rowsOf(body(null), "result").rows
    expect(none.length).toBe(25)
    expect(none.every((r) => r.empty && r.text === NO_RECORD && r.no !== null)).toBe(true)
    expect(rowsOf(body(null), "container").rows.length).toBe(17)
    expect(none.every((r) => !r.missing)).toBe(true)

    // 묶음은 있는데 열쇠가 없으면 「몸통에 없는 칸」, 값이 null 이면 「엔진 기록 없음」
    expect(run.find((r) => r.path === "run.worker_id")).toMatchObject({ text: MISSING_KEY, empty: true, missing: true })
    expect(run.find((r) => r.path === "run.error_detail")).toMatchObject({ text: NO_RECORD, empty: true, missing: false })
    expect(run.find((r) => r.path === "run.status")?.missing).toBe(false)
    expect(rowsOf(body("passed"), "log").rows[0]).toMatchObject({ text: NO_RECORD, missing: false })
    const noLog = { ...body("passed") } as Partial<TrainRunReport>
    delete noLog.log
    expect(rowsOf(noLog as TrainRunReport, "log").rows[0]).toMatchObject({ text: MISSING_KEY, missing: true })

    const extra = rowsOf(body("passed", { run: { status: "x", new_column: 5 } }), "run").rows
    const unlisted = extra.filter((r) => r.no === null)
    expect(unlisted.length).toBe(1)
    expect(unlisted[0]).toMatchObject({ label: "목록에 없는 칸", path: "run.new_column", text: "5" })

    const ev = reportRows(body("passed")).find((g) => g.group === "events")
    expect(ev?.kind).toBe("table")
    if (ev?.kind !== "table") throw new Error("표가 아니다")
    expect(ev.columns.length).toBe(7)
    expect(ev.lines.length).toBe(2)
    expect(ev.lines[1][3]).toBe("시작")
    expect(ev.lines[0][4]).toBe(NO_RECORD)
    const evMiss = reportRows(body("passed", { events: [{ reason: "x" }] })).find((g) => g.group === "events")
    if (evMiss?.kind !== "table") throw new Error("표가 아니다")
    expect(evMiss.lines[0][0]).toBe(MISSING_KEY)
    expect(evMiss.lines[0][3]).toBe("x")
  })

  it("내려받기 판단 여섯 경우", () => {
    const view = (mf: ReportRecord | null) => downloadView(body("passed", { model_file: mf }))
    const T = "2026-11-10T02:00:00Z"
    const cases: Array<[string, { kind: string; text: string }, string, string | RegExp]> = [
      ["none", view(null), "none", "모델 파일 — 엔진 기록 없음"],
      ["conflict(purged 와 함께)", view({ found_by: "conflict", purged_at: T, file_state: "purged" }), "conflict", /^엇갈림/],
      ["purged", view({ found_by: "x", purged_at: T, file_state: "purged" }), "purged", new RegExp(T)],
      ["absent", view({ found_by: "x", purged_at: null, file_state: "absent" }), "absent", /^정리됨 — 기록은 있으나/],
      ["unknown(file_state 없음)", view({ found_by: "x", purged_at: null }), "unknown", /^내려받기 상태를 알 수 없다/],
      ["ready", view({ found_by: "x", purged_at: null, file_state: "present" }), "ready", /.+/],
    ]
    let judged = 0
    for (const [name, v, kind, text] of cases) {
      expect(v.kind, name).toBe(kind)
      if (typeof text === "string") expect(v.text, name).toBe(text)
      else expect(v.text, name).toMatch(text)
      judged += 1
    }
    expect(judged).toBe(6)
    expect(view({ file_state: "purged" }).text).toBe("정리됨 — 엔진이 모델 파일을 지웠다.")
  })
})
