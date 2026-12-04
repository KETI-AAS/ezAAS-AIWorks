"use client"

import { useEffect, useMemo, useRef, useState } from "react"

import { Button } from "@/components/ui/button"
import { useTrainContract } from "@/hooks/use-train-contract"
import { useTrainLists } from "@/hooks/use-train-lists"
import { useTrainPreselect } from "@/hooks/use-train-preselect"
import { useTrainSubmit, type SubmitMessage } from "@/hooks/use-train-submit"
import type { TrainAlgorithmList } from "@/lib/de/client"
import { EMPTY_FORM, formFromContract } from "@/lib/training/form-defaults"
import type { TrainForm } from "@/lib/training/request-body"
import type { TrainModelCard } from "@/lib/training/model-cards"
import type { PreselectArg } from "@/lib/training/preselect"
import { lockedFromContract } from "@/lib/training/train-contract"

import { TrainingStepper } from "./training-stepper"
import { DatasetField } from "./train-dataset-field"
import { ModelContract, ModelPicker, modelBlockReason, type ModelChoices } from "./train-model-section"
import { PendingMappingStep, PendingPreprocessStep, PendingUploadBody, PendingValidationStep } from "./train-pending-steps"
import { TrainRunStatus } from "./train-run-status"
import { LockedFields, ParamFields, SplitFields, ValidationFields } from "./train-settings-fields"

// 9월 stepper 의 일곱 단계 이름 · 차례(training-stepper.tsx TRAINING_STEPS)를 따른다.
//  1 AI Model 선택 · 6 AI Training · 7 결과 확인 = 지금 진짜 부품(모델 판 · 설정 · 학습 잡 · 진행 · 결과).
//  2 데이터 업로드 = 진짜 「등록된 데이터셋 고르기」 + 연결 전 업로드 · 3 Semantic Mapping · 4 데이터 검증 · 5 자동 전처리 = 연결 전.
const LAST_STEP = 7
// 연결 전인 단계(2 ~ 5). 건너뛰어도 단계 줄에 ✓(끝남)을 찍지 않고 「연결 전」 으로 보인다.
const PENDING_STEPS = [2, 3, 4, 5] as const

const NO_PRESELECT: PreselectArg = { kind: "none" }

