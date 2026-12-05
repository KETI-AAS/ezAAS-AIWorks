"use client"

import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Boxes,
  Check,
  CheckCircle2,
  Cpu,
  Database,
  FileJson,
  Link2,
  Lock,
  LoaderCircle,
  Sparkles,
  Tag,
  UploadCloud,
  X,
} from "lucide-react"
import { useRouter } from "next/navigation"
import { useEffect, useMemo, useRef, useState } from "react"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { useBackgroundJobs } from "@/components/jobs/background-job-provider"
import { AasViewer } from "@/components/registry/aas-viewer"
import type { AasEnvironment, TreeNode } from "@/lib/aas/aas-types"
import {
  analyzeAas,
  extractDatasetMeta,
  extractModelMeta,
  type AasAnalysis,
  type AssetKind,
} from "@/lib/aas/extract-metadata"
import { classNames, classValuesPrefill, dataCategoryFromFileType, inferenceFieldsGapDetail, inferencePrefill, requirementsOf, submodelSections, withoutRequirements, type InferenceGapField } from "@/lib/aas/ai-submodel"
import { parseAasTree } from "@/lib/aas/parse-aas-tree"
import { AasInfoSections, RequirementsBox } from "@/components/register/aas-info-sections"
import { InferenceFields } from "@/components/register/inference-fields"
import { modalityWord, problemWord, taskWord } from "@/lib/register/code-words"
import { EMPTY_INFERENCE_FORM, extraInferenceReason, formFromPrefill, parseOutputNames, toInferenceBody, type InferenceForm } from "@/lib/register/inference-fields"
import { CompletionPanel, CompletionStrip } from "@/components/register/completion-panel"
import { RegistrationResult } from "@/components/register/registration-result"
import { UploadCard } from "@/components/register/upload-card"
import { registerModel, type RegError, type Registered } from "@/lib/register/client"
import { datasetCardBody } from "@/lib/register/dataset-card"
import { registerThenSaveCard, type DatasetCardOutcome } from "@/lib/register/register-flow"
import { keywordsGap, summaryGap } from "@/lib/register/model-card"
import { registrationResultHref, requestActivityId, settleRegister } from "@/lib/jobs/request-activity"
import { HubImportPanel } from "@/components/register/hub-import-panel"
import type { HubItem } from "@/lib/register/hub-client"
import { HUB_REGISTER_REASON } from "@/lib/register/hub-view"
import { registerChecklist, type CheckKey } from "@/lib/register/completion"
import { datasetStepComplete, INITIAL_MODEL_ASSET_TYPE, registerGate, toRegisterInput, ZIP_ASSET_TYPES } from "@/lib/register/old-flow"
import { fileProblem, uploadView } from "@/lib/register/upload-card"
import { taskTypes } from "@/lib/registry-data"
import { taskMismatchLine } from "@/lib/register/task-mismatch"
import { TaskMismatchNotice } from "@/components/register/task-mismatch-notice"
import { cn } from "@/lib/utils"

/** 고른 AAS 한 건을 읽은 결과. 허브 목록에서 고른 것(hub) 또는 화면 안 견본(import). */
type AasUpload =
  | { status: "empty" }
  | {
      status: "parsed"
      fileName: string
      fileSize: number
      tree?: TreeNode
      env?: AasEnvironment
      source: "hub"
    }

const steps = [
  { id: 1, label: "AAS 고르기", icon: Boxes },
  { id: 2, label: "정보 입력", icon: Sparkles },
  { id: 3, label: "등록 확인", icon: Check },
]

type DatasetForm = {
  title: string
  author: string
  version: string
  summary: string
  detailType: string
  task: string
  visibility: string
  keywords: string
}

type ModelForm = {
  title: string
  author: string
  version: string
  summary: string
  framework: string
  task: string
  license: string
  keywords: string
  assetType: ModelAssetType
  artifactReference: string
  dependencyReference: string
}

type ModelAssetType =
  | "weights"
  | "checkpoint"
  | "adapter"
  | "graph"
  | "runtime"
  | "package"
  | "container"
  | "external"

type ModelAssetOption = {
  value: ModelAssetType
  label: string
  examples: string
  description: string
  source: "file" | "reference"
  accept?: string
  referenceLabel?: string
  referencePlaceholder?: string
  dependencyLabel?: string
  dependencyPlaceholder?: string
}

const modelAssetOptions: ModelAssetOption[] = [
  {
    value: "weights",
    label: "가중치",
    examples: ".pth, .pt, .safetensors",
    description: "학습된 텐서 값입니다. 추론에 사용할 모델 구조나 코드가 함께 필요합니다.",
    source: "file",
    accept: ".pth,.pt,.safetensors",
    dependencyLabel: "모델 구조 또는 코드 참조",
    dependencyPlaceholder: "예: registry://models/yolov8-code:v1",
  },
  {
    value: "checkpoint",
    label: "학습 체크포인트",
    examples: ".ckpt, .pt, .tar",
    description: "가중치와 학습 상태가 포함된 체크포인트입니다.",
    source: "file",
    accept: ".ckpt,.pt,.tar",
    dependencyLabel: "모델 구조 또는 학습 코드 참조",
    dependencyPlaceholder: "예: https://git.example.com/models/project",
  },
  {
    value: "adapter",
    label: "어댑터 / Delta",
    examples: "LoRA, PEFT adapter",
    description: "원본 모델과의 차이값입니다. 함께 사용할 Base Model이 필요합니다.",
    source: "file",
    accept: ".safetensors,.bin,.pt,.zip",
    dependencyLabel: "Base Model 참조",
    dependencyPlaceholder: "예: hf://organization/base-model@v1",
  },
  {
    value: "graph",
    label: "실행 그래프",
    examples: ".onnx, SavedModel",
    description: "연산 그래프와 가중치, 입출력 구조를 포함합니다. SavedModel은 ZIP으로 올려주세요.",
    source: "file",
    accept: ".onnx,.pb,.zip",
  },
  {
    value: "runtime",
    label: "런타임 전용 엔진",
    examples: ".engine, .tflite, OpenVINO IR",
    description: "특정 실행 환경에 최적화된 모델입니다. 필요한 런타임 정보를 함께 입력합니다.",
    source: "file",
    accept: ".engine,.tflite,.xml,.bin,.blob",
    dependencyLabel: "필요 런타임 / 실행 환경",
    dependencyPlaceholder: "예: TensorRT 10 · CUDA 12.4 · NVIDIA L4",
  },
  {
    value: "package",
    label: "모델 패키지",
    examples: "Hugging Face, MLflow, ZIP",
    description: "가중치, 설정, 토크나이저, 코드 등을 하나의 압축 패키지로 등록합니다.",
    source: "file",
    accept: ".zip", // 등록 서비스가 받는 모델 묶음은 zip 하나(0171 걷기 ③-13 — tar · gz 는 받지 않음)
  },
  {
    value: "container",
    label: "컨테이너",
    examples: "OCI / Docker image",
    description: "코드, 라이브러리, 모델이 포함된 컨테이너 이미지 위치를 등록합니다.",
    source: "reference",
    referenceLabel: "컨테이너 이미지 URI",
    referencePlaceholder: "예: registry.example.com/ai/model:1.0",
  },
  {
    value: "external",
    label: "외부 모델 참조",
    examples: "API URL, Registry URI",
    description: "파일 대신 외부 서비스 또는 모델 레지스트리의 위치와 버전을 등록합니다.",
    source: "reference",
    referenceLabel: "API URL 또는 Registry URI",
    referencePlaceholder: "예: https://api.example.com/models/v1 또는 registry://models/name@v1",
  },
]

const datasetAssetAccept = [
  ".zip", ".tar", ".gz", ".tgz",
  ".csv", ".tsv", ".parquet", ".xlsx", ".xls",
  ".json", ".jsonl", ".txt", ".xml", ".yaml", ".yml",
  ".png", ".jpg", ".jpeg", ".webp", ".tif", ".tiff",
  ".wav", ".flac", ".mp3", ".ogg",
  ".mp4", ".avi", ".mov", ".mkv", ".webm",
  ".npy", ".npz",
].join(",")

/** Registration exposes only two visibility levels. */
const visibilityOptions = ["공개", "비공개"] as const
// 적용 과제 고르기 목록: 저장 · 전송 값은 영어 코드 그대로, 화면에는 한국어 낱말
const taskItems = taskTypes.map((t) => ({ value: t as string, label: taskWord(t) }))

const defaultKeywordSuggestions = ["제조", "불량", "예측", "센서", "검사", "공정"]

const detailTypesByCategory: Record<string, string[]> = {
  "이미지 데이터": ["검사 이미지", "제품 이미지", "결함 이미지", "열화상 이미지"],
  "표형 데이터": ["공정 데이터", "센서 데이터", "진동 데이터", "시계열 데이터", "품질 데이터"],
  "오디오 데이터": ["음성 데이터", "설비 소음 데이터", "환경음 데이터"],
  "영상 데이터": ["검사 영상", "공정 영상", "CCTV 영상"],
  "텍스트 데이터": ["문서 데이터", "로그 데이터", "자연어 데이터"],
  "구조화 데이터": ["메타데이터", "이벤트 데이터", "트랜잭션 데이터"],
  "기타 데이터": ["센서 데이터", "공정 데이터", "복합 데이터"],
}

