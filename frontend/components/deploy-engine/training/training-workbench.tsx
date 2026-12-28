"use client"

import { useCallback, useState } from "react"
import { toast } from "sonner"

import { PageContainer } from "@/components/layout/page"
import { ModelSelectionStep } from "@/components/deploy-engine/training/model-selection-step"
import { TrainingStepper } from "@/components/deploy-engine/training/training-stepper"
import { useTrainContract, useTrainGate } from "@/hooks/use-train-contract"
import type { AIReadyDataset } from "@/lib/api/dataset-engine"
import {
  type LiveMappingRow,
  type LiveSession,
  findTrainingModel,
  reviewToRows,
  supportsTabularMapping,
} from "@/lib/training-dataset-engine"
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

/** 2단계에서 DatasetEngine 에 올린 학습 데이터 요약(3단계 이후로 넘어가도 되는지 판단에 쓴다) */
type UploadedFile = {
  name: string
  sizeLabel: string
  extension: string
  columnCount: number | null
  rowCount: number | null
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

  const selectedModel = selectedModelId ? findTrainingModel(selectedModelId, catalog?.models) : undefined
  // 라이브: 고른 모델(reg-<판>)의 쌍 번호 · 판 번호 — AI 엔진 학습 잡에 쓴다
  const selectedVersion = selectedModelId ? catalogModelVersion(selectedModelId) : null
  const choice = catalog && selectedVersion !== null ? catalog.choices.find((c) => c.versionId === selectedVersion) : undefined
  // 6단계와 같은 엔진 학습 계약 판정으로 1단계에서 미리 막는다(고른 모델 하나만 읽는다)
  const gateVersion = catalog ? selectedVersion : null
  const gate = useTrainGate(gateVersion, useTrainContract(gateVersion))
  const onTrainStarted = useCallback((jobId: number) => {
    setTrainJobId(jobId)
    toast.success("학습을 시작했습니다")
    setCurrentStep(7)
  }, [])
  // 실제 연결은 정형·시계열 등 컬럼 데이터 모델에 적용 (이미지 모델은 아래 blockedReason 으로 멈춘다)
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
    if (step >= 2 && gate.kind !== "open") {
      toast.error(gate.kind === "checking" ? "학습할 수 있는지 확인하는 중입니다" : gate.text)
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

  const restart = () => {
    setTrainJobId(null)
    setCurrentStep(1)
    setSelectedModelId(null)
    setFile(null)
    resetLive()
  }

  return (
    <>
      <PageContainer width="wide">
        {/* ver2 머리말: 작은 메뉴 이름 · 큰 제목 · 한 줄 설명 */}
        <header className="flex flex-col gap-2">
          <p className="text-[15px] font-medium text-primary">내 데이터로 학습</p>
          <h1 className="text-3xl font-bold tracking-tight text-balance md:text-4xl">우리 현장에 맞는 AI를 만들어요</h1>
          <p className="text-lg text-muted-foreground">기존 AI 모델에 내 데이터를 추가로 학습시켜 새로운 모델을 만들어 보세요.</p>
        </header>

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
          gate={gate}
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
      </PageContainer>
    </>
  )
}
