"use client"

// AI 자산 등록. 화면 배치는 ver2(왼쪽 Instance 목록 · 오른쪽 작성 영역 · 작성 현황 · 검토)이고,
// 값은 모두 실제로 읽고 보낸다: 허브 목록 · AAS(RegistryEngine 중계) → 화면 칸 → 파일 묶음 · 올리기 → registerModel → 데이터셋 글(dataset-card).
// 사람이 고르는 칸(데이터 카테고리 · 적용 Task)은 비워 두고 AAS 값을 안내로만 보여 준다 — 한 번 더 확인받는 칸이다.
// 「자산 검증」 은 등록 뒤 결과 화면(/register/result/[versionId])이 엔진의 실제 검사로 보여 준다.
import { AlertTriangle, ArrowLeft, Check, Loader2, Lock, Pencil, RotateCcw, Search } from "lucide-react"
import { useRouter } from "next/navigation"
import { useEffect, useMemo, useState } from "react"

import { EmptyState, LoadingState } from "@/components/states"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { InputColumnPicker } from "@/components/registry-engine/register/input-column-picker"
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
import type { AasEnvironment } from "@/lib/aas/aas-types"
import { analyzeAas, extractDatasetMeta, extractModelMeta } from "@/lib/aas/extract-metadata"
import { aasProblem, aasTarget, inferenceFromAas } from "@/lib/api/registry-engine"
import { isZipName, toModelBundle } from "@/lib/api/model-bundle"
import { registerModel, saveDatasetCard, type RegError } from "@/lib/register/client"
import { getHubEnvironment, listHubInstances, type HubItem } from "@/lib/register/hub-client"
import { labelsFromDataset, PCB_DEFAULT_PROBLEM, TASK_OF_PROBLEM, type DatasetLabels } from "@/lib/register/pcb-defaults"
import { uploadThenRegister } from "@/lib/register/upload-then-register"
import { bundleFromDataset } from "@/lib/register/v1-bundle"
import { readDatasetHead, type DatasetHead } from "@/lib/register/bundle/auto-input"
import { aasInputNames, columnChoices, defaultPick, pickNotes } from "@/lib/register/bundle/input-columns"
import {
  DATA_CATEGORIES,
  DATASET_ACCEPT,
  MODEL_FILE_ACCEPT,
  VISIBILITY_VALUE,
  TASK_TYPES,
  dataCategoryFromFileType,
  emptyDataset,
  emptyModel,
  requiredFields,
  validateDataset,
  validateModel,
  type DatasetForm,
  type FieldErrors,
  type ModelForm,
} from "@/lib/works/register-fields"
import { cn } from "@/lib/utils"

const STEPS = ["Instance 선택", "자산 정보 입력", "검토 및 등록", "자산 검증"]
const GROUPS: Group[] = ["dataset", "model"]

type Picked = { item: HubItem; env: AasEnvironment }
type Gate = { ok: true } | { ok: false; reason: string }
type GroupStatus = { group: Group; errors: FieldErrors; done: number; total: number; missing: { key: string; label: string }[] }

function groupStatus(group: Group, errors: FieldErrors): GroupStatus {
  const fields = requiredFields(group)
  const missing = fields.filter((f) => errors[f.key])
  return { group, errors, done: fields.length - missing.length, total: fields.length, missing }
}

const dateText = (v: string | null) => (v ? v.slice(0, 10) : "—")

/* ------------------------------------------------------------------ */
/* Main                                                                */
/* ------------------------------------------------------------------ */