async function inspectPyTorchStructure(file: File) {
  if (file.size < 4) return { valid: false, message: "파일이 비어 있거나 손상되었습니다." }

  const prefix = new Uint8Array(await file.slice(0, Math.min(file.size, 2 * 1024 * 1024)).arrayBuffer())
  const header = prefix.subarray(0, 4)
  const isZip = header[0] === 0x50 && header[1] === 0x4b && header[2] === 0x03 && header[3] === 0x04
  const isPickle = header[0] === 0x80 && header[1] >= 0x02 && header[1] <= 0x05
  const zipManifest = isZip ? new TextDecoder("latin1").decode(prefix) : ""
  const hasPyTorchEntry = /data\.pkl|constants\.pkl|archive\/version/.test(zipManifest)
  return (isZip && hasPyTorchEntry) || isPickle
    ? { valid: true, message: "PyTorch 모델 파일의 기본 구조가 확인되었습니다." }
    : { valid: false, message: "PyTorch 모델 헤더를 확인할 수 없습니다." }
}

function fileExtension(fileName: string) {
  const dot = fileName.lastIndexOf(".")
  return dot >= 0 ? fileName.slice(dot).toLowerCase() : ""
}

async function inspectModelArtifact(
  option: ModelAssetOption,
  file: File | null,
  artifactReference: string,
  dependencyReference: string,
) {
  if (option.source === "reference") {
    const reference = artifactReference.trim()
    const isExternal = option.value === "external"
      ? /^(https?:\/\/|registry:\/\/|hf:\/\/|s3:\/\/)/i.test(reference)
      : /^(?:[a-z0-9.-]+(?::[0-9]+)?\/)?[a-z0-9._/-]+(?::[a-z0-9._-]+|@sha256:[a-f0-9]+)$/i.test(reference)
    return isExternal
      ? { valid: true, message: `${option.label} 참조 형식이 확인되었습니다.` }
      : { valid: false, message: `${option.referenceLabel} 형식을 확인해 주세요.` }
  }

  if (!file) return { valid: false, message: "모델 자산 파일이 없습니다." }
  if (file.size < 4) return { valid: false, message: "파일이 비어 있거나 손상되었습니다." }

  const extension = fileExtension(file.name)
  const allowed = option.accept?.split(",").map((item) => item.trim().toLowerCase()) ?? []
  if (!allowed.includes(extension)) {
    return { valid: false, message: `${option.label}에서 지원하지 않는 파일 형식입니다.` }
  }

  if ([".pt", ".pth", ".ckpt"].includes(extension)) {
    const pytorch = await inspectPyTorchStructure(file)
    if (!pytorch.valid) return pytorch
  }

  if (option.dependencyLabel && !dependencyReference.trim()) {
    return { valid: false, message: `${option.dependencyLabel}가 필요합니다.` }
  }

  return { valid: true, message: `${option.label} 파일과 필수 실행 정보가 확인되었습니다.` }
}

/* ------------------------------------------------------------------ */
/* Small building blocks                                               */
/* ------------------------------------------------------------------ */

/** 칸 곁 한 줄: 저장 상한. 넘으면 지금 값이 왜 안 되는지(이때 다음 단계 단추가 막힌다). */
function FieldRule({ gap, rule }: { gap: string | null; rule: string }) {
  return <p className={cn("text-xs", gap ? "text-destructive" : "text-muted-foreground")} role={gap ? "alert" : undefined}>{gap ?? rule}</p>
}

function Field({
  label,
  children,
  className,
  auto,
  required,
}: {
  label: string
  children: React.ReactNode
  className?: string
  auto?: boolean
  required?: boolean
}) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <div className="flex items-center gap-2">
        <label className="text-sm font-semibold text-foreground">
          {label}
          {required && <span className="ml-1 text-destructive" aria-hidden="true">*</span>}
        </label>
        {auto && (
          <Badge
            variant="secondary"
            className="h-5 gap-1 px-1.5 text-[10px] font-normal text-chart-2"
          >
            <Sparkles className="size-3" />
            자동으로 읽음
          </Badge>
        )}
      </div>
      {children}
    </div>
  )
}

