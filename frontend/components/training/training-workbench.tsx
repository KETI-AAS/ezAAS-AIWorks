"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { toast } from "sonner"

import { ModelSelectionStep } from "@/components/training/model-selection-step"
import { DataPreprocessingStep } from "@/components/training/data-preprocessing-step"
import { ResultStep } from "@/components/training/result-step"
import { SemanticMappingStep } from "@/components/training/semantic-mapping-step"
import { TrainingStepper } from "@/components/training/training-stepper"
import {
  TrainingRunStep,
  type TrainingConfig,
  type TrainingStatus,
} from "@/components/training/training-run-step"
import { UploadStep, type UploadedFile } from "@/components/training/upload-step"
import { ValidationStep } from "@/components/training/validation-step"
import { TRAINING_LOG_LINES } from "@/lib/training-data"
import {
  fileColumnOptions,
  mappingRowsFromInputs,
  sourceColumnsCard,
  type TrainingMappingRow,
} from "@/lib/training/mapping-view"
import type { AIReadyDataset } from "@/lib/api/dataset-orchestration"
import {
  type LiveMappingRow,
  type LiveSession,
  findTrainingModel,
  reviewToRows,
  supportsTabularMapping,
} from "@/lib/training-orchestration"
import {
  LiveMappingStep,
  LivePreprocessingStep,
  LiveUploadStep,
  LiveValidationStep,
} from "@/components/training/live-steps"
import { LiveTrainResultStep, LiveTrainRunStep } from "@/components/training/live-train-run"
import type { ModelChoice } from "@/components/training/train-model-section"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { catalogModelVersion } from "@/lib/registry/catalog-ids"
import type { DatasetNameParts } from "@/lib/registry/dataset-name"
import type { Model } from "@/lib/registry-data"

const DEFAULT_CONFIG: TrainingConfig = {
  intensity: "quick",
  epoch: "10",
  trainRatio: 80,
}

/**
 * 라이브(RegistryEngine 연결) 학습 자료 — 페이지(서버)가 DB 에서 읽어 넘긴다.
 * models: 등록 모델(번호 reg-<판>) · choices: 학습 잡에 쓰는 쌍 번호 · 판 번호 · error: 목록을 못 읽은 까닭.
 */
export type TrainingCatalog = {
  models: Model[]
  datasetNames: Record<string, DatasetNameParts>
  choices: ModelChoice[]
  error?: string
}

/**
 * datasetEngineLive: DatasetEngine 연결 여부. 켜져 있으면 2~5단계를 DatasetEngine 과 실제로 연결한다.
 * 서버 페이지(app/training/start/page.tsx)가 요청 때 정해 넘긴다.
 */
