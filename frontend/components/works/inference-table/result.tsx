"use client"

import { ArrowRight, Copy, Download } from "lucide-react"
import Link from "next/link"
import { useState } from "react"

import type { InferenceResultBody, ScreenFeature } from "@/lib/data-source/contract"
import { copyText, type CopyOutcome } from "@/lib/works/copy-text"
import type { RunInput } from "@/lib/works/table-infer/fields"
import {
  HEAD_ROWS,
  PAGE_SIZE,
  durationText,
  errorStats,
  histogram,
  resultCsv,
  significant,
  summarize,
  type AnswerCheck,
} from "@/lib/works/table-infer/result"

const button = "inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-2 text-sm font-medium hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"

const CHECK_WORD: Record<Exclude<AnswerCheck, null>, { text: string; look: string }> = {
  same: { text: "기준 답과 같음", look: "bg-success/10 text-success" },
  differs: { text: "기준 답과 다름", look: "bg-warning/10 text-warning-foreground" },
  off: { text: "답 대조 안 함", look: "bg-muted text-muted-foreground" },
}

const COPY_WORD: Record<CopyOutcome, string> = {
  clipboard: "복사했어요",
  fallback: "복사했어요",
  failed: "복사하지 못했어요. 「결과 CSV 받기」 를 써 주세요.",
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

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob(["﻿", text], { type: "text/csv" }))
  const a = document.createElement("a")
  a.href = url
  a.download = name
  a.click()
  URL.revokeObjectURL(url)
}

