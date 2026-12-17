"use client"

import { useEffect, useState } from "react"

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

/** 학습 오차 곡선. 점이 둘보다 적으면 아무것도 그리지 않는다. 의존 없는 SVG. */
export function CurveCard({ points }: { points: CurvePoint[] | null }) {
  const chart = chartOf(points)
  if (!chart || !points) return null
  const { width, height, left, right, top, bottom } = CHART
  const first = points[0].iteration
  const last = points[points.length - 1].iteration
  return (
    <div className="flex flex-col gap-3 rounded-2xl bg-card p-6 ring-1 ring-border">
      <h3 className="text-lg font-semibold">학습 오차 곡선</h3>
      <svg
        role="img"
        aria-label={`학습 오차 곡선, 반복 ${first}부터 ${last}까지 점 ${points.length}개`}
        data-points={points.length}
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
        <text x={12} y={(top + height - bottom) / 2} textAnchor="middle" transform={`rotate(-90 12 ${(top + height - bottom) / 2})`} className="fill-muted-foreground text-[12px]">학습 오차</text>
        <path d={chart.path} fill="none" strokeWidth={2} className="stroke-primary" />
        {chart.dots.map((d) => (
          <circle key={d.iteration} cx={d.x} cy={d.y} r={3} className="fill-primary" />
        ))}
      </svg>
      <p className="text-sm text-muted-foreground">{NO_VALID_CURVE_NOTE}</p>
    </div>
  )
}

/** 학습 설정 표 + 학습 오차 곡선. 행 수는 화면 서버 길에서 한 번 받아 오고, 못 받으면 「아직 없음」. ask 는 시험이 바꿔 끼우는 자리. */
export function RunDetails({ run, ask }: { run: TrainRunView; ask?: typeof fetch }) {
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
  const points = curveOfRun(run)
  if (!settingsRows(run.report, counts) && !chartOf(points)) return null
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <SettingsTable run={run} counts={counts} />
      <CurveCard points={points} />
    </div>
  )
}