export function TrainingWorkbench({
  catalog,
  preselect,
  datasetEngineLive = false,
}: { catalog?: TrainingCatalog; preselect?: string; datasetEngineLive?: boolean } = {}) {
  const LIVE = datasetEngineLive
  const [currentStep, setCurrentStep] = useState(1)
  const [selectedModelId, setSelectedModelId] = useState<string | null>(() =>
    catalog && preselect && catalog.models.some((m) => m.id === preselect) ? preselect : null,
  )
  const [trainJobId, setTrainJobId] = useState<number | null>(null)
  const [file, setFile] = useState<UploadedFile | null>(null)
  // 3단계에서 사람이 고른 열(입력 줄 열쇠 → 올린 파일 열 순번). 파일 · 모델이 바뀌거나 처음부터 하면 비운다(카드 0301)
  const [picks, setPicks] = useState<Record<string, number>>({})

  // 실제 연결 모드 상태
  const [session, setSession] = useState<LiveSession | null>(null)
  const [liveRows, setLiveRows] = useState<LiveMappingRow[]>([])
  const [specId, setSpecId] = useState<string | null>(null)
  const [aiReady, setAiReady] = useState<AIReadyDataset | null>(null)

  const resetLive = () => {
    setSession(null)
    setLiveRows([])
    setSpecId(null)
    setAiReady(null)
  }

  const [config, setConfig] = useState<TrainingConfig>(DEFAULT_CONFIG)
  const [status, setStatus] = useState<TrainingStatus>("idle")
  const [progress, setProgress] = useState(0)
  const [logIndex, setLogIndex] = useState(0)
  const timer = useRef<ReturnType<typeof setInterval> | null>(null)

  useEffect(() => {
    return () => {
      if (timer.current) window.clearInterval(timer.current)
    }
  }, [])

  const selectedModel = selectedModelId ? findTrainingModel(selectedModelId, catalog?.models) : undefined
  // 라이브: 고른 모델(reg-<판>)의 쌍 번호 · 판 번호 — AI 엔진 학습 잡에 쓴다
  const selectedVersion = selectedModelId ? catalogModelVersion(selectedModelId) : null
  const choice = catalog && selectedVersion !== null ? catalog.choices.find((c) => c.versionId === selectedVersion) : undefined
  const onTrainStarted = useCallback((jobId: number) => {
    setTrainJobId(jobId)
    toast.success("AI 엔진에 학습 잡을 만들었습니다")
    setCurrentStep(7)
  }, [])
  // 실제 연결은 정형·시계열 등 컬럼 데이터 모델에 적용 (이미지 모델은 기존 화면 흐름)
  const live = LIVE && (!selectedModel || supportsTabularMapping(selectedModel))
  // 견본 길 3단계: 줄은 고른 모델의 입력 정의(AAS), 고르기 목록은 올린 파일 머리줄(카드 0301 — 견본 짝짓기 없음)
  const mappingRows: TrainingMappingRow[] = mappingRowsFromInputs(selectedModel?.inputs).map((row) => ({
    ...row,
    columnIndex: picks[row.key] ?? null,
  }))
  const setMappingRows = (rows: TrainingMappingRow[]) =>
    setPicks(Object.fromEntries(rows.flatMap((row) => (row.columnIndex === null ? [] : [[row.key, row.columnIndex]]))))
  const changeFile = (next: UploadedFile | null) => {
    setFile(next)
    setPicks({})
  }

  const goToStep = (step: number) => {
    // Only allow navigating to steps that are unlocked by prior selections.
    if (step >= 2 && !selectedModelId) {
      toast.error("먼저 AI 모델을 선택하세요")
      return
    }
    if (step >= 3 && !file) {
      toast.error(live ? "먼저 데이터를 올리세요" : "먼저 데이터를 업로드하세요")
      return
    }
    if (live && step >= 5 && !specId) {
      toast.error("데이터 검증에서 매핑을 먼저 확정하세요")
      return
    }
    if (live && step >= 6 && !aiReady) {
      toast.error("자동 전처리가 끝나야 학습할 수 있습니다")
      return
    }
    setCurrentStep(step)
  }

  const startTraining = () => {
    setStatus("running")
    setProgress(0)
    setLogIndex(0)
    if (timer.current) window.clearInterval(timer.current)

    const totalTicks = 100
    let tick = 0
    timer.current = setInterval(() => {
      tick += 1
      const pct = Math.min((tick / totalTicks) * 100, 100)
      setProgress(pct)
      setLogIndex(
        Math.min(
          Math.floor((pct / 100) * (TRAINING_LOG_LINES.length - 1)),
          TRAINING_LOG_LINES.length - 1,
        ),
      )
      if (tick >= totalTicks) {
        if (timer.current) window.clearInterval(timer.current)
        setStatus("complete")
        setLogIndex(TRAINING_LOG_LINES.length)
        setProgress(100)
        toast.success("AI Training이 완료되었습니다")
        setCurrentStep(7)
      }
    }, 60)
  }

  const stopTraining = () => {
    if (timer.current) window.clearInterval(timer.current)
    setStatus("idle")
    setProgress(0)
    setLogIndex(0)
    toast.info("학습을 중지했습니다")
  }

  const restart = () => {
    if (timer.current) window.clearInterval(timer.current)
    setTrainJobId(null)
    setCurrentStep(1)
    setSelectedModelId(null)
    setFile(null)
    setPicks({})
    setConfig(DEFAULT_CONFIG)
    setStatus("idle")
    setProgress(0)
    setLogIndex(0)
    resetLive()
  }

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-8 md:px-8 md:py-10">
      {/* Header */}
      <div className="flex flex-col gap-1">
        <h1 className="text-balance text-2xl font-semibold tracking-tight md:text-3xl">
          AI Training
        </h1>
        <p className="text-sm leading-6 text-muted-foreground">
          등록된 AI 모델을 사용하여 내 데이터를 추가 학습합니다.
        </p>
      </div>

      <TrainingStepper currentStep={currentStep} onStepClick={goToStep} />

      {catalog?.error && (
        <Alert variant="destructive">
          <AlertTitle>등록된 모델 목록을 읽지 못했습니다</AlertTitle>
          <AlertDescription>{catalog.error}</AlertDescription>
        </Alert>
      )}

      {currentStep === 1 && catalog && (
        <ModelSelectionStep
          selectedModelId={selectedModelId}
          onSelect={(id) => {
            if (id !== selectedModelId) {
              resetLive()
              setFile(null)
              setPicks({})
              setTrainJobId(null)
            }
            setSelectedModelId(id)
          }}
          onlyModels={catalog.models}
          datasetNames={catalog.datasetNames}
          emptyText="AI 자산 등록에서 모델을 등록하면 여기에서 고를 수 있습니다."
          onNext={() => goToStep(2)}
        />
      )}

      {currentStep === 1 && !catalog && (
        <ModelSelectionStep
          selectedModelId={selectedModelId}
          onSelect={(id) => {
            if (id !== selectedModelId) {
              // 모델이 바뀌면 요구조건이 달라지므로 데이터 분석을 다시 한다
              resetLive()
              setFile(null)
              setPicks({})
            }
            setSelectedModelId(id)
          }}
          onNext={() => goToStep(2)}
        />
      )}

      {live && currentStep === 2 && (
        <LiveUploadStep
          model={selectedModel!}
          session={session}
          onConnected={(s) => {
            resetLive()
            setSession(s)
            setLiveRows(reviewToRows(s.review))
            setFile({
              name: s.sourceName,
              sizeLabel: `파일 ${s.test.file_count.toLocaleString()}개`,
              extension: "CSV",
              columnCount: s.legacy.column_count,
              rowCount: s.legacy.record_count,
            })
          }}
          onReset={() => {
            resetLive()
            setFile(null)
          }}
          onBack={() => setCurrentStep(1)}
          onNext={() => goToStep(3)}
        />
      )}

      {live && currentStep === 3 && session && (
        <LiveMappingStep
          session={session}
          rows={liveRows}
          onRowsChange={(rows) => {
            setLiveRows(rows)
            setSpecId(null)
            setAiReady(null)
          }}
          onReuse={(s, rows) => {
            setSession(s)
            setLiveRows(rows)
            setSpecId(null)
            setAiReady(null)
          }}
          onBack={() => setCurrentStep(2)}
          onNext={() => setCurrentStep(4)}
        />
      )}

      {live && currentStep === 4 && session && (
        <LiveValidationStep
          session={session}
          rows={liveRows}
          onRowsChange={(rows) => {
            setLiveRows(rows)
            setSpecId(null)
            setAiReady(null)
          }}
          onReupload={() => setCurrentStep(2)}
          onConfirmed={(id) => {
            setSpecId(id)
            setAiReady(null)
            setCurrentStep(5)
          }}
        />
      )}

      {live && currentStep === 5 && session && specId && (
        <LivePreprocessingStep
          session={session}
          rows={liveRows}
          dataset={aiReady}
          onGenerated={setAiReady}
          onBack={() => setCurrentStep(4)}
          onNext={() => setCurrentStep(6)}
        />
      )}

      {!live && currentStep === 2 && (
        <UploadStep
          file={file}
          onFileChange={changeFile}
          onBack={() => setCurrentStep(1)}
          onNext={() => goToStep(3)}
        />
      )}

      {!live && currentStep === 3 && (
        <SemanticMappingStep
          mappingRows={mappingRows}
          columns={fileColumnOptions(file)}
          onMappingRowsChange={setMappingRows}
          onBack={() => setCurrentStep(2)}
          onNext={() => setCurrentStep(4)}
        />
      )}

      {!live && currentStep === 4 && (
        <ValidationStep
          onReupload={() => setCurrentStep(2)}
          onNext={() => setCurrentStep(5)}
        />
      )}

      {!live && currentStep === 5 && (
        <DataPreprocessingStep
          sourceColumns={sourceColumnsCard(file)}
          sourceRowCount={file ? file.rowCount : null}
          preview={file ? (file.preview ?? null) : null}
          onBack={() => setCurrentStep(4)}
          onReupload={() => setCurrentStep(2)}
          onNext={() => setCurrentStep(6)}
        />
      )}

      {currentStep === 6 && catalog && (
        choice ? (
          <LiveTrainRunStep
            composition={choice.composition}
            versionId={choice.versionId}
            aiReady={aiReady}
            onBack={() => setCurrentStep(5)}
            onStarted={onTrainStarted}
          />
        ) : (
          <Alert variant="destructive">
            <AlertTitle>학습할 수 없는 모델입니다</AlertTitle>
            <AlertDescription>
              고른 모델의 등록 행(쌍 · 모델 판)을 찾지 못했습니다. AI 자산 등록에서 모델 · 데이터셋 쌍으로 등록된 모델만 학습할 수 있습니다.
            </AlertDescription>
          </Alert>
        )
      )}

      {currentStep === 7 && catalog && (
        <LiveTrainResultStep jobId={trainJobId} onBack={() => setCurrentStep(6)} onRestart={restart} />
      )}

      {currentStep === 6 && !catalog && (
        <TrainingRunStep
          config={config}
          onConfigChange={setConfig}
          status={status}
          progress={progress}
          logIndex={logIndex}
          onBack={() => setCurrentStep(5)}
          onStart={startTraining}
          onStop={stopTraining}
        />
      )}

      {currentStep === 7 && !catalog && selectedModel && (
        <ResultStep
          model={selectedModel}
          datasetFileName={file?.name ?? "legacy_data.csv"}
          onBack={() => setCurrentStep(6)}
          onRestart={restart}
        />
      )}
    </div>
  )
}