export function TableResult({
  fields,
  input,
  result,
  check,
  fileName,
}: {
  fields: ScreenFeature[]
  input: RunInput
  result: InferenceResultBody
  check: AnswerCheck
  fileName: string
}) {
  const [page, setPage] = useState(0)
  const [copied, setCopied] = useState<CopyOutcome | null>(null)
  const predictions = result.predictions
  const names = fields.map((f) => f.name)
  const outside = new Set(input.outOfRange)

  if (!predictions) {
    return (
      <section aria-label="결과" className="flex flex-col gap-2 rounded-2xl bg-card p-6 ring-1 ring-border">
        <h2 className="text-xl font-semibold">예측 {result.prediction_count}개</h2>
        <p className="text-sm text-muted-foreground">{durationText(result.execution_ms)}</p>
        <p className="text-[15px]">결과가 파일로 저장됐어요. 파일 받기는 아직 없음</p>
      </section>
    )
  }

  const shown = Math.min(predictions.length, HEAD_ROWS)
  const pages = Math.max(1, Math.ceil(shown / PAGE_SIZE))
  const at = Math.min(page, pages - 1)
  const rows = predictions.slice(at * PAGE_SIZE, Math.min((at + 1) * PAGE_SIZE, shown))
  const summary = summarize(predictions)
  const errors = errorStats(predictions, input.answers)
  const bins = predictions.length > 1 ? histogram(predictions) : []
  const top = Math.max(1, ...bins.map((b) => b.count))

  return (
    <section aria-label="결과" className="flex min-w-0 flex-col gap-5 rounded-2xl bg-card p-6 ring-1 ring-border">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-xl font-semibold">예측 {result.prediction_count}개</h2>
        {check ? <span className={`rounded-full px-3 py-1 text-sm font-medium ${CHECK_WORD[check].look}`}>{CHECK_WORD[check].text}</span> : null}
        <span className="text-sm text-muted-foreground">{durationText(result.execution_ms)}</span>
      </div>

      {predictions.length > 1 && summary.mean !== null && summary.min !== null && summary.max !== null ? (
        <dl aria-label="요약" className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Stat label="평균" value={significant(summary.mean)} />
          <Stat label="가장 작은 값" value={significant(summary.min)} />
          <Stat label="가장 큰 값" value={significant(summary.max)} />
        </dl>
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
        <figure className="flex flex-col gap-2">
          <figcaption className="text-[15px] font-semibold">예측 분포</figcaption>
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
      ) : null}

      <div className="overflow-x-auto rounded-xl ring-1 ring-border">
        <table className="w-full text-left text-xs tabular-nums">
          <thead className="bg-muted/60 text-muted-foreground">
            <tr>
              <th scope="col" className="px-3 py-2 font-medium">줄</th>
              {names.map((n) => (
                <th key={n} scope="col" className="px-3 py-2 font-mono font-medium">{n}</th>
              ))}
              <th scope="col" className="px-3 py-2 font-semibold text-foreground">예측</th>
              {input.answers ? <th scope="col" className="px-3 py-2 font-medium">정답</th> : null}
              {outside.size ? <th scope="col" className="px-3 py-2 font-medium">범위</th> : null}
            </tr>
          </thead>
          <tbody>
            {rows.map((p, j) => {
              const i = at * PAGE_SIZE + j
              return (
                <tr key={i} className="border-t border-border">
                  <td className="px-3 py-1.5 text-muted-foreground">{i + 1}</td>
                  {names.map((n) => (
                    <td key={n} className="px-3 py-1.5">{cell(input.rows[i]?.[n])}</td>
                  ))}
                  <td className="px-3 py-1.5 font-semibold">{cell(p)}</td>
                  {input.answers ? <td className="px-3 py-1.5">{cell(input.answers[i])}</td> : null}
                  {outside.size ? <td className="px-3 py-1.5 text-warning-foreground">{outside.has(i) ? "범위 밖" : ""}</td> : null}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {pages > 1 ? (
        <nav aria-label="결과 쪽" className="flex items-center justify-center gap-3 text-sm">
          <button type="button" disabled={at === 0} onClick={() => setPage(at - 1)} className={button}>
            이전
          </button>
          <span className="tabular-nums">
            {at + 1} / {pages}
          </span>
          <button type="button" disabled={at === pages - 1} onClick={() => setPage(at + 1)} className={button}>
            다음
          </button>
        </nav>
      ) : null}
      {predictions.length > HEAD_ROWS ? <p className="text-sm text-muted-foreground">앞 {HEAD_ROWS}줄만 보여요. 전부는 「결과 CSV 받기」 에 있어요.</p> : null}

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => download(fileName, resultCsv(names, input, predictions))} className={button}>
          <Download aria-hidden className="size-4" /> 결과 CSV 받기
        </button>
        <button type="button" onClick={async () => setCopied(await copyText(resultCsv(names, input, predictions)))} className={button}>
          <Copy aria-hidden className="size-4" /> 결과 복사
        </button>
        {copied ? (
          <span role="status" className="text-sm text-muted-foreground">
            {COPY_WORD[copied]}
          </span>
        ) : null}
      </div>
    </section>
  )
}

/** 결과를 받은 뒤의 「다음에 할 일」. 끄기는 켜져 있다고 들은 동안만 있다. */
export function TableNextSteps({
  modelId,
  detailHref,
  servingOn,
  onCsv,
  onSleep,
}: {
  modelId: string
  detailHref: string | null
  servingOn: boolean
  onCsv: () => void
  onSleep: () => void
}) {
  return (
    <section aria-label="다음에 할 일" className="flex flex-col gap-4 rounded-2xl bg-primary/5 p-6 ring-1 ring-primary/20">
      <div className="flex flex-col gap-1">
        <h2 className="text-xl font-semibold">다음에 할 일</h2>
        <p className="text-[15px] text-muted-foreground">
          결과를 봤으면 내 데이터로 추가 학습하거나, CSV로 여러 줄을 한 번에 넣어 볼 수 있어요.
          {servingOn ? " 더 쓰지 않으면 모델을 꺼 주세요." : ""}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Link href={detailHref ? `/training?model=${modelId}` : "/training"} className="inline-flex h-11 items-center gap-2 rounded-lg bg-accent px-5 text-[15px] font-semibold text-accent-foreground hover:bg-accent/85">
          내 데이터로 추가 학습 <ArrowRight aria-hidden className="size-4" />
        </Link>
        <button type="button" onClick={onCsv} className={button}>
          CSV로 여러 줄 추론
        </button>
        {servingOn ? (
          <button type="button" onClick={onSleep} className={button}>
            모델 끄기
          </button>
        ) : null}
        {detailHref ? (
          <Link href={detailHref} className="text-[15px] font-medium text-primary hover:underline">
            AI 소개로 돌아가기
          </Link>
        ) : null}
      </div>
    </section>
  )
}
