"use client"

import { ChevronRight, Copy, Download } from "lucide-react"
import { useState } from "react"

import type { InferenceResultBody, ScreenFeature } from "@/lib/data-source/contract"
import { copyText, type CopyOutcome } from "@/lib/works/copy-text"
import { saveFile } from "@/lib/works/save-file"
import type { RunInput } from "@/lib/works/table-infer/fields"
import {
  HEAD_ROWS,
  answerValues,
  durationText,
  errorStats,
  histogram,
  labelCounts,
  matchStats,
  pageButtons,
  pageRange,
  predictionKeys,
  predictionScalars,
  resultCsv,
  resultTable,
  significant,
  summarize,
  type AnswerCheck,
} from "@/lib/works/table-infer/result"
import { resultXlsxName, tableXlsx } from "@/lib/works/table-infer/result-xlsx"

const button = "inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-2 text-sm font-medium hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"

const CHECK_WORD: Record<Exclude<AnswerCheck, null>, { text: string; look: string }> = {
  same: { text: "기준 답과 같음", look: "bg-success/10 text-success" },
  differs: { text: "기준 답과 다름", look: "bg-warning/10 text-warning-foreground" },
  off: { text: "등록 예시 답과 대조 안 함", look: "bg-muted text-muted-foreground" },
}

const COPY_WORD: Record<CopyOutcome, string> = {
  clipboard: "복사했어요",
  fallback: "복사했어요",
  failed: "복사하지 못했어요. 「결과 엑셀 받기」 를 써 주세요.",
}

const cell = (v: unknown) => (v === null || v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v))

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-0.5 rounded-xl bg-muted/50 px-4 py-3">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-lg font-semibold tabular-nums">{value}</dd>
    </div>
  )
}

