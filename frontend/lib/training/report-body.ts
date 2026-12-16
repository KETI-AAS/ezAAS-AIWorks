// 엔진 GET /train-runs/{id}/report 몸통 형. 칸 이름은 엔진 DB 칸 이름 그대로.
// 칸 값은 좁히지 않고 unknown 으로 받는다(좁히기는 report-view 가 한다).
export type ReportRecord = Record<string, unknown>

export type TrainRunReport = {
  run: ReportRecord
  recipe: ReportRecord
  result: ReportRecord | null
  model_file: ReportRecord | null
  events: ReportRecord[]
  container: ReportRecord | null
  log: unknown
}
