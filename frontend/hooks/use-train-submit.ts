"use client"

import { useState } from "react"

import { useBackgroundJobs } from "@/components/jobs/background-job-provider"
import { submitTrainRun, type TrainAlgorithmList } from "@/lib/de/client"
import { newRequestKey } from "@/lib/de/request-key"
import { trainRunActivityId, trainRunHref, trainRunTitle } from "@/lib/jobs/request-activity"
import { metricsFor } from "@/lib/training/choices"
import { buildTrainRunBody, type TrainForm } from "@/lib/training/request-body"
import type { LockedContract } from "@/lib/training/train-contract"

export type SubmitMessage = { text: string; code?: string; deMessage?: string | null }

// 칸 검사 → 넣기. 넣기를 누를 때마다 요청 키 하나. 자동 재시도는 없다.
// 잡이 만들어지면 곧바로 위 띠 활동에 올리고(엔진 잡 목록의 같은 줄과 하나로 합쳐진다) 주소를 그 학습 잡 화면으로 바꾼다.
export function useTrainSubmit(form: TrainForm, list: TrainAlgorithmList, locked: LockedContract | null) {
  const { upsertJob } = useBackgroundJobs()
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
    const r = await submitTrainRun(built.body, newRequestKey())
    setBusy(false)
    if (r.kind === "ok") {
      const id = r.data.job_id
      setJobId(id)
      upsertJob({ id: trainRunActivityId(id), type: "training", status: "running", title: trainRunTitle(locked?.versionId ?? null, id), href: trainRunHref(id) })
      try {
        window.history.replaceState(window.history.state, "", trainRunHref(id))
      } catch {
        // 주소를 못 바꿔도 학습은 돈다.
      }
    } else if (r.kind === "wait") setMessage({ text: r.message })
    else setMessage({ text: r.message, code: r.code, deMessage: r.deMessage })
  }

  // 새 학습을 시작할 때: 앞 잡 · 오류 · 글을 비운다.
  function reset() {
    setJobId(null)
    setMessage(null)
    setErrors({})
  }

  return { errors, busy, message, jobId, submit, reset }
}