export function TableResult({
  fields,
  input,
  result,
  check,
  fileName,
  modelName,
  answerColumn = null,
  classify = false,
}: {
  fields: ScreenFeature[]
  /** 다시 연 작업은 넣은 값이 남아 있지 않아 null — 예측만 보인다. */
  input: RunInput | null
  result: InferenceResultBody
  check: AnswerCheck
  fileName: string
  /** 엑셀 파일 이름에 쓰는 모델 이름(화면에 보이는 그대로). */
  modelName: string
  /** 정답과 맞댈 출력 이름. 출력이 여럿일 때 그 값만 꺼내 맞댄다. */
  answerColumn?: string | null
  /** 모델 역할이 분류면 오차 대신 일치 수를 보인다. */
  classify?: boolean
}) {
  const [page, setPage] = useState(0)
  const [excelIssue, setExcelIssue] = useState<string | null>(null)
  const [copied, setCopied] = useState<CopyOutcome | null>(null)
  const predictions = result.predictions
  const names = input ? fields.map((f) => f.name) : []
  const outside = new Set(input?.outOfRange)
  const noInput = input ? null : <p className="text-sm text-muted-foreground">이 작업의 입력은 여기에 남아 있지 않아요. 정답 비교는 하지 않아요.</p>
  const csvText = (list: unknown[]) => resultCsv(names, input ?? { rows: [], answers: null }, list)

  const saveExcel = async (list: unknown[]) => {
    setExcelIssue(null)
    try {
      const table = resultTable(names, input ?? { rows: [], answers: null }, list)
      saveFile(resultXlsxName(modelName, new Date()), await tableXlsx(table, new Set(input?.answers ? [table.headers.length - 1] : [])))
    } catch {
      setExcelIssue("엑셀 파일을 만들지 못했어요. 「결과 CSV 받기」 를 써 주세요.")
    }
  }

  if (!predictions) {
    return (
      <section aria-label="결과" className="flex flex-col gap-2 rounded-2xl bg-card p-6 ring-1 ring-border">
        <h2 className="text-xl font-semibold">예측 {result.prediction_count}개</h2>
        {result.execution_ms === null ? null : <p className="text-sm text-muted-foreground">{durationText(result.execution_ms)}</p>}
        <p className="text-[15px]">결과가 파일로 저장됐어요. 파일 받기는 아직 없음</p>
        <p className="text-sm text-muted-foreground">예측 값은 이 화면에 보일 수 없어요.</p>
        {noInput}
      </section>
    )
  }

  const shown = Math.min(predictions.length, HEAD_ROWS)
  const { pages, page: at, from, to } = pageRange(page, shown)
  const rows = predictions.slice(from === 0 ? 0 : from - 1, to)
  // 예측이 {"A1523": 1.2} 꼴이면 이름을 칸 머리로, 값만 칸에(predictionKeys). 요약 · 분포 · 오차는 이름이 하나일 때 그 값으로 센다
  const keys = predictionKeys(predictions)
  const scalars = predictionScalars(predictions)
  const summary = summarize(scalars)
  const compared = answerValues(predictions, answerColumn)
  const errors = classify ? null : errorStats(compared, input?.answers ?? null)
  const matches = classify ? matchStats(compared, input?.answers ?? null) : null
  // 분류의 답은 라벨이라 평균 · 분포가 뜻이 없다 — 라벨마다 몇 줄인지 보인다
  const labels = classify && scalars.length > 1 ? labelCounts(scalars) : null
  const bins = scalars.length > 1 && !labels ? histogram(scalars) : []
  const top = Math.max(1, ...bins.map((b) => b.count))

  return (
    <section aria-label="결과" className="flex min-w-0 flex-col gap-5 rounded-2xl bg-card p-6 ring-1 ring-border">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-xl font-semibold">예측 {result.prediction_count}개</h2>
        {/* 정답 열과 맞댄 수가 아래에 있으면 「대조 안 함」 은 달지 않는다 — 같이 있으면 아무것도 안 맞댄 것으로 읽힌다 */}
        {check && !(check === "off" && (matches || errors)) ? <span className={`rounded-full px-3 py-1 text-sm font-medium ${CHECK_WORD[check].look}`}>{CHECK_WORD[check].text}</span> : null}
        {result.execution_ms === null ? null : <span className="text-sm text-muted-foreground">{durationText(result.execution_ms)}</span>}
      </div>

      {labels ? (
        <dl aria-label="값마다 개수" className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {labels.map((l) => (
            <Stat key={l.value} label={`예측 ${l.value}`} value={`${l.count}개`} />
          ))}
        </dl>
      ) : null}

      {!labels && predictions.length > 1 && summary.mean !== null && summary.min !== null && summary.max !== null ? (
        <dl aria-label="요약" className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Stat label="평균" value={significant(summary.mean)} />
          <Stat label="가장 작은 값" value={significant(summary.min)} />
          <Stat label="가장 큰 값" value={significant(summary.max)} />
        </dl>
      ) : null}

      {matches ? (
        <div className="flex flex-col gap-2">
          <h3 className="text-[15px] font-semibold">정답과 비교 ({matches.withAnswer}줄)</h3>
          <dl aria-label="일치 지표" className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Stat label="일치 (맞은 줄 / 맞댄 줄)" value={`${matches.matched} / ${matches.withAnswer}`} />
            <Stat label="일치 비율 (Accuracy)" value={`${significant(Math.round((matches.matched / matches.withAnswer) * 1000) / 10)}%`} />
          </dl>
        </div>
      ) : null}

      {errors ? (
        <div className="flex flex-col gap-2">
          <h3 className="text-[15px] font-semibold">정답과 비교 ({errors.withAnswer}줄)</h3>
          <dl aria-label="오차 지표" className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Stat label="평균 절대 오차 (MAE)" value={significant(errors.mae)} />
            <Stat label="제곱근 평균 오차 (RMSE)" value={significant(errors.rmse)} />
            <Stat label="가장 큰 오차" value={significant(errors.maxAbs)} />
          </dl>
        </div>
      ) : null}

      {bins.length > 1 ? (
        // 분포는 열고 닫기(사람 12-23 「열고 닫기로 … 나머지도」). 접힌 줄에 칸 수만 보인다
        <details data-pred-histogram className="group rounded-xl ring-1 ring-border">
          <summary className="flex cursor-pointer list-none items-center gap-1.5 px-4 py-3 text-[15px] font-semibold [&::-webkit-details-marker]:hidden">
            <ChevronRight aria-hidden className="size-4 text-muted-foreground transition-transform group-open:rotate-90" />
            예측 분포
            <span className="text-sm font-normal text-muted-foreground">— {bins.length}칸</span>
          </summary>
        <figure className="flex flex-col gap-2 border-t border-border px-4 py-3">
          <figcaption className="sr-only">예측 분포</figcaption>
          <ul className="flex flex-col gap-1">
            {bins.map((b) => (
              <li key={b.from} className="grid grid-cols-[10rem_1fr_3rem] items-center gap-2 text-xs tabular-nums text-muted-foreground">
                <span>
                  {significant(b.from)}~{significant(b.to)}
                </span>
                <span className="h-2 overflow-hidden rounded-full bg-muted">
                  <span className="block h-full rounded-full bg-primary" style={{ width: `${(b.count / top) * 100}%` }} />
                </span>
                <span className="text-right">{b.count}</span>
              </li>
            ))}
          </ul>
        </figure>
        </details>
      ) : null}

      <h3 className="text-[15px] font-semibold">{input ? "줄마다 넣은 값과 예측" : "줄마다 예측"}</h3>
      {noInput}
      {input && input.rows.length !== predictions.length ? (
        <p className="text-sm text-muted-foreground">
          보낸 줄 {input.rows.length}개, 받은 예측 {predictions.length}개예요. 줄 번호 순서대로 맞춰 보여요.
        </p>
      ) : null}
      <div className="overflow-x-auto rounded-xl ring-1 ring-border">
        <table aria-label={input ? "줄별 입력과 예측" : "줄별 예측"} className="w-full text-left text-xs tabular-nums">
          <thead className="bg-muted/60 text-muted-foreground">
            <tr>
              <th scope="col" className="sticky left-0 bg-muted px-3 py-2 font-medium">줄</th>
              {names.map((n) => (
                <th key={n} scope="col" className="px-3 py-2 font-mono font-medium">{n}</th>
              ))}
              {keys ? (
                keys.map((k, n) => (
                  <th key={`p-${k}`} scope="col" className={`${n === keys.length - 1 ? "sticky right-0 " : ""}bg-muted px-3 py-2 font-semibold text-foreground`}>
                    <span className="block text-[11px] font-medium text-muted-foreground">예측</span>
                    <span className="font-mono">{k}</span>
                  </th>
                ))
              ) : (
                <th scope="col" className="sticky right-0 bg-muted px-3 py-2 font-semibold text-foreground">예측</th>
              )}
              {input?.answers ? <th scope="col" className="px-3 py-2 font-medium">정답</th> : null}
              {outside.size ? <th scope="col" className="px-3 py-2 font-medium">범위</th> : null}
            </tr>
          </thead>
          <tbody>
            {rows.map((p, j) => {
              const i = from - 1 + j
              return (
                <tr key={i} className="border-t border-border">
                  <td className="sticky left-0 bg-card px-3 py-1.5 text-muted-foreground">{i + 1}</td>
                  {names.map((n) => (
                    <td key={n} className="px-3 py-1.5">{cell(input?.rows[i]?.[n])}</td>
                  ))}
                  {keys ? (
                    keys.map((k, n) => (
                      <td key={`p-${k}`} className={`${n === keys.length - 1 ? "sticky right-0 " : ""}bg-card px-3 py-1.5 font-semibold`}>{cell((p as Record<string, unknown>)[k])}</td>
                    ))
                  ) : (
                    <td className="sticky right-0 bg-card px-3 py-1.5 font-semibold">{cell(p)}</td>
                  )}
                  {input?.answers ? <td className="px-3 py-1.5">{cell(input.answers[i])}</td> : null}
                  {outside.size ? <td className="px-3 py-1.5 text-warning-foreground">{outside.has(i) ? "범위 밖" : ""}</td> : null}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <p className="tabular-nums text-muted-foreground">
          {from}–{to} / 전체 {predictions.length}
        </p>
        {pages > 1 ? (
          <nav aria-label="결과 쪽" className="flex flex-wrap items-center gap-1.5">
            <button type="button" disabled={at === 0} onClick={() => setPage(at - 1)} className={button}>
              이전
            </button>
            {pageButtons(at, pages).map((n, k) =>
              n === null ? (
                <span key={`gap${k}`} aria-hidden className="px-1 text-muted-foreground">
                  …
                </span>
              ) : (
                <button
                  key={n}
                  type="button"
                  aria-current={n === at ? "page" : undefined}
                  onClick={() => setPage(n)}
                  className={`${button} min-w-9 justify-center tabular-nums ${n === at ? "border-primary bg-primary/10 text-primary" : ""}`}
                >
                  {n + 1}
                </button>
              ),
            )}
            <button type="button" disabled={at === pages - 1} onClick={() => setPage(at + 1)} className={button}>
              다음
            </button>
          </nav>
        ) : null}
      </div>
      {predictions.length > HEAD_ROWS ? <p className="text-sm text-muted-foreground">앞 {HEAD_ROWS}줄만 보여요. 전부는 「결과 엑셀 받기」 에 있어요.</p> : null}

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => void saveExcel(predictions)} className={button}>
          <Download aria-hidden className="size-4" /> 결과 엑셀 받기
        </button>
        <button type="button" onClick={() => saveFile(fileName, new Blob(["\ufeff", csvText(predictions)], { type: "text/csv" }))} className={button}>
          <Download aria-hidden className="size-4" /> 결과 CSV 받기
        </button>
        <button type="button" onClick={async () => setCopied(await copyText(csvText(predictions)))} className={button}>
          <Copy aria-hidden className="size-4" /> 결과 복사
        </button>
        {excelIssue ? (
          <span role="alert" className="text-sm text-destructive">
            {excelIssue}
          </span>
        ) : null}
        {copied ? (
          <span role="status" className="text-sm text-muted-foreground">
            {COPY_WORD[copied]}
          </span>
        ) : null}
      </div>
    </section>
  )
}

/** 결과를 받은 뒤의 「다음에 할 일」. 추론 안에서 이어 할 일만 둔다(끄기는 켜져 있다고 들은 동안만). 학습 · 모델 상세로 가는 길은 이 화면에 두지 않는다. */
export function TableNextSteps({ servingOn, busy = false, onCsv, onSleep }: { servingOn: boolean; /** 추론이 도는 동안은 누르지 못한다 — 끄면 돌던 답을 잃는다. */ busy?: boolean; onCsv: () => void; onSleep: () => void }) {
  return (
    <section aria-label="다음에 할 일" className="flex flex-col gap-4 rounded-2xl bg-primary/5 p-6 ring-1 ring-primary/20">
      <div className="flex flex-col gap-1">
        <h2 className="text-xl font-semibold">다음에 할 일</h2>
        <p className="text-[15px] text-muted-foreground">
          CSV로 여러 줄을 한 번에 넣어 추론해 볼 수 있어요.
          {servingOn ? " 더 쓰지 않으면 모델을 꺼 주세요." : ""}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" disabled={busy} onClick={onCsv} className={button}>
          CSV로 여러 줄 추론
        </button>
        {servingOn ? (
          <button type="button" disabled={busy} onClick={onSleep} className={button}>
            모델 끄기
          </button>
        ) : null}
      </div>
    </section>
  )
}