/** RegistryEngine 연결이 전제다. 연결이 없으면 서버 페이지(app/register/page.tsx)가 이 화면 대신 안내를 보인다. */
export function RegisterWorkflow() {
  const router = useRouter()
  const [picked, setPicked] = useState<Picked | null>(null)
  const [phase, setPhase] = useState<"edit" | "review">("edit")
  const [datasetForm, setDatasetForm] = useState<DatasetForm>(emptyDataset)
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
  const [pickedColumns, setPickedColumns] = useState<string[]>([])

  const env = picked?.env ?? null

  /* AAS 에서 데이터셋 · 모델 서브모델을 찾아 읽기 전용 값을 꺼낸다. */
  const analysis = useMemo(() => (env ? analyzeAas(env) : null), [env])
  const datasetMeta = useMemo(() => {
    const sm = analysis?.submodels.find((s) => s.autoKind === "dataset")?.submodel
    return sm ? extractDatasetMeta(sm) : {}
  }, [analysis])
  const modelMeta = useMemo(() => {
    const sm = analysis?.submodels.find((s) => s.autoKind === "model")?.submodel
    return sm ? extractModelMeta(sm) : {}
  }, [analysis])
  // AAS 파일 형식으로 정한 카테고리 — 「데이터 카테고리」 칸의 안내로만 쓴다.
  const aasCategory = dataCategoryFromFileType(datasetMeta.fileType || "")

  // 등록 조건: AAS 에서 추론 칸을 다 채울 수 있어야 한다(분류 값은 데이터셋 파일에서 읽는다).
  const liveTarget = env ? aasTarget(env) : ""
  const liveInference = env
    ? inferenceFromAas(env, datasetLabels?.ok ? { problem: PCB_DEFAULT_PROBLEM, classValues: datasetLabels.classValues } : undefined)
    : null
  // AAS 문제 종류(없으면 PCB 기본값)에 맞는 Task — 「적용 Task」 칸의 안내로만 쓴다(사람이 골라 확인한다).
  const aasTask = env ? TASK_OF_PROBLEM[aasProblem(env) || PCB_DEFAULT_PROBLEM] ?? "" : ""

  // registry 0267: 데이터셋 파일을 고르면 AAS 의 맞히는 열을 그 머리에서 찾아 분류 값을 읽는다(pcb-defaults).
  useEffect(() => {
    if (!datasetFile) {
      setDatasetLabels(null)
      return
    }
    let alive = true
    labelsFromDataset(datasetFile, liveTarget).then((r) => {
      if (alive) setDatasetLabels(r)
    })
    return () => {
      alive = false
    }
  }, [datasetFile, liveTarget])

  // 데이터셋 파일을 고르면 앞 줄을 읽어 열 목록을 만들고, AAS 입력과 같은 숫자 열을 처음 값으로 고른다.
  const liveAasInputs = useMemo(() => (env ? aasInputNames(env) : []), [env])
  useEffect(() => {
    if (!datasetFile) {
      setDatasetHead(null)
      setPickedColumns([])
      return
    }
    let alive = true
    readDatasetHead(datasetFile, liveTarget).then((head) => {
      if (!alive) return
      setDatasetHead(head)
      setPickedColumns(head.ok ? defaultPick(columnChoices(head, liveAasInputs)) : [])
    })
    return () => {
      alive = false
    }
  }, [datasetFile, liveTarget, liveAasInputs])
  const columnList = datasetHead?.ok ? columnChoices(datasetHead, liveAasInputs) : []
  const recommendedColumns = defaultPick(columnList)
  const columnNotes = pickNotes(columnList, pickedColumns, liveAasInputs)
  const singleModelFile = !!modelFile && !isZipName(modelFile.name)
  // 모델 파일 하나로 올리는 길에서만 고른 열이 쓰인다(.zip 묶음은 자기 기준 입력을 가진다).
  const showColumnPicker = datasetHead?.ok === true && !(modelFile && isZipName(modelFile.name))

  /* 필수 칸 · 등록 조건 */
  const groups = [groupStatus("dataset", validateDataset(datasetForm, datasetFile)), groupStatus("model", validateModel(modelForm, modelFile))]
  const fieldsReady = groups.every((g) => g.missing.length === 0)
  // 칸을 다 채운 뒤에도 등록을 막는 까닭(파일 조합 · 열 선택 · AAS 추론 정보). 모델 파일 형식은 칸 오류로 먼저 보인다.
  const gate: Gate = singleModelFile && !datasetFile
    ? { ok: false, reason: "모델 파일 하나로 올릴 때는 데이터셋 파일(CSV)을 함께 골라야 해요. 첫 줄로 기준 입력을 채웁니다." }
    : singleModelFile && datasetHead?.ok && pickedColumns.length === 0
      ? { ok: false, reason: "데이터셋 파일에서 모델 입력으로 쓸 열을 하나 이상 골라 주세요." }
      : datasetLabels && !datasetLabels.ok
        ? { ok: false, reason: datasetLabels.reason }
        : liveInference && !liveInference.ok
          ? { ok: false, reason: liveInference.reason }
          : { ok: true }

  const showError = (g: Group, k: string) => attempted || touched.has(`${g}.${k}`)
  const touch = (g: Group, k: string) => setTouched((prev) => (prev.has(`${g}.${k}`) ? prev : new Set(prev).add(`${g}.${k}`)))
  const err = (g: Group, k: string) => {
    const status = groups.find((s) => s.group === g)!
    return showError(g, k) ? status.errors[k] : undefined
  }

  function reset() {
    setPicked(null)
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

  function jump(g: Group, key: string) {
    const el = document.getElementById(fieldId(g, key))
    if (!el) return
    el.scrollIntoView({ block: "center", behavior: "smooth" })
    el.focus({ preventScroll: true })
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
    const built = isZipName(modelFile.name) || !datasetFile
      ? { ok: true as const, file: await toModelBundle(modelFile) }
      : await bundleFromDataset({
          model: modelFile,
          dataset: datasetFile,
          target: body.output_target.value,
          problem: body.problem.value,
          classValues: body.class_values.value,
          aasTool: modelMeta.framework ?? "",
          inputColumns: datasetHead?.ok ? pickedColumns : null,
        })
    if (!built.ok) {
      setSubmitting(false)
      setRegError(built.error)
      return
    }
    // 데이터셋 파일이 있으면 먼저 올리고 그 지문을 등록 요청에 싣는다(학습 데이터셋으로 이어짐).
    const r = await uploadThenRegister(datasetFile, (datasetSha256) =>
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
    // 데이터셋 개요 · 키워드 · 공개 범위는 등록 뒤 따로 저장한다(ai_dataset.description · tags).
    const card = await saveDatasetCard(versionId, {
      summary: datasetForm.summary.trim(),
      keywords: datasetForm.keywords,
      visibility: VISIBILITY_VALUE[datasetForm.visibility],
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
      <header className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-col gap-1.5">
          <h1 className="text-2xl font-bold tracking-tight text-balance md:text-3xl">AI 자산 등록</h1>
          <p className="text-[15px] leading-relaxed text-muted-foreground text-pretty">ezAAS Model Hub에서 작성한 Instance를 가져와 AI 자산으로 등록해요.</p>
        </div>
        <ol aria-label="등록 순서" className="flex flex-wrap items-center gap-x-1 gap-y-2 text-sm">
          {STEPS.map((t, i) => {
            const done = i < current
            const active = i === current
            return (
              <li key={t} className="flex items-center gap-1" aria-current={active ? "step" : undefined}>
                {i > 0 ? (
                  <span aria-hidden className="px-1 text-muted-foreground">
                    →
                  </span>
                ) : null}
                <span
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 font-medium",
                    active ? "bg-primary text-primary-foreground" : done ? "bg-success/10 text-success" : "bg-muted text-muted-foreground",
                  )}
                >
                  {done ? <Check aria-hidden className="size-3.5" /> : <span className="tabular-nums">{i + 1}</span>}
                  {t}
                </span>
              </li>
            )
          })}
        </ol>
      </header>

      <div className="grid gap-6 lg:grid-cols-[300px_minmax(0,1fr)]">
        <InstanceList picked={picked?.item ?? null} locked={phase === "review" || submitting} onPick={(item, e) => {
          reset()
          setPicked({ item, env: e })
        }} onChange={reset} />

        {!picked ? (
          <div className="flex min-h-64 flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-border bg-card p-8 text-center">
            <p className="text-lg font-semibold">등록할 Instance를 골라 주세요</p>
            <p className="text-[15px] text-muted-foreground">왼쪽 목록에서 「가져오기」를 누르면 AAS 정보를 읽어 등록 칸을 채워요.</p>
          </div>
        ) : (
          <section aria-labelledby="ws-title" className="flex min-w-0 flex-col gap-6">
            <InstanceSummary item={picked.item} author={modelMeta.author || datasetMeta.author || ""} version={modelMeta.version || ""} />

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
                      placeholder="예: PCB 에칭 공정 데이터 2026-11"
                      error={err("dataset", "title")}
                      onBlur={() => touch("dataset", "title")}
                      onChange={(title) => setDatasetForm({ ...datasetForm, title })}
                    />
                    <div className="flex flex-col gap-4 md:col-span-2">
                      <FileField
                        id={fieldId("dataset", "file")}
                        label="데이터셋 파일"
                        accept={DATASET_ACCEPT}
                        file={datasetFile}
                        error={err("dataset", "file")}
                        hint="CSV 파일이면 모델 파일 하나로 올릴 때 첫 줄로 기준 입력을 채워요."
                        onChange={(f) => {
                          setDatasetFile(f)
                          touch("dataset", "file")
                        }}
                      />
                      {showColumnPicker && (
                        <InputColumnPicker
                          choices={columnList}
                          picked={pickedColumns}
                          onChange={setPickedColumns}
                          target={liveTarget}
                          recommended={recommendedColumns}
                          notes={columnNotes}
                        />
                      )}
                    </div>
                    <SelectField
                      className="md:col-span-2"
                      id={fieldId("dataset", "dataCategory")}
                      label="데이터 카테고리"
                      value={datasetForm.dataCategory}
                      options={DATA_CATEGORIES}
                      hint={datasetMeta.fileType ? `Model Hub에는 파일 형식이 ${datasetMeta.fileType}(${aasCategory})로 적혀 있어요.` : undefined}
                      error={err("dataset", "dataCategory")}
                      onBlur={() => touch("dataset", "dataCategory")}
                      onChange={(dataCategory) => setDatasetForm({ ...datasetForm, dataCategory })}
                    />
                    <SummaryField
                      className="md:col-span-2"
                      id={fieldId("dataset", "summary")}
                      value={datasetForm.summary}
                      placeholder="어떤 데이터이고 어디에 쓰는지 적어 주세요"
                      error={err("dataset", "summary")}
                      onBlur={() => touch("dataset", "summary")}
                      onChange={(summary) => setDatasetForm({ ...datasetForm, summary })}
                    />
                    <KeywordField
                      id={fieldId("dataset", "keywords")}
                      value={datasetForm.keywords}
                      error={err("dataset", "keywords")}
                      onBlur={() => touch("dataset", "keywords")}
                      onChange={(keywords) => setDatasetForm({ ...datasetForm, keywords })}
                    />
                    <VisibilityField id={fieldId("dataset", "visibility")} value={datasetForm.visibility} onChange={(visibility) => setDatasetForm({ ...datasetForm, visibility })} />
                  </GroupCard>

                  <GroupCard group="model" done={groups[1].done} total={groups[1].total}>
                    <TextField
                      className="md:col-span-2"
                      id={fieldId("model", "title")}
                      label="제목"
                      value={modelForm.title}
                      placeholder="예: PCB 에칭률 예측 v1"
                      error={err("model", "title")}
                      onBlur={() => touch("model", "title")}
                      onChange={(title) => setModelForm({ ...modelForm, title })}
                    />
                    <div className="md:col-span-2">
                      <FileField
                        id={fieldId("model", "file")}
                        label="모델 파일"
                        accept={MODEL_FILE_ACCEPT}
                        file={modelFile}
                        error={err("model", "file")}
                        hint={`학습된 모델 파일 하나(${MODEL_FILE_ACCEPT.split(",").filter((x) => x !== ".zip").join(" · ")}) 또는 모델 패키지(.zip)를 올려 주세요.`}
                        onChange={(f) => {
                          setModelFile(f)
                          touch("model", "file")
                        }}
                      />
                    </div>
                    <SelectField
                      className="md:col-span-2"
                      id={fieldId("model", "task")}
                      label="적용 Task"
                      value={modelForm.task}
                      options={TASK_TYPES}
                      hint={aasTask ? `Model Hub에는 ${aasTask}로 적혀 있어요.` : undefined}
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
                      { label: "데이터 카테고리", value: datasetForm.dataCategory, span: true },
                      { label: "개요", value: datasetForm.summary.trim(), span: true },
                      { label: "키워드", value: datasetForm.keywords.join(", ") },
                      { label: "공개 범위", value: datasetForm.visibility },
                      ...(datasetFile && showColumnPicker ? [{ label: "모델 입력 열", value: pickedColumns.join(", "), span: true }] : []),
                    ],
                    file: datasetFile ? `${datasetFile.name} · ${formatSize(datasetFile.size)}` : undefined,
                  },
                  model: {
                    fields: [
                      { label: "제목", value: modelForm.title.trim(), span: true },
                      { label: "적용 Task", value: modelForm.task, span: true },
                      { label: "개요", value: modelForm.summary.trim(), span: true },
                      { label: "키워드", value: modelForm.keywords.join(", ") },
                      { label: "공개 범위", value: modelForm.visibility },
                    ],
                    file: modelFile ? `${modelFile.name} · ${formatSize(modelFile.size)}` : undefined,
                  },
                }}
                regError={regError}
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
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* 왼쪽: 허브 Instance 목록                                             */
/* ------------------------------------------------------------------ */

function InstanceList({
  picked,
  locked,
  onPick,
  onChange,
}: {
  picked: HubItem | null
  locked: boolean
  onPick: (item: HubItem, env: AasEnvironment) => void
  onChange: () => void
}) {
  const [items, setItems] = useState<HubItem[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loadingKey, setLoadingKey] = useState<number | null>(null)
  // registry 0267: 앞 50줄 밖의 Instance 도 고를 수 있게 찾기 칸(서비스 q — 이름 · 번호).
  const [query, setQuery] = useState("")

  useEffect(() => {
    let alive = true
    const timer = window.setTimeout(() => {
      listHubInstances({ q: query.trim(), includeDeleted: false, limit: 50, offset: 0 }).then((r) => {
        if (!alive) return
        if (r.ok) {
          setItems(r.data.items)
          setError(null)
        } else setError(r.error.message)
      })
    }, query ? 300 : 0)
    return () => {
      alive = false
      window.clearTimeout(timer)
    }
  }, [query])

  async function pick(item: HubItem) {
    setLoadingKey(item.instance_key)
    setError(null)
    const r = await getHubEnvironment(item.instance_key)
    setLoadingKey(null)
    if (!r.ok) return setError(r.error.message)
    if (!r.data.environment) return setError("AAS 구조가 너무 커서 화면에 불러오지 못했어요.")
    onPick(item, r.data.environment)
  }

  const visible = picked ? [picked] : items ?? []

  return (
    <nav aria-label="내 Instance 목록" className="flex flex-col gap-4 lg:sticky lg:top-24 lg:self-start">
      <h2 className="text-base font-semibold text-muted-foreground">내 Instance 목록</h2>
      {!picked ? (
        <label className="relative">
          <span className="sr-only">Instance 이름 또는 번호로 찾기</span>
          <Search aria-hidden className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="이름 또는 Instance 번호"
            className="h-11 w-full rounded-lg border border-border bg-card pl-9 pr-3 text-[15px] outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </label>
      ) : null}

      {error ? (
        <Alert variant="destructive">
          <AlertTriangle />
          <AlertTitle>허브 목록을 불러오지 못했어요</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      {!picked && items === null && !error ? <LoadingState label="허브 목록을 불러오는 중" rows={3} className="px-1 py-4" /> : null}
      {!picked && items?.length === 0 ? <EmptyState title={query.trim() ? "검색 결과가 없어요" : "가져올 Instance가 없어요"} /> : null}

      <ul className="flex flex-col gap-2">
        {visible.map((item) => {
          const isPicked = picked?.instance_key === item.instance_key
          const blocked = !!item.product_uri_missing
          return (
            <li key={item.instance_key} className={cn("rounded-xl border bg-card p-3", isPicked ? "border-primary" : "border-border")}>
              <p className="text-sm font-semibold leading-snug">{item.name}</p>
              {blocked ? <p className="mt-1 text-xs text-destructive">모델 정보에 제품 주소(URIOfTheProduct)가 없어 등록할 수 없어요.</p> : null}
              <div className="mt-2 flex items-center justify-between gap-2">
                <span className="text-xs text-muted-foreground">{dateText(item.updated_at)}</span>
                <button
                  type="button"
                  disabled={isPicked || blocked || loadingKey !== null}
                  onClick={() => pick(item)}
                  className="inline-flex items-center gap-1 rounded-lg border border-primary px-3 py-1.5 text-xs font-semibold text-primary hover:bg-primary/10 disabled:cursor-not-allowed disabled:border-border disabled:text-muted-foreground disabled:opacity-60"
                >
                  {loadingKey === item.instance_key ? <Loader2 aria-hidden className="size-3 animate-spin" /> : null}
                  {isPicked ? "가져옴 ✓" : "가져오기 →"}
                </button>
              </div>
            </li>
          )
        })}
      </ul>

      {picked ? (
        <button
          type="button"
          onClick={onChange}
          disabled={locked}
          className="inline-flex items-center gap-1.5 self-start rounded-lg px-3 py-2 text-sm font-semibold text-muted-foreground hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-50"
        >
          <RotateCcw aria-hidden className="size-3.5" /> 다른 Instance 고르기
        </button>
      ) : null}
    </nav>
  )
}

/* ------------------------------------------------------------------ */
/* 오른쪽: 선택한 Instance · 작성 현황 · 검토                            */
/* ------------------------------------------------------------------ */

function InstanceSummary({ item, author, version }: { item: HubItem; author: string; version: string }) {
  const items = [
    { label: "작성자", value: author || "—" },
    { label: "버전", value: version || "—" },
    { label: "업데이트", value: dateText(item.updated_at) },
  ]
  return (
    <div className="flex flex-col overflow-hidden rounded-2xl bg-card ring-1 ring-border">
      <div className="flex flex-col gap-2 px-5 py-5 md:px-7">
        <p className="text-sm font-semibold text-muted-foreground">선택한 Instance</p>
        <h2 id="ws-title" tabIndex={-1} className="text-2xl font-bold tracking-tight text-balance outline-none md:text-[28px]">
          {item.name}
        </h2>
      </div>
      <div className="flex flex-col gap-3 border-t border-border bg-muted/40 px-5 py-4 md:px-7">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold text-muted-foreground">
          <Lock aria-hidden className="size-3.5" /> ModelHub 연동 정보
        </p>
        <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-3">
          {items.map((it) => (
            <div key={it.label} className="flex min-w-0 flex-col gap-0.5">
              <dt className="text-[13px] text-muted-foreground">{it.label}</dt>
              <dd className="break-all text-[15px] font-semibold">{it.value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  )
}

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
  onEdit,
  onRegister,
}: {
  summaries: Record<Group, Summary>
  regError: RegError | null
  onEdit: () => void
  onRegister: () => void
}) {
  return (
    <div className="flex flex-col gap-6 rounded-2xl bg-card p-6 ring-1 ring-border md:p-8">
      <div className="flex flex-col gap-1">
        <h3 className="text-xl font-semibold">이대로 등록할까요?</h3>
        <p className="text-[15px] text-muted-foreground">고른 파일은 등록할 때 올리고, 등록이 끝나면 결과 화면에서 자산 검증을 이어서 봐요.</p>
      </div>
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
          <AlertTitle>등록하지 못했어요</AlertTitle>
          <AlertDescription>{regError.message}</AlertDescription>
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
