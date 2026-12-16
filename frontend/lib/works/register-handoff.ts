"use client"

/**
 * 0317 이 지움. 2단계(고른 Hub 항목 + 초안)를 아직 고치지 않은 3 · 4단계 컴포넌트가 읽는 꼴(HubInstance · AssetState)로
 * 옮기고, 4단계의 가짜 검증을 돌린다. 3 · 4단계를 새로 짜면 이 파일째 없어진다.
 */
import { useCallback, useEffect, useState } from "react"

import type { AssetState, HubData, HubInstance } from "@/lib/data-source/contract"
import { checksOf, failIndex } from "@/lib/data-source/view"
import type { Draft } from "@/lib/register/draft"
import type { PickedHub } from "@/lib/works/hub-pick"
import type { AttachedFile, Visibility } from "@/lib/works/register-fields"

export type Handoff = { instance: HubInstance; state: AssetState }
export type Patch = Partial<AssetState> | ((s: AssetState) => Partial<AssetState>)

const attached = (file: File | null): AttachedFile | undefined => (file ? { name: file.name, size: file.size } : undefined)

export function handoffOf(picked: PickedHub, draft: Draft & { visibility: Visibility }, category: string, data: HubData): Handoff {
  // 4단계 「검증 실패 → 고치기」 시연만 견본 줄을 이름으로 찾는다. 같은 이름이 없으면 실패 없이 통과한다.
  const demo = data.instances.find((instance) => instance.id === picked.item.aas_id_short)
  const { visibility } = draft
  const files: AssetState["files"] = {}
  const model = attached(draft.modelFile)
  const dataset = attached(draft.datasetFile)
  if (model) files.model = model
  if (dataset) files.dataset = dataset
  return {
    instance: {
      id: String(picked.item.instance_key),
      name: picked.item.name,
      // 2단계까지 온 항목은 모델과 데이터셋이 둘 다 있다(hub-pick 의 blockReason).
      kind: "combined",
      hubId: picked.item.aas_identifier ?? "",
      uploadedAt: picked.item.updated_at ?? "",
      imported: { author: picked.item.uploader_login ?? "", version: "" },
      meta: [],
      failure: demo?.failure ?? { group: "model", check: "", title: "", detail: "" },
      sample: { files: {} },
    },
    state: {
      phase: "review",
      step: 0,
      outcome: (demo && data.initialStates[demo.id]?.outcome) || "pass",
      model: { ...draft.model, visibility },
      dataset: { ...draft.dataset, visibility },
      files,
      dataCategory: category,
    },
  }
}

/** 한 박자 뒤의 상태. 돌고 있는 것이 아니면 그대로다. */
export function nextBeat({ instance, state }: Handoff): AssetState {
  if (state.phase === "registering") return { ...state, phase: "validating", step: 0 }
  if (state.phase !== "validating") return state
  const total = checksOf(instance).length
  if (state.outcome === "fail" && state.step === failIndex(instance)) return { ...state, phase: "failed" }
  if (state.step + 1 >= total) return { ...state, phase: "passed", step: total }
  return { ...state, step: state.step + 1 }
}

const STEP_MS = 550

/** 고른 항목 번호마다 3 · 4단계의 상태 하나. */
export function useHandoffs(data: HubData) {
  const [runs, setRuns] = useState<Record<number, Handoff>>({})

  const runningKey = Object.entries(runs)
    .filter(([, run]) => run.state.phase === "validating" || run.state.phase === "registering")
    .map(([key, run]) => `${key}:${run.state.phase}:${run.state.step}`)
    .join("|")

  useEffect(() => {
    if (!runningKey) return
    const timer = setTimeout(() => {
      setRuns((prev) => Object.fromEntries(Object.entries(prev).map(([key, run]) => [key, { ...run, state: nextBeat(run) }])))
    }, STEP_MS)
    return () => clearTimeout(timer)
  }, [runningKey])

  const start = useCallback(
    (picked: PickedHub, draft: Draft & { visibility: Visibility }, category: string) =>
      setRuns((prev) => {
        const key = picked.item.instance_key
        const made = handoffOf(picked, draft, category, data)
        // 실패 시연 뒤 「파일 바꾸기」 로 돌아온 항목은 통과로 이어 간다.
        const outcome = prev[key]?.state.outcome ?? made.state.outcome
        return { ...prev, [key]: { ...made, state: { ...made.state, outcome } } }
      }),
    [data],
  )

  const patch = useCallback(
    (key: number, next: Patch) =>
      setRuns((prev) => {
        const run = prev[key]
        if (!run) return prev
        return { ...prev, [key]: { ...run, state: { ...run.state, ...(typeof next === "function" ? next(run.state) : next) } } }
      }),
    [],
  )

  return { runs, start, patch }
}
