"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"

import { Button } from "@/components/ui/button"
import { useAasHyperparameters } from "@/hooks/use-aas-hyperparameters"
import { useTrainContract } from "@/hooks/use-train-contract"
import { useTrainLists } from "@/hooks/use-train-lists"
import { useTrainPreselect } from "@/hooks/use-train-preselect"
import { useTrainSubmit } from "@/hooks/use-train-submit"
import type { TrainAlgorithmList } from "@/lib/de/client"
import { blockedReason, type Blocked } from "@/lib/training/blocked-reason"
import { withRegistrationReason } from "@/lib/training/empty-dataset-text"
import { EMPTY_FORM, formFromContract } from "@/lib/training/form-defaults"
import type { TrainForm } from "@/lib/training/request-body"
import { datasetNameText } from "@/lib/registry/dataset-name"
import type { TrainModelCard } from "@/lib/training/model-cards"
import type { PreselectArg } from "@/lib/training/preselect"
import { lockedFromContract } from "@/lib/training/train-contract"

import { ModelSelectionStep } from "./model-selection-step"
import { ResultStep } from "./result-step"
import { TrainingStepper } from "./training-stepper"
import { RunBlocked } from "./run-blocked"
import { DatasetField } from "./train-dataset-field"
import { ModelContract, modelBlockReason, type ModelChoices } from "./train-model-section"
import { PendingMappingStep, PendingPreprocessStep, PendingUploadBody, PendingValidationStep } from "./train-pending-steps"
import { TrainingRunStep } from "./training-run-step"

// 일곱 단계 이름 · 차례는 training-stepper.tsx(korean-names 의 TRAINING_STEP_NAMES)를 따른다.
//  1 모델 고르기 · 6 학습 실행 · 7 결과 확인 = 지금 진짜 부품(카드 · 설정 · 학습 잡 · 진행 · 결과).
//  1 에서 다음은 6 으로 바로 간다(2 ~ 5 건너뜀). 2 데이터 올리기 = 진짜 「등록된 데이터셋 고르기」 + 연결 전 업로드 · 3 열 뜻 잇기 · 4 데이터 검사 · 5 자동 전처리 = 연결 전.
const LAST_STEP = 7
// 연결 전인 단계(2 ~ 5). 건너뛰어도 단계 줄에 ✓(끝남)을 찍지 않고 「연결 전」 으로 보인다.
const PENDING_STEPS = [2, 3, 4, 5] as const

const NO_PRESELECT: PreselectArg = { kind: "none" }

const NO_CARDS = "모델 목록이 없습니다."

