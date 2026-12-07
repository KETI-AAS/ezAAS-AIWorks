// 7단계 화면의 짧은 글 만들기(끝난 때 · 판정 띠 · 대표 지표 줄). 순수 모듈.
import { metricName } from "./korean-names"
import type { TrainRunReport } from "./report-body"
import type { VerdictKind } from "./report-view"
import { valueText } from "./report-view"

// ISO 시각 → 로컬 「YYYY-MM-DD HH:mm」. 읽을 수 없으면 null.
export function finishedText(at: unknown): string | null {
  if (typeof at !== "string" || at === "") return null
  const d = new Date(at)
  if (Number.isNaN(d.getTime())) return null
  const p = (n: number) => String(n).padStart(2, "0")
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

export type BandTone = "ok" | "neutral" | "bad"
export type BandView = { tone: BandTone; title: string; text: string }

// 판정 띠. 실패 · 취소 · 진행 중은 잡 상태가, 성공한 잡은 판정이 말한다.
export function bandView(status: string | null, verdict: { kind: VerdictKind; text: string } | null, failure: string | null): BandView {
  if (status === "failed") return { tone: "bad", title: "학습 실패", text: failure ?? "학습이 실패했습니다." }
  if (status === "canceled") return { tone: "neutral", title: "학습 취소", text: "학습이 취소되었습니다." }
  if (status !== "succeeded" || verdict === null) return { tone: "neutral", title: "학습 중", text: "학습이 끝나면 결과가 여기에 보입니다." }
  switch (verdict.kind) {
    case "passed":
      return { tone: "ok", title: "학습 완료", text: "합격 임계값을 넘었습니다. 새 모델을 등록할 수 있습니다." }
    case "not_set":
      return { tone: "neutral", title: "학습 완료", text: "합격 임계값 없이 학습했습니다. 숫자를 보고 등록을 정하세요." }
    case "below_threshold":
      return { tone: "bad", title: "합격 임계값 미달", text: "합격 임계값에 못 미쳐 새 모델을 만들지 않았습니다." }
    default:
      return { tone: "neutral", title: "학습 완료", text: verdict.text }
  }
}

// 「이번 학습의 정확도: 0.91」. 대표 지표 이름 · 값이 없으면 null.
export function primaryMetricText(report: TrainRunReport): string | null {
  const r = report.result
  if (typeof r !== "object" || r === null) return null
  const name = r.primary_metric_name
  if (typeof name !== "string" || name === "" || r.primary_metric_value === null || r.primary_metric_value === undefined) return null
  return `이번 학습의 ${metricName(name).label}: ${valueText(r.primary_metric_value).text}`
}
