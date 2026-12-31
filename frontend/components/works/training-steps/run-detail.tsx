"use client"

import { useEffect, useState } from "react"

import { curvesOf, requestAnalysis, type TrainAnalysis } from "@/lib/training/analysis"
import { chartOf, CHART, curveOf, type CurvePoint } from "@/lib/training/curve"
import { NO_VALID_CURVE_NOTE, requestRowCounts, settingsRows, type RowCountsState } from "@/lib/training/run-detail"
import type { TrainRunView } from "@/lib/training/run-snapshot"
import { isOmitMarker } from "@/lib/training/output-lines"

/** 출력 줄의 본문. 줄 목록(logLines)이 있으면 그것, 없으면 글 목록(logs). 생략 자리 줄은 뺀다. */
export function logTextsOf(run: Pick<TrainRunView, "logs" | "logLines">): string[] {
  if (run.logLines) return run.logLines.lines.filter((l) => !isOmitMarker(l)).map((l) => l.text)
  return run.logs ?? []
}

/** 이 학습의 오차 곡선 점. 읽을 수 있는 줄이 없으면 null. */
export const curveOfRun = (run: Pick<TrainRunView, "logs" | "logLines">): CurvePoint[] | null => curveOf(logTextsOf(run))

/** 이 학습의 학습 · 검증 곡선. 분석 파일에 곡선이 있으면 그것을, 없으면 로그에서 읽은 학습 곡선만(검증은 없음). */
export const curvesOfRun = (run: Pick<TrainRunView, "logs" | "logLines">, analysis: TrainAnalysis | null) => curvesOf(analysis, curveOfRun(run))

/**
 * 분석 파일. 학습이 성공으로 끝났을 때 한 번 화면 서버 길에서 받는다(run.analysis 가 이미 있으면 그것을 쓴다).
 * 받는 동안 · 못 받았을 때 · 파일이 없는 옛 학습은 모두 null — 분석 칸은 그리지 않는다. ask 는 시험이 바꿔 끼우는 자리.
 */
export function useAnalysis(run: Pick<TrainRunView, "jobId" | "job" | "analysis"> | null, ask?: typeof fetch): TrainAnalysis | null {
  const given = run?.analysis
  const jobId = run?.jobId ?? null
  const succeeded = run?.job.status === "succeeded"
  const [read, setRead] = useState<{ id: number; value: TrainAnalysis | null } | null>(null)
  useEffect(() => {
    if (given !== undefined || !succeeded || jobId === null) return
    let alive = true
    void requestAnalysis(ask ?? ((input, init) => fetch(input, init)), jobId).then((got) => {
      if (alive) setRead({ id: jobId, value: got })
    })
    return () => {
      alive = false
    }
  }, [given, succeeded, jobId, ask])
  if (given !== undefined) return given
  return succeeded && read !== null && read.id === jobId ? read.value : null
}

