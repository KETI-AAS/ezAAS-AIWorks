"use client"

import { useState } from "react"

import type { SentInput } from "@/components/inference/result-step"
import type { InputState } from "@/hooks/use-input-state"
import type { useInferenceRun } from "@/hooks/use-inference-run"
import type { Binding } from "@/lib/de/bindings"
import type { InputLimits } from "@/lib/inference/checks"
import type { InputField } from "@/lib/inference/contract"
import { decideRun, gateOf, stepOf, type RunDecision } from "@/lib/inference/run-gate"

type Run = ReturnType<typeof useInferenceRun>

// 실행을 누른 순간의 입력. 나중에 입력을 고쳐도 이미 나온 결과 옆의 값은 바뀌지 않는다.
function sentOf(d: RunDecision): SentInput | null {
  if (d.kind === "file") return { rows: d.rows, file: d.file }
  if (d.kind === "rows" || d.kind === "table-file") return { rows: d.rows, outOfRange: d.outOfRange, answers: d.answers ?? null }
  return null
}

// 입력 상태 → 실행 가능 계산(gate) → 누르면 보내기. 계산은 lib/inference/run-gate.ts 에 있고 여기서는 엮기만 한다.
export function useSendInput(a: { run: Run; input: InputState; inputs: InputField[]; limits: InputLimits; binding: Binding | null; clearAdopted: () => void }) {
  const { run, input, inputs } = a
  const [sent, setSent] = useState<SentInput | null>(null)
  const busy = stepOf(run.phase, false) === 2
  const gate = gateOf({
    connected: a.binding !== null,
    tab: input.tab,
    inputs,
    limits: a.limits,
    rows: input.rows,
    files: input.files,
    csv: input.csv,
    checkErrorCount: input.checked.errors.length,
    hintBytes: input.tab === "json" ? (input.jsonStats ? input.jsonStats.bytes : 0) : input.checked.bytes,
  })

  const onRun = () => {
    const d = decideRun({ gate, busy, tab: input.tab, jsonText: input.jsonText, csv: input.csv, checked: input.checked })
    if (d.kind === "blocked") return
    input.setSubmitted(true)
    if (d.kind === "none") return
    if (d.kind === "json-error") return input.setJsonError(d.message)
    input.setJsonError(null)
    setSent(sentOf(d))
    if (d.kind === "file") void run.runFile(d.file, d.rows)
    else if (d.kind === "table-file") void run.runTableFile(d.file, d.rows)
    else run.run(d.rows)
  }

  const onClear = () => {
    input.clear()
    setSent(null)
    a.clearAdopted()
  }

  return { sent, gate, busy, onRun, onClear }
}
