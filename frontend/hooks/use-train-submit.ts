"use client"

import { useState } from "react"

import { submitTrainRun, type TrainAlgorithmList } from "@/lib/de/client"
import { metricsFor } from "@/lib/training/choices"
import { buildTrainRunBody, type TrainForm } from "@/lib/training/request-body"
import type { LockedContract } from "@/lib/training/train-contract"

export type SubmitMessage = { text: string; code?: string; deMessage?: string | null }

// 칸 검사 → 넣기. 넣기를 누를 때마다 요청 키 하나. 자동 재시도는 없다.
export function useTrainSubmit(form: TrainForm, list: TrainAlgorithmList, locked: LockedContract | null) {
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<SubmitMessage | null>(null)
  const [jobId, setJobId] = useState<number | null>(null)

  async function submit() {
    const built = buildTrainRunBody(form, locked, locked ? metricsFor(list, locked.problemType) : null)
    if (!built.ok) {
      setErrors(Object.fromEntries(built.errors.map((e) => [e.field, e.message])))
      return
    }
    setErrors({})
    setMessage(null)
    setBusy(true)
    const r = await submitTrainRun(built.body, crypto.randomUUID())
    setBusy(false)
    if (r.kind === "ok") setJobId(r.data.job_id)
    else if (r.kind === "wait") setMessage({ text: r.message })
    else setMessage({ text: r.message, code: r.code, deMessage: r.deMessage })
  }

  return { errors, busy, message, jobId, submit }
}
