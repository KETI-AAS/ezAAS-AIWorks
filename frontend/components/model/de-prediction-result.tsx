"use client"

import { CircleCheck, FlaskConical } from "lucide-react"

import { Badge } from "@/components/ui/badge"

type Row = Record<string, unknown>

const isRecord = (v: unknown): v is Row => typeof v === "object" && v !== null && !Array.isArray(v)

function cell(v: unknown): string {
  if (v === null || v === undefined) return ""
  return typeof v === "object" ? JSON.stringify(v) : String(v)
}

function keysOf(items: unknown[]): string[] {
  const keys: string[] = []
  for (const it of items) {
    if (isRecord(it)) for (const k of Object.keys(it)) if (!keys.includes(k)) keys.push(k)
  }
  return keys
}

// 답의 칸을 가정하지 않는다. 입력 줄과 같은 번호의 예측을 나란히 놓는다.
export function DePredictionResult({
  inputRows,
  response,
}: {
  inputRows: Row[]
  response: Row
}) {
  const predictions = Array.isArray(response.predictions) ? response.predictions : []
  const inputKeys = keysOf(inputRows)
  const outKeys = keysOf(predictions)
  const scalarOut = predictions.some((p) => !isRecord(p))
  const isFake = response.fake === true || predictions.some((p) => isRecord(p) && p.fake === true)
  const count = Math.max(inputRows.length, predictions.length)

  return (
    <div className="flex flex-col gap-3" data-testid="prediction-result">
      <div className="flex flex-wrap items-center gap-2">
        <Badge className="gap-1 border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-400">
          <CircleCheck className="size-3.5" />
          추론 실행 완료
        </Badge>
        <span className="text-sm text-muted-foreground">
          결과 번호 <span className="font-mono font-semibold text-foreground">{cell(response.result_id)}</span>
        </span>
        {isFake ? (
          <Badge className="gap-1 border-amber-400 bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200">
            <FlaskConical className="size-3.5" />
            가짜 모델 응답
          </Badge>
        ) : null}
      </div>

      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="w-full border-collapse text-sm">
          <thead className="bg-muted/35">
            <tr>
              <th className="border-b border-r border-border px-3 py-2 text-center font-semibold">No.</th>
              {inputKeys.map((k) => (
                <th key={`in-${k}`} className="border-b border-r border-border px-3 py-2 text-left font-mono text-xs">
                  입력 {k}
                </th>
              ))}
              {outKeys.map((k) => (
                <th key={`out-${k}`} className="border-b border-r border-border bg-primary/5 px-3 py-2 text-left font-mono text-xs">
                  결과 {k}
                </th>
              ))}
              {scalarOut ? (
                <th className="border-b border-border bg-primary/5 px-3 py-2 text-left text-xs">결과 값</th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: count }, (_, i) => {
              const p = predictions[i]
              return (
                <tr key={i}>
                  <td className="border-b border-r border-border px-3 py-2 text-center font-mono text-muted-foreground">{i + 1}</td>
                  {inputKeys.map((k) => (
                    <td key={`in-${k}`} className="border-b border-r border-border px-3 py-2 font-mono">{cell(inputRows[i]?.[k])}</td>
                  ))}
                  {outKeys.map((k) => (
                    <td key={`out-${k}`} className="border-b border-r border-border bg-primary/[0.03] px-3 py-2 font-mono">
                      {isRecord(p) ? cell(p[k]) : ""}
                    </td>
                  ))}
                  {scalarOut ? (
                    <td className="border-b border-border bg-primary/[0.03] px-3 py-2 font-mono">
                      {p !== undefined && !isRecord(p) ? cell(p) : ""}
                    </td>
                  ) : null}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