export function SettingsTable({ run, counts }: { run: Pick<TrainRunView, "report">; counts: RowCountsState }) {
  const rows = settingsRows(run.report, counts)
  if (!rows) return null
  return (
    <div className="flex flex-col gap-3 rounded-2xl bg-card p-6 ring-1 ring-border">
      <h3 className="text-lg font-semibold">학습 설정</h3>
      <table aria-label="학습 설정" className="w-full text-left text-[15px]">
        <tbody>
          {rows.map((r) => (
            <tr key={r.label} className="border-t border-border first:border-t-0">
              <th scope="row" className="w-1/2 py-2 pr-4 font-normal text-muted-foreground">{r.label}</th>
              <td className="py-2 tabular-nums">{r.value}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** 한 줄이 이만큼 넘게 점을 가지면 점은 찍지 않고 선만 긋는다(분석 파일의 곡선은 반복마다 한 점이다). */
const MAX_DOTS = 60

/**
 * 학습 오차 곡선. 학습 점이 둘보다 적으면 아무것도 그리지 않는다. 검증 곡선(valid)이 있으면 같은 그림에 두 번째 선과 범례(학습 · 검증)를 얹고,
 * 없으면 「검증 곡선은 없어요」 한 줄을 둔다. 의존 없는 SVG.
 */
export function CurveCard({ points, valid = null }: { points: CurvePoint[] | null; valid?: CurvePoint[] | null }) {
  const chart = chartOf(points, valid)
  if (!chart || !points) return null
  const hasValid = chart.validPath !== null
  const { width, height, left, right, top, bottom } = CHART
  const first = points[0].iteration
  const last = points[points.length - 1].iteration
  return (
    <div className="flex flex-col gap-3 rounded-2xl bg-card p-6 ring-1 ring-border">
      <h3 className="text-lg font-semibold">학습 오차 곡선</h3>
      <svg
        role="img"
        aria-label={`학습 오차 곡선, 반복 ${first}부터 ${last}까지 점 ${points.length}개${hasValid ? ", 검증 곡선 함께" : ""}`}
        data-points={points.length}
        data-lines={hasValid ? 2 : 1}
        viewBox={`0 0 ${width} ${height}`}
        className="h-auto w-full text-foreground"
      >
        {chart.yTicks.map((t) => (
          <g key={`y${t.label}-${t.y}`}>
            <line x1={left} x2={width - right} y1={t.y} y2={t.y} className="stroke-border" strokeWidth={1} />
            <text x={left - 8} y={t.y} textAnchor="end" dominantBaseline="middle" className="fill-muted-foreground text-[11px]">{t.label}</text>
          </g>
        ))}
        {chart.xTicks.map((t) => (
          <text key={`x${t.label}-${t.x}`} x={t.x} y={height - bottom + 16} textAnchor="middle" className="fill-muted-foreground text-[11px]">{t.label}</text>
        ))}
        <text x={(left + width - right) / 2} y={height - 6} textAnchor="middle" className="fill-muted-foreground text-[12px]">반복</text>
        <text x={12} y={(top + height - bottom) / 2} textAnchor="middle" transform={`rotate(-90 12 ${(top + height - bottom) / 2})`} className="fill-muted-foreground text-[12px]">{hasValid ? "오차" : "학습 오차"}</text>
        <path d={chart.path} fill="none" strokeWidth={2} className="stroke-primary" />
        {chart.validPath ? <path d={chart.validPath} data-valid fill="none" strokeWidth={2} strokeDasharray="6 4" className="stroke-warning" /> : null}
        {chart.dots.length <= MAX_DOTS ? chart.dots.map((d) => <circle key={d.iteration} cx={d.x} cy={d.y} r={3} className="fill-primary" />) : null}
        {chart.validDots.length <= MAX_DOTS ? chart.validDots.map((d) => <circle key={`v${d.iteration}`} cx={d.x} cy={d.y} r={3} className="fill-warning" />) : null}
      </svg>
      {hasValid ? (
        <ul aria-label="범례" className="flex gap-4 text-sm">
          <li className="flex items-center gap-1.5">
            <svg aria-hidden width="24" height="8" className="shrink-0"><line x1="0" y1="4" x2="24" y2="4" strokeWidth={2} className="stroke-primary" /></svg>
            학습
          </li>
          <li className="flex items-center gap-1.5">
            <svg aria-hidden width="24" height="8" className="shrink-0"><line x1="0" y1="4" x2="24" y2="4" strokeWidth={2} strokeDasharray="6 4" className="stroke-warning" /></svg>
            검증
          </li>
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">{NO_VALID_CURVE_NOTE}</p>
      )}
    </div>
  )
}

/** 학습 설정 표 + 학습 오차 곡선(분석 파일이 있으면 검증 곡선까지). 행 수는 화면 서버 길에서 한 번 받아 오고, 못 받으면 「아직 없음」. ask 는 시험이 바꿔 끼우는 자리. */
export function RunDetails({ run, ask, analysis = null }: { run: TrainRunView; ask?: typeof fetch; analysis?: TrainAnalysis | null }) {
  const succeeded = run.job.status === "succeeded"
  const [read, setRead] = useState<RowCountsState>("loading")
  useEffect(() => {
    if (!succeeded) return
    let alive = true
    void requestRowCounts(ask ?? ((input, init) => fetch(input, init)), run.jobId).then((got) => {
      if (alive) setRead(got)
    })
    return () => {
      alive = false
    }
  }, [succeeded, run.jobId, ask])
  const counts: RowCountsState = succeeded ? read : null
  const { train: points, valid } = curvesOfRun(run, analysis)
  if (!settingsRows(run.report, counts) && !chartOf(points)) return null
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <SettingsTable run={run} counts={counts} />
      <CurveCard points={points} valid={valid} />
    </div>
  )
}
