import { fieldsForRecords, partKindOf } from "@/lib/inference/answer-shape"
import type { OutputField } from "@/lib/inference/contract"
import { formatOutput, resultPartFor } from "@/lib/inference/result-registry"

import { JsonResult } from "./json-result"

type Row = Record<string, unknown>
const isRecord = (v: unknown): v is Row => typeof v === "object" && v !== null && !Array.isArray(v)

// 파일 입력 모델의 결과. 예측 하나마다 결과 칸별로 종류에 맞는 부품으로 그린다. 표 입력 모델은 쓰지 않는다.
export function PredictionCards({
  outputs: declared,
  predictions,
  inputFile,
  source,
}: {
  outputs: OutputField[]
  predictions: unknown[]
  inputFile: File | null
  source: "aas" | "engine"
}) {
  const outputs = fieldsForRecords(declared, predictions, source)
  if (outputs.length === 0) return <JsonResult value={predictions} />
  if (predictions.some((p) => !isRecord(p))) {
    return (
      <div className="flex flex-col gap-2">
        <p data-testid="output-shape-note" className="text-xs text-muted-foreground">
          결과 모양이 모델의 출력 정보와 달라 받은 그대로 보입니다.
        </p>
        <JsonResult value={predictions} />
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-3" data-testid="prediction-cards">
      {(predictions as Row[]).map((p, i) => (
        <div key={i} className="flex flex-col gap-3 rounded-xl border border-border p-3">
          {predictions.length > 1 ? <p className="text-xs font-semibold text-muted-foreground">{i + 1}번째 결과</p> : null}
          {outputs.map((out) => {
            const kind = partKindOf(out, p[out.name], source)
            const o = kind === out.kind ? out : { ...out, kind }
            const Part = resultPartFor(kind)
            return (
              <div key={o.name} className="flex flex-col gap-1">
                <p className="font-mono text-xs text-muted-foreground">{o.name}</p>
                {!(o.name in p) ? (
                  <p className="text-sm text-muted-foreground">—</p>
                ) : Part ? (
                  <Part output={o} value={p[o.name]} inputFile={inputFile} />
                ) : (
                  <p className="break-all font-mono text-sm">{formatOutput(o, p[o.name])}</p>
                )}
              </div>
            )
          })}
        </div>
      ))}
    </div>
  )
}
