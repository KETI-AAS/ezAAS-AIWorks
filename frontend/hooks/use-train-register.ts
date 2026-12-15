"use client"

import { useEffect, useRef, useState } from "react"

import { useBackgroundJobs } from "@/components/deploy-engine/jobs/background-job-provider"
import { requestActivityId, settleTrainRegister } from "@/lib/jobs/request-activity"
import { retryPrepare, type RegError, type RegisteredTrain } from "@/lib/register/client"
import { registerFromTrain } from "@/lib/training/register-client"
import type { RegisterDraft } from "@/lib/training/register-view"

// 「등록」 누름 → 서비스 부르기 → 결과 상태. 눌린 동안은 다시 부르지 않는다.
// 등록이 되면 onRegistered 로 화면의 엔진 보고를 다시 읽게 한다(상태의 정본은 엔진 보고다).
// 요청은 공급자가 쥔다: 화면을 떠나도 이어지고 끝나면 끝 알림(「결과 보기」 → 등록 결과). 이 화면이 아직 있을 때만 결과를 받아 보인다.
export function useTrainRegister(jobId: number, onRegistered: () => void) {
  const { trackRequest } = useBackgroundJobs()
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<RegisteredTrain | null>(null)
  const [error, setError] = useState<RegError | null>(null)
  const [retrying, setRetrying] = useState(false)
  const [retryError, setRetryError] = useState<RegError | null>(null)

  async function register(draft: RegisterDraft) {
    if (busy) return
    setBusy(true)
    setError(null)
    // 학습 결과를 서비스가 엔진에서 받아 판 · 짝을 쓰는 한 요청이다(올리는 파일은 없다).
    const r = await trackRequest({
      id: requestActivityId("train-register", Date.now(), String(jobId)),
      type: "train-register",
      title: `${draft.name} · 학습 ${jobId}`,
      run: () => registerFromTrain(jobId, draft),
      settle: (res) => settleTrainRegister(draft.name, res),
    })
    if (!mounted.current) return // 화면을 떠났다 — 결과는 칩 · 끝 알림이 맡는다
    setBusy(false)
    if (r.ok) {
      setResult(r.data)
      onRegistered()
    } else {
      setError(r.error)
    }
  }

  // 등록은 됐는데 준비 시작이 안 받아졌을 때 지금 있는 다시 준비 경로를 쓴다.
  async function retry() {
    if (!result || retrying) return
    setRetrying(true)
    setRetryError(null)
    const r = await retryPrepare(result.ai_model_version_id)
    setRetrying(false)
    if (r.ok) setResult({ ...result, prepare: r.data, prepare_error: null })
    else setRetryError(r.error)
  }

  return { busy, result, error, retrying, retryError, register, retry }
}
