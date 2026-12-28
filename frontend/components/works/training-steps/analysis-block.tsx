import { Info } from "lucide-react"

import { confusionOf, topErrors, type Confusion, type TrainAnalysis } from "@/lib/training/analysis"
import { cutLine, SCATTER, scatterOf } from "@/lib/training/scatter"

/** 변수 중요도 막대는 이만큼까지만 그린다. 더 있으면 나머지 수만 말한다. */
export const MAX_IMPORTANCE_BARS = 30

const CARD = "flex flex-col gap-3 rounded-2xl bg-card p-6 ring-1 ring-border"

/** 변수 중요도. 가로 막대 — 길이는 가장 큰 값에 맞춘다. 값은 % 소수 한 자리, 이름은 파일의 열 이름 그대로. */
export function ImportanceCard({ analysis }: { analysis: TrainAnalysis }) {
  const items = analysis.importance
  if (!items) return null
  const shown = items.slice(0, MAX_IMPORTANCE_BARS)
  const max = Math.max(...shown.map((i) => i.value), 0) || 1
  return (
    <div className={CARD}>
      <h3 className="text-lg font-semibold">변수 중요도 (Feature importance)</h3>
      {analysis.importanceMethod ? (
        <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
          <Info aria-hidden className="size-4 shrink-0" />
          계산 방식: {analysis.importanceMethod}
        </p>
      ) : null}
      <ul aria-label="변수 중요도" data-bars={shown.length} className="flex flex-col gap-2">
        {shown.map((i) => (
          <li key={i.name} data-bar className="grid grid-cols-[minmax(0,10rem)_minmax(0,1fr)_4.5rem] items-center gap-3 text-[15px]">
            <span className="truncate" title={i.name}>{i.name}</span>
            <span className="h-3 rounded-full bg-muted">
              <span className="block h-3 rounded-full bg-primary" style={{ width: `${Math.max(0, Math.min(100, (i.value / max) * 100))}%` }} />
            </span>
            <span className="text-right tabular-nums">{i.value.toFixed(1)}%</span>
          </li>
        ))}
      </ul>
      {items.length > shown.length ? <p className="text-sm text-muted-foreground">그 밖의 {items.length - shown.length}개는 줄였어요.</p> : null}
    </div>
  )
}

/** 실제 대 예측. 의존 없는 SVG 흩뿌림 그림 + y = x 선. 평가 줄 모두를 점으로 찍는다. */
export function ScatterCard({ analysis }: { analysis: TrainAnalysis }) {
  const plot = scatterOf(analysis)
  if (!plot) return null
  const { size, left, right, top, bottom } = SCATTER
  const cut = cutLine(analysis)
  return (
    <div className={CARD}>
      <h3 className="text-lg font-semibold">실제 대 예측</h3>
      <svg
        role="img"
        aria-label={`실제값과 예측값, 점 ${plot.dots.length}개`}
        data-points={plot.dots.length}
        viewBox={`0 0 ${size} ${size}`}
        className="h-auto w-full max-w-[520px] self-center text-foreground"
      >
        {plot.yTicks.map((t) => (
          <g key={`y${t.label}-${t.y}`}>
            <line x1={left} x2={size - right} y1={t.y} y2={t.y} className="stroke-border" strokeWidth={1} />
            <text x={left - 8} y={t.y} textAnchor="end" dominantBaseline="middle" className="fill-muted-foreground text-[11px]">{t.label}</text>
          </g>
        ))}
        {plot.xTicks.map((t) => (
          <text key={`x${t.label}-${t.x}`} x={t.x} y={size - bottom + 16} textAnchor="middle" className="fill-muted-foreground text-[11px]">{t.label}</text>
        ))}
        <text x={(left + size - right) / 2} y={size - 6} textAnchor="middle" className="fill-muted-foreground text-[12px]">실제값</text>
        <text x={12} y={(top + size - bottom) / 2} textAnchor="middle" transform={`rotate(-90 12 ${(top + size - bottom) / 2})`} className="fill-muted-foreground text-[12px]">예측값</text>
        <line data-diagonal x1={plot.diagonal.x1} y1={plot.diagonal.y1} x2={plot.diagonal.x2} y2={plot.diagonal.y2} strokeWidth={1.5} strokeDasharray="5 4" className="stroke-muted-foreground" />
        {plot.dots.map((d, i) => (
          <circle key={i} cx={d.x} cy={d.y} r={2} fillOpacity={0.45} className="fill-primary" />
        ))}
      </svg>
      <p className="text-sm text-muted-foreground">점선은 예측이 실제와 같은 자리예요.</p>
      {cut ? <p className="text-sm text-muted-foreground">{cut}</p> : null}
    </div>
  )
}

