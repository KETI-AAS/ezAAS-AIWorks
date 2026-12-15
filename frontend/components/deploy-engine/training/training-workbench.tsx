"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { toast } from "sonner"

import { PageContainer, PageHeader } from "@/components/layout/page"
import { ModelSelectionStep } from "@/components/deploy-engine/training/model-selection-step"
import { DataPreprocessingStep } from "@/components/dataset-engine/training-data/data-preprocessing-step"
import { ResultStep } from "@/components/deploy-engine/training/result-step"
import { SemanticMappingStep } from "@/components/dataset-engine/training-data/semantic-mapping-step"
import { TrainingStepper } from "@/components/deploy-engine/training/training-stepper"
import {
  TrainingRunStep,
  type TrainingConfig,
  type TrainingStatus,
} from "@/components/deploy-engine/training/training-run-step"
import { UploadStep, type UploadedFile } from "@/components/dataset-engine/training-data/upload-step"
import { ValidationStep } from "@/components/dataset-engine/training-data/validation-step"
import {
  TRAINING_LOG_LINES,
  TRAINING_MAPPING_ROWS,
  UPLOAD_PREVIEW_ROWS,
} from "@/lib/training-data"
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
} from "@/components/dataset-engine/training-data/live-steps"
import { LiveTrainResultStep, LiveTrainRunStep } from "@/components/deploy-engine/training/live-train-run"
import type { ModelChoice } from "@/components/deploy-engine/training/train-model-section"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { catalogModelVersion } from "@/lib/registry/catalog-ids"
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
  datasetNames: Record<string, string>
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
  const [mappingRows, setMappingRows] = useState(() =>
    TRAINING_MAPPING_ROWS.map((row) => ({ ...row })),
  )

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
    toast.success("학습을 시작했습니다")
    setCurrentStep(7)
  }, [])
  // 실제 연결은 정형·시계열 등 컬럼 데이터 모델에 적용 (이미지 모델은 기존 화면 흐름)
  const live = LIVE && (!selectedModel || supportsTabularMapping(selectedModel))
  // 등록된 모델(라이브 목록)인데 데이터 준비 길을 쓸 수 없으면 예시 화면으로 빠지지 않고 여기서 멈춘다.
  const blockedReason =
    catalog && selectedModel && !live
      ? !LIVE
        ? "학습 데이터 준비 서비스(DatasetEngine)에 연결되어 있지 않아 학습 데이터를 준비할 수 없습니다. 서비스가 켜졌는지 확인한 뒤 다시 열어 주세요."
        : "이 모델은 아직 학습 데이터 준비를 지원하지 않습니다. 지금은 표 형태(CSV · Excel) 데이터를 입력으로 받는 모델만 학습할 수 있습니다."
      : null

  const goToStep = (step: number) => {
    // Only allow navigating to steps that are unlocked by prior selections.
    if (step >= 2 && !selectedModelId) {
      toast.error("먼저 AI 모델을 선택하세요")
      return
    }
    if (step >= 3 && blockedReason) {
      toast.error("이 모델은 지금 학습할 수 없습니다")
      return
    }
    if (step >= 3 && !file) {
      toast.error(live ? "먼저 데이터를 올리세요" : "먼저 데이터를 업로드하세요")
      return
    }
    if (live && step >= 5 && !specId) {
      toast.error("데이터 검증에서 열 맞추기를 먼저 확정하세요")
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
    setMappingRows(TRAINING_MAPPING_ROWS.map((row) => ({ ...row })))
    setConfig(DEFAULT_CONFIG)
    setStatus("idle")
    setProgress(0)
    setLogIndex(0)
    resetLive()
  }

  return (
    <>
      <PageHeader
        eyebrow="AI TRAINING"
        width="wide"
        breadcrumb={[{ label: "AI 학습", href: "/training" }, { label: "학습 시작" }]}
        title="AI 학습 시작"
        description="등록된 AI 모델을 골라 내 현장 데이터로 추가 학습합니다."
      />
      <PageContainer width="wide">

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

      {blockedReason && currentStep === 2 && (
        <Alert data-testid="training-blocked">
          <AlertTitle>이 모델은 지금 학습할 수 없습니다</AlertTitle>
          <AlertDescription className="flex flex-col items-start gap-3">
            <span>{blockedReason}</span>
            <Button variant="outline" size="sm" onClick={() => setCurrentStep(1)}>
              다른 모델 고르기
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {!live && !catalog && currentStep === 2 && (
        <UploadStep
          file={file}
          onFileChange={setFile}
          onBack={() => setCurrentStep(1)}
          onNext={() => goToStep(3)}
        />
      )}

      {!live && !catalog && currentStep === 3 && (
        <SemanticMappingStep
          mappingRows={mappingRows}
          onMappingRowsChange={setMappingRows}
          onBack={() => setCurrentStep(2)}
          onNext={() => setCurrentStep(4)}
        />
      )}

      {!live && !catalog && currentStep === 4 && (
        <ValidationStep
          mappingRows={mappingRows}
          onReupload={() => setCurrentStep(2)}
          onNext={() => setCurrentStep(5)}
        />
      )}

      {!live && !catalog && currentStep === 5 && (
        <DataPreprocessingStep
          mappingRows={mappingRows}
          sourceRowCount={file ? file.rowCount : UPLOAD_PREVIEW_ROWS.length}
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
              고른 모델의 등록 정보를 찾지 못했습니다. AI 자산 등록에서 데이터셋과 함께 학습 조합으로 등록된 모델만 학습할 수 있습니다.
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
      </PageContainer>
    </>
  )
}
