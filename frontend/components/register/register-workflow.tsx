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
  LoaderCircle,
  Sparkles,
  X,
} from "lucide-react"
import { useRouter } from "next/navigation"
import { useEffect, useMemo, useRef, useState } from "react"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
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
import { classNames, classValuesPrefill, dataCategoryFromFileType, inferenceFieldsGapDetail, inferencePrefill, type InferenceGapField } from "@/lib/aas/ai-submodel"
import { parseAasTree } from "@/lib/aas/parse-aas-tree"
import { Step2Body } from "@/components/register/step2/step2-body"
import { useDatasetSummary } from "@/lib/register/use-dataset-summary"
import { hubNoticeText } from "@/lib/register/aasx-source"
import { defaultKeywordSuggestions, detailTypesByCategory, modelAssetOptions, type DatasetForm, type ModelForm } from "@/components/register/step2/form-options"
import { modalityWord, problemWord } from "@/lib/register/code-words"
import { EMPTY_INFERENCE_FORM, extraInferenceReason, formFromPrefill, parseOutputNames, toInferenceBody, type InferenceForm } from "@/lib/register/inference-fields"
import { RegistrationResult } from "@/components/register/registration-result"
import { useAnswerLabels } from "@/hooks/use-answer-labels"
import { useBundleMaterials } from "@/hooks/use-bundle-materials"
import { aasPythonVersion } from "@/lib/aas/python-version"
import { SOURCE_WORDS } from "@/lib/register/field-names"
import { buildBundle, bundleName, repackPicked, type Built } from "@/lib/register/bundle/assemble"
import { droppedNote, droppedOnPick, stepsOf, ZIP_MISSING } from "@/lib/register/bundle/path"
import { registerModel, type RegError, type Registered } from "@/lib/register/client"
import { datasetCardBody } from "@/lib/register/dataset-card"
import { registerThenSaveCard, type DatasetCardOutcome } from "@/lib/register/register-flow"
import { registrationResultHref, requestActivityId, settleRegister } from "@/lib/jobs/request-activity"
import { HubImportPanel } from "@/components/register/hub-import-panel"
import type { HubItem } from "@/lib/register/hub-client"
import { HUB_REGISTER_REASON } from "@/lib/register/hub-view"
import type { ZipMeta } from "@/lib/register/bundle/zip-meta"
import { categoryOfFile, modalityCategoryNote } from "@/lib/register/column-checks"
import { aasPrefill, datasetNameFromFile, refill, type Prefill } from "@/lib/register/prefill"
import { INITIAL_MODEL_ASSET_TYPE, registerGate, toRegisterInput, ZIP_ASSET_TYPES } from "@/lib/register/old-flow"
import { activeFor, FIRST_QUESTION, LAST_QUESTION, inferenceReady, type Branch, type ModelPath, type QuestionId, type Ready } from "@/lib/register/question-flow"
import { NOTE_TEXT, type AnswerValues } from "@/lib/register/question-text"
import { aasDatasetName } from "@/lib/register/aas-dataset-name"
import { datasetCardValues, enabledFieldIds, fieldsForAas, slotValues } from "@/lib/register/step2-fields"
import { step2Ready } from "@/lib/register/step2-ready"
import { uploadThenRegister } from "@/lib/register/upload-then-register"
import { formatBytes } from "@/lib/inference/checks"
import { fileProblem } from "@/lib/register/upload-card"
import { taskOfProblem } from "@/lib/register/task-of-problem"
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