// cards · cardsError = 1단계 모델 카드 값(0189 C1). 아직 쓰지 않는다 — 단계 틀을 잇는 조각이 받아 쓴다.
export function TrainWorkbench({
  models,
  preselect = NO_PRESELECT,
}: {
  models: ModelChoices
  preselect?: PreselectArg
  cards?: TrainModelCard[]
  cardsError?: string | null
}) {
  const [form, setForm] = useState<TrainForm>(EMPTY_FORM)
  const [step, setStep] = useState(1)
  const [gate, setGate] = useState<string | null>(null)
  const versionId = models.rows?.find((m) => String(m.composition) === form.composition)?.versionId ?? null
  const { algos, datasets } = useTrainLists(versionId)
  const list = useMemo<TrainAlgorithmList>(() => (algos.kind === "ok" ? algos.list : { algorithms: [] }), [algos])
  const contract = useTrainContract(versionId)
  // 다른 판의 계약이 한 번 남아 있어도 잠그지 않는다.
  const locked = useMemo(
    () => (contract.kind === "ok" && contract.view.ai_model_version_id === versionId ? lockedFromContract(contract.view) : null),
    [contract, versionId],
  )
  const { errors, busy, message, jobId, submit } = useTrainSubmit(form, list, locked)

  // 주소가 모델 버전을 가리키면(0168) 그 판의 학습 계약을 보고 학습할 수 있을 때만 한 번 고른다. 사람이 먼저 골랐으면 건드리지 않는다.
  const pre = useTrainPreselect(preselect, models.rows)
  const preApplied = useRef(false)
  useEffect(() => {
    if (pre.composition === null || preApplied.current) return
    preApplied.current = true
    setForm((f) => (f.composition ? f : { ...f, composition: pre.composition!, dataset: "" }))
  }, [pre.composition])

  // 알고리즘 목록과 계약이 다 오면(짝을 바꾸면 다시) 계약 값으로 설정 칸을 채운다. 다른 칸은 앞 값을 둔다.
  useEffect(() => {
    if (algos.kind === "ok" && locked) setForm((f) => formFromContract(locked, algos.list, f))
  }, [algos, locked])

  // 학습 잡이 만들어지면 9월처럼 결과 확인 단계로 간다.
  useEffect(() => {
    if (jobId !== null) setStep(LAST_STEP)
  }, [jobId])

  const set = (patch: Partial<TrainForm>) => setForm((f) => ({ ...f, ...patch }))
  const blocked = busy || algos.kind !== "ok" || modelBlockReason(models) !== null || locked === null || datasets.kind !== "list"

  // 모델 판을 고르기 전에는 1 단계에 머문다(9월 stepper 와 같다).
  const goToStep = (n: number) => {
    if (n >= 2 && !form.composition) {
      setGate("먼저 모델을 선택하세요")
      return
    }
    setGate(null)
    setStep(n)
  }

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-5 px-4 py-8 md:px-8" data-testid="train-workbench">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">학습 시작</h1>
        <p className="text-sm text-muted-foreground">학습을 시작하고 진행 상태를 확인합니다. 칸 옆의 작은 이름은 AI 엔진 요청 본문의 칸 이름입니다.</p>
      </header>
      <div data-testid="train-stepper">
        <TrainingStepper currentStep={step} onStepClick={goToStep} pending={PENDING_STEPS} />
      </div>
      {gate && (
        <p className="text-sm text-destructive" role="alert" data-testid="train-step-gate">
          {gate}
        </p>
      )}
      <div className="flex w-full max-w-3xl flex-col gap-5" data-testid={`train-step-${step}`}>
        {step === 1 && (
          <>
            <ModelPicker choices={models} value={form.composition} onChange={(v) => set({ composition: v, dataset: "" })} error={errors.composition} />
            {pre.note && (
              <p className="text-sm text-destructive" role="status" data-testid="train-preselect-note">
                {pre.note}
              </p>
            )}
            <ModelContract state={contract} />
            <div>
              <Button data-testid="train-next" onClick={() => goToStep(2)}>
                다음: 데이터 선택
              </Button>
            </div>
          </>
        )}
        {step === 2 && (
          <>
            <DatasetField source={datasets} value={form.dataset} onChange={(v) => set({ dataset: v })} error={errors.dataset} />
            <PendingUploadBody onPrev={() => goToStep(1)} onNext={() => goToStep(3)} />
          </>
        )}
        {step === 3 && <PendingMappingStep onPrev={() => goToStep(2)} onNext={() => goToStep(4)} />}
        {step === 4 && <PendingValidationStep onPrev={() => goToStep(3)} onNext={() => goToStep(5)} />}
        {step === 5 && <PendingPreprocessStep onPrev={() => goToStep(4)} onNext={() => goToStep(6)} />}
        {step === 6 && (
          <>
            {algos.kind === "loading" && <p className="text-sm text-muted-foreground">알고리즘 목록을 불러오는 중</p>}
            {algos.kind === "fail" && (
              <p className="text-sm text-destructive" data-testid="train-algorithms-error">
                알고리즘 목록을 불러오지 못했습니다. {algos.message}
              </p>
            )}
            {algos.kind === "ok" && locked && (
              <>
                <LockedFields locked={locked} errors={errors} />
                <ParamFields form={form} set={set} errors={errors} params={locked.params} />
                <SplitFields form={form} set={set} errors={errors} list={list} />
                <ValidationFields form={form} set={set} errors={errors} list={list} problemType={locked.problemType} />
              </>
            )}
            {errors.dataset && (
              <p className="text-sm text-destructive" data-testid="train-dataset-missing">
                {errors.dataset} 데이터셋을 먼저 선택하세요(2단계).
              </p>
            )}
            <div className="flex flex-col gap-2">
              <div className="flex gap-2">
                <Button variant="outline" data-testid="train-prev" onClick={() => goToStep(5)}>
                  이전 단계
                </Button>
                <Button data-testid="train-submit" disabled={blocked} onClick={() => void submit()}>
                  {busy ? "시작하는 중…" : "학습 시작"}
                </Button>
              </div>
              {locked === null && contract.kind === "ok" && (
                <p className="text-sm text-destructive" data-testid="train-submit-blocked">
                  이 모델 버전은 학습할 수 없습니다. 1단계의 이유를 확인하세요.
                </p>
              )}
              {message && <SubmitError msg={message} />}
            </div>
          </>
        )}
        {step === 7 && (
          <>
            {jobId !== null ? (
              <TrainRunStatus key={jobId} jobId={jobId} />
            ) : (
              <p className="text-sm text-muted-foreground" data-testid="train-no-job">
                아직 시작한 학습이 없습니다. 6단계에서 「학습 시작」을 누르세요.
              </p>
            )}
            <div>
              <Button variant="outline" data-testid="train-prev" onClick={() => goToStep(6)}>
                이전 단계
              </Button>
            </div>
          </>
        )}
      </div>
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
      {msg.deMessage && <p>AI 엔진 문구: {msg.deMessage}</p>}
    </div>
  )
}
