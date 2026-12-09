"use client"

import { useEffect, useState } from "react"

import { useBackgroundJobs } from "@/components/jobs/background-job-provider"
import { useInferenceRun } from "@/hooks/use-inference-run"
import { useModelServing } from "@/hooks/use-model-serving"
import { useInputLimits } from "@/hooks/use-run-history"
import type { Binding } from "@/lib/de/bindings"
import { servingTitle } from "@/lib/jobs/serving-watch"

// 추론 작업대가 엔진과 주고받는 쪽: 모델 켜짐 상태 · 추론 실행 · 입력 크기 상한 · 떠났다 돌아와 이어받은 작은 추론.
// 값 길(보내기 · 기다리기)은 useInferenceRun 이 쥔다 — 여기서는 엮기만 한다.
export function useWorkbenchRun(model: { id: string; name: string }, binding: Binding | null) {
  const versionId = binding?.versionId ?? null
  const { serving, loadError, wakeSteps, refresh, sleep } = useModelServing(versionId)
  const { trackInferenceJob, watchServing, smallRuns, trackRequest } = useBackgroundJobs()
  const limits = useInputLimits(versionId)
  // 이 화면을 떠났다 돌아와 이어받은 작은 추론의 입력 줄(결과 옆에 보인다). 이 화면에서 누른 것은 onRun 이 채운다.
  const [adopted, setAdopted] = useState<Record<string, unknown>[] | null>(null)
  const run = useInferenceRun(
    versionId,
    binding?.compositionId ?? null,
    serving?.state,
    refresh,
    (jobId, doneResultId) => trackInferenceJob({ jobId, doneResultId, modelId: model.id, versionId: versionId ?? 0, title: model.name }),
    { runs: smallRuns, modelId: model.id, title: model.name, onAdopt: setAdopted, track: trackRequest },
  )
  // 모델이 켜지는 중이면 이 화면을 떠나도 공급자가 지켜본다(위 띠 칩 · 끝 알림). 같은 판은 한 번만 건다.
  const waking = serving?.state === "waking"
  useEffect(() => {
    if (waking && versionId !== null) watchServing({ versionId, modelId: model.id, title: servingTitle(model.name, versionId) })
  }, [waking, versionId, model.id, model.name, watchServing])
  // 잡도 모델을 켠다. 실행 단계나 잡 상태가 바뀔 때 다시 읽어 머리글이 낡지 않게 한다. waking 을 읽으면 그 뒤는 상태 알림이 맡는다.
  const jobStatus = run.job?.status
  useEffect(() => {
    if (run.phase !== "idle") void refresh()
  }, [run.phase, jobStatus, refresh])

  return { serving, loadError, wakeSteps, sleep, limits, run, adopted, clearAdopted: () => setAdopted(null) }
}