/** 3 단계 「데이터 파일」 줄: 이름 뒤 괄호의 꼴. 브라우저가 아는 것(확장자)만 — 열 읽기는 0222. */
function datasetFileShape(name: string) {
  const dot = name.lastIndexOf(".")
  return dot >= 0 && dot < name.length - 1 ? name.slice(dot + 1).toLowerCase() : "꼴 모름"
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
  const [current, setCurrent] = useState<QuestionId>(FIRST_QUESTION) // 2 단계에서 지금 열린 물음(한 번에 하나)
  const [registrationComplete, setRegistrationComplete] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [redirectCountdown, setRedirectCountdown] = useState(5)
  const [upload, setUpload] = useState<AasUpload>({ status: "empty" })
  const [analysis, setAnalysis] = useState<AasAnalysis | null>(null)
  const [assignments, setAssignments] = useState<Record<string, AssetKind>>({})
  const [datasetFile, setDatasetFile] = useState<File | null>(null)
  const datasetRead = useDatasetSummary(datasetFile) // 고른 파일에서 읽은 값(0234)
  const [modelFile, setModelFile] = useState<File | null>(null)
  const [pathNote, setPathNote] = useState<string | null>(null) // 올리기 방법을 바꿔 비운 파일 알림(0237)
  const [knownKeywords, setKnownKeywords] = useState(defaultKeywordSuggestions)
  // 진짜 등록 길: 허브 인스턴스 키 · 파이썬 판 · 등록 결과
  const [hubUploader, setHubUploader] = useState<string | null>(null) // 고른 인스턴스를 Hub 에 올린 사람의 로그인
  const [hubAasxSource, setHubAasxSource] = useState<"hub" | "mirror" | null>(null) // 등록이 Hub 첨부를 담는 설정인가(0258)
  const [hubKey, setHubKey] = useState<string | null>(null) // 허브 목록에서 고른 인스턴스 키 — 등록하면 서비스가 서버2 에 동기화된 Hub 자료로 AASX 를 만들어 등록한다
  const [pyVer, setPyVer] = useState("")
  const [inferForm, setInferForm] = useState<InferenceForm>(EMPTY_INFERENCE_FORM) // 추론 세 칸: AAS 에서 미리 채운 값에서 시작해 사용자가 바꾼다
  const [regResult, setRegResult] = useState<Registered | null>(null)
  const [cardOutcome, setCardOutcome] = useState<DatasetCardOutcome | null>(null) // 등록 뒤 데이터셋 글 저장의 결과(못 남겼으면 결과 화면이 다시 저장하게 몸통을 쥔다)
  const [regError, setRegError] = useState<RegError | null>(null)
  const [prefill, setPrefill] = useState<Prefill>({}) // 이미 가진 값으로 미리 채운 글 칸(AAS 개요 · 키워드 · 데이터셋 파일 이름 — 0256)

  const [datasetInput, setDatasetInput] = useState<DatasetForm>({
    title: "",
    author: "",
    version: "v1.0",
    summary: "",
    detailType: "",
    keywords: "",
  })
  const [modelInput, setModelInput] = useState<ModelForm>({
    title: "",
    author: "",
    version: "v1.0",
    summary: "",
    framework: "",
    task: "",
    license: "비공개", // 처음 값(0242) — 넓히는 것은 사람이 고른다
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
    if (step === 3 && !allReady) return
    setActiveStep(step)
    if (step === 3) setCurrent(LAST_QUESTION) // 3 단계의 「이전」 은 2 단계 끝 물음으로 돌아온다
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" })
    }
  }

  /** 「등록」: 옛 칸의 값을 진짜 요청 몸통으로 보낸다. 판정 · 올리기 잡은 RegistrationResult 가 보인다. */
  async function register() {
    if (!gate.ok || submitting) return
    // 등록은 허브 목록에서 고른 인스턴스 키로만 한다(서비스가 서버2 에 동기화된 Hub 자료로 AASX 를 만든다)
    if (!hubKey) return
    setSubmitting(true)
    setRegError(null)
    // 모델 묶음: 「묶음(zip)이 있음」 이거나 다른 자산 유형이면 그 파일 그대로, 「파일을 하나씩」 이면 지금 짓는다(0226 · 0237)
    const pickedZip = !packaged ? modelFile : bundle.path === "zip" ? bundle.zip : null
    const materials = bundle.judged.materials
    const makeBundle = async (): Promise<Built> => {
      // 역할을 바꿔 고른 zip 은 표준 이름으로 다시 묶어 보낸다(0237 4-2)
      if (pickedZip) return packaged ? repackPicked(pickedZip, bundle.zipSeen) : { ok: true, file: pickedZip }
      if (!modelFile || !materials) return { ok: false, error: { status: 0, code: "registration.bundle_missing", message: bundle.judged.gap ?? "" } }
      return buildBundle(modelFile, materials)
    }
    // 데이터셋 파일은 「등록」 을 누를 때 먼저 올리고(지문), 그 지문과 세부 유형 · 태스크를 등록 머리글에 싣는다(0221 · 0224)
    // 서버로 가는 2 단계 칸(데이터셋 제목 · 세부 유형 · 데이터셋 태스크(모델 태스크 값) · 모델 개요 · 키워드 · 공개 범위)은 칸 목록의 request 가 정한다(step2-fields · request-slots)
    const slots = slotValues({ model: modelUse, dataset: datasetInput }, fields)
    const input = (file: File, datasetSha256?: string) => toRegisterInput({
      hubInstanceKey: hubKey, title: modelInput.title, task: modelUse.task, pythonVersion: aasPython ? "" : pyVer, bundle: file,
      inferenceFields: toInferenceBody(inferForm, inferPrefill), slots, datasetSha256,
    })
    const name = modelInput.title.trim() || "모델"
    // 데이터셋 개요 · 키워드 · 공개 범위는 등록 요청에 싣지 않는다 — 등록이 성공한 뒤 같은 요청 활동 안에서 따로 남긴다(실패해도 등록은 성공)
    const cardBody = datasetCardBody(datasetCardValues({ model: modelUse, dataset: datasetInput }, fields))
    // 새로고침 · 탭 닫기는 요청을 끊는다(breaksOnLeave). 앱 안 이동은 요청을 끊지 않는다(stopsOnNavigate 없음 — 확인 대화는 보통 글).
    const r = await trackRequest({
      id: requestActivityId("register", Date.now(), Math.random().toString(36).slice(2, 6)), // 동시에 둘이어도 활동 줄이 겹치지 않게
      type: "register",
      title: name,
      breaksOnLeave: true,
      run: () =>
        registerThenSaveCard(async () => {
          const built = await makeBundle()
          if (!built.ok) return built
          return uploadThenRegister(datasetFile, (sha) => registerModel(input(built.file, sha)))
        }, cardBody),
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
    // AAS 가 준 개요 · 키워드로 글 칸을 미리 채운다 — 사람이 고친 값은 덮지 않고, 지난 AAS 에서 채운 값은 바꾼다(0256 감사 17)
    const smOf = (key: string | undefined) => result.submodels.find((s) => s.key === key)?.submodel
    const md = smOf(result.modelKey)
    const ds = smOf(result.datasetKey)
    const mm = md ? extractModelMeta(md) : {}
    const fromAas = aasPrefill({ modelSummary: mm.summary, modelKeywords: mm.keywords, datasetKeywords: ds ? extractDatasetMeta(ds).keywords : undefined })
    setHubKey(null)
    setHubUploader(null)
    setUpload({ status: "parsed", fileName, fileSize, tree, env, source })
    setAnalysis(result)
    setDatasetFile(null)
    setModelFile(null)
    bundle.reset()
    setPathNote(null)
    setModelInput((current) => ({
      ...current,
      summary: refill(current.summary, prefill.summary, fromAas.summary),
      keywords: refill(current.keywords, prefill.keywords, fromAas.keywords),
      assetType: INITIAL_MODEL_ASSET_TYPE,
      artifactReference: "",
      dependencyReference: "",
    }))
    // 데이터셋 파일을 비우므로 파일 이름에서 채운 이름도 거둔다
    setDatasetInput((current) => ({
      ...current,
      title: refill(current.title, prefill.dsTitle, undefined),
      keywords: refill(current.keywords, prefill.dsKeywords, fromAas.dsKeywords),
    }))
    setPrefill(fromAas)
    setCurrent(FIRST_QUESTION)
    const init: Record<string, AssetKind> = {}
    for (const s of result.submodels) init[s.key] = s.autoKind
    setAssignments(init)
  }

  /** 진짜 허브 인스턴스: 등록 서비스가 서버2 에 동기화된 Hub 자료에서 묶어 준 구조를 옛 트리 · 옛 추출로 그대로 넘긴다. */
  function handleHubImport(item: HubItem, env: AasEnvironment, aasxSource: "hub" | "mirror" | null) {
    const size = new Blob([JSON.stringify(env)]).size
    loadEnv(`${item.name} (AAS 허브 ${item.instance_key})`, size, env, "hub")
    setHubKey(String(item.instance_key))
    setHubUploader(item.uploader_login ?? null)
    setHubAasxSource(aasxSource)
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

  // AAS 명판이 파이썬 버전을 밝혔으면 고르지 않고 머리글도 싣지 않는다(엔진이 AAS 값을 읽는다 — 0226)
  const aasPython = useMemo(() => aasPythonVersion(modelSm), [modelSm])
  const datasetClassNames = useMemo(() => classNames(datasetSm), [datasetSm])
  // AAS 가 데이터셋 이름을 주면 제목은 묻지 않는다(0242)
  const aasName = useMemo(() => aasDatasetName(datasetSm), [datasetSm])
  const fields = useMemo(() => fieldsForAas(aasName), [aasName])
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
  // 모델 태스크는 묻지 않는다(0256): 문제 유형(A4)과 라벨 수에서 쓰는 자리마다 계산한다 — 상태로 따로 들고 있지 않아 A4 를 고쳐도 묵은 값이 남지 않는다.
  const modelUse: ModelForm = { ...modelInput, task: taskOfProblem(inference.problem, inference.classValues) }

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
  const dsVersion = datasetMeta.version || NOTE_TEXT.notInHub
  const mdVersion = modelMeta.version || NOTE_TEXT.notInHub
  const datasetFileType = datasetMeta.fileType || ""
  // 카테고리는 올린 데이터셋 파일의 확장자가 먼저, 모르는 확장자면 AAS 파일 형식 칸(0256 감사 14)
  const fileCategory = datasetFile ? categoryOfFile(datasetFile.name) : null
  const dataCategory = fileCategory ?? dataCategoryFromFileType(datasetFileType)
  const detailTypeOptions = Array.from(new Set([...(detailTypesByCategory[dataCategory] || detailTypesByCategory["기타 데이터"]), "기타"]))
  const selectedModelAsset =
    modelAssetOptions.find((option) => option.value === modelInput.assetType) ?? modelAssetOptions[0]
  // 모델 패키지는 올리기 방법(이미 만든 zip · 파일을 하나씩)을 먼저 고른다(0237) — 고른 순간 점검은 lib/register/bundle(0226)
  const packaged = modelInput.assetType === "package"
  const bundle = useBundleMaterials({
    modelFile, target: inference.outputTarget, problem: inference.problem, classValues: inference.classValues,
    aasTool: modelMeta.framework || "", aasExtension: modelMeta.fileExtension || "", needReference: inference.modality === "tabular", datasetFile,
  })
  const answerLabels = useAnswerLabels({ answer: bundle.answer, inference: inferForm, aas: classPrefill, setForm: setInferForm })
  /** 라벨을 기준 답 파일에서 채웠다 — 그 파일을 비우면 라벨 칸도 같이 비워진다(0231) */
  const answerFillsLabels = inferForm.problem === "classification" && !classPrefill && !!answerLabels.values
  const zipProblem = bundle.zip ? (fileProblem(bundle.zip, { accept: ".zip", onlyExt: ".zip" }) ?? bundle.zipSeen?.gap ?? null) : null
  const zipPath = packaged && bundle.path === "zip"
  // 막는 까닭: 고른 방법의 점검
  const bundleGap = !packaged ? null : !zipPath ? bundle.judged.gap : !bundle.zip ? ZIP_MISSING : bundle.zipSeen ? zipProblem : "고른 zip 을 읽는 중입니다"
  const bundleFileName = !packaged ? (modelFile?.name ?? null) : zipPath ? (bundle.zip?.name ?? null) : bundle.judged.materials && modelFile ? bundleName(modelFile.name) : null
  /** 화면에 보일 모델 파일 이름(고른 것 그대로) */
  const pickedModelName = (zipPath ? bundle.zip?.name : undefined) ?? modelFile?.name ?? modelInput.artifactReference
  const modelArtifactReady = packaged
    ? bundle.path !== null
    : selectedModelAsset.source === "file"
      ? Boolean(modelFile && (!selectedModelAsset.dependencyLabel || modelInput.dependencyReference.trim()))
      : Boolean(modelInput.artifactReference.trim())

  // 물음마다 채워졌는지(다음으로 갈 수 있는지). 순서 · 이동 규칙은 lib/register/question-flow.ts, 추론 칸 다섯은 그 안의 inferenceReady 한 곳이 가른다.
  const inferReady = inferenceReady(inference)
  const branch: Branch = { path: packaged ? bundle.path : null, hasEntry: !!bundle.entry }
  const ready: Ready = step2Ready({
    bundle: stepsOf({
      judged: bundle.judged, zipPicked: !!bundle.zip, zipSeen: !!bundle.zipSeen, zipProblem,
      modelPicked: !!modelFile, entryPicked: !!bundle.entry, input: bundle.input,
      answerPicked: !!bundle.refAnswer, answer: bundle.answer,
    }),
    model: modelUse, dataset: datasetInput, modelArtifactReady, datasetFileOk: Boolean(datasetFile && datasetFile.size > 0), pythonVersionOk: !!aasPython || !!pyVer, inference: inferReady,
  }, fields)
  const allReady = activeFor(branch).every((q) => ready[q.id])

  /** 올리기 방법을 고른다: 다른 방법에서 고른 파일은 비우고 한 줄로 알린다. */
  function choosePath(next: ModelPath) {
    if (next === bundle.path) return
    // 라벨을 기준 답에서 채웠으면 그 파일은 둔다(비우면 라벨 칸도 같이 비워진다 · 0231)
    const dropped = droppedOnPick(next, { zip: bundle.zip, model: modelFile, entry: bundle.entry, requirements: bundle.requirements, refInput: bundle.refInput, refAnswer: bundle.refAnswer }, answerFillsLabels)
    const clear = { zip: bundle.setZip, model: setModelFile, entry: bundle.setEntry, requirements: bundle.setRequirements, refInput: bundle.setRefInput, refAnswer: bundle.setRefAnswer }
    for (const d of dropped) clear[d.slot](null)
    setPathNote(dropped.length > 0 ? droppedNote(dropped.map((d) => d.name)) : null)
    bundle.setPath(next)
  }

  const isParsed = upload.status === "parsed"
  const gate = registerGate({
    source: isParsed && upload.source === "hub" ? "hub" : null,
    hubKey,
    assetType: modelInput.assetType,
    assetLabel: selectedModelAsset.label,
    fileName: bundleFileName,
    bundleGap,
    title: modelInput.title,
    task: modelUse.task,
    inference,
    summary: modelInput.summary,
    keywords: modelInput.keywords,
    datasetFileName: datasetFile?.name ?? null,
    fields: enabledFieldIds(fields),
  })

  // 「등록」 까닭 줄은 앞선 막힘 하나만 말한다(파일 · 제목이 앞). 추론 칸 막힘이 따로 있으면 그 까닭을 줄 아래에 보탠다.
  const extraInferenceGap = extraInferenceReason(gate, inferenceGap)

  // 파일 칸 아래 한 줄: 칸 규칙(받는 형식 · 모델 패키지류는 .zip 만)을 어긴 까닭.
  const datasetFileProblem = datasetFile && datasetFile.size === 0 ? "빈 파일은 올릴 수 없습니다 — 다른 파일을 골라 주세요." : null // 꼴은 가리지 않는다(0221)
  const modelFileProblem = modelFile
    ? fileProblem(modelFile, {
        accept: selectedModelAsset.accept,
        onlyExt: (ZIP_ASSET_TYPES as readonly string[]).includes(modelInput.assetType) ? ".zip" : undefined,
      })
    : null

  // 2 단계 물음들에 넘기는 보기(값은 이 컴포넌트가 들고, 물음 컴포넌트는 그리기만 한다)
  const aasSummary = {
    fileName: upload.status === "parsed" ? upload.fileName : "",
    fileSize: upload.status === "parsed" ? upload.fileSize : 0,
    tree: upload.status === "parsed" ? upload.tree : undefined,
    author: authorText,
    modelVersion: mdVersion,
    datasetVersion: dsVersion,
    framework: modelMeta.framework || "",
  }
  const inferenceView = {
    form: inferForm, prefill: inferPrefill, gap: inferenceGap, gapField: inferenceGapDetail?.field ?? null,
    touched: inferTouched, onTouch: touchInferField, classPrefill, classNameHints: datasetClassNames, onChange: setInferForm,
    answer: { ...answerLabels, file: bundle.refAnswer, checking: !!bundle.refAnswer && !bundle.answer, setFile: bundle.setRefAnswer, submitting },
  }
  const modelView = {
    form: modelInput, setForm: setModelInput, file: modelFile, setFile: setModelFile, fileProblem: modelFileProblem, bundle, zipProblem, choosePath, pathNote, answerFillsLabels,
    selectedAsset: selectedModelAsset, submitting, pythonVersion: pyVer, aasPythonVersion: aasPython, setPythonVersion: setPyVer,
    knownKeywords, onRegisterKeyword: registerKeyword,
    outputNames: inference.outputNames,
    setOutputNames: (names: string[]) => {
      setInferForm((f) => ({ ...f, outputNames: names.join(";") }))
      touchInferField("outputNames")
    },
    answered: { outputTarget: inference.outputTarget, outputNames: inference.outputNames, problem: inference.problem, classValues: inference.classValues },
    applyZipMeta: (meta: ZipMeta) => {
      setInferForm((f) => ({
        ...f,
        ...(meta.problem ? { problem: meta.problem } : {}),
        ...(meta.target ? { outputTarget: meta.target } : {}),
        ...(meta.outputs ? { outputNames: meta.outputs.join(";") } : {}),
        ...(meta.classes ? { classValues: meta.classes.join(";") } : {}),
      }))
      for (const field of ["problem", "outputTarget", "outputNames", "classValues"] as const) touchInferField(field)
    },
  }
  /** 데이터셋 파일을 고른다: 이름 칸이 비었거나 지난 파일 이름 그대로면 이 파일 이름으로 채운다(0256 감사 11). */
  function pickDatasetFile(file: File | null) {
    setDatasetFile(file)
    const name = file ? datasetNameFromFile(file.name) : ""
    const next = name ? { value: name, source: SOURCE_WORDS.datasetFileName } : undefined
    setDatasetInput((current) => ({ ...current, title: refill(current.title, prefill.dsTitle, next) }))
    setPrefill((p) => ({ ...p, dsTitle: next }))
  }

  const datasetView = {
    form: datasetInput, setForm: setDatasetInput, file: datasetFile, setFile: pickDatasetFile, read: datasetRead, fileProblem: datasetFileProblem, submitting,
    category: dataCategory, fileType: datasetFileType, detailTypeOptions, knownKeywords, onRegisterKeyword: registerKeyword,
    target: inference.outputTarget,
    categoryFromFile: fileCategory !== null,
    modalityNote: modalityCategoryNote(inference.modality, fileCategory ?? (datasetFileType ? dataCategory : null)),
  }
  const answers: AnswerValues = {
    aasName: aasSummary.fileName, modality: inferForm.modality, outputTarget: inferForm.outputTarget, outputNames: inferForm.outputNames,
    problem: inferForm.problem, classValues: inferForm.classValues, modelFileName: pickedModelName,
    modelPath: branch.path ?? "", zipName: bundle.zip?.name, entryName: bundle.entry?.name, requirementsName: bundle.requirements?.name,
    refInputName: bundle.auto.state === "table" ? `${SOURCE_WORDS.datasetFile} ${bundle.auto.rows.length}줄` : bundle.refInput?.name, refAnswerName: bundle.refAnswer?.name,
    pythonVersion: aasPython ?? pyVer, title: modelInput.title, modelVisibility: modelInput.license, modelKeywords: modelInput.keywords,
    datasetFileName: datasetFile?.name ?? "", datasetDetailType: datasetInput.detailType, datasetTitle: datasetInput.title,
  }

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
    <div className="flex flex-col gap-10">
      {/* Step indicator — 좁으면 글을 접지 않고 한 줄로 두고 띠를 가로로 끈다 */}
      <div ref={stepStrip} data-testid="register-steps" className="sticky top-16 z-10 -mx-4 overflow-x-auto border-b border-border bg-background/80 px-4 py-4 backdrop-blur-md md:-mx-8 md:px-8">
        <div className="mx-auto flex min-w-fit max-w-4xl items-center justify-between gap-2">
          {steps.map((s, i) => {
            const active = activeStep === s.id
            const done = activeStep > s.id
            const locked = (s.id === 2 && !isParsed) || (s.id === 3 && !allReady)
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
                  고른 AAS 에서 데이터셋과 모델 정보를 나누어 읽습니다.
                </p>
              </div>
            </div>

            {isParsed ? <PickedAas upload={upload} onClear={clearUpload} /> : <HubImportPanel onImport={handleHubImport} />}

            {isParsed && upload.source === "hub" && (
              <Alert data-testid="hub-notice">
                <AlertCircle />
                <AlertTitle>AAS 허브에서 고른 AAS 로 등록합니다</AlertTitle>
                <AlertDescription>
                  {hubNoticeText(hubAasxSource)}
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

      {/* Step 2 – 정보 입력: 한 번에 한 물음(AAS → 모델 → 데이터셋) */}
      {activeStep === 2 && (
        <Card className="p-6 md:p-8">
          {!analysis ? (
            <Alert>
              <AlertCircle />
              <AlertTitle>고른 AAS 가 없습니다</AlertTitle>
              <AlertDescription>
                이전 단계에서 AAS 허브의 모델을 가져와 주세요.
              </AlertDescription>
            </Alert>
          ) : (
            <div className="flex flex-col gap-6">
              {!hasDataset && !hasModel && (
                <Alert>
                  <AlertCircle />
                  <AlertTitle>데이터셋 또는 모델 정보를 찾지 못했습니다</AlertTitle>
                  <AlertDescription>
                    고른 AAS 에서 데이터셋 또는 모델 정보를 찾지 못했습니다.
                  </AlertDescription>
                </Alert>
              )}
              <Step2Body
                current={current}
                setCurrent={(id) => {
                  if (id !== "M1") setPathNote(null)
                  setCurrent(id)
                }}
                ready={ready}
                branch={branch}
                state={{ packaged, entryNeeded: bundle.judged.entryNeeded, autoInput: bundle.auto.state === "table" }}
                answers={answers}
                fields={fields}
                aas={aasSummary}
                inference={inferenceView}
                model={modelView}
                dataset={datasetView}
                prefill={prefill}
                onLeaveFirst={() => goTo(1)}
                onReview={() => goTo(3)}
                reviewReady={allReady}
                onSkipped={(id) => {
                  if (id === "ME") bundle.setEntry(null)
                  if (id === "MR") bundle.setRequirements(null)
                  if (id === "MO") bundle.setRefAnswer(null)
                }}
              />
            </div>
          )}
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
                    <SummaryRow label="제목" value={aasName ? `${aasName} · ${SOURCE_WORDS.aas}` : dsVal("title")} />
                    <SummaryRow label="작성자" value={dsVal("author")} />
                    <SummaryRow label="학습 데이터셋 버전 (Dataset version)" value={dsVersion} />
                    <SummaryRow label="데이터 카테고리" value={datasetFileType ? dataCategory : NOTE_TEXT.asYetNothing} />
                    <SummaryRow label="세부 유형" value={dsVal("detailType")} />
                    <SummaryRow label="데이터 파일" value={datasetFile ? `${datasetFile.name} (${formatBytes(datasetFile.size)} · ${datasetFileShape(datasetFile.name)})` : "—"} />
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
                    <SummaryRow label="공개 범위 (모델 · 데이터셋)" value={mdVal("license")} />
                    <SummaryRow label="모델 자산 유형" value={selectedModelAsset.label} />
                    <SummaryRow
                      label={selectedModelAsset.source === "file" ? "모델 파일" : "모델 참조"}
                      value={pickedModelName || "—"}
                    />
                    {selectedModelAsset.dependencyLabel && (
                      <SummaryRow label={selectedModelAsset.dependencyLabel} value={modelInput.dependencyReference} />
                    )}
                    <SummaryRow label="파이썬 버전" value={aasPython ? `${aasPython} · ${SOURCE_WORDS.aas}` : pyVer || "—"} />
                    <SummaryRow label="모달리티 (Modality)" value={inferForm.modality ? modalityWord(inferForm.modality) : "—"} />
                    <SummaryRow label="타깃 열" value={inferForm.outputTarget.trim() || "—"} />
                    <SummaryRow label="출력 이름" value={inference.outputNames.join(" · ") || "—"} />
                    <SummaryRow label="문제 유형 (Problem type)" value={inferForm.problem ? problemWord(inferForm.problem) : "—"} />
                    <SummaryRow label="라벨" value={inferForm.problem === "regression" ? "없음(회귀)" : inference.classValues.join(" · ") || "—"} />
                  </div>
                </div>
              )}
            </div>

            <details className="rounded-xl border border-border bg-muted/40 px-4 py-3">
              <summary className="cursor-pointer text-sm font-medium">등록에 쓰이는 값 · 안 쓰이는 값</summary>
              <p className="mt-2 text-sm text-muted-foreground" data-testid="register-unused-note">
                등록에 쓰이는 것은 AAS 허브에서 고른 AAS · 모델 제목 · 모델 개요 · 모델 키워드 · 공개 범위(내려받기에만 적용됩니다) · 파이썬 버전 · 모달리티 · 타깃 열 · 출력 이름 · 문제 유형 · 라벨 · 모델 파일 · 기준 입력 · 기준 답(또는 이미 만든 zip 묶음) · 학습 데이터셋 파일 · 데이터셋 세부 유형 입니다. 모델 · 데이터셋의 태스크(분류 · 회귀)는 문제 유형에서 정해집니다. 데이터셋 제목은 AAS 에 데이터셋 이름이 없을 때만 묻고, 데이터셋 개요 · 키워드 · 공개 범위는 등록 뒤 따로 저장됩니다. 그 밖에 화면에 적은 값은 등록에 쓰이지 않습니다.
              </p>
            </details>

            {regError && (
              <Alert variant="destructive" data-testid="reg-error">
                <AlertCircle />
                <AlertTitle>등록하지 못했습니다</AlertTitle>
                <AlertDescription>
                  {regError.message}
                </AlertDescription>
              </Alert>
            )}

            {/* 검수 72: 자동으로 채운 기준 입력 + 따로 만든 기준 답은 짝이 아니기 쉽다 — 막지 않고 알린다 */}
            {!regResult && packaged && bundle.path === "files" && bundle.auto.state === "table" && bundle.refAnswer && (
              <p className="rounded-lg border border-amber-400/60 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:bg-amber-950/30 dark:text-amber-100" role="status" data-testid="register-answer-pair-note">
                {NOTE_TEXT.answerPairFinal}
              </p>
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
    </div>
  )
}