function KeywordField({
  fieldId,
  value,
  suggestions,
  onChange,
  onRegister,
}: {
  fieldId?: string // 패널에서 칸을 눌렀을 때 찾아가는 표시
  value: string
  suggestions: string[]
  onChange: (value: string) => void
  onRegister: (keyword: string) => void
}) {
  const [draft, setDraft] = useState("")
  const [open, setOpen] = useState(false)
  const keywords = value.split(",").map((keyword) => keyword.trim()).filter(Boolean)
  const available = suggestions.filter((keyword) => !keywords.includes(keyword))

  function addKeyword(rawKeyword: string) {
    const keyword = rawKeyword.trim().replace(/^#/, "")
    if (!keyword) return
    if (!keywords.includes(keyword)) onChange([...keywords, keyword].join(", "))
    onRegister(keyword)
    setDraft("")
  }

  function removeKeyword(keyword: string) {
    onChange(keywords.filter((item) => item !== keyword).join(", "))
  }

  return (
    <div className="relative">
      <div className="flex min-h-11 flex-wrap items-center gap-2 rounded-lg border border-input bg-background px-3 py-2 focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50">
        {keywords.map((keyword) => (
          <Badge key={keyword} variant="secondary" className="gap-1.5 rounded-full px-2.5 py-1 text-sm font-medium">
            <Tag className="size-3.5" />
            {keyword}
            <button type="button" aria-label={`${keyword} 키워드 삭제`} onClick={() => removeKeyword(keyword)}>
              <X className="size-3.5 text-muted-foreground" />
            </button>
          </Badge>
        ))}
        <input
          data-reg-field={fieldId}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onFocus={() => setOpen(true)}
          onBlur={() => window.setTimeout(() => setOpen(false), 120)}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return
            if (["Enter", ",", " "].includes(event.key)) {
              event.preventDefault()
              addKeyword(draft)
            } else if (event.key === "Backspace" && !draft && keywords.length > 0) {
              removeKeyword(keywords[keywords.length - 1])
            }
          }}
          placeholder={keywords.length > 0 ? "키워드 추가" : "단어를 입력하거나 기존 키워드를 선택해 주세요"}
          className="h-7 min-w-48 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          aria-label="키워드 추가"
        />
      </div>
      {open && available.length > 0 && (
        <div className="absolute left-0 top-[calc(100%+0.375rem)] z-20 flex w-full flex-wrap gap-2 rounded-lg border border-border bg-popover p-3 text-popover-foreground shadow-md">
          <p className="w-full text-xs font-medium text-muted-foreground">기존에 등록된 키워드</p>
          {available.map((keyword) => (
            <button
              key={keyword}
              type="button"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => addKeyword(keyword)}
              className="rounded-full bg-muted px-2.5 py-1 text-xs transition-colors hover:bg-primary/10 hover:text-primary"
            >
              #{keyword}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

// 9월 판 부품(파일 고르기 칸) — 0146 부터 화면은 UploadCard 로 그리지만, 9월 판 부품은 사람 줄 없이 지우지 않는다(사람 11-23 규칙).
// 내보내 두어 쓰지 않아도 형 검사가 막지 않는다.
export function AssetFileField({
  accept,
  file,
  onChange,
}: {
  accept: string
  file: File | null
  onChange: (file: File | null) => void
}) {
  const inputRef = useRef<HTMLInputElement>(null)

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        className="sr-only"
        onChange={(event) => onChange(event.target.files?.[0] ?? null)}
      />
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        className="flex min-h-12 w-full items-center gap-3 rounded-xl border-2 border-dashed border-border px-4 text-left transition-colors hover:border-primary/50 hover:bg-primary/5"
      >
        <UploadCloud className="size-5 shrink-0 text-primary" />
        <span className="min-w-0 flex-1 truncate text-sm font-medium">{file?.name || "파일을 골라 주세요"}</span>
        <span className="shrink-0 text-sm text-muted-foreground">찾아보기</span>
      </button>
    </>
  )
}

/** Read-only display for values extracted from the AAS template. */
function LockedBox({ value }: { value: string }) {
  return (
    <div
      className="flex min-h-10 min-w-0 items-center gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm text-foreground"
      title={value || undefined}
    >
      <Lock className="size-3.5 shrink-0 text-muted-foreground" />
      <span className="min-w-0 [overflow-wrap:anywhere]">{value || "—"}</span>
    </div>
  )
}

function GroupTitle({
  step,
  title,
  description,
}: {
  step?: string
  title: string
  description?: string
}) {
  return (
    <div className="flex flex-col gap-1">
      {step && (
        <span className="text-xs font-medium uppercase tracking-wide text-primary">{step}</span>
      )}
      <h3 className="text-base font-semibold">{title}</h3>
      {description && <p className="text-sm text-muted-foreground text-pretty">{description}</p>}
    </div>
  )
}

/** 허브 목록에서 고른 AAS 한 줄. X 로 지우면 다시 목록을 보인다. */
function PickedAas({
  upload,
  onClear,
}: {
  upload: Extract<AasUpload, { status: "parsed" }>
  onClear: () => void
}) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-chart-2/40 bg-chart-2/5 p-4">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-chart-2/15 text-chart-2">
        <FileJson className="size-5" />
      </span>
      <div className="flex flex-1 flex-col">
        <span className="text-sm font-medium">{upload.fileName}</span>
        <span className="flex items-center gap-1 text-xs text-chart-2">
          <CheckCircle2 className="size-3.5" />
          AAS 허브에서 가져왔습니다
        </span>
      </div>
      <Button variant="ghost" size="icon" aria-label="고른 AAS 지우기" onClick={onClear}>
        <X data-icon="inline-start" />
      </Button>
    </div>
  )
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-w-0 items-start justify-between gap-4 py-2 text-sm">
      <span className="shrink-0 whitespace-nowrap text-muted-foreground">{label}</span>
      <span
        className="min-w-0 truncate whitespace-nowrap text-right font-medium"
        title={value || undefined}
      >
        {value || "—"}
      </span>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Main workflow                                                       */
/* ------------------------------------------------------------------ */

export function RegisterWorkflow() {
  const router = useRouter()
  const { trackRequest } = useBackgroundJobs()
  // 등록 요청은 공급자가 쥔다 — 화면을 떠나도 이어진다. 이 화면이 아직 있을 때만 결과를 받아 보인다.
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  const [activeStep, setActiveStep] = useState(1)
  const stepStrip = useRef<HTMLDivElement>(null)
  const [step2Asset, setStep2Asset] = useState<"dataset" | "model">("dataset")
  const [registrationComplete, setRegistrationComplete] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [redirectCountdown, setRedirectCountdown] = useState(5)
  const [upload, setUpload] = useState<AasUpload>({ status: "empty" })
  const [analysis, setAnalysis] = useState<AasAnalysis | null>(null)
  const [assignments, setAssignments] = useState<Record<string, AssetKind>>({})
  const [datasetFile, setDatasetFile] = useState<File | null>(null)
  const [modelFile, setModelFile] = useState<File | null>(null)
  const [knownKeywords, setKnownKeywords] = useState(defaultKeywordSuggestions)
  // 진짜 등록 길: 허브 인스턴스 키 · 파이썬 판 · 등록 결과
  const [hubUploader, setHubUploader] = useState<string | null>(null) // 고른 인스턴스를 Hub 에 올린 사람의 로그인
  const [hubKey, setHubKey] = useState<string | null>(null) // 허브 목록에서 고른 인스턴스 키 — 등록하면 서비스가 서버2 에 동기화된 Hub 자료로 AASX 를 만들어 등록한다
  const [pyVer, setPyVer] = useState("")
  // 세부 설정(파이썬 버전) 접기: 처음엔 닫힘. 단계를 오가도(칸이 다시 그려져도) 사람이 연 채 · 닫은 채가 남게 여기 둔다
  const [advancedOpen, setAdvancedOpen] = useState(false)
  const [inferForm, setInferForm] = useState<InferenceForm>(EMPTY_INFERENCE_FORM) // 추론 세 칸: AAS 에서 미리 채운 값에서 시작해 사용자가 바꾼다
  const [regResult, setRegResult] = useState<Registered | null>(null)
  const [cardOutcome, setCardOutcome] = useState<DatasetCardOutcome | null>(null) // 등록 뒤 데이터셋 글 저장의 결과(못 남겼으면 결과 화면이 다시 저장하게 몸통을 쥔다)
  const [regError, setRegError] = useState<RegError | null>(null)
  // 오른쪽 패널에서 칸을 눌렀을 때: 어느 칸으로 갈지(n 이 바뀔 때마다 한 번 간다)
  const [jump, setJump] = useState<{ key: CheckKey; n: number } | null>(null)

  const [datasetInput, setDatasetInput] = useState<DatasetForm>({
    title: "",
    author: "",
    version: "v1.0",
    summary: "",
    detailType: "",
    task: "",
    visibility: "공개",
    keywords: "",
  })
  const [modelInput, setModelInput] = useState<ModelForm>({
    title: "",
    author: "",
    version: "v1.0",
    summary: "",
    framework: "",
    task: "",
    license: "공개",
    keywords: "",
    assetType: INITIAL_MODEL_ASSET_TYPE,
    artifactReference: "",
    dependencyReference: "",
  })

  useEffect(() => {
    if (!registrationComplete) return

    const countdownTimer = window.setInterval(() => {
      setRedirectCountdown((current) => Math.max(0, current - 1))
    }, 1000)
    const redirectTimer = window.setTimeout(() => {
      router.replace("/")
    }, 5000)

    return () => {
      window.clearInterval(countdownTimer)
      window.clearTimeout(redirectTimer)
    }
  }, [registrationComplete, router])

  useEffect(() => {
    try {
      const storedKeywords = JSON.parse(localStorage.getItem("ai-asset-keywords") || "[]") as unknown
      if (Array.isArray(storedKeywords)) {
        setKnownKeywords((current) => Array.from(new Set([...current, ...storedKeywords.filter((item): item is string => typeof item === "string")])))
      }
    } catch {
      localStorage.removeItem("ai-asset-keywords")
    }
  }, [])

  function registerKeyword(keyword: string) {
    setKnownKeywords((current) => {
      const next = Array.from(new Set([...current, keyword]))
      localStorage.setItem("ai-asset-keywords", JSON.stringify(next))
      return next
    })
  }

  function goTo(step: number) {
    if (regResult) return
    if (step === 2 && !isParsed) return
    if (step === 3 && (!datasetFormComplete || !modelFormComplete)) return
    setActiveStep(step)
    if (step === 2) setStep2Asset("dataset")
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" })
    }
  }

  /** 「등록」: 옛 칸의 값을 진짜 요청 몸통으로 보낸다. 판정 · 올리기 잡은 RegistrationResult 가 보인다. */
  async function register() {
    if (!gate.ok || !modelFile || submitting) return
    // 등록은 허브 목록에서 고른 인스턴스 키로만 한다(서비스가 서버2 에 동기화된 Hub 자료로 AASX 를 만든다)
    if (!hubKey) return
    setSubmitting(true)
    setRegError(null)
    const input = toRegisterInput({
      hubInstanceKey: hubKey, title: modelInput.title, task: modelInput.task, pythonVersion: pyVer, bundle: modelFile,
      inferenceFields: toInferenceBody(inferForm, inferPrefill), datasetTitle: datasetInput.title,
      // 이 칸의 이름은 license 지만 화면에서는 「공개 범위」 고르기다
      modelCard: { summary: modelInput.summary, keywords: modelInput.keywords, visibility: modelInput.license },
    })
    const name = modelInput.title.trim() || "모델"
    // 데이터셋 개요 · 키워드 · 공개 범위는 등록 요청에 싣지 않는다 — 등록이 성공한 뒤 같은 요청 활동 안에서 따로 남긴다(실패해도 등록은 성공)
    const cardBody = datasetCardBody({ summary: datasetInput.summary, keywords: datasetInput.keywords, visibility: datasetInput.visibility })
    // 새로고침 · 탭 닫기는 요청을 끊는다(breaksOnLeave). 앱 안 이동은 요청을 끊지 않는다(stopsOnNavigate 없음 — 확인 대화는 보통 글).
    const r = await trackRequest({
      id: requestActivityId("register", Date.now(), Math.random().toString(36).slice(2, 6)), // 동시에 둘이어도 활동 줄이 겹치지 않게
      type: "register",
      title: name,
      breaksOnLeave: true,
      run: () => registerThenSaveCard(() => registerModel(input), cardBody),
      settle: (res) => {
        const s = settleRegister(name, res.reg)
        // 화면을 떠나 있어도 데이터셋 글을 못 남긴 것은 끝 알림이 알린다(등록은 성공 그대로)
        return res.card?.error ? { ...s, title: `${s.title} · 데이터셋 개요 · 키워드는 남기지 못했습니다` } : s
      },
    })
    if (!mounted.current) return // 화면을 떠났다 — 결과는 칩 · 끝 알림이 맡는다
    setSubmitting(false)
    if (r.reg.ok) {
      setRegResult(r.reg.data)
      setCardOutcome(r.card)
      window.scrollTo({ top: 0, behavior: "smooth" })
      // 결과 화면에 주소를 붙인다: 새로고침해도 같은 결과가 다시 보인다(등록 흐름의 단계 · 칸은 그대로).
      try {
        window.history.replaceState(window.history.state, "", registrationResultHref(r.reg.data.ai_model_version_id))
      } catch {
        // 주소를 못 바꿔도 결과는 보인다.
      }
    } else {
      // 서비스가 Hub 에서 AASX 를 받는 설정(hub)인데 접속 정보가 없으면(503 hub_not_configured) 그 까닭을 말 그대로 보인다
      setRegError(r.reg.error.code === "registration.hub_not_configured" ? { ...r.reg.error, message: HUB_REGISTER_REASON } : r.reg.error)
    }
  }

  /** Parse + analyze an AAS environment and seed the auto-classification. */
  function loadEnv(
    fileName: string,
    fileSize: number,
    env: AasEnvironment,
    source: "hub",
  ) {
    const tree = parseAasTree(env)
    const result = analyzeAas(env)
    setHubKey(null)
    setHubUploader(null)
    setUpload({ status: "parsed", fileName, fileSize, tree, env, source })
    setAnalysis(result)
    setDatasetFile(null)
    setModelFile(null)
    setModelInput((current) => ({
      ...current,
      assetType: INITIAL_MODEL_ASSET_TYPE,
      artifactReference: "",
      dependencyReference: "",
    }))
    setStep2Asset("dataset")
    const init: Record<string, AssetKind> = {}
    for (const s of result.submodels) init[s.key] = s.autoKind
    setAssignments(init)
  }

  /** 진짜 허브 인스턴스: 등록 서비스가 서버2 에 동기화된 Hub 자료에서 묶어 준 구조를 옛 트리 · 옛 추출로 그대로 넘긴다. */
  function handleHubImport(item: HubItem, env: AasEnvironment) {
    const size = new Blob([JSON.stringify(env)]).size
    loadEnv(`${item.name} (AAS 허브 ${item.instance_key})`, size, env, "hub")
    setHubKey(String(item.instance_key))
    setHubUploader(item.uploader_login ?? null)
  }

  function clearUpload() {
    setHubKey(null)
    setHubUploader(null)
    setUpload({ status: "empty" })
    setAnalysis(null)
    setAssignments({})
  }

  /* Resolve the submodels currently assigned to each asset kind. */
  const datasetSm = useMemo(() => {
    if (!analysis) return undefined
    const hit = analysis.submodels.find((s) => assignments[s.key] === "dataset")
    return hit?.submodel
  }, [analysis, assignments])

  const modelSm = useMemo(() => {
    if (!analysis) return undefined
    const hit = analysis.submodels.find((s) => assignments[s.key] === "model")
    return hit?.submodel
  }, [analysis, assignments])

  const datasetMeta = useMemo(
    () => (datasetSm ? extractDatasetMeta(datasetSm) : {}),
    [datasetSm],
  )
  const modelMeta = useMemo(
    () => (modelSm ? extractModelMeta(modelSm) : {}),
    [modelSm],
  )

  const datasetSections = useMemo(() => submodelSections(datasetSm), [datasetSm])
  const modelSections = useMemo(() => submodelSections(modelSm), [modelSm])
  const datasetClassNames = useMemo(() => classNames(datasetSm), [datasetSm])
  // 고른 AAS · 서브모델이 바뀌면 추론 세 칸을 그 AAS 에서 다시 미리 채운다
  const inferPrefill = useMemo(() => inferencePrefill(modelSm, datasetSm), [modelSm, datasetSm])
  const classPrefill = useMemo(() => classValuesPrefill(datasetSm).join(";"), [datasetSm])
  const [inferTouched, setInferTouched] = useState<ReadonlySet<InferenceGapField>>(new Set())
  useEffect(() => {
    setInferForm({ ...formFromPrefill(inferPrefill), classValues: classPrefill })
    setInferTouched(new Set())
  }, [inferPrefill, classPrefill])
  const touchInferField = (field: InferenceGapField) => setInferTouched((t) => (t.has(field) ? t : new Set(t).add(field)))
  const inference = {
    modality: inferForm.modality,
    outputTarget: inferForm.outputTarget,
    outputNames: parseOutputNames(inferForm.outputNames),
    problem: inferForm.problem,
    classValues: parseOutputNames(inferForm.classValues),
  }
  const inferenceGapDetail = inferenceFieldsGapDetail(inference)
  const inferenceGap = inferenceGapDetail?.reason ?? null
  const taskMismatch = taskMismatchLine(modelInput.task, inferForm.problem) // 알리기만 한다(등록은 막지 않는다)

  const hasDataset = !!datasetSm
  const hasModel = !!modelSm

  /* AAS metadata is read-only. 작성자 = Hub 에 올린 사람의 로그인(목록 응답) — 없으면 지어내지 않고 「—」. */
  const authorText = hubUploader?.trim() || "—"
  const dsVal = (f: keyof DatasetForm) => {
    if (f === "author") return authorText
    if (f === "version") return dsVersion
    return datasetInput[f]
  }
  const mdVal = (f: keyof ModelForm) => {
    if (f === "author") return authorText
    if (f === "version") return mdVersion
    if (f === "framework") return modelMeta.framework || "—"
    return modelInput[f]
  }
  // AAS 서브모델이 적은 버전. 없으면 지어내지 않는다(AAS 관리 버전이 아니라 데이터셋 · 모델의 버전)
  const dsVersion = datasetMeta.version || "Hub 자료에 없음"
  const mdVersion = modelMeta.version || "Hub 자료에 없음"
  const datasetFileType = datasetMeta.fileType || ""
  const dataCategory = dataCategoryFromFileType(datasetFileType)
  const detailTypeOptions = Array.from(new Set([...(detailTypesByCategory[dataCategory] || detailTypesByCategory["기타 데이터"]), "기타"]))
  const selectedModelAsset =
    modelAssetOptions.find((option) => option.value === modelInput.assetType) ?? modelAssetOptions[0]
  const modelArtifactReady = selectedModelAsset.source === "file"
    ? Boolean(modelFile && (!selectedModelAsset.dependencyLabel || modelInput.dependencyReference.trim()))
    : Boolean(modelInput.artifactReference.trim())

  // 데이터셋 파일(datasetFile)은 선택(참고용)이라 완료 판단에 넣지 않는다.
  const datasetFormComplete = datasetStepComplete(datasetInput)
  const modelFormComplete = Boolean(
    modelInput.title.trim() &&
      modelInput.task &&
      modelInput.license &&
      modelInput.summary.trim() &&
      modelInput.keywords.trim() &&
      !summaryGap(modelInput.summary) &&
      !keywordsGap(modelInput.keywords) &&
      modelArtifactReady,
  )

  const isParsed = upload.status === "parsed"
  const gate = registerGate({
    source: isParsed && upload.source === "hub" ? "hub" : null,
    hubKey,
    assetType: modelInput.assetType,
    assetLabel: selectedModelAsset.label,
    fileName: modelFile?.name ?? null,
    title: modelInput.title,
    task: modelInput.task,
    inference,
    summary: modelInput.summary,
    keywords: modelInput.keywords,
  })

  // 「등록」 까닭 줄은 앞선 막힘 하나만 말한다(파일 · 제목이 앞). 추론 칸 막힘이 따로 있으면 그 까닭을 줄 아래에 보탠다.
  const extraInferenceGap = extraInferenceReason(gate, inferenceGap)

  // 오른쪽 패널 · 위 띠의 「필수 n/m」: 「등록」 단추를 막는 같은 판정(gate)을 칸 하나씩 푼 것. 새 규칙 없음.
  const checklist = registerChecklist({
    source: isParsed && upload.source === "hub" ? "hub" : null,
    hubKey,
    assetType: modelInput.assetType,
    assetLabel: selectedModelAsset.label,
    fileName: modelFile?.name ?? null,
    title: modelInput.title,
    task: modelInput.task,
    inference,
    summary: modelInput.summary,
    keywords: modelInput.keywords,
  }, datasetInput)
  const inModelView = activeStep === 2 && step2Asset === "model"
  const canJumpModel = inModelView || datasetFormComplete
  const showPanel = !regResult && (activeStep === 2 || activeStep === 3)

  // 올리기 카드 상태(빈 칸 · 고름 · 보내는 중 · 오류). 데이터셋 파일은 등록 요청에 실리지 않으므로 「보내는 중」 이 없다.
  const datasetCard = uploadView({
    file: datasetFile,
    problem: datasetFile ? fileProblem(datasetFile, { accept: datasetAssetAccept }) : null,
    sending: false,
    serviceError: null,
  })
  const modelRule = {
    accept: selectedModelAsset.accept,
    onlyExt: (ZIP_ASSET_TYPES as readonly string[]).includes(modelInput.assetType) ? ".zip" : undefined,
  }
  const modelProblem = modelFile ? fileProblem(modelFile, modelRule) : null
  const modelCard = uploadView({ file: modelFile, problem: modelProblem, sending: submitting, serviceError: null })
  const modelSendCard = uploadView({ file: modelFile, problem: modelProblem, sending: submitting, serviceError: regError?.message ?? null })

  // 패널의 칸을 누르면 그 칸으로 간다(필요하면 단계 · 데이터셋/모델 보기를 먼저 바꾼다). 바뀐 화면이 그려진 뒤 스크롤 · 포커스.
  function jumpTo(key: CheckKey) {
    if (key === "aas") {
      goTo(1)
      return
    }
    if (key.startsWith("ds")) {
      setActiveStep(2)
      setStep2Asset("dataset")
      setJump((current) => ({ key, n: (current?.n ?? 0) + 1 }))
      return
    }
    if (!canJumpModel) return
    setActiveStep(2)
    setStep2Asset("model")
    setJump((current) => ({ key, n: (current?.n ?? 0) + 1 }))
  }

  useEffect(() => {
    if (!jump || jump.key === "aas") return
    const selector = {
      dsTitle: '[data-reg-field="dsTitle"]',
      dsDetailType: '[data-reg-field="dsDetailType"]',
      dsTask: '[data-reg-field="dsTask"]',
      dsLicense: '[data-reg-field="dsLicense"]',
      dsSummary: '[data-reg-field="dsSummary"]',
      dsKeywords: '[data-reg-field="dsKeywords"]',
      dsSummaryLen: '[data-reg-field="dsSummary"]',
      dsKeywordsLen: '[data-reg-field="dsKeywords"]',
      assetType: '[data-reg-field="assetType"]',
      file: '[data-reg-field="file"]',
      title: '[data-reg-field="title"]',
      task: '[data-reg-field="task"]',
      summary: '[data-reg-field="summary"]',
      keywords: '[data-reg-field="keywords"]',
      modality: '[data-testid="inference-modality"]',
      target: '[data-testid="inference-target"]',
      names: '[data-testid="inference-names"]',
      problem: '[data-testid="inference-problem"]',
      classValues: '[data-testid="inference-class-values"]',
    }[jump.key]
    const el = document.querySelector<HTMLElement>(selector)
    if (!el) return
    el.scrollIntoView({ behavior: "smooth", block: "center" })
    el.focus({ preventScroll: true })
  }, [jump])

  // 걸음 띠가 넘칠 때 지금 걸음이 보이게 띠만 옆으로 민다(화면 세로 자리는 그대로).
  useEffect(() => {
    const strip = stepStrip.current
    const current = strip?.querySelector<HTMLElement>(`[data-step="${activeStep}"]`)
    if (!strip || !current) return
    const box = strip.getBoundingClientRect()
    const at = current.getBoundingClientRect()
    strip.scrollLeft += at.left + at.width / 2 - (box.left + box.width / 2)
  }, [activeStep])

  if (registrationComplete) {
    return (
      <Card
        className="flex min-h-96 flex-col items-center justify-center gap-6 p-8 text-center"
        role="status"
        aria-live="polite"
      >
        <span className="flex size-16 items-center justify-center rounded-full bg-primary/10 text-primary">
          <LoaderCircle className="size-9 animate-spin" />
        </span>
        <div className="flex flex-col gap-2">
          <h2 className="text-xl font-semibold">등록 완료 · 추론 가능 여부 확인 중</h2>
          <p className="text-sm text-muted-foreground">등록한 {selectedModelAsset.label}의 구조와 정상적인 추론 가능 여부를 검증하고 있습니다.</p>
          <p className="text-sm text-muted-foreground">
            {redirectCountdown}초 후 홈으로 이동합니다.
          </p>
        </div>
        <Button onClick={() => router.replace("/")}>
          지금 홈으로 이동
          <ArrowRight data-icon="inline-end" />
        </Button>
      </Card>
    )
  }

  return (
    <div className={cn("flex flex-col gap-10", showPanel && "xl:grid xl:grid-cols-[minmax(0,1fr)_17rem] xl:gap-x-6")}>
      {/* Step indicator — 좁으면 글을 접지 않고 한 줄로 두고 띠를 가로로 끈다 */}
      <div ref={stepStrip} data-testid="register-steps" className={cn("sticky top-16 z-10 -mx-4 overflow-x-auto border-b border-border bg-background/80 px-4 py-4 backdrop-blur-md md:-mx-8 md:px-8", showPanel && "xl:col-span-2")}>
        <div className="mx-auto flex min-w-fit max-w-4xl items-center justify-between gap-2">
          {steps.map((s, i) => {
            const active = activeStep === s.id
            const done = activeStep > s.id
            const locked = (s.id === 2 && !isParsed) || (s.id === 3 && (!datasetFormComplete || !modelFormComplete))
            const Icon = s.icon
            return (
              <div key={s.id} className="flex min-w-max flex-1 items-center gap-2">
                <button
                  type="button"
                  data-step={s.id}
                  onClick={() => goTo(s.id)}
                  disabled={locked}
                  className="flex items-center gap-2.5 whitespace-nowrap text-left disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <span
                    className={cn(
                      "flex size-9 shrink-0 items-center justify-center rounded-full border text-sm font-semibold transition-colors",
                      active && "border-primary bg-primary text-primary-foreground",
                      done && "border-chart-2 bg-chart-2 text-primary-foreground",
                      !active && !done && "border-border bg-card text-muted-foreground",
                    )}
                  >
                    {done ? <Check className="size-4" /> : <Icon className="size-4" />}
                  </span>
                  <span className="flex flex-col leading-tight">
                    <span className="text-[11px] text-muted-foreground">
                      {s.id}단계
                    </span>
                    <span
                      data-testid="register-step-label"
                      className={cn(
                        "text-sm font-medium",
                        active ? "text-foreground" : "text-muted-foreground",
                      )}
                    >
                      {s.label}
                    </span>
                  </span>
                </button>
                {i < steps.length - 1 && (
                  <span className="mx-1 hidden h-px flex-1 bg-border sm:block" />
                )}
              </div>
            )
          })}
        </div>
      </div>

      {/* 좁은 화면: 위 띠 한 줄(넓은 화면에서는 오른쪽 패널이 대신한다) */}
      {showPanel && <CompletionStrip list={checklist} className="-mt-4" />}

      {/* Step 1 – 허브 목록에서 AAS 고르기 */}
      {activeStep === 1 && (
        <Card className="p-6 md:p-8">
          <div className="flex flex-col gap-8">
            <div className="flex items-center gap-3">
              <span className="flex size-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Boxes className="size-5" />
              </span>
              <div className="flex min-w-0 flex-col">
                <h2 className="text-lg font-semibold">AAS 허브에서 모델 가져오기</h2>
                <p className="text-sm text-muted-foreground xl:whitespace-nowrap">
                  고른 AAS 에서 데이터셋과 모델 정보를 나누어 자동으로 읽습니다.
                </p>
              </div>
            </div>

            {isParsed ? <PickedAas upload={upload} onClear={clearUpload} /> : <HubImportPanel onImport={handleHubImport} />}

            {isParsed && upload.source === "hub" && (
              <Alert data-testid="hub-notice">
                <AlertCircle />
                <AlertTitle>AAS 허브에서 고른 AAS 로 등록합니다</AlertTitle>
                <AlertDescription>
                  AAS 허브의 최신 사본으로 등록용 파일을 만듭니다. 파일을 올릴 필요는 없고, AAS 에 딸린 첨부 파일 내용은 가져오지 않습니다.
                </AlertDescription>
              </Alert>
            )}

            {isParsed && analysis && (
              <>
                {/* Auto-detection summary */}
                <div className="grid gap-3 sm:grid-cols-2">
                  <div
                    className={cn(
                      "flex items-center gap-3 rounded-xl border p-4",
                      hasDataset
                        ? "border-chart-3/40 bg-chart-3/5"
                        : "border-border bg-muted/30",
                    )}
                  >
                    <span
                      className={cn(
                        "flex size-9 items-center justify-center rounded-lg",
                        hasDataset
                          ? "bg-chart-3/15 text-chart-3"
                          : "bg-muted text-muted-foreground",
                      )}
                    >
                      <Database className="size-4" />
                    </span>
                    <div className="flex flex-col">
                      <span className="text-sm font-medium">데이터셋 정보</span>
                      <span className="text-xs text-muted-foreground">
                        {hasDataset ? "자동으로 찾음" : "찾지 못함"}
                      </span>
                    </div>
                  </div>
                  <div
                    className={cn(
                      "flex items-center gap-3 rounded-xl border p-4",
                      hasModel ? "border-primary/40 bg-primary/5" : "border-border bg-muted/30",
                    )}
                  >
                    <span
                      className={cn(
                        "flex size-9 items-center justify-center rounded-lg",
                        hasModel ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground",
                      )}
                    >
                      <Cpu className="size-4" />
                    </span>
                    <div className="flex flex-col">
                      <span className="text-sm font-medium">모델 정보</span>
                      <span className="text-xs text-muted-foreground">
                        {hasModel ? "자동으로 찾음" : "찾지 못함"}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-col gap-6 border-t border-border pt-6">
                  {upload.tree && (
                    <AasViewer
                      fileName={upload.fileName}
                      fileSize={upload.fileSize}
                      tree={upload.tree}
                    />
                  )}
                </div>
              </>
            )}

            <div className="flex items-center justify-end gap-2">
              <Button onClick={() => goTo(2)} disabled={!isParsed}>
                다음
                <ArrowRight data-icon="inline-end" />
              </Button>
            </div>
          </div>
        </Card>
      )}

      {/* Step 2 – Extraction review & input */}
      {activeStep === 2 && (
        <Card className="p-6 md:p-8">
          <div className="flex flex-col gap-8">
            <div className="flex items-center gap-3">
              <span className="flex size-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Sparkles className="size-5" />
              </span>
              <div className="flex flex-col">
                <h2 className="text-lg font-semibold">메타데이터 확인 및 입력</h2>
                <p className="text-sm text-muted-foreground">
                  AAS에서 가져온 정보는 확인하고, 등록에 필요한 정보는 직접 입력해 주세요.
                </p>
              </div>
            </div>

            {!analysis ? (
              <Alert>
                <AlertCircle />
                <AlertTitle>고른 AAS 가 없습니다</AlertTitle>
                <AlertDescription>
                  이전 단계에서 AAS 허브의 모델을 가져와 주세요.
                </AlertDescription>
              </Alert>
            ) : (
              <>
                {!hasDataset && !hasModel && (
                  <Alert>
                    <AlertCircle />
                    <AlertTitle>데이터셋 또는 모델 정보를 찾지 못했습니다</AlertTitle>
                    <AlertDescription>
                      고른 AAS 에서 데이터셋 또는 모델 정보를 찾지 못했습니다.
                    </AlertDescription>
                  </Alert>
                )}

                {hasDataset && hasModel && (
                  <div className="rounded-2xl border border-border bg-muted/20 p-3 md:p-4">
                    <div className="mb-3 flex items-center justify-between gap-3 px-1">
                      <div>
                        <p className="text-sm font-semibold">2단계 입력 순서</p>
                        <p className="text-xs text-muted-foreground">데이터셋 또는 모델 카드를 눌러 입력 화면을 바꿀 수 있습니다.</p>
                      </div>
                      <Badge variant="outline" className="shrink-0">데이터셋 → 모델</Badge>
                    </div>
                    <div className="grid items-center gap-3 md:grid-cols-[minmax(0,1fr)_140px_minmax(0,1fr)]">
                      <button
                        type="button"
                        onClick={() => setStep2Asset("dataset")}
                        aria-pressed={step2Asset === "dataset"}
                        className={cn(
                          "flex min-w-0 items-center gap-3 rounded-xl border px-4 py-3 text-left transition-all",
                          step2Asset === "dataset"
                            ? "border-chart-3/60 bg-chart-3/10 ring-2 ring-chart-3/15"
                            : "border-border bg-card hover:border-chart-3/40 hover:bg-chart-3/5",
                        )}
                      >
                        <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-chart-3/15 text-chart-3"><Database className="size-5" /></span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-semibold">데이터셋 정보</span>
                          <span className={cn("block text-xs", datasetFormComplete ? "text-chart-3" : "text-muted-foreground")}>{datasetFormComplete ? "필수 정보 입력 완료" : "먼저 입력해 주세요"}</span>
                        </span>
                        {datasetFormComplete && <CheckCircle2 className="size-4 shrink-0 text-chart-3" />}
                      </button>

                      <div className="flex items-center text-primary" aria-label="데이터셋이 모델 학습에 쓰였습니다">
                        <span className="h-px min-w-3 flex-1 bg-primary/30" />
                        <span className="mx-2 inline-flex shrink-0 items-center gap-1 rounded-full border border-primary/25 bg-primary/5 px-2.5 py-1 text-[11px] font-medium whitespace-nowrap">
                          <Link2 className="size-3.5" />
                          학습에 사용됨
                        </span>
                        <span className="relative h-px min-w-3 flex-1 bg-primary/30">
                          <span className="absolute -right-px -top-[3px] size-1.5 rotate-45 border-r border-t border-primary/50" />
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => setStep2Asset("model")}
                        disabled={!datasetFormComplete}
                        aria-pressed={step2Asset === "model"}
                        className={cn(
                          "flex min-w-0 items-center gap-3 rounded-xl border px-4 py-3 text-left transition-all disabled:cursor-not-allowed disabled:opacity-50",
                          step2Asset === "model"
                            ? "border-primary/60 bg-primary/10 ring-2 ring-primary/15"
                            : "border-border bg-card hover:border-primary/40 hover:bg-primary/5",
                        )}
                      >
                        <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary"><Cpu className="size-5" /></span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-semibold">모델 정보</span>
                          <span className={cn("block text-xs", modelFormComplete ? "text-primary" : "text-muted-foreground")}>{modelFormComplete ? "필수 정보 입력 완료" : datasetFormComplete ? "입력할 수 있어요" : "데이터셋 완료 후 입력"}</span>
                        </span>
                        {modelFormComplete && <CheckCircle2 className="size-4 shrink-0 text-primary" />}
                      </button>
                    </div>
                  </div>
                )}

                {step2Asset === "dataset" && hasDataset && (
                  <div className="flex flex-col gap-8">
                    <section className="flex flex-col gap-4">
                      <GroupTitle title="AAS 에서 가져온 정보" />
                      <div className="grid gap-4 rounded-2xl bg-muted/30 p-4 md:grid-cols-2">
                        <Field label="작성자"><LockedBox value={authorText} /></Field>
                        <Field label="데이터셋 버전"><LockedBox value={dsVersion} /></Field>
                      </div>
                      {(datasetSections.length > 0 || datasetClassNames.length > 0) && (
                        <details className="rounded-xl border border-border bg-muted/40 px-4 py-3" data-testid="aas-more-dataset">
                          <summary className="flex cursor-pointer flex-wrap items-baseline gap-x-2 gap-y-0.5 text-sm font-medium">
                            <span className="whitespace-nowrap">AAS 자세한 정보</span> <span className="text-xs font-normal text-muted-foreground">Hub 자료의 서브모델 내용입니다 — 읽기만 합니다.</span>
                          </summary>
                          <div className="mt-3 flex flex-col gap-3">
                            <AasInfoSections sections={datasetSections} classNameList={datasetClassNames} testId="aas-info-dataset" />
                          </div>
                        </details>
                      )}
                    </section>

                    <section className="flex flex-col gap-6 rounded-2xl border border-primary/25 bg-card p-5 shadow-sm ring-1 ring-primary/5 md:p-6">
                      <GroupTitle title="직접 입력하는 정보" />
                      <div className="flex items-start gap-2 rounded-xl bg-primary/5 px-3 py-2.5 text-sm text-primary">
                        <Sparkles className="mt-0.5 size-4 shrink-0" />
                        <p><span className="font-semibold">아래는 직접 입력하는 항목입니다.</span> 빨간 별표가 있는 칸을 모두 입력해야 모델 정보로 넘어갈 수 있습니다.</p>
                      </div>
                      <Field label="제목" required>
                        <Input
                          data-reg-field="dsTitle"
                          value={datasetInput.title}
                          onChange={(event) => setDatasetInput({ ...datasetInput, title: event.target.value })}
                          placeholder="데이터셋 제목을 입력해 주세요"
                          className="h-11 px-4"
                        />
                        <p className="text-xs text-muted-foreground">AAS 에 데이터셋 이름이 없을 때만 이 제목이 새 데이터셋의 이름이 됩니다.</p>
                      </Field>
                      <div className="grid gap-5 md:grid-cols-2">
                        <Field label="데이터 카테고리" auto>
                          <LockedBox value={dataCategory} />
                          <p className="text-xs text-muted-foreground">AAS 파일 형식 칸(<span className="font-mono">Metadata.Filetype</span>): {datasetFileType || "—"}</p>
                        </Field>
                        <Field label="세부 유형" required>
                          <Select value={datasetInput.detailType} onValueChange={(value) => setDatasetInput({ ...datasetInput, detailType: value as string })}>
                            <SelectTrigger data-reg-field="dsDetailType" className="h-10 w-full rounded-lg"><SelectValue placeholder="세부 유형 선택" /></SelectTrigger>
                            <SelectContent>{detailTypeOptions.map((type) => <SelectItem key={type} value={type}>{type}</SelectItem>)}</SelectContent>
                          </Select>
                          <p className="text-xs text-muted-foreground">카테고리에 맞는 데이터의 구체적인 성격을 선택해 주세요.</p>
                        </Field>
                        <Field label="적용 과제" required>
                          <Select items={taskItems} value={datasetInput.task} onValueChange={(value) => setDatasetInput({ ...datasetInput, task: value as string })}>
                            <SelectTrigger data-reg-field="dsTask" className="h-10 w-full rounded-lg"><SelectValue placeholder="과제 선택" /></SelectTrigger>
                            <SelectContent>{taskItems.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
                          </Select>
                          <p className="text-xs text-muted-foreground">이 데이터셋이 쓰이는 일의 갈래입니다 — 목록 · 찾기에 쓰입니다.</p>
                        </Field>
                        <Field label="공개 범위" required>
                          <Select value={datasetInput.visibility} onValueChange={(value) => setDatasetInput({ ...datasetInput, visibility: value as string })}>
                            <SelectTrigger data-reg-field="dsLicense" className="h-10 w-full rounded-lg"><SelectValue /></SelectTrigger>
                            <SelectContent>{visibilityOptions.map((option) => <SelectItem key={option} value={option}>{option}</SelectItem>)}</SelectContent>
                          </Select>
                          <p className="text-xs text-muted-foreground">누가 볼 수 있는지를 고르는 칸입니다 — 저장되지만 아직 적용되지는 않습니다.</p>
                        </Field>
                      </div>
                      <Field label="개요" required>
                        <Textarea data-reg-field="dsSummary" value={datasetInput.summary} onChange={(event) => setDatasetInput({ ...datasetInput, summary: event.target.value })} placeholder="데이터셋의 내용과 활용 목적을 설명해 주세요" className="min-h-28" />
                        <p className="text-xs text-muted-foreground">데이터셋이 무엇이고 어디에 쓰는지 적는 칸입니다 — 이 데이터셋을 처음 등록한 사람의 개요가 상세에 보입니다.</p>
                        <FieldRule gap={summaryGap(datasetInput.summary)} rule="500자까지 저장합니다." />
                      </Field>
                      <Field label="키워드" required>
                        <KeywordField fieldId="dsKeywords" value={datasetInput.keywords} suggestions={knownKeywords} onChange={(keywords) => setDatasetInput({ ...datasetInput, keywords })} onRegister={registerKeyword} />
                        <p className="text-xs text-muted-foreground">단어를 입력하거나 기존 키워드를 선택해 주세요.</p>
                        <FieldRule gap={keywordsGap(datasetInput.keywords)} rule="10개까지 · 하나는 30자까지 저장합니다." />
                      </Field>
                      <Field label="데이터셋 파일 · 선택(참고용)">
                        <UploadCard testId="upload-card-dataset" accept={datasetAssetAccept} view={datasetCard} onChange={setDatasetFile} />
                        <p className="text-xs text-muted-foreground">
                          참고용이라 올리지 않아도 됩니다. 압축 패키지 또는 CSV, Parquet, JSON, 이미지, 오디오, 영상, NumPy 등 실제 데이터 파일을 올릴 수 있습니다.
                        </p>
                      </Field>
                    </section>

                    <div className="flex items-center justify-between border-t border-border pt-6">
                      <Button variant="outline" onClick={() => goTo(1)}><ArrowLeft data-icon="inline-start" />이전 단계</Button>
                      <Button onClick={() => { setStep2Asset("model"); window.scrollTo({ top: 0, behavior: "smooth" }) }} disabled={!datasetFormComplete}>
                        다음: 모델 정보<ArrowRight data-icon="inline-end" />
                      </Button>
                    </div>
                  </div>
                )}

                {step2Asset === "model" && hasModel && (
                  <div className="flex flex-col gap-8">
                    <section className="flex flex-col gap-4">
                      <GroupTitle title="AAS 에서 가져온 정보" />
                      <div className="grid gap-4 rounded-2xl bg-muted/30 p-4 md:grid-cols-3">
                        <Field label="작성자"><LockedBox value={authorText} /></Field>
                        <Field label="모델 버전"><LockedBox value={mdVersion} /></Field>
                        <Field label="프레임워크"><LockedBox value={modelMeta.framework || "—"} /></Field>
                      </div>
                      <details className="rounded-xl border border-border bg-muted/40 px-4 py-3" data-testid="aas-more-model">
                        <summary className="flex cursor-pointer flex-wrap items-baseline gap-x-2 gap-y-0.5 text-sm font-medium">
                          <span className="whitespace-nowrap">AAS 자세한 정보</span> <span className="text-xs font-normal text-muted-foreground">Hub 자료의 서브모델 내용입니다 — 읽기만 합니다.</span>
                        </summary>
                        <div className="mt-3 flex flex-col gap-3">
                          <RequirementsBox info={requirementsOf(modelSm)} />
                          <AasInfoSections sections={withoutRequirements(modelSections)} testId="aas-info-model" />
                        </div>
                      </details>
                    </section>

                    <section className="flex flex-col gap-6 rounded-2xl border border-primary/25 bg-card p-5 shadow-sm ring-1 ring-primary/5 md:p-6">
                      <GroupTitle title="직접 입력하는 정보" />
                      <div className="flex items-start gap-2 rounded-xl bg-primary/5 px-3 py-2.5 text-sm text-primary">
                        <Sparkles className="mt-0.5 size-4 shrink-0" />
                        <p><span className="font-semibold">아래는 직접 입력하는 항목입니다.</span> 빨간 별표가 있는 칸을 모두 입력해야 입력 내용을 검토할 수 있습니다.</p>
                      </div>
                      <Field label="제목" required>
                        <Input data-reg-field="title" value={modelInput.title} onChange={(event) => setModelInput({ ...modelInput, title: event.target.value })} placeholder="모델 제목을 입력해 주세요" className="h-11 px-4" />
                        <p className="text-xs text-muted-foreground">등록한 모델의 이름입니다 — 모델 목록과 상세에 보입니다.</p>
                      </Field>
                      <Field label="모델 자산 유형" required>
                        <Select
                          value={modelInput.assetType}
                          onValueChange={(value) => {
                            setModelFile(null)
                            setModelInput({
                              ...modelInput,
                              assetType: value as ModelAssetType,
                              artifactReference: "",
                              dependencyReference: "",
                            })
                          }}
                        >
                          <SelectTrigger data-reg-field="assetType" className="h-11 w-full rounded-lg">
                            {/* 고른 값의 이름을 보인다(목록을 열기 전에도 「package」 같은 값 글자가 아니라 「모델 패키지」) */}
                            <SelectValue>
                              {(v: string | null) => modelAssetOptions.find((o) => o.value === v)?.label ?? ""}
                            </SelectValue>
                          </SelectTrigger>
                          <SelectContent>
                            {modelAssetOptions.map((option) => (
                              <SelectItem key={option.value} value={option.value}>
                                {option.label} · {option.examples}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <div className="rounded-xl border border-primary/15 bg-primary/5 px-4 py-3">
                          <p className="text-sm font-medium text-foreground">{selectedModelAsset.examples}</p>
                          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{selectedModelAsset.description}</p>
                        </div>
                      </Field>
                      <div className="grid gap-5 md:grid-cols-2">
                        <Field label="적용 과제" required>
                          <Select items={taskItems} value={modelInput.task} onValueChange={(value) => setModelInput({ ...modelInput, task: value as string })}>
                            <SelectTrigger data-reg-field="task" className="h-10 w-full rounded-lg"><SelectValue placeholder="과제 선택" /></SelectTrigger>
                            <SelectContent>{taskItems.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
                          </Select>
                          <p className="text-xs text-muted-foreground">이 모델이 하는 일의 갈래입니다 — 목록 · 찾기에 쓰입니다. 추론 칸의 「문제 종류」 와는 따로 정합니다.</p>
                          <TaskMismatchNotice text={taskMismatch} testId="task-mismatch" />
                        </Field>
                        <Field label="공개 범위" required>
                          <Select value={modelInput.license} onValueChange={(value) => setModelInput({ ...modelInput, license: value as string })}>
                            <SelectTrigger className="h-10 w-full rounded-lg"><SelectValue /></SelectTrigger>
                            <SelectContent>{visibilityOptions.map((option) => <SelectItem key={option} value={option}>{option}</SelectItem>)}</SelectContent>
                          </Select>
                          <p className="text-xs text-muted-foreground">저장해 모델 상세에 보입니다 — 아직 적용되지 않아 누구나 볼 수 있습니다.</p>
                        </Field>
                      </div>
                      <Field label="개요" required>
                        <Textarea data-reg-field="summary" value={modelInput.summary} onChange={(event) => setModelInput({ ...modelInput, summary: event.target.value })} placeholder="모델의 목적과 활용 방식을 설명해 주세요" className="min-h-28" />
                        <FieldRule gap={summaryGap(modelInput.summary)} rule="500자까지 저장합니다 — 모델 상세에 그대로 보입니다." />
                      </Field>
                      <Field label="키워드" required>
                        <KeywordField fieldId="keywords" value={modelInput.keywords} suggestions={knownKeywords} onChange={(keywords) => setModelInput({ ...modelInput, keywords })} onRegister={registerKeyword} />
                        <p className="text-xs text-muted-foreground">입력하거나 기존 키워드를 눌러 모델에 추가해 주세요.</p>
                        <FieldRule gap={keywordsGap(modelInput.keywords)} rule="10개까지 · 하나는 30자까지 저장합니다." />
                      </Field>
                      {selectedModelAsset.source === "file" ? (
                        <Field label={`${selectedModelAsset.label} 파일`} required>
                          <UploadCard
                            key={selectedModelAsset.value}
                            testId="upload-card-model"
                            fieldKey="file"
                            accept={selectedModelAsset.accept || ""}
                            view={modelCard}
                            onChange={setModelFile}
                          />
                          <p className="text-xs text-muted-foreground">
                            지원 형식: {selectedModelAsset.accept?.split(",").join(", ")}
                          </p>
                        </Field>
                      ) : (
                        <Field label={selectedModelAsset.referenceLabel || "모델 참조"} required>
                          <Input
                            value={modelInput.artifactReference}
                            onChange={(event) => setModelInput({ ...modelInput, artifactReference: event.target.value })}
                            placeholder={selectedModelAsset.referencePlaceholder}
                            className="h-11 px-4 font-mono text-sm"
                          />
                        </Field>
                      )}
                      {selectedModelAsset.dependencyLabel && (
                        <Field label={selectedModelAsset.dependencyLabel} required>
                          <Input
                            value={modelInput.dependencyReference}
                            onChange={(event) => setModelInput({ ...modelInput, dependencyReference: event.target.value })}
                            placeholder={selectedModelAsset.dependencyPlaceholder}
                            className="h-11 px-4"
                          />
                        </Field>
                      )}
                      <details
                        className="rounded-xl border border-border bg-muted/40 px-4 py-3"
                        data-testid="register-advanced"
                        open={advancedOpen}
                        onToggle={(event) => setAdvancedOpen(event.currentTarget.open)}
                      >
                        <summary className="flex cursor-pointer flex-wrap items-baseline gap-x-2 gap-y-0.5 text-sm font-medium">
                          <span className="whitespace-nowrap">세부 설정</span> <span className="text-xs font-normal text-muted-foreground">고르지 않아도 등록할 수 있습니다.</span>
                        </summary>
                        <div className="mt-3">
                          <Field label="파이썬 버전 (선택)">
                            <Select value={pyVer} onValueChange={(value) => setPyVer(value === "none" ? "" : (value as string))}>
                              <SelectTrigger className="h-10 w-full rounded-lg"><SelectValue placeholder="고르지 않음" /></SelectTrigger>
                              <SelectContent>
                                {[["none", "고르지 않음"], ["3.9", "3.9"], ["3.12", "3.12"]].map(([value, label]) => (
                                  <SelectItem key={value} value={value}>{label}</SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                            <p className="text-xs text-muted-foreground">AAS 에 적혀 있으면 AAS 값이 먼저입니다.</p>
                          </Field>
                        </div>
                      </details>
                      <InferenceFields form={inferForm} prefill={inferPrefill} gap={inferenceGap} gapField={inferenceGapDetail?.field ?? null} touched={inferTouched} onTouch={touchInferField} classPrefill={classPrefill}
                        classNameHints={datasetClassNames} taskNotice={taskMismatch} onChange={setInferForm} />
                    </section>

                    <div className="flex items-center justify-between border-t border-border pt-6">
                      <Button variant="outline" onClick={() => { setStep2Asset("dataset"); window.scrollTo({ top: 0, behavior: "smooth" }) }}><ArrowLeft data-icon="inline-start" />데이터셋 정보</Button>
                      <Button onClick={() => goTo(3)} disabled={!datasetFormComplete || !modelFormComplete}>입력 내용 검토<ArrowRight data-icon="inline-end" /></Button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </Card>
      )}

      {/* Step 3 – Review */}
      {activeStep === 3 && (
        <Card className="p-6 md:p-8">
          <div className="flex flex-col gap-8">
            <div className="flex items-center gap-3">
              <span className="flex size-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Check className="size-5" />
              </span>
              <div className="flex flex-col">
                <h2 className="text-lg font-semibold">등록 내용 확인</h2>
                <p className="text-sm text-muted-foreground">
                  자동으로 읽은 내용과 입력한 내용을 확인한 뒤 등록해 주세요.
                </p>
              </div>
            </div>

            <div
              className={cn(
                "grid items-stretch gap-5",
                hasDataset && hasModel ? "lg:grid-cols-[1fr_auto_1fr]" : "max-w-xl",
              )}
            >
              {hasDataset && (
                <div className="flex flex-col gap-4 rounded-2xl border border-chart-3/30 bg-chart-3/5 p-6">
                  <div className="flex items-center gap-2">
                    <span className="flex size-8 items-center justify-center rounded-lg bg-chart-3/15 text-chart-3">
                      <Database className="size-4" />
                    </span>
                    <span className="text-xs font-medium uppercase tracking-wide text-chart-3">
                      데이터셋
                    </span>
                  </div>
                  <div className="flex flex-col divide-y divide-border/60">
                    <SummaryRow label="제목" value={dsVal("title")} />
                    <SummaryRow label="작성자" value={dsVal("author")} />
                    <SummaryRow label="데이터셋 버전" value={dsVersion} />
                    <SummaryRow label="데이터 카테고리" value={dataCategory} />
                    <SummaryRow label="세부 유형" value={dsVal("detailType")} />
                    <SummaryRow label="적용 과제" value={taskWord(dsVal("task"))} />
                    <SummaryRow label="공개 범위" value={dsVal("visibility")} />
                    <SummaryRow label="데이터 파일" value={datasetFile?.name || "—"} />
                  </div>
                </div>
              )}

              {hasDataset && hasModel && (
                <div className="flex flex-row items-center justify-center gap-3 lg:flex-col">
                  <span className="hidden text-xs font-medium text-muted-foreground lg:block">
                    <Database className="size-4 text-chart-3" />
                  </span>
                  <ArrowDown className="hidden size-4 text-muted-foreground lg:block" />
                  <Badge variant="secondary" className="gap-1.5 whitespace-nowrap">
                    <Link2 className="size-3.5 text-primary" />
                    학습에 사용됨
                  </Badge>
                  <ArrowDown className="hidden size-4 text-muted-foreground lg:block" />
                  <span className="hidden text-xs font-medium text-muted-foreground lg:block">
                    <Cpu className="size-4 text-primary" />
                  </span>
                </div>
              )}

              {hasModel && (
                <div className="flex flex-col gap-4 rounded-2xl border border-primary/30 bg-primary/5 p-6">
                  <div className="flex items-center gap-2">
                    <span className="flex size-8 items-center justify-center rounded-lg bg-primary/15 text-primary">
                      <Cpu className="size-4" />
                    </span>
                    <span className="text-xs font-medium uppercase tracking-wide text-primary">
                      모델
                    </span>
                  </div>
                  <div className="flex flex-col divide-y divide-border/60">
                    <SummaryRow label="제목" value={mdVal("title")} />
                    <SummaryRow label="작성자" value={mdVal("author")} />
                    <SummaryRow label="모델 버전" value={mdVersion} />
                    <SummaryRow label="프레임워크" value={mdVal("framework")} />
                    <SummaryRow label="적용 과제" value={taskWord(mdVal("task"))} />
                    <SummaryRow label="공개 범위" value={mdVal("license")} />
                    <SummaryRow label="모델 자산 유형" value={selectedModelAsset.label} />
                    <SummaryRow
                      label={selectedModelAsset.source === "file" ? "모델 파일" : "모델 참조"}
                      value={modelFile?.name || modelInput.artifactReference || "—"}
                    />
                    {selectedModelAsset.dependencyLabel && (
                      <SummaryRow label={selectedModelAsset.dependencyLabel} value={modelInput.dependencyReference} />
                    )}
                    <SummaryRow label="파이썬 버전" value={pyVer || "고르지 않음"} />
                    <SummaryRow label="입력 종류" value={inferForm.modality ? modalityWord(inferForm.modality) : "—"} />
                    <SummaryRow label="맞히는 열" value={inferForm.outputTarget.trim() || "—"} />
                    <SummaryRow label="출력 이름" value={inference.outputNames.join(" · ") || "—"} />
                    <SummaryRow label="문제 종류" value={inferForm.problem ? problemWord(inferForm.problem) : "—"} />
                    <SummaryRow label="분류 값" value={inferForm.problem === "regression" ? "없음(회귀)" : inference.classValues.join(" · ") || "—"} />
                  </div>
                </div>
              )}
            </div>

            <details className="rounded-xl border border-border bg-muted/40 px-4 py-3">
              <summary className="cursor-pointer text-sm font-medium">등록에 쓰이는 값 · 안 쓰이는 값</summary>
              <p className="mt-2 text-sm text-muted-foreground" data-testid="register-unused-note">
                이 값들은 등록에 쓰이지 않습니다 — 데이터셋은 AAS 허브 자료에서 옵니다. 등록에 쓰이는 것은 AAS 허브에서 고른 AAS · 모델 제목 · 적용 과제 · 모델 개요 · 모델 키워드 · 모델 공개 범위(저장만 하고 아직 적용되지 않음) · 파이썬 버전 · 입력 종류 · 맞히는 열 · 출력 이름 · 문제 종류 · 분류 값 · 모델 파일(.zip) 입니다.
              </p>
            </details>

            {modelFile && !regResult && (
              <div className="flex flex-col gap-2" data-testid="register-send-card">
                <p className="text-sm font-semibold">보내는 모델 파일</p>
                <UploadCard testId="upload-card-send" accept="" view={modelSendCard} readOnly />
              </div>
            )}

            {regError && (
              <Alert variant="destructive" data-testid="reg-error">
                <AlertCircle />
                <AlertTitle>등록하지 못했습니다</AlertTitle>
                <AlertDescription>
                  {regError.message} <code>({regError.code})</code>
                </AlertDescription>
              </Alert>
            )}

            {regResult ? (
              <RegistrationResult result={regResult} datasetCard={cardOutcome} />
            ) : (
              <div className="flex items-center justify-between gap-3 pt-2">
                <Button variant="outline" onClick={() => goTo(2)} disabled={submitting}>
                  <ArrowLeft data-icon="inline-start" />
                  이전
                </Button>
                <div className="flex flex-col items-end gap-1">
                  <Button size="lg" onClick={register} disabled={!gate.ok || submitting} data-testid="register-final">
                    {submitting ? <LoaderCircle className="animate-spin" data-icon="inline-start" /> : <CheckCircle2 data-icon="inline-start" />}
                    {submitting ? "등록하는 중…" : "등록"}
                  </Button>
                  {!gate.ok && (
                    <p className="text-xs text-muted-foreground" data-testid="register-final-reason">
                      {gate.reason}
                    </p>
                  )}
                  {extraInferenceGap && (
                    <p className="text-xs text-muted-foreground" data-testid="register-final-reason-inference">
                      {extraInferenceGap}
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>
        </Card>
      )}

      {/* 넓은 화면: 2 · 3 단계 오른쪽에 붙어 따라오는 완성 패널 */}
      {showPanel && (
        <CompletionPanel
          list={checklist}
          canJumpModel={canJumpModel}
          onJump={jumpTo}
          className="xl:sticky xl:top-36 xl:col-start-2 xl:row-start-2 xl:max-h-[calc(100vh-10rem)] xl:self-start xl:overflow-y-auto"
        />
      )}
    </div>
  )
}