/** 분류의 실제 × 예측 개수 표. */
export function ConfusionCard({ confusion }: { confusion: Confusion }) {
  return (
    <div className={CARD}>
      <h3 className="text-lg font-semibold">실제 대 예측 개수</h3>
      <div className="overflow-x-auto">
        <table aria-label="실제 대 예측 개수" className="w-full text-left text-[15px]">
          <thead>
            <tr className="text-sm text-muted-foreground">
              <th className="py-2 pr-4 font-medium">실제 ＼ 예측</th>
              {confusion.labels.map((l) => (
                <th key={l} className="py-2 pr-4 font-medium">{l}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {confusion.labels.map((l, r) => (
              <tr key={l} className="border-t border-border">
                <th scope="row" className="py-2 pr-4 font-medium">{l}</th>
                {confusion.counts[r].map((n, c) => (
                  <td key={confusion.labels[c]} className="py-2 pr-4 tabular-nums">{n.toLocaleString("ko-KR")}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

/** 크게 틀린 줄: 실제와 예측이 가장 크게 벌어진 순 위 20줄. 입력 열마다 한 칸. */
export function TopErrorsCard({ analysis }: { analysis: TrainAnalysis }) {
  const top = topErrors(analysis)
  if (!top) return null
  return (
    <div className={CARD}>
      <h3 className="text-lg font-semibold">크게 틀린 줄</h3>
      <p className="text-sm text-muted-foreground">실제와 예측이 가장 크게 벌어진 순서로 위 {top.rows.length}줄이에요. 차이는 벌어진 크기예요.</p>
      <div className="overflow-x-auto">
        <table aria-label="크게 틀린 줄" className="w-full text-left text-[15px]">
          <thead>
            <tr className="text-sm text-muted-foreground">
              <th className="py-2 pr-4 font-medium">순서</th>
              <th className="py-2 pr-4 font-medium">실제</th>
              <th className="py-2 pr-4 font-medium">예측</th>
              <th className="py-2 pr-4 font-medium">차이</th>
              {top.columns.map((c, i) => (
                <th key={`${i}-${c}`} className="whitespace-nowrap py-2 pr-4 font-medium">{c}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {top.rows.map((r) => (
              <tr key={r.rank} data-error-row className="border-t border-border">
                <td className="py-2 pr-4 tabular-nums">{r.rank}</td>
                <td className="py-2 pr-4 tabular-nums">{r.actual}</td>
                <td className="py-2 pr-4 tabular-nums">{r.predicted}</td>
                <td className="py-2 pr-4 font-semibold tabular-nums">{r.diff}</td>
                {r.inputs.map((v, i) => (
                  <td key={i} className="py-2 pr-4 tabular-nums">{v}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

/** 분석 파일에 그릴 것이 하나라도 있나. */
export const hasAnalysis = (a: TrainAnalysis | null): a is TrainAnalysis =>
  a !== null && (scatterOf(a) !== null || confusionOf(a) !== null || a.importance !== null || topErrors(a) !== null)

/**
 * 「분석」 칸 — 변수 중요도 · 실제 대 예측 · 크게 틀린 줄. 분석 파일이 없으면(null) 제목도 자리도 그리지 않는다.
 * 곡선 · MAPE 는 학습 오차 곡선 칸과 지표 표가 맡는다.
 */
export function AnalysisBlock({ analysis }: { analysis: TrainAnalysis | null }) {
  if (!hasAnalysis(analysis)) return null
  const confusion = confusionOf(analysis)
  const hasPlot = scatterOf(analysis) !== null
  const hasImportance = analysis.importance !== null
  return (
    <section aria-labelledby="t-analysis" className="flex flex-col gap-6">
      <h2 id="t-analysis" className="text-2xl font-bold">분석</h2>
      {hasImportance || hasPlot || confusion ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <ImportanceCard analysis={analysis} />
          {hasPlot ? <ScatterCard analysis={analysis} /> : confusion ? <ConfusionCard confusion={confusion} /> : null}
        </div>
      ) : null}
      <TopErrorsCard analysis={analysis} />
    </section>
  )
}
