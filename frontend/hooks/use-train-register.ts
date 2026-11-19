"use client"

import { useState } from "react"

import { retryPrepare, type RegError, type RegisteredTrain } from "@/lib/register/client"
import { registerFromTrain } from "@/lib/training/register-client"
import type { RegisterDraft } from "@/lib/training/register-view"

// 「등록」 누름 → 서비스 부르기 → 결과 상태. 눌린 동안은 다시 부르지 않는다.
// 등록이 되면 onRegistered 로 화면의 엔진 보고를 다시 읽게 한다(상태의 정본은 엔진 보고다).
export function useTrainRegister(jobId: number, onRegistered: () => void) {
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<RegisteredTrain | null>(null)
  const [error, setError] = useState<RegError | null>(null)
  const [retrying, setRetrying] = useState(false)
  const [retryError, setRetryError] = useState<RegError | null>(null)

  async function register(draft: RegisterDraft) {
    if (busy) return
    setBusy(true)
    setError(null)
    const r = await registerFromTrain(jobId, draft)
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
