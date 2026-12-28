"use client"

// AI 자산 등록. 1단계는 넓은 Instance 목록 → AAS 구조 확인 → 「이 항목으로 계속」(components/works/hub-pick),
// 그 뒤 배치는 ver2(왼쪽 고른 Instance · 오른쪽 작성 영역 · 작성 현황 · 검토)이고,
// 값은 모두 실제로 읽고 보낸다: 허브 목록 · AAS(RegistryEngine 중계) → 화면 칸 → 파일 묶음 · 올리기 → registerModel → 데이터셋 글(dataset-card).
// 모델 역할은 AAS 데이터셋 서브모델의 Labeled 에 채워진 종류로 미리 골라 두고 사람이 바꿀 수 있다. 데이터 카테고리는 사람이 고르고 ai_dataset.data_category 에 저장한다.
// 「자산 검증」 은 등록 뒤 결과 화면(/register/result/[versionId])이 엔진의 실제 검사로 보여 준다.
import { AlertTriangle, ArrowLeft, Check, Loader2, Lock, Pencil, RotateCcw } from "lucide-react"
import { useRouter } from "next/navigation"
import { useEffect, useMemo, useRef, useState } from "react"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import {
  FileField,
  GROUP_ICON,
  GROUP_LABEL,
  GroupCard,
  KeywordField,
  SelectField,
  SummaryField,
  TextField,
  VisibilityField,
  fieldId,
  formatSize,
  type Group,
} from "@/components/registry-engine/register/register-form"
import { HubDatasetLine, ModelAutoCheck, RegisterNotices, useModelRead } from "@/components/registry-engine/register/auto-check"
import { ExcelSheetLine, useTableFile } from "@/components/registry-engine/register/excel-sheet"
import { InstanceSummary } from "@/components/registry-engine/register/instance-summary"
import { RegisterHeader } from "@/components/registry-engine/register/register-header"
import { DatasetRead } from "@/components/works/register-input/dataset-read"
import { DatasetReuseNotice } from "@/components/works/register-input/dataset-reuse-notice"
import { LanguageNotice } from "@/components/works/register-input/model-materials"
import { ServingPackage } from "@/components/works/register-input/serving-package"
import { HubList, HubRow } from "@/components/works/hub-pick/hub-list"
import { HubTree } from "@/components/works/hub-pick/hub-tree"
import { useHubPick } from "@/components/works/hub-pick/use-hub-pick"
import { aasProblem, aasTarget, inferenceFromAas } from "@/lib/register/inference-from-aas"
import { isZipName, toModelBundle } from "@/lib/api/model-bundle"
import { bundleGap } from "@/lib/register/bundle/zip-map"
import { registerModel, saveDatasetCard, type RegError } from "@/lib/register/client"
import { instanceFacts } from "@/lib/register/instance-facts"
import { labelsFromDataset, PCB_DEFAULT_PROBLEM, TASK_OF_PROBLEM, type DatasetLabels } from "@/lib/register/pcb-defaults"
import { uploadThenRegister } from "@/lib/register/upload-then-register"
import { bundleFromDataset } from "@/lib/register/v1-bundle"
import { readDatasetHead, type DatasetHead } from "@/lib/register/bundle/auto-input"
import { aasInputNames } from "@/lib/register/bundle/input-columns"
import { noticesBefore } from "@/lib/register/before-register"
import { aasDatasetUri, loadRegisteredDatasets, reusableDataset, type RegisteredDataset } from "@/lib/register/dataset-reuse"
import { loadHubDataset, type HubDataset } from "@/lib/register/hub-dataset"
import { aasFactsOf, pathOfFile, TITLE_MAX, type FileReads, type MissingKey } from "@/lib/register/draft"
import { servedFileName } from "@/lib/register/language-gate"
import { aasInputOrder, categoryPick, datasetFileFault, datasetView, inputPick, modelFileProblem, registerPlan } from "@/lib/register/register-plan"
import {
  DATA_CATEGORIES,
  dataCategoryLabel,
  DATASET_ACCEPT,
  MODEL_FILE_ACCEPT,
  VISIBILITY_VALUE,
  TASK_TYPES,
  emptyDataset,
  emptyModel,
  requiredFields,
  validateDataset,
  validateModel,
  type DatasetForm,
  type FieldErrors,
  type ModelForm,
} from "@/lib/works/register-fields"
import type { PickedHub } from "@/lib/works/hub-pick"
import { taskLabel } from "@/lib/works/plain"
import { cn } from "@/lib/utils"

const GROUPS: Group[] = ["dataset", "model"]

/** 등록 오류 글. 같은 AAS 가 이미 있을 때만 짧은 글로 바꾸고, 서빙이 켜져 막힌 경우(serving_on)와 나머지는 서비스 글 그대로 보인다. */
const regErrorText = (e: RegError) =>
  e.code === "registration.aas_already_registered" && e.reason !== "serving_on" ? "똑같은 AAS가 이미 등록되어 있어요." : e.message

type Gate = { ok: true } | { ok: false; reason: string }
type GroupStatus = { group: Group; errors: FieldErrors; done: number; total: number; missing: { key: string; label: string }[] }

function groupStatus(group: Group, errors: FieldErrors): GroupStatus {
  const fields = requiredFields(group)
  const missing = fields.filter((f) => errors[f.key])
  return { group, errors, done: fields.length - missing.length, total: fields.length, missing }
}

