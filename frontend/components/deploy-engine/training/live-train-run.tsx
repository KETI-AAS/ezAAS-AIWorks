"use client"

import { ArrowLeft, Play } from "lucide-react"
import { useEffect, useMemo, useRef, useState } from "react"

import { DisabledReason } from "@/components/disabled-reason"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { useTrainContract, useTrainGate } from "@/hooks/use-train-contract"
import { useTrainLists } from "@/hooks/use-train-lists"
import { useTrainSubmit, type SubmitMessage } from "@/hooks/use-train-submit"
import type { AIReadyDataset } from "@/lib/api/dataset-engine"
import type { ReadyDatasetItem, TrainAlgorithmList } from "@/lib/deploy-engine/client"
import { EMPTY_FORM, formFromContract } from "@/lib/training/form-defaults"
import type { TrainForm } from "@/lib/training/request-body"
import { lockedFromContract } from "@/lib/training/train-contract"

import { DatasetField } from "./train-dataset-field"
import { ModelContract } from "./train-model-section"
import { TrainRunStatus } from "./train-run-status"
import { LockedFields, ParamFields, SplitFields, ValidationFields } from "./train-settings-fields"
import { EmptyState, ErrorState, LoadingState } from "@/components/states"

/**
 * 공통 front 학습 6단계(AI Training)의 라이브 판 — AI 엔진(DeployEngine)에 학습 잡을 만든다.
 *
 * 모델 = 1단계에서 고른 등록 모델(쌍 번호 · 모델 판 번호). 데이터셋 = 5단계 자동 전처리가 AI Works 테이블에 남긴
 * AI-Ready 데이터셋을 AI 엔진 목록(GET /ai-ready-datasets)에서 찾아 미리 고른다(이름 · 행 수가 같은 가장 새 것).
 * 설정 칸 · 검사 · 본문은 connect-de 의 학습 부품(lib/training · hooks/use-train-*)을 그대로 쓴다.
 */
export function LiveTrainRunStep({
  composition,
  versionId,
  aiReady,
  onBack,
  onStarted,
}: {
  composition: number
  versionId: number
  aiReady: AIReadyDataset | null
  onBack: () => void
  onStarted: (jobId: number) => void
}) {
  const [form, setForm] = useState<TrainForm>({ ...EMPTY_FORM, composition: String(composition) })
  const { algos, datasets } = useTrainLists(versionId)
  const list = useMemo<TrainAlgorithmList>(() => (algos.kind === "ok" ? algos.list : { algorithms: [] }), [algos])
  const contract = useTrainContract(versionId)
  const gate = useTrainGate(versionId, contract)
  const cannot = gate.kind === "blocked" ? gate.text : "이 모델 버전은 학습할 수 없습니다."
  const locked = useMemo(
    () => (contract.kind === "ok" && contract.view.ai_model_version_id === versionId ? lockedFromContract(contract.view) : null),
    [contract, versionId],
  )
  const { errors, busy, message, jobId, submit } = useTrainSubmit(form, list, locked)

  const set = (patch: Partial<TrainForm>) => setForm((f) => ({ ...f, ...patch }))

  useEffect(() => {
    if (algos.kind === "ok" && locked) setForm((f) => formFromContract(locked, algos.list, f))
  }, [algos, locked])

  // 5단계에서 만든 데이터셋을 한 번 미리 고른다(사람이 먼저 골랐으면 두지 않는다).
  const preselected = useRef(false)
  useEffect(() => {
    if (preselected.current || datasets.kind !== "list") return
    preselected.current = true
    const pick = pickProduced(datasets.items, aiReady)
    if (pick) setForm((f) => (f.dataset ? f : { ...f, dataset: String(pick.ai_ready_dataset_id) }))
  }, [datasets, aiReady])

  useEffect(() => {
    if (jobId !== null) onStarted(jobId)
  }, [jobId, onStarted])

  const blocked = busy || algos.kind !== "ok" || locked === null || datasets.kind !== "list" || !form.dataset
  const blockedReason = busy
    ? null
    : algos.kind === "loading"
      ? "알고리즘 목록을 불러오는 중입니다."
      : algos.kind !== "ok"
        ? "알고리즘 목록을 불러오지 못해 학습을 시작할 수 없습니다."
        : locked === null
          ? cannot
          : datasets.kind !== "list"
            ? "학습 데이터셋 목록을 불러오는 중입니다."
            : !form.dataset
              ? "학습에 쓸 데이터셋을 골라 주세요."
              : null

  return (
    <Card>
      <CardContent className="flex flex-col gap-6 py-2">
        <div className="flex items-start gap-3">
          <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">
            6
          </span>
          <div>
            <h2 className="text-lg font-semibold">학습 설정과 시작</h2>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">
              알고리즘 · 정답 열 · 문제 종류는 모델에 맞춰 정해져 있습니다. 학습 설정, 데이터 나누기, 통과 기준을 정한 뒤 학습을 시작하세요.
            </p>
          </div>
        </div>

        <ModelContract state={contract} block={gate.kind === "blocked" ? gate : null} />

        <div className="flex max-w-3xl flex-col gap-5">
          <DatasetField source={datasets} value={form.dataset} onChange={(v) => set({ dataset: v })} error={errors.dataset} />
          {aiReady && (
            <p className="-mt-3 text-xs text-muted-foreground">
              5단계에서 만든 데이터셋: {aiReady.name} · {aiReady.record_count.toLocaleString("ko-KR")}행
            </p>
          )}

          {algos.kind === "loading" && <LoadingState label="알고리즘 목록을 불러오는 중" rows={2} />}
          {algos.kind === "fail" && <ErrorState title="알고리즘 목록을 불러오지 못했습니다" message={algos.message} />}
          {algos.kind === "ok" && locked && (
            <>
              <LockedFields locked={locked} errors={errors} />
              <ParamFields form={form} set={set} errors={errors} params={locked.params} />
              <SplitFields form={form} set={set} errors={errors} list={list} />
              <ValidationFields form={form} set={set} errors={errors} list={list} problemType={locked.problemType} />
            </>
          )}
          {locked === null && contract.kind === "ok" && <p className="text-sm text-destructive">{gate.kind === "checking" ? "학습할 수 있는지 확인하는 중입니다." : cannot}</p>}
          {message && <SubmitError msg={message} />}
        </div>

        <div className="flex flex-col-reverse gap-2 border-t border-border pt-5 sm:flex-row sm:justify-between">
          <Button variant="outline" onClick={onBack}>
            <ArrowLeft />
            이전 단계
          </Button>
          <DisabledReason reason={blocked ? blockedReason : null}>
            <Button onClick={() => void submit()} disabled={blocked}>
              <Play />
              {busy ? "시작하는 중…" : "학습 시작"}
            </Button>
          </DisabledReason>
        </div>
      </CardContent>
    </Card>
  )
}

