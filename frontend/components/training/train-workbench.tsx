"use client"

import { useEffect, useMemo, useState } from "react"

import { Button } from "@/components/ui/button"
import { useTrainContract } from "@/hooks/use-train-contract"
import { useTrainLists } from "@/hooks/use-train-lists"
import { useTrainSubmit, type SubmitMessage } from "@/hooks/use-train-submit"
import type { TrainAlgorithmList } from "@/lib/de/client"
import { EMPTY_FORM, formFromContract } from "@/lib/training/form-defaults"
import type { TrainForm } from "@/lib/training/request-body"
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

export function TrainWorkbench({ models }: { models: ModelChoices }) {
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
      setGate("먼저 AI 모델을 선택하세요")
      return
    }
    setGate(null)
    setStep(n)
  }

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-5 px-4 py-8 md:px-8" data-testid="train-workbench">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">학습 넣기</h1>
        <p className="text-sm text-muted-foreground">엔진에 학습을 넣고 상태를 본다. 칸 옆의 작은 이름은 엔진 요청 본문의 칸 이름이다.</p>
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
            <ModelContract state={contract} />
            <div>
              <Button data-testid="train-next" onClick={() => goToStep(2)}>
                다음: 데이터 업로드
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
            {algos.kind === "loading" && <p className="text-sm text-muted-foreground">알고리즘 목록을 읽는 중</p>}
            {algos.kind === "fail" && (
              <p className="text-sm text-destructive" data-testid="train-algorithms-error">
                알고리즘 목록을 읽지 못했다. {algos.message}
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
                {errors.dataset} 데이터셋은 2 단계(데이터 업로드)에서 고른다.
              </p>
            )}
            <div className="flex flex-col gap-2">
              <div className="flex gap-2">
                <Button variant="outline" data-testid="train-prev" onClick={() => goToStep(5)}>
                  이전 단계
                </Button>
                <Button data-testid="train-submit" disabled={blocked} onClick={() => void submit()}>
                  {busy ? "넣는 중…" : "학습 넣기"}
                </Button>
              </div>
              {locked === null && contract.kind === "ok" && (
                <p className="text-sm text-destructive" data-testid="train-submit-blocked">
                  이 모델 판은 학습할 수 없어 넣을 수 없다. 1 단계의 계약 칸의 까닭을 본다.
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
                아직 넣은 학습이 없다. 6 단계(AI Training)에서 학습 넣기를 누른다.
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
      {msg.deMessage && <p>엔진 문구: {msg.deMessage}</p>}
    </div>
  )
}
