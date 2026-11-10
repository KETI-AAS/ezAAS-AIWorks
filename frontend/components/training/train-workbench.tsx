"use client"

import { useEffect, useMemo, useState } from "react"

import { Button } from "@/components/ui/button"
import { useTrainContract } from "@/hooks/use-train-contract"
import { useTrainLists } from "@/hooks/use-train-lists"
import { useTrainSubmit, type SubmitMessage } from "@/hooks/use-train-submit"
import type { TrainAlgorithmList } from "@/lib/de/client"
import { EMPTY_FORM, formFromAlgorithms } from "@/lib/training/form-defaults"
import type { TrainForm } from "@/lib/training/request-body"

import { DatasetField } from "./train-dataset-field"
import { ModelContract, ModelPicker, modelBlockReason, type ModelChoices } from "./train-model-section"
import { TrainRunStatus } from "./train-run-status"
import { ParamFields, ProblemAlgorithmFields, SplitFields, ValidationFields } from "./train-settings-fields"

export function TrainWorkbench({ models }: { models: ModelChoices }) {
  const { algos, datasets } = useTrainLists()
  const [form, setForm] = useState<TrainForm>(EMPTY_FORM)
  const list = useMemo<TrainAlgorithmList>(() => (algos.kind === "ok" ? algos.list : { algorithms: [] }), [algos])
  const { errors, busy, message, jobId, submit } = useTrainSubmit(form, list)

  // 알고리즘 목록이 오면 처음 값을 채운다(짝 · 데이터셋은 이미 고른 것을 둔다).
  useEffect(() => {
    if (algos.kind === "ok") setForm((f) => ({ ...formFromAlgorithms(algos.list), composition: f.composition, dataset: f.dataset }))
  }, [algos])

  const versionId = models.rows?.find((m) => String(m.composition) === form.composition)?.versionId ?? null
  const contract = useTrainContract(versionId)

  const set = (patch: Partial<TrainForm>) => setForm((f) => ({ ...f, ...patch }))
  const blocked = busy || algos.kind !== "ok" || modelBlockReason(models) !== null

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5 px-4 py-8 md:px-8" data-testid="train-workbench">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">학습 넣기</h1>
        <p className="text-sm text-muted-foreground">엔진에 학습을 넣고 상태를 본다. 칸 옆의 작은 이름은 엔진 요청 본문의 칸 이름이다.</p>
      </header>
      <ModelPicker choices={models} value={form.composition} onChange={(v) => set({ composition: v })} error={errors.composition} />
      <ModelContract state={contract} />
      <DatasetField source={datasets} value={form.dataset} onChange={(v) => set({ dataset: v })} error={errors.dataset} />
      {algos.kind === "loading" && <p className="text-sm text-muted-foreground">알고리즘 목록을 읽는 중</p>}
      {algos.kind === "fail" && (
        <p className="text-sm text-destructive" data-testid="train-algorithms-error">
          알고리즘 목록을 읽지 못했다. {algos.message}
        </p>
      )}
      {algos.kind === "ok" && (
        <>
          <ProblemAlgorithmFields form={form} set={set} errors={errors} list={list} replace={setForm} />
          <ParamFields form={form} set={set} errors={errors} algorithm={list.algorithms.find((a) => a.algorithm === form.algorithm)} />
          <SplitFields form={form} set={set} errors={errors} list={list} />
          <ValidationFields form={form} set={set} errors={errors} list={list} />
        </>
      )}
      <div className="flex flex-col gap-2">
        <Button data-testid="train-submit" disabled={blocked} onClick={() => void submit()} className="self-start">
          {busy ? "넣는 중…" : "학습 넣기"}
        </Button>
        {message && <SubmitError msg={message} />}
      </div>
      {jobId !== null && <TrainRunStatus key={jobId} jobId={jobId} />}
    </div>
  )
}

function SubmitError({ msg }: { msg: SubmitMessage }) {
  return (
    <div className="flex flex-col gap-1 text-sm text-destructive" data-testid="train-submit-error">
      <p>{msg.text}</p>
      {msg.code && (
        <p>
          오류 코드 <code data-testid="train-submit-error-code">{msg.code}</code>
        </p>
      )}
      {msg.deMessage && <p>엔진 문구: {msg.deMessage}</p>}
    </div>
  )
}