/** 7단계: 시작한 학습 잡의 진행 · 기록 · 결과 · 모델 등록(connect-de TrainRunStatus). */
export function LiveTrainResultStep({ jobId, onBack, onRestart }: { jobId: number | null; onBack: () => void; onRestart: () => void }) {
  return (
    <Card>
      <CardContent className="flex flex-col gap-6 py-2">
        <div className="flex items-start gap-3">
          <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">
            7
          </span>
          <div>
            <h2 className="text-lg font-semibold">결과 확인</h2>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">
              AI 엔진의 학습 작업 상태를 읽습니다. 끝나면 결과 지표와 모델 파일을 보고, 새 모델로 등록할 수 있습니다.
            </p>
          </div>
        </div>
        {jobId !== null ? (
          <TrainRunStatus key={jobId} jobId={jobId} />
        ) : (
          <p className="text-sm text-muted-foreground">아직 시작한 학습이 없습니다. 6단계에서 「학습 시작」을 누르세요.</p>
        )}
        <div className="flex flex-col-reverse gap-2 border-t border-border pt-5 sm:flex-row sm:justify-between">
          <Button variant="outline" onClick={onBack}>
            <ArrowLeft />
            이전 단계
          </Button>
          <Button variant="outline" onClick={onRestart}>
            처음부터 다시
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}

function pickProduced(items: ReadyDatasetItem[], aiReady: AIReadyDataset | null): ReadyDatasetItem | null {
  if (items.length === 0) return null
  const newest = [...items].sort((a, b) => b.created_at.localeCompare(a.created_at))
  if (!aiReady) return null
  return newest.find((d) => d.name === aiReady.name && d.record_count === aiReady.record_count) ?? newest.find((d) => d.record_count === aiReady.record_count) ?? null
}

function SubmitError({ msg }: { msg: SubmitMessage }) {
  return (
    <div className="flex flex-col gap-1 text-sm text-destructive">
      <p>{msg.text}</p>
      {msg.code && (
        <p>
          오류 코드 <code>{msg.code}</code>
        </p>
      )}
      {msg.deMessage && <p>AI 엔진 문구: {msg.deMessage}</p>}
    </div>
  )
}