// cards · cardsError = 1단계 모델 카드 값(서버 page 가 카탈로그를 읽어 넘김). 카드도 까닭도 없으면 목록이 없다고만 보인다.
export function TrainWorkbench({
  models,
  preselect = NO_PRESELECT,
  cards,
  cardsError = null,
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
  const modelRow = models.rows?.find((m) => String(m.composition) === form.composition)
  const modelName = modelRow ? `${modelRow.name} · ${modelRow.versionLabel ?? "버전 이름 없음"}` : "고르지 않음"
  const { algos, datasets: listed } = useTrainLists(versionId)
  // 목록이 비었을 때의 까닭은 등록 행이 안다 — 칸 · 꺼진 까닭이 같은 글을 쓴다.
  const datasets = useMemo(() => withRegistrationReason(listed, modelRow?.trainingDataset, versionId), [listed, modelRow, versionId])
  // 고를 데이터셋이 하나뿐이면 처음부터 그것을 골라 둔다(0239 검증 기준 밖 알림 · 요약 「골라야 시작」과 켜진 단추가 엇갈리던 것).
  const onlyDataset = datasets.kind === "list" && datasets.items.length === 1 ? String(datasets.items[0].ai_ready_dataset_id) : null
  useEffect(() => {
    if (onlyDataset !== null && form.dataset === "") setForm((f) => (f.dataset === "" ? { ...f, dataset: onlyDataset } : f))
  }, [onlyDataset, form.dataset])
  const list = useMemo<TrainAlgorithmList>(() => (algos.kind === "ok" ? algos.list : { algorithms: [] }), [algos])
  const contract = useTrainContract(versionId)
  // 다른 판의 계약이 한 번 남아 있어도 잠그지 않는다.
  const locked = useMemo(
    () => (contract.kind === "ok" && contract.view.ai_model_version_id === versionId ? lockedFromContract(contract.view) : null),
    [contract, versionId],
  )
  const { errors, busy, message, jobId, submit, reset } = useTrainSubmit(form, list, locked)
  // 설정 칸 처음 값은 그 판 AAS 의 학습 설정에서(없으면 엔진 기본값). 다른 판의 답은 쓰지 않는다.
  const aasState = useAasHyperparameters(versionId)
  const aasReady = aasState.kind === "done" && aasState.versionId === versionId
  const aas = aasReady ? aasState.value : null

  // 주소가 모델 버전을 가리키면(0168) 그 판의 학습 계약을 보고 학습할 수 있을 때만 한 번 고른다. 사람이 먼저 골랐으면 건드리지 않는다.
  const pre = useTrainPreselect(preselect, models.rows)
  const preApplied = useRef(false)
  useEffect(() => {
    if (pre.composition === null || preApplied.current) return
    preApplied.current = true
    setForm((f) => (f.composition ? f : { ...f, composition: pre.composition!, dataset: "" }))
  }, [pre.composition])

  // 알고리즘 목록 · 계약 · AAS 학습 설정이 다 오면(짝을 바꾸면 다시) 설정 칸을 채운다. 다른 칸은 앞 값을 둔다.
  // AAS 답을 기다렸다 한 번에 채운다 — 엔진 기본값으로 먼저 채우고 덮으면 그 사이 사람이 적은 값이 지워진다.
  useEffect(() => {
    if (algos.kind === "ok" && locked && aasReady) setForm((f) => formFromContract(locked, algos.list, f, aas))
  }, [algos, locked, aasReady, aas])

  // 학습을 시작해도 6단계에 머문다. 잡이 끝나면(성공 · 실패 · 취소) 진행 칸이 알려 주고 결과 확인 단계로 간다.
  // 7단계에서 6단계로 돌아와도 같은 잡으로 다시 7단계로 튀지 않게, 이미 알린 잡 번호를 기억한다.
  const handledJob = useRef<number | null>(null)
  const [doneJob, setDoneJob] = useState<number | null>(null)
  const onFinished = useCallback((id: number) => {
    if (handledJob.current === id) return
    handledJob.current = id
    setDoneJob(id)
    setStep(LAST_STEP)
  }, [])
  const running = jobId !== null && doneJob !== jobId

  const set = (patch: Partial<TrainForm>) => setForm((f) => ({ ...f, ...patch }))
  // 앞 학습의 잡 · 알림 · 끝났다는 기억을 비운다(다른 모델을 고르거나 새 학습을 시작할 때).
  const clearRun = () => {
    reset()
    handledJob.current = null
    setDoneJob(null)
  }
  const selectModel = (composition: string) => {
    if (composition === form.composition) return
    if (jobId !== null && !running) clearRun()
    set({ composition, dataset: "" })
  }
  const restart = () => {
    clearRun()
    setForm(EMPTY_FORM)
    setGate(null)
    setStep(1)
    try {
      window.history.replaceState(window.history.state, "", "/training/start")
    } catch {
      // 주소를 못 바꿔도 새 학습은 시작된다.
    }
  }
  const datasetName = datasets.kind === "list" ? (datasets.items.find((d) => String(d.ai_ready_dataset_id) === form.dataset)?.name ?? null) : null
  const algosReady = algos.kind === "ok"
  const blocked = blockedReason({ busy, algos, modelBlock: modelBlockReason(models), modelsReachable: models.rows !== null, versionId, contract, datasets, trainingDataset: modelRow?.trainingDataset ?? null })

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
        <h1 className="text-2xl font-semibold tracking-tight">모델 학습</h1>
        <p className="text-sm text-muted-foreground">등록된 모델의 꼴 그대로 내 데이터로 다시 학습합니다.</p>
      </header>
      <div data-testid="train-stepper">
        <TrainingStepper currentStep={step} onStepClick={goToStep} pending={PENDING_STEPS} />
      </div>
      {gate && (
        <p className="text-sm text-destructive" role="alert" data-testid="train-step-gate">
          {gate}
        </p>
      )}
      <div className={`flex w-full flex-col gap-5 ${step === 1 || step >= 6 ? "" : "max-w-3xl"}`} data-testid={`train-step-${step}`}>
        {step === 1 && (
          <ModelSelectionStep
            cards={cards ?? []}
            loadError={cardsError ?? (cards === undefined ? NO_CARDS : null)}
            selected={form.composition || null}
            onSelect={selectModel}
            onNext={() => goToStep(6)}
            contractSlot={
              <>
                {pre.note && (
                  <p className="text-sm text-destructive" role="status" data-testid="train-preselect-note">
                    {pre.note}
                  </p>
                )}
                <ModelContract state={contract} />
              </>
            }
          />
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
        {step === 6 &&
          (algosReady && locked ? (
            <TrainingRunStep
              modelName={modelName}
              form={form}
              set={set}
              errors={errors}
              datasets={datasets}
              locked={locked}
              list={list}
              labels={contract.kind === "ok" ? (contract.view.target?.labels ?? null) : null}
              jobId={jobId}
              running={running}
              busy={busy}
              blocked={blocked}
              message={message}
              onSubmit={() => void submit()}
              onBack={() => goToStep(1)}
              onFinished={onFinished}
            />
          ) : (
            <RunUnavailable blocked={blocked} onBack={() => goToStep(1)} />
          ))}
        {step === 7 &&
          (jobId !== null ? (
            <ResultStep
              key={jobId}
              jobId={jobId}
              versionId={versionId}
              modelName={modelRow?.name ?? null}
              startAncestry={cards?.find((c) => c.ancestry !== null && c.ancestry.ai_model_version_id === versionId)?.ancestry ?? null}
              datasetName={datasetName === null ? null : datasetNameText(datasetName)}
              onBack={() => goToStep(6)}
              onRestart={restart}
            />
          ) : (
            <>
              <p className="text-sm text-muted-foreground" data-testid="train-no-job">
                아직 시작한 학습이 없습니다. 6단계에서 「학습 시작」을 누르세요.
              </p>
              <div>
                <Button variant="outline" data-testid="train-prev" onClick={() => goToStep(6)}>
                  이전 단계
                </Button>
              </div>
            </>
          ))}
      </div>
    </div>
  )
}

// 6단계 설정을 그릴 수 없을 때(목록 · 학습 스키마를 읽는 중 · 못 읽음 · 학습할 수 없는 모델): 설정 자리에 까닭과 할 일을 보인다.
function RunUnavailable({ blocked, onBack }: { blocked: Blocked | null; onBack: () => void }) {
  return (
    <>
      {blocked !== null && <RunBlocked blocked={blocked} onStep1={onBack} />}
      <div className="flex gap-2">
        <Button variant="outline" data-testid="train-prev" onClick={onBack}>
          이전 단계
        </Button>
        <Button data-testid="train-submit" disabled>
          학습 시작
        </Button>
      </div>
    </>
  )
}
