// 학습 결과의 사용자용 요약과 접은 「자세히」. 순수 모듈.
// 보일 칸을 적어 둔 것만 보인다 — 작업기 번호 · 출처 원값 · 상태 원값 · 오류 원문 같은 내부 값은 화면에 올리지 않는다.
import { jobFailureMessage } from "@/lib/deploy-engine/messages"
import { paramLabel } from "@/lib/works/train/settings"

import type { ReportRecord, TrainRunReport } from "./report-body"
import { NO_RECORD, valueText } from "./report-view"
import { durationText, settingsRows } from "./run-detail"

export type SummaryRow = { label: string; text: string; missing: boolean; testId?: string }

const rec = (v: unknown): ReportRecord => (v && typeof v === "object" && !Array.isArray(v) ? (v as ReportRecord) : {})
const given = (v: unknown) => v !== null && v !== undefined && v !== ""
const row = (label: string, text: string | null, testId?: string): SummaryRow => ({ label, text: text ?? NO_RECORD, missing: text === null, testId })
const textOf = (v: unknown) => (given(v) ? valueText(v).text : null)

const timeText = (v: unknown): string | null => {
  if (typeof v !== "string") return null
  const d = new Date(v)
  return Number.isNaN(d.getTime()) ? null : d.toLocaleString("ko-KR", { hour12: false })
}

/** {rmse: 0.5} → 「RMSE 0.5」. 숫자는 자르지 않는다. */
const metricsText = (v: unknown): string | null => {
  const parts = Object.entries(rec(v))
    .filter(([, n]) => typeof n === "number")
    .map(([k, n]) => `${k.toUpperCase()} ${n}`)
  return parts.length ? parts.join(" · ") : null
}

// settingsRows 의 줄 가운데 「학습 설정」이 아닌 것
const NOT_SETTING = /^(나누는 방식|나누는 비율|시드|행 수|걸린 시간)/

export function summaryRows(report: TrainRunReport): SummaryRow[] {
  const run = rec(report.run)
  const recipe = rec(report.recipe)
  const result = rec(report.result)
  const settings = settingsRows(report, null) ?? []
  const setting = settings.filter((s) => !NOT_SETTING.test(s.label)).map((s) => `${s.label.replace(/ \([^()]*\)$/, "")} ${s.value}`)
  const split = settings.filter((s) => /^(나누는 비율|나누는 방식)/.test(s.label))
  const data = [given(run.ai_ready_dataset_id) ? `데이터 번호 ${run.ai_ready_dataset_id}` : null, given(result.input_row_count) ? `${result.input_row_count}행` : null]
  const score = given(result.primary_metric_value)
    ? [typeof result.primary_metric_name === "string" ? result.primary_metric_name.toUpperCase() : null, String(result.primary_metric_value)].filter(Boolean).join(" ")
    : null
  const out = [
    row("쓴 데이터", data.filter(Boolean).join(" · ") || null),
    row("정답 열", textOf(recipe.target_name)),
    row("학습 설정", setting.join(" · ") || null),
    row("나눈 비율 (학습 · 검증 · 평가)", split.map((s) => s.value).reverse().join(" · ") || null),
    row("대표 점수", score, "report-row-312"),
    row("평가 점수", metricsText(result.metrics)),
    row("만든 모델", given(result.produced_model_version_id) ? `모델 버전 ${result.produced_model_version_id}` : null),
    row("시작 시각", timeText(run.started_at)),
    row("끝난 시각", timeText(run.finished_at)),
  ]
  if (typeof run.error_code === "string" && run.error_code) out.push(row("실패 까닭", jobFailureMessage(run.error_code)))
  return out
}

const DETAILS: [group: "run" | "recipe" | "result" | "model_file" | "container", key: string, label: string][] = [
  ["run", "train_run_id", "작업 번호"],
  ["run", "aas_composition_id", "학습 조합 번호"],
  ["run", "base_ai_model_version_id", "기반 모델 버전 번호"],
  ["run", "aid_version_id", "데이터 버전 번호"],
  ["run", "requested_gpus", "요청 GPU 수"],
  ["run", "attempt", "시도 수"],
  ["run", "max_attempts", "시도 상한"],
  ["run", "processed_epoch_count", "끝낸 에폭"],
  ["run", "total_epoch_count", "전체 에폭"],
  ["run", "created_at", "접수 시각"],
  ["run", "elapsed_seconds", "걸린 시간"],
  ["run", "trace_id", "추적 번호"],
  ["recipe", "framework", "프레임워크"],
  ["recipe", "framework_version", "프레임워크 버전"],
  ["recipe", "random_seed", "요청 시드 (Seed)"],
  ["recipe", "validation_metric", "판정 지표"],
  ["recipe", "validation_threshold", "통과 기준"],
  ["result", "validation_value", "판정 값"],
  ["result", "valid_metrics", "검증 점수"],
  ["result", "valid_row_count", "검증 행 수"],
  ["result", "random_seed", "실제 쓴 시드 (Seed)"],
  ["result", "input_data_hash", "학습 데이터 sha256"],
  ["result", "routine_version", "학습 루틴 버전"],
  ["result", "library_versions", "라이브러리 버전"],
  ["result", "peak_memory_bytes", "최대 메모리 (바이트)"],
  ["result", "peak_gpu_memory_bytes", "최대 GPU 메모리 (바이트)"],
  ["model_file", "content_hash", "모델 파일 sha256"],
  ["container", "exit_code", "종료 코드"],
  ["container", "oom_killed", "메모리 부족으로 꺼짐"],
  ["container", "memory_limit_bytes", "메모리 한도 (바이트)"],
]

function detailText(key: string, v: unknown): string | null {
  if (!given(v)) return null
  if (key === "valid_metrics") return metricsText(v)
  if (key === "library_versions") {
    return Object.entries(rec(v)).map(([name, version]) => `${name} ${String(version)}`).join(" · ") || null
  }
  if (typeof v === "object") return null
  if (key === "created_at") return timeText(v)
  if (key === "elapsed_seconds") return typeof v === "number" ? durationText(v) : null
  if (key === "validation_metric") return String(v).toUpperCase()
  return valueText(v).text
}

/** 값이 있는 기술 칸만. */
export function detailRows(report: TrainRunReport): SummaryRow[] {
  const params = rec(rec(report.recipe).hyperparameters)
  const algorithm = String(rec(report.recipe).algorithm ?? "")
  const rows = DETAILS.flatMap(([group, key, label]) => {
    const text = detailText(key, rec(report[group])[key])
    return text === null ? [] : [row(label, text)]
  })
  // 숫자가 아닌 설정은 위 요약에 없어 여기 싣는다.
  for (const [name, v] of Object.entries(params)) if (typeof v === "string") rows.push(row(paramLabel(algorithm, name), v))
  return rows
}