const dateText = (v: string | null) => (v ? v.slice(0, 10) : "—")


/** 확인할 것의 칸 이름 → 이 화면의 칸 */
const FIX_FIELD: Partial<Record<MissingKey, [Group, string]>> = { "dataset.file": ["dataset", "file"], "model.file": ["model", "file"], "model.task": ["model", "task"] }

/* ------------------------------------------------------------------ */
/* Main                                                                */
/* ------------------------------------------------------------------ */

/** RegistryEngine 연결이 전제다. 연결이 없으면 서버 페이지(app/register/page.tsx)가 이 화면 대신 안내를 보인다. */
export function RegisterWorkflow() {
  const router = useRouter()
  const hub = useHubPick()
  const [picked, setPicked] = useState<PickedHub | null>(null)
  // 작성 중인 칸이 어느 Instance 의 것인지. 목록으로 돌아갔다가 같은 것을 다시 고르면 적던 내용을 그대로 둔다.
  const [draftKey, setDraftKey] = useState<number | null>(null)
  const [phase, setPhase] = useState<"edit" | "review">("edit")
  const [typedDataset, setDatasetForm] = useState<DatasetForm>(emptyDataset)
  const [modelForm, setModelForm] = useState<ModelForm>(emptyModel)
  const [datasetFile, setDatasetFile] = useState<File | null>(null)
  const [modelFile, setModelFile] = useState<File | null>(null)
  const [touched, setTouched] = useState<Set<string>>(() => new Set())
  const [attempted, setAttempted] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [regError, setRegError] = useState<RegError | null>(null)
  // 등록은 됐는데 데이터셋 글(개요 · 키워드 · 공개 범위) 저장이 실패한 경우: 결과 화면 번호와 오류
  const [cardError, setCardError] = useState<{ versionId: number; error: RegError } | null>(null)
  // registry 0267: 데이터셋 파일에서 읽은 분류 값(맞히는 열은 AAS 에서). 파일을 안 골랐으면 null.
  const [datasetLabels, setDatasetLabels] = useState<DatasetLabels | null>(null)
  // 데이터셋 파일 앞 줄과, 그 가운데 모델 입력으로 고른 열(모델 파일 하나로 올릴 때 기준 입력이 된다)
  const [datasetHead, setDatasetHead] = useState<DatasetHead | null>(null)

  // 이미 등록된 데이터셋 목록. 못 읽으면 null 이고, 그때는 알림 없이 제목을 직접 적는다.
  const [registered, setRegistered] = useState<RegisteredDataset[] | null>(null)
  useEffect(() => {
    let alive = true
    void loadRegisteredDatasets().then((list) => {
      if (alive) setRegistered(list)
    })
    return () => {
      alive = false
    }
  }, [])
  const modelRead = useModelRead(modelFile)
  // 고른 파일(datasetFile)은 칸에 보이는 것이고, 읽고 올리는 것은 tableFile 이다. CSV 면 둘이 같고, 엑셀이면 고른 시트를 바꾼 CSV 다.
  const { table: tableFile, error: tableError, converted, excel, chooseSheet } = useTableFile(datasetFile)

  // 고른 Instance 의 AASX 에 데이터 표가 들어 있으면 데이터셋 칸을 채운다. 그 사이 사람이 올린 파일이 있으면 그대로 둔다.
  const [hubDataset, setHubDataset] = useState<HubDataset | { kind: "loading" } | null>(null)
  const hubAsk = useRef(0) // 마지막으로 물은 것의 답만 쓴다(Instance 를 바꾸거나 다른 표를 고른 뒤 늦게 온 답은 버린다)
  async function fetchHubDataset(key: number, name?: string) {
    const ask = ++hubAsk.current
    setHubDataset({ kind: "loading" })
    const got = await loadHubDataset(key, name)
    if (hubAsk.current !== ask) return
    setHubDataset(got)
    if (got.kind === "file") setDatasetFile((now) => now ?? got.file)
  }

  const env = picked?.environment ?? null
  const facts = useMemo(() => (env ? aasFactsOf(env) : null), [env])
  // 같은 데이터셋 주소로 이미 등록돼 있으면 제목은 그 이름이다(서비스가 이름을 바꾸지 않는다). 검사 · 검토 · 등록이 모두 이 값을 본다.
  const reuse = useMemo(() => (env ? reusableDataset(registered, aasDatasetUri(env)) : null), [env, registered])
  // 데이터 카테고리는 사람이 고르기 전까지 파일 · AAS 가 말한 값을 보인다. typedDataset 에는 사람이 적은 것만 있다.
  const datasetForm = useMemo(
    () => ({
      ...typedDataset,
      dataCategory: categoryPick(typedDataset.dataCategory, datasetFile, facts?.category ?? ""),
      ...(reuse ? { title: reuse.name.slice(0, TITLE_MAX) } : {}),
    }),
    [typedDataset, reuse, datasetFile, facts],
  )

  /* AAS 에서 모델 서브모델을 찾아 읽기 전용 값을 꺼낸다. */

  // AAS 가 문제 유형을 말하지 않으면 모델 파일에서 읽은 것을 쓴다(LightGBM · XGBoost 글 파일). AAS 값이 있으면 그것이 먼저다.
  const readFacts = modelRead?.done ? modelRead.facts : null
  const fileProblem = env && !aasProblem(env) && (readFacts?.kind === "lightgbm" || readFacts?.kind === "xgboost") ? (readFacts.problem ?? "") : ""

  // 등록 조건: AAS 에서 추론 칸을 다 채울 수 있어야 한다(분류 값은 데이터셋 파일에서 읽는다).
  const liveTarget = env ? aasTarget(env) : ""
  const liveInference = env
    ? inferenceFromAas(env, datasetLabels?.ok ? { problem: PCB_DEFAULT_PROBLEM, classValues: datasetLabels.classValues } : undefined, fileProblem)
    : null

  // registry 0267: 데이터셋 파일을 고르면 AAS 의 맞히는 열을 그 머리에서 찾아 분류 값을 읽는다(pcb-defaults).
  useEffect(() => {
    if (!tableFile || tableError) {
      setDatasetLabels(tableError ? { ok: false, reason: tableError } : null)
      return
    }
    let alive = true
    setDatasetLabels(null)
    labelsFromDataset(tableFile, liveTarget).then((r) => {
      if (alive) setDatasetLabels(r)
    })
    return () => {
      alive = false
    }
  }, [tableFile, tableError, liveTarget])

  // 데이터셋 파일을 고르면 앞 줄을 읽어 열 목록을 만들고, AAS 입력과 같은 숫자 열을 처음 값으로 고른다.
  const liveAasInputs = useMemo(() => (env ? aasInputNames(env) : []), [env])
  useEffect(() => {
    if (!tableFile || tableError) {
      setDatasetHead(tableError ? { ok: false, reason: tableError } : null)
      return
    }
    let alive = true
    setDatasetHead(null)
    readDatasetHead(tableFile, liveTarget).then((head) => {
      if (!alive) return
      setDatasetHead(head)
    })
    return () => {
      alive = false
    }
  }, [tableFile, tableError, liveTarget, liveAasInputs])
  // 모델 입력 열은 화면에서 고르지 않는다: AAS 입력과 이름이 같은 숫자 열, 없으면 숫자 열 전부(맞히는 열 제외).
  // 모델 파일 하나로 올리는 길에서만 쓰인다(.zip 묶음은 자기 기준 입력을 가진다).
  const picks = inputPick(datasetHead, liveAasInputs)
  const inputColumns = picks.columns
  const aasTool = facts?.tool ?? ""
  const inputOrder = facts ? aasInputOrder(facts) : null
  // 올린 모델 파일의 막힘: 읽어 보니 다른 꼴이거나, 이 화면에서 파일 하나로는 돌릴 수 없는 꼴. 고른 순간 칸에 보이고 「다음」 을 막는다.
  const modelFileError = modelFile ? (modelRead?.failNote ?? (modelRead?.items ? bundleGap(modelRead.items) : null) ?? modelFileProblem(modelFile.name, aasTool)) : null
  const plan = registerPlan({
    modelFile,
    datasetFile,
    head: datasetHead,
    fileProblem: modelFileError,
    ask: modelFile
      ? {
          modelFileName: modelFile.name,
          target: liveTarget,
          problem: liveInference?.ok ? liveInference.body.problem.value : "",
          classValues: liveInference?.ok ? liveInference.body.class_values.value : [],
          aasTool,
          inputColumns,
          inputOrder,
        }
      : null,
  })
  const reads: FileReads = { of: { dataset: tableFile, input: null, answer: null }, head: datasetHead, labels: datasetLabels, input: null, answer: null }
  const datasetRead = facts && tableFile && !tableError ? datasetView(tableFile, reads, facts, picks, modelFile) : null

  const datasetFileError = datasetFile ? datasetFileFault(datasetHead, datasetLabels, datasetRead, liveTarget) : null

  /* 필수 칸 · 등록 조건 */
  const modelErrors = validateModel(modelForm, modelFile)
  if (modelFileError && !modelErrors.file) modelErrors.file = modelFileError
  const datasetErrors = validateDataset(datasetForm, datasetFile)
  if (datasetFileError && !datasetErrors.file) datasetErrors.file = datasetFileError
  const groups = [groupStatus("dataset", datasetErrors), groupStatus("model", modelErrors)]
  // pick() 가 AAS Labeled 로 미리 고른 모델 역할. 사람이 다른 값으로 바꾸면 「AAS 에서 추출」 안내를 내린다.
  const aasTask = picked ? (TASK_OF_PROBLEM[aasProblem(picked.environment)] ?? "") : ""
  const fieldsReady = groups.every((g) => g.missing.length === 0)
  // 칸을 다 채운 뒤에도 등록을 막는 까닭(파일 조합 · 열 선택 · AAS 추론 정보). 모델 파일 형식은 칸 오류로 먼저 보인다.
  const gate: Gate = (modelFile && !modelRead?.done) || (datasetFile && !datasetLabels)
    ? { ok: false, reason: "올린 파일을 읽고 있어요." }
    : datasetLabels && !datasetLabels.ok
      ? { ok: false, reason: datasetLabels.reason }
      : liveInference && !liveInference.ok
        ? { ok: false, reason: liveInference.reason }
        : plan.gap
          ? { ok: false, reason: plan.gap }
          : { ok: true }
  const notices =
    facts && liveInference
      ? noticesBefore({ path: pathOfFile(modelFile), modelFile, datasetFile: tableFile, answerFile: null, model: { task: modelForm.task } }, facts, { inference: liveInference, passThrough: plan.check.passThrough }, reads)
      : []

  const showError = (g: Group, k: string) => attempted || touched.has(`${g}.${k}`)
  const touch = (g: Group, k: string) => setTouched((prev) => (prev.has(`${g}.${k}`) ? prev : new Set(prev).add(`${g}.${k}`)))
  const err = (g: Group, k: string) => {
    const status = groups.find((s) => s.group === g)!
    return showError(g, k) ? status.errors[k] : undefined
  }

  function clearDraft() {
    setPhase("edit")
    setDatasetForm(emptyDataset())
    setModelForm(emptyModel())
    setDatasetFile(null)
    setModelFile(null)
    setTouched(new Set())
    setAttempted(false)
    setRegError(null)
    setCardError(null)
  }

  /** 1단계 「이 항목으로 계속」. 다른 Instance 면 적던 칸을 비우고 시작한다. */
  function pick(next: PickedHub) {
    if (next.item.instance_key !== draftKey) {
      clearDraft()
      // AAS Labeled 에 Classification · Regression 가운데 하나만 채워져 있으면 그것을 미리 고른다. 알 수 없으면 비워 둔다.
      setModelForm({ ...emptyModel(), task: TASK_OF_PROBLEM[aasProblem(next.environment)] ?? "" })
      void fetchHubDataset(next.item.instance_key)
    }
    setDraftKey(next.item.instance_key)
    setPicked(next)
    window.scrollTo({ top: 0, behavior: "smooth" })
  }

  function jump(g: Group, key: string) {
    const el = document.getElementById(fieldId(g, key))
    if (!el) return
    el.scrollIntoView({ block: "center", behavior: "smooth" })
    el.focus({ preventScroll: true })
  }

  // 3단계 「고치러 가기」: 2단계를 그린 다음에 그 칸으로 간다.
  const [fix, setFix] = useState<[Group, string] | null>(null)
  useEffect(() => {
    if (!fix || phase !== "edit") return
    jump(fix[0], fix[1])
    setFix(null)
  }, [fix, phase])
  function goFix(field: MissingKey) {
    setRegError(null)
    setPhase("edit")
    setFix(FIX_FIELD[field] ?? null)
  }

  function goReview() {
    if (!fieldsReady) {
      setAttempted(true)
      const first = groups.find((g) => g.missing.length)
      if (first) jump(first.group, first.missing[0].key)
      return
    }
    if (!gate.ok) return
    setPhase("review")
    window.scrollTo({ top: 0, behavior: "smooth" })
  }

  /** 등록: 허브 인스턴스 번호 + 모델 묶음 + AAS 추론 칸 + 화면 값 → RegistryEngine. 끝나면 결과 화면으로 간다. */
  async function register() {
    if (!picked || !fieldsReady || !gate.ok || !modelFile || !liveInference || !liveInference.ok || submitting) return
    setSubmitting(true)
    setRegError(null)
    // registry 0267: .zip 이면 그대로, 모델 파일 하나면 데이터셋 첫 줄로 기준 입력을 채운 엔진 묶음을 짓는다.
    const body = liveInference.body
    const built = isZipName(modelFile.name) || !tableFile
      ? { ok: true as const, file: await toModelBundle(modelFile) }
      : await bundleFromDataset({
          model: modelFile,
          dataset: tableFile,
          target: body.output_target.value,
          problem: body.problem.value,
          classValues: body.class_values.value,
          aasTool,
          inputColumns: datasetHead?.ok ? inputColumns : null,
          inputOrder,
        })
    if (!built.ok) {
      setSubmitting(false)
      setRegError(built.error)
      return
    }
    // 데이터셋 파일이 있으면 먼저 올리고 그 지문을 등록 요청에 싣는다(학습 데이터셋으로 이어짐).
    const r = await uploadThenRegister(tableFile, (datasetSha256) =>
      registerModel({
        hubInstanceKey: String(picked.item.instance_key),
        modelName: modelForm.title.trim(),
        taskType: modelForm.task,
        pythonVersion: "",
        bundle: built.file,
        inferenceFields: body,
        datasetTitle: datasetForm.title.trim(),
        datasetSha256,
        modelSummary: modelForm.summary.trim(),
        modelKeywords: modelForm.keywords,
        visibility: VISIBILITY_VALUE[modelForm.visibility],
      }),
    )
    if (!r.ok) {
      setSubmitting(false)
      setRegError(r.error)
      return
    }
    const versionId = r.data.ai_model_version_id
    // 데이터셋 개요 · 키워드 · 공개 범위 · 데이터 카테고리는 등록 뒤 따로 저장한다(ai_dataset.description · tags · license · data_category).
    const card = await saveDatasetCard(versionId, {
      summary: datasetForm.summary.trim(),
      keywords: datasetForm.keywords,
      visibility: VISIBILITY_VALUE[datasetForm.visibility],
      data_category: datasetForm.dataCategory,
    })
    if (!card.ok) {
      setCardError({ versionId, error: card.error })
      return
    }
    // 「자산 검증」 은 결과 화면이 엔진의 추론 준비 검사로 보여 준다. 넘어가는 동안 등록 중 화면을 둔다.
    router.push(`/register/result/${versionId}`)
  }

  const current = !picked ? 0 : phase === "edit" ? 1 : 2

  return (
    <div className="flex flex-col gap-6">
      <RegisterHeader current={current} />

      {!picked && !hub.opened ? (
        // 아직 아무 AAS 도 열지 않음: 목록을 넓게. 「가져오기」 를 누르면 아래 두 칸 화면으로 바뀐다.
        <nav aria-label="내 Instance 목록" className="mx-auto flex w-full max-w-5xl flex-col gap-4">
          <h2 className="text-base font-semibold text-muted-foreground">내 Instance 목록</h2>
          <HubList wide query={hub.query} view={hub.list} openKey={null} fetchedKey={null} onQuery={hub.type} onFetch={hub.open} onRetry={hub.retryList} />
        </nav>
      ) : (
      <div className="grid gap-6 lg:grid-cols-[300px_minmax(0,1fr)]">
        <nav aria-label="내 Instance 목록" className="flex flex-col gap-4 duration-300 animate-in fade-in lg:sticky lg:top-24 lg:self-start">
          <h2 className="text-base font-semibold text-muted-foreground">내 Instance 목록</h2>
          {picked ? (
            <>
              <ul className="flex flex-col gap-2">
                <HubRow item={picked.item} open fetched />
              </ul>
              <button
                type="button"
                onClick={() => setPicked(null)}
                disabled={phase === "review" || submitting}
                className="inline-flex items-center gap-1.5 self-start rounded-lg px-3 py-2 text-sm font-semibold text-muted-foreground hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-50"
              >
                <RotateCcw aria-hidden className="size-3.5" /> 다른 Instance 고르기
              </button>
            </>
          ) : (
            <HubList
              query={hub.query}
              view={hub.list}
              openKey={hub.opened?.item.instance_key ?? null}
              fetchedKey={hub.opened?.view.kind === "ok" ? hub.opened.item.instance_key : null}
              onQuery={hub.type}
              onFetch={hub.open}
              onRetry={hub.retryList}
            />
          )}
        </nav>

        {!picked ? (
          hub.opened ? (
            <div className="min-w-0 duration-300 animate-in fade-in slide-in-from-right-8">
              <HubTree item={hub.opened.item} view={hub.opened.view} onRetry={() => hub.opened && hub.open(hub.opened.item)} onContinue={pick} />
            </div>
          ) : null
        ) : (
          <section aria-labelledby="ws-title" className="flex min-w-0 flex-col gap-6">
            <InstanceSummary facts={instanceFacts(picked.item, picked.environment)} />

            {cardError ? (
              <div className="flex flex-col gap-4 rounded-2xl bg-card p-6 ring-1 ring-border md:p-8" role="alert">
                <div className="flex flex-col gap-1">
                  <h3 className="text-2xl font-bold">등록은 됐지만 데이터셋 정보 일부를 저장하지 못했어요</h3>
                  <p className="text-[15px] text-muted-foreground">데이터셋 개요 · 키워드 · 공개 범위가 저장되지 않았어요. ({cardError.error.message})</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      const again = await saveDatasetCard(cardError.versionId, {
                        summary: datasetForm.summary.trim(),
                        keywords: datasetForm.keywords,
                        visibility: VISIBILITY_VALUE[datasetForm.visibility],
                        data_category: datasetForm.dataCategory,
                      })
                      if (again.ok) router.push(`/register/result/${cardError.versionId}`)
                      else setCardError({ versionId: cardError.versionId, error: again.error })
                    }}
                    className="h-11 rounded-lg bg-primary px-5 text-[15px] font-semibold text-primary-foreground hover:bg-primary/90"
                  >
                    다시 저장하기
                  </button>
                  <button
                    type="button"
                    onClick={() => router.push(`/register/result/${cardError.versionId}`)}
                    className="h-11 rounded-lg border border-border bg-card px-5 text-[15px] font-semibold hover:bg-muted"
                  >
                    저장 없이 결과 보기
                  </button>
                </div>
              </div>
            ) : submitting ? (
              <div className="flex items-center gap-4 rounded-2xl bg-card p-6 ring-1 ring-border md:p-8" aria-live="polite">
                <Loader2 aria-hidden className="size-8 animate-spin text-primary" />
                <div className="flex flex-col gap-1">
                  <h3 className="text-2xl font-bold">등록하고 있어요</h3>
                  <p className="text-[15px] text-muted-foreground">파일을 올리고 등록이 끝나면 결과 화면에서 자산 검증을 이어서 볼 수 있어요.</p>
                </div>
              </div>
            ) : phase === "edit" ? (
              <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
                <div className="flex min-w-0 flex-col gap-6">
                  <CompletionStrip groups={groups} attempted={attempted} gate={fieldsReady ? gate : { ok: true }} onJump={jump} className="xl:hidden" />

                  <GroupCard group="dataset" done={groups[0].done} total={groups[0].total}>
                    <TextField
                      className="md:col-span-2"
                      id={fieldId("dataset", "title")}
                      label="제목"
                      value={datasetForm.title}
                      placeholder="데이터셋 제목을 입력해 주세요"
                      error={err("dataset", "title")}
                      locked={!!reuse}
                      onBlur={() => touch("dataset", "title")}
                      onChange={(title) => setDatasetForm({ ...typedDataset, title })}
                    />
                    {reuse ? (
                      <div className="md:col-span-2">
                        <DatasetReuseNotice reuse={reuse} />
                      </div>
                    ) : null}
                    <div className="md:col-span-2">
                      <FileField
                        id={fieldId("dataset", "file")}
                        label="데이터셋 파일"
                        accept={DATASET_ACCEPT}
                        file={datasetFile}
                        error={datasetFileError ?? err("dataset", "file")}
                        onChange={(f) => {
                          setDatasetFile(f)
                          touch("dataset", "file")
                        }}
                      />
                    </div>
                    <HubDatasetLine got={hubDataset} current={datasetFile} onChoose={(name) => void fetchHubDataset(picked.item.instance_key, name)} />
                    <ExcelSheetLine excel={excel} mismatch={datasetRead?.state === "read" && datasetRead.verdict.tone === "fail"} converted={converted} told={!!datasetFileError} onChoose={chooseSheet} />
                    {datasetRead ? (
                      <div className="md:col-span-2">
                        <DatasetRead view={datasetRead} told={!!datasetFileError} />
                      </div>
                    ) : null}
                    <SelectField
                      className="md:col-span-2"
                      id={fieldId("dataset", "dataCategory")}
                      label="데이터 카테고리"
                      value={datasetForm.dataCategory}
                      options={DATA_CATEGORIES}
                      labelOf={dataCategoryLabel}
                      error={err("dataset", "dataCategory")}
                      onBlur={() => touch("dataset", "dataCategory")}
                      onChange={(dataCategory) => setDatasetForm({ ...typedDataset, dataCategory })}
                    />
                    <SummaryField
                      className="md:col-span-2"
                      id={fieldId("dataset", "summary")}
                      value={datasetForm.summary}
                      placeholder="어떤 데이터이고 어디에 쓰는지 적어 주세요"
                      error={err("dataset", "summary")}
                      onBlur={() => touch("dataset", "summary")}
                      onChange={(summary) => setDatasetForm({ ...typedDataset, summary })}
                    />
                    <KeywordField
                      id={fieldId("dataset", "keywords")}
                      value={datasetForm.keywords}
                      error={err("dataset", "keywords")}
                      onBlur={() => touch("dataset", "keywords")}
                      onChange={(keywords) => setDatasetForm({ ...typedDataset, keywords })}
                    />
                    <VisibilityField id={fieldId("dataset", "visibility")} value={datasetForm.visibility} onChange={(visibility) => setDatasetForm({ ...typedDataset, visibility })} />
                  </GroupCard>

                  <GroupCard group="model" done={groups[1].done} total={groups[1].total}>
                    <TextField
                      className="md:col-span-2"
                      id={fieldId("model", "title")}
                      label="제목"
                      value={modelForm.title}
                      placeholder="모델 제목을 입력해 주세요"
                      error={err("model", "title")}
                      onBlur={() => touch("model", "title")}
                      onChange={(title) => setModelForm({ ...modelForm, title })}
                    />
                    <div className="flex flex-col gap-4 md:col-span-2">
                      {facts ? <LanguageNotice language={facts.language} fileName={servedFileName(modelFile?.name, modelRead?.facts)} /> : null}
                      <FileField
                        id={fieldId("model", "file")}
                        label="모델 파일"
                        accept={MODEL_FILE_ACCEPT}
                        file={modelFile}
                        error={modelFileError ?? err("model", "file")}
                        hint="학습된 단일 모델 파일(.cbm · .pkl · .onnx · .pt 등) 또는 모델 패키지(.zip)를 올려 주세요."
                        onChange={(f) => {
                          setModelFile(f)
                          touch("model", "file")
                        }}
                      />
                      {facts ? <ModelAutoCheck scope={picked.item.instance_key} read={modelRead} facts={facts} head={datasetHead} headPending={!!datasetFile && !datasetHead} target={liveTarget} chosenProblem={fileProblem} /> : null}
                    </div>
                    <SelectField
                      className="md:col-span-2"
                      id={fieldId("model", "task")}
                      label="모델 역할"
                      value={modelForm.task}
                      options={TASK_TYPES}
                      labelOf={taskLabel}
                      note={aasTask && modelForm.task === aasTask ? "AAS 데이터셋 정보(Labeled)에서 추출한 값이에요. 필요하면 바꿀 수 있어요." : undefined}
                      error={err("model", "task")}
                      onBlur={() => touch("model", "task")}
                      onChange={(task) => setModelForm({ ...modelForm, task })}
                    />
                    <SummaryField
                      className="md:col-span-2"
                      id={fieldId("model", "summary")}
                      value={modelForm.summary}
                      placeholder="무엇을 판단하는 모델이고 어디에 쓰는지 적어 주세요"
                      error={err("model", "summary")}
                      onBlur={() => touch("model", "summary")}
                      onChange={(summary) => setModelForm({ ...modelForm, summary })}
                    />
                    <KeywordField
                      id={fieldId("model", "keywords")}
                      value={modelForm.keywords}
                      error={err("model", "keywords")}
                      onBlur={() => touch("model", "keywords")}
                      onChange={(keywords) => setModelForm({ ...modelForm, keywords })}
                    />
                    <VisibilityField id={fieldId("model", "visibility")} value={modelForm.visibility} onChange={(visibility) => setModelForm({ ...modelForm, visibility })} />
                    <div className="md:col-span-2">
                      <ServingPackage scope={picked.item.instance_key} draft={{ path: pathOfFile(modelFile), modelFile, datasetFile, inputFile: null, answerFile: null }} check={plan.check} read={modelRead} />
                    </div>
                  </GroupCard>

                  <StatusPanel groups={groups} attempted={attempted} gate={fieldsReady ? gate : { ok: true }} onReview={goReview} onJump={jump} className="flex xl:hidden" />
                </div>
                <StatusPanel groups={groups} attempted={attempted} gate={fieldsReady ? gate : { ok: true }} onReview={goReview} onJump={jump} className="hidden xl:sticky xl:top-24 xl:flex" />
              </div>
            ) : (
              <ReviewPanel
                summaries={{
                  dataset: {
                    fields: [
                      { label: "제목", value: datasetForm.title.trim(), span: true },
                      { label: "데이터 카테고리", value: dataCategoryLabel(datasetForm.dataCategory), span: true },
                      { label: "개요", value: datasetForm.summary.trim(), span: true },
                      { label: "키워드", value: datasetForm.keywords.join(", ") },
                      { label: "공개 범위", value: datasetForm.visibility },
                    ],
                    file: datasetFile ? `${datasetFile.name} · ${formatSize(datasetFile.size)}${excel?.read?.ok ? ` · 시트 〈${excel.sheets[excel.sheet]}〉` : ""}` : undefined,
                  },
                  model: {
                    fields: [
                      { label: "제목", value: modelForm.title.trim(), span: true },
                      { label: "모델 역할", value: taskLabel(modelForm.task), span: true },
                      { label: "개요", value: modelForm.summary.trim(), span: true },
                      { label: "키워드", value: modelForm.keywords.join(", ") },
                      { label: "공개 범위", value: modelForm.visibility },
                    ],
                    file: modelFile ? `${modelFile.name} · ${formatSize(modelFile.size)}` : undefined,
                  },
                }}
                regError={regError}
                notices={<RegisterNotices notices={notices} onFix={goFix} />}
                onEdit={() => {
                  setRegError(null)
                  setPhase("edit")
                }}
                onRegister={register}
              />
            )}
          </section>
        )}
      </div>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* 오른쪽: 작성 현황 · 검토                                            */
/* ------------------------------------------------------------------ */

function Progress({ done, total }: { done: number; total: number }) {
  const ready = done === total
  return (
    <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} aria-label="필수 항목 진행">
      <div className={cn("h-full rounded-full transition-all", ready ? "bg-success" : "bg-primary")} style={{ width: `${Math.max((done / total) * 100, 4)}%` }} />
    </div>
  )
}

type StatusProps = {
  groups: GroupStatus[]
  attempted: boolean
  gate: Gate
  onJump: (g: Group, key: string) => void
  className?: string
}

const totals = (groups: GroupStatus[]) => ({
  done: groups.reduce((n, g) => n + g.done, 0),
  total: groups.reduce((n, g) => n + g.total, 0),
})

/** 등록 조건이 막힌 까닭(칸을 다 채운 뒤에만 보인다). */
function GateNotice({ gate }: { gate: Gate }) {
  if (gate.ok) return null
  return (
    <p className="flex items-start gap-2 rounded-lg bg-warning/10 px-3 py-2.5 text-sm leading-relaxed text-warning-strong">
      <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0" />
      {gate.reason}
    </p>
  )
}

function CompletionStrip({ groups, attempted, gate, onJump, className }: StatusProps) {
  const { done, total } = totals(groups)
  const missing = groups.flatMap((g) => g.missing.map((m) => ({ group: g.group, key: m.key, name: `${GROUP_LABEL[g.group]} · ${m.label}` })))
  const ready = missing.length === 0
  return (
    <div className={cn("flex flex-col gap-3 rounded-2xl bg-card p-5 ring-1 ring-border", className)}>
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-lg font-bold tabular-nums" aria-live="polite">
          필수 항목 {done}/{total}개 완료
        </p>
        <span className={cn("text-sm font-medium", ready && gate.ok ? "text-success" : "text-muted-foreground")}>
          {!ready ? `${missing.length}개 남음` : gate.ok ? "검토할 수 있어요" : "등록 조건 확인 필요"}
        </span>
      </div>
      <Progress done={done} total={total} />
      {missing.length ? (
        <ul aria-label="남은 항목" className="flex flex-wrap gap-2">
          {missing.map((m) => (
            <li key={`${m.group}-${m.key}`}>
              <button
                type="button"
                onClick={() => onJump(m.group, m.key)}
                className={cn("rounded-full border px-3 py-1 text-sm font-medium hover:bg-muted", attempted ? "border-destructive/50 text-destructive" : "border-border")}
              >
                {m.name}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <GateNotice gate={gate} />
    </div>
  )
}

function StatusPanel({ groups, attempted, gate, onReview, onJump, className }: StatusProps & { onReview: () => void }) {
  const { done, total } = totals(groups)
  const ready = done === total && gate.ok
  return (
    <aside aria-label="작성 현황과 등록" className={cn("flex-col gap-5 rounded-2xl bg-card p-5 ring-1 ring-border md:p-6", className)}>
      <div className="flex flex-col gap-2">
        <p className="text-sm font-semibold text-muted-foreground">작성 현황</p>
        <p className="text-xl font-bold tabular-nums" aria-live="polite">
          필수 항목 {done}/{total}개 완료
        </p>
        <Progress done={done} total={total} />
      </div>

      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-1">
        {groups.map((g) => {
          const Icon = GROUP_ICON[g.group]
          return (
            <div key={g.group} className="flex flex-col gap-1.5">
              <p className="flex items-center justify-between gap-2 text-sm font-semibold">
                <span className="flex items-center gap-1.5">
                  <Icon aria-hidden className="size-4 text-muted-foreground" />
                  {GROUP_LABEL[g.group]} 정보
                </span>
                <span className={cn("tabular-nums", g.done === g.total ? "text-success" : "text-muted-foreground")}>
                  {g.done}/{g.total}
                </span>
              </p>
              <ul className="flex flex-col">
                {requiredFields(g.group).map((f) => {
                  const ok = !g.errors[f.key]
                  return (
                    <li key={f.key}>
                      <button type="button" onClick={() => onJump(g.group, f.key)} className="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-[15px] hover:bg-muted">
                        {ok ? (
                          <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-success text-success-foreground">
                            <Check aria-hidden className="size-3" />
                          </span>
                        ) : (
                          <span aria-hidden className={cn("size-5 shrink-0 rounded-full border-2", attempted ? "border-destructive" : "border-border")} />
                        )}
                        <span className={cn("min-w-0 truncate", ok ? "text-muted-foreground" : "font-medium", !ok && attempted && "text-destructive")}>
                          {f.key === "file" ? `${f.label} 올리기` : f.label}
                        </span>
                        <span className="sr-only">{ok ? " 완료" : " 남음"}</span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            </div>
          )
        })}
      </div>

      <div className="flex flex-col gap-3 border-t border-border pt-5">
        <GateNotice gate={gate} />
        <button
          type="button"
          onClick={onReview}
          aria-disabled={!ready}
          className={cn("h-12 w-full rounded-lg px-6 text-base font-semibold", ready ? "bg-primary text-primary-foreground hover:bg-primary/90" : "bg-muted text-muted-foreground hover:bg-muted/80")}
        >
          다음: 등록 내용 확인하기 →
        </button>
      </div>
    </aside>
  )
}

type Summary = { fields: { label: string; value: string; span?: boolean }[]; file?: string }

function SummaryList({ items }: { items: Summary["fields"] }) {
  return (
    <dl className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
      {items.map((it) => (
        <div key={it.label} className={cn("flex min-w-0 flex-col gap-0.5", it.span && "sm:col-span-2")}>
          <dt className="text-sm text-muted-foreground">{it.label}</dt>
          <dd className="break-all text-[15px] font-medium leading-relaxed text-pretty">{it.value || "—"}</dd>
        </div>
      ))}
    </dl>
  )
}

function ReviewPanel({
  summaries,
  regError,
  notices,
  onEdit,
  onRegister,
}: {
  summaries: Record<Group, Summary>
  regError: RegError | null
  notices: React.ReactNode
  onEdit: () => void
  onRegister: () => void
}) {
  return (
    <div className="flex flex-col gap-6 rounded-2xl bg-card p-6 ring-1 ring-border md:p-8">
      <div className="flex flex-col gap-1">
        <h3 className="text-xl font-semibold">이대로 등록할까요?</h3>
        <p className="text-[15px] text-muted-foreground">등록하기를 누르면 아래 정보로 자산 검증이 시작돼요. 자산 검증이 완료되면 AI 학습 조합 메뉴에서 해당 AI 자산을 볼 수 있어요.</p>
      </div>
      {notices}
      <div className="grid gap-6 xl:grid-cols-2">
        {GROUPS.map((g) => {
          const sum = summaries[g]
          const Icon = GROUP_ICON[g]
          return (
            <div key={g} className="flex min-w-0 flex-col gap-4 rounded-xl bg-muted/40 p-5">
              <h4 className="flex items-center gap-2 text-lg font-semibold">
                <Icon aria-hidden className="size-4 text-primary" /> {GROUP_LABEL[g]} 정보
              </h4>
              <SummaryList items={sum.fields} />
              <p className="mt-auto flex items-center gap-2 rounded-lg bg-card px-3 py-2.5 text-[15px]">
                {sum.file ? <Check aria-hidden className="size-4 shrink-0 text-success" /> : <span aria-hidden className="size-4 shrink-0" />}
                <span className="shrink-0 font-semibold">올릴 파일</span>
                <span className="min-w-0 truncate">{sum.file ?? "없음 (선택)"}</span>
              </p>
            </div>
          )
        })}
      </div>
      {regError ? (
        <Alert variant="destructive">
          <AlertTriangle />
          <AlertTitle>등록하지 못했어요.</AlertTitle>
          <AlertDescription>{regErrorText(regError)}</AlertDescription>
        </Alert>
      ) : null}
      <div className="flex flex-col gap-4 border-t border-border pt-5 md:flex-row md:items-center md:justify-between">
        <button type="button" onClick={onEdit} className="inline-flex items-center gap-2 self-start rounded-lg px-4 py-3 text-[15px] font-semibold hover:bg-muted">
          <ArrowLeft aria-hidden className="size-4" /> <Pencil aria-hidden className="size-4" /> 수정하기
        </button>
        <button type="button" onClick={onRegister} className="h-12 rounded-lg bg-accent px-6 text-base font-semibold text-accent-foreground hover:bg-accent/85">
          등록하기
        </button>
      </div>
    </div>
  )
}
