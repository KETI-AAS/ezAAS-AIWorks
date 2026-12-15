"use client"

import { useEffect, useState } from "react"

import { TableResult } from "@/components/deploy-engine/inference/results/table-result"
import { downloadCsv } from "@/components/deploy-engine/inference/results/download-csv"
import { getInferenceResult, isNotServed, openInferenceResultFile, type DeployEngineResult } from "@/lib/deploy-engine/client"
import { recordsOf } from "@/lib/inference/answer-shape"
import type { OutputField } from "@/lib/inference/contract"
import { readResultAll, readResultHead, ResultFileError, RESULT_FILE_HEAD_ROWS } from "@/lib/inference/result-file"
import { resultCsvText } from "@/lib/inference/result-csv"

type Row = Record<string, unknown>
const isRecord = (v: unknown): v is Row => typeof v === "object" && v !== null && !Array.isArray(v)

type Problem = { code: string; message: string; deMessage: string | null }
type Phase =
  | { kind: "loading" }
  | { kind: "ready"; rows: unknown[]; total: number }
  | { kind: "error"; problem: Problem }

const NOT_SERVED_TEXT = "AI 엔진이 아직 결과 파일 경로를 주지 않습니다."

// DeployEngine 실패(기다림 · 오류)를 화면에 보일 까닭으로 옮긴다. 경로를 아직 안 주는 엔진이면 그 말을 한다.
function problemOf(r: Exclude<DeployEngineResult<unknown>, { kind: "ok" }>): Problem {
  const deMessage = r.kind === "error" ? r.deMessage : null
  return { code: r.code, message: isNotServed(r) ? NOT_SERVED_TEXT : r.message, deMessage }
}

function fileProblem(e: unknown): Problem {
  if (e instanceof ResultFileError) return { code: `result_file.${e.kind}`, message: e.message, deMessage: null }
  throw e
}

// 결과 읽기 → 파일 열기 → 앞 줄만 읽기. 늦게 온 답을 버리는 일은 부르는 쪽이 한다.
async function loadHead(resultId: number): Promise<Phase> {
  const info = await getInferenceResult(resultId)
  if (info.kind !== "ok") return { kind: "error", problem: problemOf(info) }
  const file = await openInferenceResultFile(resultId)
  if (file.kind !== "ok") return { kind: "error", problem: problemOf(file) }
  try {
    const head = await readResultHead(file.data, RESULT_FILE_HEAD_ROWS)
    return { kind: "ready", rows: head.rows, total: info.data.prediction_count }
  } catch (e) {
    return { kind: "error", problem: fileProblem(e) }
  }
}

// 전체 CSV 글. 파일을 다시 열어 전부 받고, 줄 수가 맞을 때만 만든다. 실패는 까닭 글로 던진다.
async function buildFullCsv(
  resultId: number,
  total: number,
  p: { outputs: OutputField[]; answerShape: "scalar" | "record" | null; inputRows?: Row[]; inputColumns?: string[] },
): Promise<string> {
  const file = await openInferenceResultFile(resultId)
  if (file.kind !== "ok") {
    const q = problemOf(file)
    throw new Error(`${q.message}${q.deMessage ? ` ${q.deMessage}` : ""}`)
  }
  let rows: unknown[]
  try {
    rows = await readResultAll(file.data, total)
  } catch (e) {
    if (e instanceof ResultFileError && e.kind === "count") {
      throw new Error(`받은 줄 수 ${e.received} 가 전체 ${e.expected} 와 달라 파일을 만들지 않았습니다.`)
    }
    throw new Error(`결과 파일을 끝까지 읽지 못해 파일을 만들지 않았습니다. ${e instanceof Error ? e.message : ""}`)
  }
  const records = recordsOf(rows, p.outputs, p.answerShape)
  if (!records.every(isRecord)) throw new Error("결과 모양이 명세 출력 칸과 달라 CSV 를 만들지 않았습니다.")
  const withInput = p.inputRows !== undefined && p.inputRows.length === total
  return resultCsvText({
    outputs: p.outputs,
    records,
    inputRows: withInput ? p.inputRows : undefined,
    inputColumns: withInput ? p.inputColumns : undefined,
  })
}

// 본문 없이 파일로만 남은 결과. 앞 줄만 표로 보이고, CSV 는 전체 파일을 다시 받아 만든다.
export function FileResult({
  resultId,
  outputs,
  answerShape,
  inputRows,
  inputColumns,
  outOfRangeRows,
}: {
  resultId: number
  outputs: OutputField[]
  answerShape: "scalar" | "record" | null
  inputRows?: Row[]
  inputColumns?: string[]
  outOfRangeRows?: number[]
}) {
  const [phase, setPhase] = useState<Phase>({ kind: "loading" })
  const [busy, setBusy] = useState(false)
  const [csvError, setCsvError] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    setPhase({ kind: "loading" })
    setCsvError(null)
    loadHead(resultId).then(
      (p) => alive && setPhase(p),
      () =>
        alive &&
        setPhase({ kind: "error", problem: { code: "result_file.unexpected", message: "결과 파일을 읽는 중 알 수 없는 오류가 났습니다.", deMessage: null } }),
    )
    return () => {
      alive = false
    }
  }, [resultId])

  if (phase.kind === "loading") {
    return (
      <p className="text-sm text-muted-foreground" data-testid="result-file-loading">
        결과 파일을 받는 중입니다…
      </p>
    )
  }
  if (phase.kind === "error") {
    const { code, message, deMessage } = phase.problem
    return (
      <p role="alert" data-testid="result-file-error" data-code={code} className="text-sm text-destructive">
        {message} <span className="font-mono">{code}</span>
        {deMessage ? <span className="ml-1 text-muted-foreground">{deMessage}</span> : null}
      </p>
    )
  }

  const { rows, total } = phase
  const head = total > rows.length ? `앞 ${rows.length}줄만 보임 · 전체 ${total}줄` : `전체 ${total}줄`
  const download = async () => {
    setBusy(true)
    setCsvError(null)
    try {
      downloadCsv(await buildFullCsv(resultId, total, { outputs, answerShape, inputRows, inputColumns }))
    } catch (e) {
      setCsvError(e instanceof Error ? e.message : "CSV 를 만들지 못했습니다.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm text-muted-foreground" data-testid="result-file-head-note">
        {head}
      </p>
      {csvError ? (
        <p role="alert" data-testid="result-file-csv-error" className="text-sm text-destructive">
          {csvError}
        </p>
      ) : null}
      <TableResult
        outputs={outputs}
        predictions={recordsOf(rows, outputs, answerShape)}
        inputRows={inputRows?.slice(0, rows.length)}
        inputColumns={inputColumns}
        outOfRangeRows={outOfRangeRows?.filter((n) => n < rows.length)}
        onCsv={download}
        csvBusy={busy}
      />
    </div>
  )
}
