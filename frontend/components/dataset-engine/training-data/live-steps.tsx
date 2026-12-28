"use client"

/**
 * AI Training 2~5단계의 "실제 연결 모드" 화면.
 * DatasetEngine 이 연결된 경우(datasetEngineLive) training-workbench 가 mock 단계 대신 사용한다.
 */
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CircleCheck,
  CircleX,
  Columns3,
  Database,
  Download,
  FileArchive,
  FileJson,
  FileSpreadsheet,
  FileText,
  Filter,
  FolderSearch,
  History,
  Info,
  Network,
  ListChecks,
  LoaderCircle,
  Rows3,
  Sparkles,
  Trash2,
  Upload,
  UploadCloud,
  X,
} from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { toast } from "sonner"

import { ChoiceSelect } from "@/components/choice-select"
import { Badge } from "@/components/ui/badge"
import { Button, buttonVariants } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Progress } from "@/components/ui/progress"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Separator } from "@/components/ui/separator"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { AasViewerDialog } from "@/components/registry-engine/registry/aas-viewer-dialog"
import {
  type AIReadyDataset,
  type PreprocessingRecord,
  type SchemaGroup,
  type SpecSuggestion,
  catalog as catalogApi,
  catalogAasUrl,
  downloadUrl,
  fetchDatasetPreview,
} from "@/lib/api/dataset-engine"
import type { AasEnvironment } from "@/lib/aas/aas-types"
import { parseAasTree } from "@/lib/aas/parse-aas-tree"
import type { Model } from "@/lib/registry-data"
import {
  type Connection,
  type LiveMappingRow,
  type LiveSession,
  type LiveStatus,
  type ModelRequirements,
  NeedsModelAasError,
  UPLOAD_ACCEPT,
  analyzeGroup,
  applyReuse,
  candidateOf,
  confirmMapping,
  connectStorage,
  describeRequirement,
  encodingOf,
  checkGenerate,
  generateDataset,
  resolveModelRequirements,
  selectColumn,
  suggestSpecs,
  uploadAndConnect,
} from "@/lib/training-dataset-engine"
import { StatusTag, type Tone } from "@/components/works/primitives"
import { cn } from "@/lib/utils"
import { EmptyState, ErrorState, LoadingState } from "@/components/states"

/* ================================================================== 공통 */

function StepHeader({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3">
      <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">
        {n}
      </span>
      <div>
        <h2 className="text-lg font-semibold">{title}</h2>
        <p className="mt-1 text-sm leading-6 text-muted-foreground">{children}</p>
      </div>
    </div>
  )
}

// DatasetEngine 검증 항목 이름(app/mapping/core/dataset_builder.py)을 화면 글로 바꾼다. 모르는 이름은 그대로 둔다.
const CHECK_LABEL: Record<string, string> = {
  source_columns_present: "원본 열 있음",
  unit_conversion_applied: "단위 변환",
  required_inputs_present: "필수 입력 있음",
  input_order: "입력 순서",
  data_types: "자료형",
  value_conditions: "값 조건",
  missing_ratio: "빈 값 비율",
  non_empty: "데이터 있음",
}
const SEVERITY_LABEL: Record<string, string> = { error: "오류", warning: "주의", warn: "주의", info: "알림" }

function confidenceColor(value: number): string {
  if (value >= 0.8) return "bg-success"
  if (value >= 0.5) return "bg-warning"
  return "bg-destructive"
}

const STATUS_STYLE: Record<LiveStatus, { label: string; tone: Tone }> = {
  auto: { label: "자동 연결", tone: "success" },
  review: { label: "검토 필요", tone: "warning" },
  reused: { label: "이전 명세", tone: "progress" },
  missing: { label: "후보 없음", tone: "danger" },
  excluded: { label: "제외", tone: "neutral" },
}

function StatusBadge({ status }: { status: LiveStatus }) {
  const s = STATUS_STYLE[status]
  return <StatusTag tone={s.tone}>{s.label}</StatusTag>
}

function PreviewTable({ columns, rows }: { columns: string[]; rows: (string | null)[][] }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-border">
      <Table className="w-full min-w-[640px] text-sm">
        <TableHeader>
          <TableRow className="border-b border-border bg-muted/40 text-left">
            {columns.map((c) => (
              <TableHead key={c} className="whitespace-nowrap px-3 py-2.5 font-mono text-xs font-medium text-muted-foreground">
                {c}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row, i) => (
            <TableRow key={i} className="border-b border-border last:border-0">
              {row.map((cell, j) => (
                <TableCell key={j} className="whitespace-nowrap px-3 py-2.5 font-mono text-xs tabular-nums">
                  {cell ?? <span className="text-muted-foreground">-</span>}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}

function fmt(v: unknown): string | null {
  if (v === null || v === undefined) return null
  if (typeof v === "number") return Number.isInteger(v) ? String(v) : v.toFixed(4).replace(/0+$/, "")
  return String(v)
}

/* ================================================================== 2. 데이터 업로드 / 연결 */

type SourceTab = "upload" | "storage"

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`
  return `${(bytes / 1024 ** 3).toFixed(2)} GB`
}

/** 선택한 모델이 필요로 하는 데이터 (AAS 입력 요구조건) */
function RequirementsPanel({
  model,
  requirements,
  loading,
  error,
  needsAas,
  onAasFile,
}: {
  model: Model
  requirements: ModelRequirements | null
  loading: boolean
  error: string | null
  needsAas: boolean
  onAasFile: (f: File) => void
}) {
  const aasRef = useRef<HTMLInputElement>(null)
  const rows = requirements?.set.inputs.map(describeRequirement) ?? []
  return (
    <section className="flex flex-col gap-3 rounded-xl border border-border bg-muted/20 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ListChecks className="size-4 text-primary" />
          <h3 className="text-sm font-semibold">{model.name}이(가) 필요로 하는 데이터</h3>
        </div>
        {requirements && (
          <Badge variant="outline" className="font-normal">
            기준: {requirements.sourceLabel}
          </Badge>
        )}
      </div>

      {loading && (
        <LoadingState label="모델 입력 요구조건을 불러오는 중" rows={3} />
      )}

      {requirements?.set.input_notice === "inputs_not_defined" && (
        <p className="flex gap-1.5 rounded-lg border border-warning/25 bg-warning/10 p-3 text-sm text-warning-strong">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          이 모델의 명판에 입력 항목이 제대로 적혀 있지 않아요. 아래는 명판에 적힌 그대로라 실제 입력 열과 다를 수 있고, 열이 맞춰지지 않으면 학습을 진행할 수 없어요.
          명판의 Inputs 에 입력을 하나씩(Dimension1, Dimension2 …) 적은 AAS 로 다시 등록해 주세요.
        </p>
      )}

      {rows.length > 0 && (
        <div className="overflow-x-auto rounded-lg border border-border bg-background">
          <Table className="w-full min-w-[560px] text-xs">
            <TableHeader>
              <TableRow className="border-b border-border bg-muted/40 text-left text-muted-foreground">
                <TableHead className="px-3 py-2 font-medium whitespace-normal">입력 항목</TableHead>
                <TableHead className="px-3 py-2 font-medium whitespace-normal">의미</TableHead>
                <TableHead className="px-3 py-2 font-medium whitespace-normal">단위</TableHead>
                <TableHead className="px-3 py-2 font-medium whitespace-normal">자료형</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.name} className="border-b border-border last:border-0">
                  <TableCell className="px-3 py-2 font-mono whitespace-normal">
                    {r.name}
                    {r.isTarget && <Badge variant="outline" className="ml-1.5 h-4 px-1 text-[10px]">정답</Badge>}
                    {r.required && <span className="ml-1 text-destructive" title="필수">*</span>}
                  </TableCell>
                  <TableCell className="px-3 py-2 text-muted-foreground whitespace-normal">{r.concept ?? r.definition ?? "-"}</TableCell>
                  <TableCell className="px-3 py-2 font-mono text-muted-foreground whitespace-normal">{r.unit ?? "-"}</TableCell>
                  <TableCell className="px-3 py-2 font-mono text-muted-foreground whitespace-normal">{r.type ?? "-"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      {rows.length > 0 && (
        <p className="text-xs leading-5 text-muted-foreground">
          컬럼 이름이 달라도 괜찮습니다. 이 항목들의 의미·단위·자료형을 데이터와 비교해 대응되는 컬럼을 찾습니다.
          정답(학습 목표) 컬럼이 있어야 추가 학습이 가능합니다.
        </p>
      )}

      {(error || needsAas) && (
        <div className="flex flex-col gap-2 rounded-lg border border-warning/25 bg-warning/10 p-3 text-sm text-warning-strong">
          <p className="flex gap-1.5">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            {error}
          </p>
          {needsAas && (
            <>
              <input
                ref={aasRef}
                type="file"
                accept=".json"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  if (f) onAasFile(f)
                  e.target.value = ""
                }}
              />
              <Button size="sm" variant="outline" className="w-fit" onClick={() => aasRef.current?.click()}>
                <FileJson />
                모델 AAS(JSON) 올리기
              </Button>
            </>
          )}
        </div>
      )}
    </section>
  )
}

function GroupChooser({
  conn,
  busy,
  onChoose,
}: {
  conn: Connection
  busy: boolean
  onChoose: (g: SchemaGroup) => void
}) {
  const [picked, setPicked] = useState(conn.groups[0]?.group_id)
  return (
    <section className="flex flex-col gap-3 rounded-xl border border-border p-4">
      <div>
        <h3 className="text-sm font-semibold">표 구조가 {conn.groups.length}가지입니다 — 학습에 쓸 표를 고르세요</h3>
        <p className="mt-1 text-xs text-muted-foreground">컬럼 구성이 같은 파일끼리 하나의 표로 묶었습니다.</p>
      </div>
      <div className="flex flex-col gap-2" role="radiogroup" aria-label="표 선택">
        {conn.groups.map((g) => (
          <button
            key={g.group_id}
            type="button"
            role="radio"
            aria-checked={picked === g.group_id}
            onClick={() => setPicked(g.group_id)}
            className={cn(
              "flex flex-col gap-1 rounded-lg border p-3 text-left transition-colors",
              picked === g.group_id ? "border-primary bg-primary/5 ring-2 ring-primary/20" : "border-border hover:bg-muted/40",
            )}
          >
            <span className="text-sm font-medium">
              파일 {g.file_count.toLocaleString()}개 · 컬럼 {g.columns.length}개
              <span className="ml-2 font-normal text-muted-foreground">{formatBytes(g.total_bytes)}</span>
            </span>
            <span className="truncate font-mono text-xs text-muted-foreground">
              {g.columns.slice(0, 8).map((c) => c.name).join(", ")}
              {g.columns.length > 8 ? ` 외 ${g.columns.length - 8}개` : ""}
            </span>
          </button>
        ))}
      </div>
      <Button
        className="w-fit"
        disabled={busy || !picked}
        onClick={() => {
          const g = conn.groups.find((x) => x.group_id === picked)
          if (g) onChoose(g)
        }}
      >
        {busy ? <LoaderCircle className="animate-spin" /> : <ArrowRight />}
        이 표로 분석하기
      </Button>
    </section>
  )
}

export function LiveUploadStep({
  model,
  session,
  onConnected,
  onReset,
  onBack,
  onNext,
}: {
  model: Model
  session: LiveSession | null
  onConnected: (session: LiveSession) => void
  onReset: () => void
  onBack: () => void
  onNext: () => void
}) {
  // 모델 요구조건
  const [requirements, setRequirements] = useState<ModelRequirements | null>(session?.requirements ?? null)
  const [reqLoading, setReqLoading] = useState(!session)
  const [reqError, setReqError] = useState<string | null>(null)
  const [needsAas, setNeedsAas] = useState(false)

  const loadRequirements = async (aasFile?: File) => {
    setReqLoading(true)
    setReqError(null)
    try {
      const r = await resolveModelRequirements(model, aasFile)
      setRequirements(r)
      setNeedsAas(false)
    } catch (e) {
      setRequirements(null)
      setNeedsAas(e instanceof NeedsModelAasError || Boolean(aasFile))
      setReqError((e as Error).message)
    } finally {
      setReqLoading(false)
    }
  }

  useEffect(() => {
    if (!session) loadRequirements()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model.id])

  // 데이터
  const [tab, setTab] = useState<SourceTab>("upload")
  const [files, setFiles] = useState<File[]>([])
  const [annotationFile, setAnnotationFile] = useState<File | null>(null)
  const [location, setLocation] = useState("")
  const [pattern, setPattern] = useState("**/*.csv")
  const [annotationUri, setAnnotationUri] = useState("")
  const [dragging, setDragging] = useState(false)
  const [busy, setBusy] = useState(false)
  const [bytes, setBytes] = useState<number | null>(null)
  const [progress, setProgress] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  const [conn, setConn] = useState<Connection | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const annRef = useRef<HTMLInputElement>(null)

  const addFiles = (list: FileList | null) => {
    if (!list) return
    const add = Array.from(list).filter((f) => !f.name.startsWith("."))
    setFiles((prev) => {
      const seen = new Set(prev.map((f) => `${f.name}:${f.size}`))
      return [...prev, ...add.filter((f) => !seen.has(`${f.name}:${f.size}`))]
    })
  }

  const log = (m: string) => setProgress((prev) => [...prev, m])

  const analyze = async (c: Connection, g: SchemaGroup) => {
    if (!requirements) return
    setBusy(true)
    setError(null)
    try {
      const s = await analyzeGroup(c, g, requirements, log)
      onConnected(s)
      toast.success("데이터 분석이 완료되었습니다")
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const start = async () => {
    if (!requirements) return
    setBusy(true)
    setError(null)
    setProgress([])
    setBytes(null)
    setConn(null)
    try {
      const c =
        tab === "upload"
          ? await uploadAndConnect(files, annotationFile, log, setBytes)
          : await connectStorage({ location, pattern, annotation_uri: annotationUri || null }, log)
      setConn(c)
      if (c.groups.length === 1) {
        setBusy(false)
        await analyze(c, c.groups[0])
        return
      }
      log(`표 구조 ${c.groups.length}가지 발견 — 사용할 표를 선택하세요`)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const canStart = Boolean(requirements) && !busy && (tab === "upload" ? files.length > 0 : location.trim().length > 0)
  const totalSize = files.reduce((n, f) => n + f.size, 0)

  return (
    <Card>
      <CardContent className="flex flex-col gap-6 py-2">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <StepHeader n={2} title="데이터 업로드">
            학습에 쓸 데이터를 올리세요. 형식(CSV·Excel·ZIP 등)이나 컬럼 이름이 모델과 달라도 됩니다 — 선택한 모델의 입력 요구조건을 기준으로 맞춥니다.
          </StepHeader>
        </div>

        <RequirementsPanel
          model={model}
          requirements={requirements}
          loading={reqLoading}
          error={reqError}
          needsAas={needsAas}
          onAasFile={(f) => loadRequirements(f)}
        />

        {!session ? (
          <div className="flex flex-col gap-4">
            <div className="flex gap-1 rounded-lg bg-muted p-1 text-sm" role="tablist">
              {([
                { id: "upload", label: "파일 올리기", icon: UploadCloud },
                { id: "storage", label: "저장소에서 연결", icon: Database },
              ] as const).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={tab === t.id}
                  onClick={() => setTab(t.id)}
                  className={cn(
                    "flex flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition-colors",
                    tab === t.id ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <t.icon className="size-4" />
                  {t.label}
                </button>
              ))}
            </div>

            {tab === "upload" ? (
              <div className="flex flex-col gap-3">
                <input
                  ref={fileRef}
                  type="file"
                  multiple
                  accept={UPLOAD_ACCEPT}
                  className="sr-only"
                  onChange={(e) => {
                    addFiles(e.target.files)
                    e.target.value = ""
                  }}
                />
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => fileRef.current?.click()}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault()
                      fileRef.current?.click()
                    }
                  }}
                  onDragOver={(e) => {
                    e.preventDefault()
                    setDragging(true)
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault()
                    setDragging(false)
                    addFiles(e.dataTransfer.files)
                  }}
                  className={cn(
                    "flex cursor-pointer items-center justify-center rounded-xl border border-dashed text-center transition-colors",
                    // 파일을 고른 뒤에는 한 줄로 줄여 「고른 파일」과 「업로드」 단추가 눈에 먼저 들어오게 한다
                    files.length > 0 ? "flex-row gap-2 px-4 py-3 text-sm" : "flex-col gap-3 px-6 py-10",
                    dragging ? "border-primary bg-primary/5" : "border-border bg-muted/30 hover:border-primary/50 hover:bg-primary/5",
                  )}
                >
                  {files.length > 0 ? (
                    <>
                      <UploadCloud className="size-4 text-primary" />
                      <span className="font-medium text-muted-foreground">다른 파일 추가 (드래그 또는 클릭)</span>
                    </>
                  ) : (
                    <>
                      <span className="flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
                        <UploadCloud className="size-6" />
                      </span>
                      <div>
                        <p className="font-medium">파일을 드래그하거나 클릭해서 추가</p>
                        <p className="mt-1 text-sm text-muted-foreground">
                          CSV · TSV · TXT · Excel(시트별) · Parquet · JSON · ZIP(폴더째 압축) — 한글 CSV(CP949)도 자동 변환 · 여러 개 가능
                        </p>
                      </div>
                    </>
                  )}
                </div>

                {files.length > 0 && (
                  <div className="flex flex-col gap-2 rounded-xl border border-success/40 bg-success/5 p-3">
                    <p className="flex items-center gap-2 px-1 text-sm font-semibold text-success">
                      <CircleCheck className="size-4" />
                      파일 {files.length}개 선택됨 · 아래 「업로드하고 분석하기」를 누르면 올라갑니다
                    </p>
                  <ul className="flex max-h-56 flex-col divide-y divide-border overflow-y-auto rounded-lg border border-border bg-card">
                    {files.map((f) => (
                      <li key={`${f.name}:${f.size}`} className="flex items-center gap-3 px-4 py-3 text-[15px]">
                        {f.name.toLowerCase().endsWith(".zip") ? (
                          <FileArchive className="size-5 shrink-0 text-primary" />
                        ) : (
                          <FileSpreadsheet className="size-5 shrink-0 text-primary" />
                        )}
                        <span className="min-w-0 flex-1 truncate font-medium">{f.name}</span>
                        <span className="shrink-0 font-mono text-xs text-muted-foreground">{formatBytes(f.size)}</span>
                        <Button
                          size="icon-sm"
                          variant="ghost"
                          aria-label={`${f.name} 제거`}
                          disabled={busy}
                          onClick={() => setFiles((prev) => prev.filter((x) => x !== f))}
                        >
                          <Trash2 />
                        </Button>
                      </li>
                    ))}
                  </ul>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <input
                    ref={annRef}
                    type="file"
                    accept=".xlsx,.xls,.csv"
                    className="sr-only"
                    onChange={(e) => {
                      setAnnotationFile(e.target.files?.[0] ?? null)
                      e.target.value = ""
                    }}
                  />
                  <Button size="sm" variant="outline" onClick={() => annRef.current?.click()} disabled={busy}>
                    <FileText />
                    컬럼 정의서 (선택)
                  </Button>
                  {annotationFile ? (
                    <span className="flex items-center gap-1.5 text-xs">
                      {annotationFile.name}
                      <button type="button" className="text-muted-foreground hover:text-foreground" onClick={() => setAnnotationFile(null)}>
                        <X className="size-3.5" />
                      </button>
                    </span>
                  ) : (
                    <span className="text-xs text-muted-foreground">컬럼 이름·설명·단위가 적힌 표가 있으면 열 맞추기 정확도가 올라갑니다</span>
                  )}
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-3 rounded-xl border border-border p-4">
                <p className="text-xs leading-5 text-muted-foreground">
                  이미 객체 저장소(S3·RustFS·MinIO)나 서버 폴더에 있는 대용량 데이터는 옮기지 않고 그 자리에서 읽습니다.
                </p>
                {[
                  { label: "저장 위치 (URI)", value: location, set: setLocation, ph: "s3://버킷/폴더/" },
                  { label: "파일 패턴", value: pattern, set: setPattern, ph: "*.csv 또는 **/*.csv (하위 폴더 포함)" },
                  { label: "컬럼 정의서 위치 (선택)", value: annotationUri, set: setAnnotationUri, ph: "s3://버킷/폴더/columns.xlsx" },
                ].map((f) => (
                  <label key={f.label} className="grid gap-1.5 text-sm">
                    <span className="font-medium">{f.label}</span>
                    <Input value={f.value} onChange={(e) => f.set(e.target.value)} placeholder={f.ph} className="font-mono text-xs" />
                  </label>
                ))}
              </div>
            )}

            <div className="flex flex-col gap-3">
              <Button onClick={start} disabled={!canStart} className="h-12 w-full gap-2 text-base font-semibold [&_svg]:size-5">
                {busy ? <LoaderCircle className="animate-spin" /> : tab === "upload" ? <UploadCloud /> : <FolderSearch />}
                {busy
                  ? "처리 중"
                  : tab === "upload"
                    ? `업로드하고 분석하기${files.length ? ` (${files.length}개 · ${formatBytes(totalSize)})` : ""}`
                    : "연결하고 분석하기"}
              </Button>
              {!requirements && !reqLoading && (
                <p className="text-xs text-muted-foreground">모델 입력 요구조건이 준비되어야 분석할 수 있습니다.</p>
              )}
              {bytes !== null && bytes < 1 && (
                <div className="flex max-w-md items-center gap-3 text-xs text-muted-foreground">
                  <Progress value={Math.round(bytes * 100)} className="flex-1" />
                  <span className="font-mono tabular-nums">{Math.round(bytes * 100)}%</span>
                </div>
              )}
              {progress.length > 0 && (
                <ol aria-live="polite" className="flex flex-col gap-1.5 text-sm">
                  {progress.map((m, i) => {
                    const done = i < progress.length - 1 || !busy
                    return (
                      <li key={`${i}-${m}`} className={cn("flex items-center gap-2", done ? "text-muted-foreground" : "font-medium")}>
                        {done ? <Check className="size-4 text-success" /> : <LoaderCircle className="size-4 animate-spin text-primary" />}
                        {m}
                      </li>
                    )
                  })}
                </ol>
              )}
              {conn?.upload && (conn.upload.warnings.length > 0 || conn.upload.skipped.length > 0) && (
                <ul className="flex flex-col gap-1 rounded-lg bg-muted/50 p-3 text-xs text-muted-foreground">
                  {conn.upload.warnings.map((w) => (
                    <li key={w}>• {w}</li>
                  ))}
                  {conn.upload.skipped.map((w) => (
                    <li key={w} className="text-warning-strong">• 건너뜀: {w}</li>
                  ))}
                </ul>
              )}
              {error && (
                <p role="alert" className="rounded-lg border border-destructive/25 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                  {error}
                </p>
              )}
            </div>

            {conn && conn.groups.length > 1 && <GroupChooser conn={conn} busy={busy} onChoose={(g) => analyze(conn, g)} />}
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <div className="flex items-center gap-3 rounded-xl border border-border p-4">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <FileSpreadsheet className="size-5" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <p className="truncate text-sm font-medium">{session.sourceName}</p>
                  <Check className="size-4 shrink-0 text-success" />
                </div>
                <p className="mt-0.5 truncate text-xs text-muted-foreground">
                  {session.upload
                    ? `업로드 → ${session.upload.storage === "s3" ? "객체 저장소" : "서버 저장소"}에 표 ${session.upload.tables.length}개로 저장`
                    : "저장소에서 직접 읽음"}
                </p>
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setConn(null)
                  setProgress([])
                  setFiles([])
                  onReset()
                }}
              >
                다른 데이터 사용
              </Button>
            </div>

            <div className="flex flex-col gap-3 rounded-xl border border-border p-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold">데이터 요약</h3>
                <Dialog>
                  <DialogTrigger render={<Button size="sm" variant="outline" />}>미리보기</DialogTrigger>
                  <DialogContent className="max-w-4xl">
                    <DialogHeader>
                      <DialogTitle>데이터 미리보기</DialogTitle>
                      <DialogDescription>저장소에서 직접 읽은 상위 행입니다.</DialogDescription>
                    </DialogHeader>
                    {session.preview.length ? (
                      <PreviewTable
                        columns={Object.keys(session.preview[0])}
                        rows={session.preview.slice(0, 5).map((r) => Object.values(r).map(fmt))}
                      />
                    ) : (
                      <p className="text-sm text-muted-foreground">미리보기를 불러오지 못했습니다.</p>
                    )}
                  </DialogContent>
                </Dialog>
              </div>
              <div className="grid grid-cols-2 gap-y-4 divide-border text-center md:grid-cols-4 md:divide-x">
                {[
                  { icon: FileSpreadsheet, label: "파일 수", value: session.test.file_count.toLocaleString() },
                  {
                    icon: Rows3,
                    label: session.legacy.source_ref?.row_count_exact === false ? "전체 행 수 (추정)" : "전체 행 수",
                    value: `${session.legacy.source_ref?.row_count_exact === false ? "≈ " : ""}${session.legacy.record_count.toLocaleString()}`,
                  },
                  { icon: Columns3, label: "컬럼 수", value: String(session.legacy.column_count) },
                  { icon: Database, label: "인코딩", value: encodingOf(session.test) },
                ].map((s) => (
                  <div key={s.label} className="flex flex-col items-center gap-1 px-3">
                    <span className="flex items-center gap-1.5 text-muted-foreground">
                      <s.icon className="size-4" />
                      <span className="text-xs">{s.label}</span>
                    </span>
                    <span className="font-mono text-lg font-semibold tabular-nums">{s.value}</span>
                  </div>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">
                {session.legacy.source_ref?.profile_basis ?? "샘플"} 기준으로 프로파일링했습니다.
                {session.groupCount > 1 ? ` 표 구조 ${session.groupCount}가지 중 선택한 표를 사용합니다.` : ""}
              </p>
              {session.groupNotes.length > 0 && (
                <ul className="flex flex-col gap-1 rounded-lg bg-primary/10 p-3 text-xs text-primary">
                  {session.groupNotes.map((n) => (
                    <li key={n} className="flex gap-1.5">
                      <Info className="mt-0.5 size-3.5 shrink-0" />
                      {n}
                    </li>
                  ))}
                  {session.legacy.source_ref?.row_count_exact === false && (
                    <li className="flex gap-1.5">
                      <Info className="mt-0.5 size-3.5 shrink-0" />
                      전체 행 수는 표본 파일로 추정한 값입니다. 정확한 행 수는 자동 전처리(AI-Ready 생성) 단계에서 확정됩니다.
                    </li>
                  )}
                </ul>
              )}
              {session.annotation?.warnings.length ? (
                <ul className="flex flex-col gap-1 rounded-lg bg-warning/10 p-3 text-xs text-warning-strong">
                  {session.annotation.warnings.map((w) => (
                    <li key={w} className="flex gap-1.5">
                      <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                      {w}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          </div>
        )}

        <div className="flex flex-col-reverse gap-2 border-t border-border pt-5 sm:flex-row sm:justify-between">
          <Button variant="outline" onClick={onBack}>
            <ArrowLeft />
            이전 단계
          </Button>
          <Button onClick={onNext} disabled={!session}>
            다음: 열 맞추기
            <ArrowRight />
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}

/* ================================================================== 3. Semantic Mapping */

/** 같은 모델로 확정했던 매핑 명세를 추천하고, 고르면 재사용한다 */
function ReuseBanner({
  session,
  onReuse,
}: {
  session: LiveSession
  onReuse: (session: LiveSession, rows: LiveMappingRow[]) => void
}) {
  const [items, setItems] = useState<SpecSuggestion[] | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    suggestSpecs(session)
      .then((r) => alive && setItems(r))
      .catch(() => alive && setItems([]))
    return () => {
      alive = false
    }
    // 같은 데이터·요구조건에 대해 한 번만 조회
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.legacy.legacy_dataset_id, session.requirementSetId])

  if (session.reusedFrom) {
    const imp = session.reusedFrom.impact
    const again = imp.filter((i) => !i.reused)
    return (
      <section className="flex flex-col gap-2 rounded-xl border border-primary/25 bg-primary/7 p-4 text-sm">
        <p className="flex items-center gap-2 font-semibold text-primary">
          <History className="size-4" />
          이전 열 맞추기 결과 v{session.reusedFrom.version}을(를) 재사용했습니다
        </p>
        <p className="text-xs leading-5 text-primary/80">
          {imp.length - again.length}개 항목은 이전 결정을 그대로 승계했고
          {again.length ? `, ${again.length}개 항목은 다시 확인이 필요합니다.` : " 다시 확인할 항목은 없습니다."} 확정하면 새 버전으로 기록됩니다.
        </p>
        {again.length > 0 && (
          <ul className="flex flex-col gap-1 text-xs text-primary">
            {again.map((i) => (
              <li key={i.input_id}>
                • <span className="font-mono">{i.input_name}</span>: {i.reasons.join(", ")}
              </li>
            ))}
          </ul>
        )}
      </section>
    )
  }
  if (!items || items.length === 0) return null

  return (
    <section className="flex flex-col gap-3 rounded-xl border border-primary/25 bg-primary/7 p-4">
      <div className="flex items-center gap-2">
        <History className="size-4 text-primary" />
        <h3 className="text-sm font-semibold text-primary">이 모델로 확정했던 열 맞추기 결과가 있습니다</h3>
      </div>
      <p className="text-xs leading-5 text-primary/80">
        재사용하면 바뀌지 않은 항목은 이전 결정을 그대로 쓰고, 컬럼이 없어졌거나 자료형·단위가 달라진 항목만 다시 확인합니다.
      </p>
      <ul className="flex flex-col gap-2">
        {items.map((sp) => (
          <li key={sp.spec_id} className="flex flex-col gap-2 rounded-lg border border-border bg-background p-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 text-sm">
              <p className="font-medium">
                v{sp.version} · {new Date(sp.created_at).toLocaleString("ko-KR")}
                {sp.decided_by ? <span className="ml-1 font-normal text-muted-foreground">({sp.decided_by})</span> : null}
              </p>
              <p className="mt-0.5 truncate text-xs text-muted-foreground">
                원천 {sp.source_name} · 매핑 컬럼 {sp.present_count}/{sp.mapped_count} 일치
                {sp.same_schema ? " · 같은 컬럼 구성" : ""}
                {sp.generated_datasets ? ` · 생성 데이터셋 ${sp.generated_datasets}개` : ""}
              </p>
              {sp.missing_columns.length > 0 && (
                <p className="mt-0.5 text-xs text-warning-strong">이번 데이터에 없는 컬럼: {sp.missing_columns.join(", ")}</p>
              )}
            </div>
            <Button
              size="sm"
              disabled={busy !== null}
              onClick={async () => {
                setBusy(sp.spec_id)
                setError(null)
                try {
                  const r = await applyReuse(session, sp)
                  onReuse(r.session, r.rows)
                  toast.success(`열 맞추기 결과 v${sp.version}을(를) 재사용했습니다`)
                } catch (e) {
                  setError((e as Error).message)
                } finally {
                  setBusy(null)
                }
              }}
            >
              {busy === sp.spec_id ? <LoaderCircle className="animate-spin" /> : <History />}이 명세 재사용
            </Button>
          </li>
        ))}
      </ul>
      {error && <p className="text-xs text-destructive">{error}</p>}
    </section>
  )
}

export function LiveMappingStep({
  session,
  rows,
  onRowsChange,
  onReuse,
  onBack,
  onNext,
}: {
  session: LiveSession
  rows: LiveMappingRow[]
  onRowsChange: (rows: LiveMappingRow[]) => void
  onReuse: (session: LiveSession, rows: LiveMappingRow[]) => void
  onBack: () => void
  onNext: () => void
}) {
  const count = (s: LiveStatus) => rows.filter((r) => r.status === s).length
  const f = session.feasibility
  const tone = (v: string) =>
    v === "feasible" ? "text-success" : v === "conditional" ? "text-warning-strong" : "text-destructive"

  return (
    <Card>
      <CardContent className="flex flex-col gap-6 py-2">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <StepHeader n={3} title="열 맞추기">
            모델 AAS에 기술된 입력 요구조건(개념·단위·자료형)과 데이터 컬럼을 비교해 후보를 찾습니다. 근거가 부족하면 자동으로 연결하지 않습니다.
          </StepHeader>
          <div className="flex flex-wrap items-center gap-2">
            {count("reused") > 0 && <StatusTag tone={STATUS_STYLE.reused.tone}>이전 명세 {count("reused")}</StatusTag>}
            <StatusTag tone={STATUS_STYLE.auto.tone}>자동 연결 {count("auto")}</StatusTag>
            <StatusTag tone={STATUS_STYLE.review.tone}>검토 필요 {count("review")}</StatusTag>
            {count("missing") > 0 && <StatusTag tone={STATUS_STYLE.missing.tone}>후보 없음 {count("missing")}</StatusTag>}
            <Badge variant="secondary">제외 {count("excluded")}</Badge>
          </div>
        </div>

        <ReuseBanner session={session} onReuse={onReuse} />

        <div className="grid gap-6 2xl:grid-cols-[1fr_300px]">
          <div className="min-w-0 overflow-x-auto rounded-xl border border-border">
            <Table className="w-full min-w-[820px] text-sm">
              <TableHeader>
                <TableRow className="border-b border-border bg-muted/40 text-left text-xs text-muted-foreground">
                  <TableHead className="px-3 py-2.5 font-medium whitespace-normal">모델 입력 (AAS)</TableHead>
                  <TableHead className="px-3 py-2.5 font-medium whitespace-normal">의미</TableHead>
                  <TableHead className="px-3 py-2.5 font-medium whitespace-normal">선택된 컬럼</TableHead>
                  <TableHead className="px-3 py-2.5 font-medium whitespace-normal">타입</TableHead>
                  <TableHead className="px-3 py-2.5 font-medium whitespace-normal">신뢰도</TableHead>
                  <TableHead className="px-3 py-2.5 font-medium whitespace-normal">상태</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => {
                  const c = candidateOf(row)
                  const score = row.column ? (c?.score ?? 0) : 0
                  return (
                    <TableRow key={row.inputId} className="border-b border-border align-top last:border-0">
                      <TableCell className="px-3 py-3 whitespace-normal">
                        <div className="flex items-center gap-1.5 font-mono text-xs">
                          {row.inputName}
                          {row.isTarget && <Badge variant="outline" className="h-4 px-1 text-[10px]">정답</Badge>}
                          {row.required && <span className="text-destructive" title="필수 입력">*</span>}
                        </div>
                      </TableCell>
                      <TableCell className="whitespace-nowrap px-3 py-3 text-xs text-muted-foreground">{row.meaning}</TableCell>
                      <TableCell className="px-3 py-3 whitespace-normal">
                        <ChoiceSelect
                          value={row.column ?? ""}
                          ariaLabel={`${row.inputName} 매핑 컬럼`}
                          className="h-8 min-w-36 font-mono text-xs"
                          onChange={(v) =>
                            onRowsChange(rows.map((r) => (r.inputId === row.inputId ? selectColumn(r, v || null) : r)))
                          }
                          choices={[
                            { value: "", label: row.candidates.length ? "사용 안 함" : "후보 없음" },
                            ...(row.reusedFrom?.column && !row.candidates.some((c) => c.column === row.reusedFrom?.column)
                              ? [{ value: row.reusedFrom.column, label: `${row.reusedFrom.column} (이전 명세)` }]
                              : []),
                            ...row.candidates.map((cand) => ({
                              value: cand.column,
                              label: `${cand.column} (${Math.round(cand.score * 100)}%${cand.tier === "excluded" ? " · 부적합" : ""})`,
                            })),
                          ]}
                        />
                        {c && (c.unknowns.length > 0 || c.conversion) && (
                          <p className="mt-1 max-w-56 text-[11px] leading-4 text-muted-foreground">
                            {c.conversion ? `단위 변환 ${c.conversion}` : `확인 필요: ${c.unknowns.join(", ")}`}
                          </p>
                        )}
                      </TableCell>
                      <TableCell className="px-3 py-3 font-mono text-xs text-muted-foreground whitespace-normal">{row.type}</TableCell>
                      <TableCell className="px-3 py-3 whitespace-normal">
                        <div className="flex w-24 flex-col gap-1">
                          <span className="font-mono text-xs tabular-nums">{score.toFixed(2)}</span>
                          <span className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                            <span className={cn("block h-full rounded-full", confidenceColor(score))} style={{ width: `${score * 100}%` }} />
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="px-3 py-3 whitespace-normal">
                        <StatusBadge status={row.status} />
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>

          <aside className="flex flex-col gap-4 rounded-xl border border-border bg-muted/20 p-4">
            <div className="flex items-center gap-2">
              <Info className="size-4 text-primary" />
              <h3 className="text-sm font-semibold">이 데이터로 가능한 작업</h3>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-lg border border-border bg-background p-3">
                <p className="text-[11px] text-muted-foreground">추론</p>
                <p className={cn("text-sm font-semibold", tone(f.inference))}>{f.inference_label}</p>
              </div>
              <div className="rounded-lg border border-border bg-background p-3">
                <p className="text-[11px] text-muted-foreground">추가 학습</p>
                <p className={cn("text-sm font-semibold", tone(f.training ?? ""))}>{f.training_label ?? "-"}</p>
              </div>
            </div>
            <p className="text-xs leading-5 text-muted-foreground">{f.summary}</p>
            <Separator />
            <div>
              <p className="mb-2 text-xs font-medium">비교 기준</p>
              <ul className="flex flex-col gap-1.5 text-xs text-muted-foreground">
                {["개념(semanticId · Concept Description)", "물리량 · 단위 호환/변환", "자료형", "값 분포 · 결측", "컬럼명 유사도"].map((item) => (
                  <li key={item} className="flex items-center gap-2">
                    <span className="size-1.5 rounded-full bg-primary" />
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          </aside>
        </div>

        <div className="flex flex-col-reverse gap-2 border-t border-border pt-5 sm:flex-row sm:justify-between">
          <Button variant="outline" onClick={onBack}>
            <ArrowLeft />
            이전 단계
          </Button>
          <Button onClick={onNext}>
            다음: 데이터 검증
            <ArrowRight />
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}

/* ================================================================== 4. 데이터 검증 */

export function LiveValidationStep({
  session,
  rows,
  onRowsChange,
  onReupload,
  onConfirmed,
}: {
  session: LiveSession
  rows: LiveMappingRow[]
  onRowsChange: (rows: LiveMappingRow[]) => void
  onReupload: () => void
  onConfirmed: (specId: string) => void
}) {
  const [busy, setBusy] = useState(false)
  const [issues, setIssues] = useState<string[] | null>(null)
  const reviewRows = rows.filter((r) => r.status === "review")
  const missingRows = rows.filter((r) => r.status === "missing" || (r.status === "excluded" && r.required))
  const normal = rows.filter((r) => r.status === "auto" || r.status === "reused")
  const excluded = rows.filter((r) => r.status === "excluded" && !r.required)

  const confirm = async () => {
    setBusy(true)
    setIssues(null)
    const r = await confirmMapping(session, rows)
    setBusy(false)
    if (r.ok) {
      toast.success("열 맞추기 결과를 확정했습니다")
      onConfirmed(r.specId)
    } else {
      setIssues(r.issues)
    }
  }

  return (
    <Card className="overflow-hidden py-0">
      <CardContent className="p-0">
        <div className="flex flex-col gap-4 border-b border-border px-6 py-6 sm:flex-row sm:items-start sm:justify-between">
          <StepHeader n={4} title="데이터 검증">
            검토가 필요한 매핑의 사용 여부를 결정합니다. 결정 내용은 열 맞추기 결과에 근거와 함께 기록됩니다.
          </StepHeader>
          <div className="flex flex-wrap gap-2 self-start">
            <Badge variant="outline" className="rounded-full border-warning/25 bg-warning/10 px-3 py-1 text-warning-strong">
              검토 필요 {reviewRows.length}
            </Badge>
            {missingRows.length > 0 && (
              <Badge variant="outline" className="rounded-full border-destructive/25 bg-destructive/10 px-3 py-1 text-destructive">
                필수 입력 누락 {missingRows.length}
              </Badge>
            )}
          </div>
        </div>

        <div className="flex flex-col gap-4 px-5 py-5">
          {missingRows.length > 0 && (
            <section className="rounded-xl border border-destructive/25 bg-destructive/6 p-4">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-destructive">
                <CircleX className="size-4" />
                대응되는 컬럼이 없는 필수 입력
              </h3>
              <ul className="mt-2 flex flex-wrap gap-2">
                {missingRows.map((r) => (
                  <li key={r.inputId} className="rounded-full border border-destructive/25 bg-background px-3 py-1 font-mono text-xs text-destructive">
                    {r.inputName} · {r.meaning}
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-xs leading-5 text-destructive/80">
                강제 매핑하지 않습니다. 해당 값이 포함된 데이터를 함께 연결해야 학습 데이터를 만들 수 있습니다.
              </p>
            </section>
          )}

          <div className="overflow-hidden rounded-xl border border-border">
            <div className="hidden grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)_220px] gap-5 border-b border-border bg-muted/30 px-5 py-3 text-sm font-medium text-muted-foreground lg:grid">
              <span>검토 항목</span>
              <span>판단 근거</span>
              <span>적용 여부</span>
            </div>
            {reviewRows.length === 0 ? (
              <div className="px-5 py-10 text-center text-sm text-muted-foreground">검토가 필요한 열이 없습니다.</div>
            ) : (
              reviewRows.map((row) => {
                const c = candidateOf(row)
                return (
                  <article key={row.inputId} className="grid gap-5 border-b border-border px-5 py-5 last:border-b-0 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)_220px] lg:items-center">
                    <div className="flex min-w-0 items-start gap-4">
                      <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-warning/10 text-warning-strong">
                        <AlertTriangle className="size-5" />
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-md bg-muted px-2 py-1 font-mono text-xs">{row.column}</span>
                          <ArrowRight className="size-3.5 text-muted-foreground" />
                          <span className="font-mono text-xs font-semibold">{row.inputName}</span>
                          <span className="text-xs text-muted-foreground">{row.meaning}</span>
                        </div>
                        {row.reuseReasons?.length ? (
                          <p className="mt-2 text-xs text-primary">이전 명세에서 바뀐 점: {row.reuseReasons.join(", ")}</p>
                        ) : null}
                        <p className="mt-2 text-sm leading-5 text-muted-foreground">
                          {c?.unknowns.length
                            ? `데이터에 ${c.unknowns.join(", ")} 정보가 없어 요구조건 충족을 확정할 수 없습니다.`
                            : c?.mismatches.length
                              ? "요구조건과 다른 점이 있습니다."
                              : "사용자 확인이 필요한 후보입니다."}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-col gap-1 text-xs leading-5 text-muted-foreground">
                      <span>신뢰도 {Math.round((c?.score ?? 0) * 100)}%</span>
                      {c?.unknowns.includes("단위") && <span>적용 시 요구 단위로 간주하고 기록합니다.</span>}
                      {c?.mismatches.slice(0, 2).map((m) => (
                        <span key={m} className="text-warning-strong">
                          {m}
                        </span>
                      ))}
                      {c?.conversion && <span>단위 변환: {c.conversion}</span>}
                    </div>
                    <RadioGroup
                      aria-label={`${row.inputName} 적용 여부`}
                      className="grid grid-cols-2 gap-2 lg:grid-cols-1"
                      value={row.decision}
                      onValueChange={(value) => onRowsChange(rows.map((r) => (r.inputId === row.inputId ? { ...r, decision: value as typeof row.decision } : r)))}
                    >
                      {(["apply", "ignore"] as const).map((value) => (
                        <label
                          key={value}
                          className={cn(
                            "flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2.5 text-sm transition-colors",
                            row.decision === value
                              ? "border-primary/40 bg-primary/5 text-foreground"
                              : "border-border bg-background text-muted-foreground hover:bg-muted/40",
                          )}
                        >
                          <RadioGroupItem value={value} />
                          {value === "apply" ? "이 컬럼 사용" : "사용 안 함"}
                        </label>
                      ))}
                    </RadioGroup>
                  </article>
                )
              })
            )}
          </div>

          <details className="group rounded-xl border border-border">
            <summary className="flex cursor-pointer list-none items-center gap-3 px-5 py-4">
              <span className="flex size-6 items-center justify-center rounded-full bg-success text-success-foreground">
                <Check className="size-3.5" />
              </span>
              <span className="font-semibold">자동 연결 · 이전 명세 승계 ({normal.length})</span>
            </summary>
            <div className="flex flex-wrap gap-2 border-t border-border px-5 py-4">
              {normal.length === 0 && <span className="text-xs text-muted-foreground">없음</span>}
              {normal.map((r) => (
                <span key={r.inputId} className="flex items-center gap-1.5 rounded-full border border-success/25 bg-success/10 px-3 py-1 text-xs font-medium text-success">
                  <Check className="size-3.5" />
                  {r.column} → {r.inputName}
                </span>
              ))}
            </div>
          </details>
          {excluded.length > 0 && (
            <p className="text-xs text-muted-foreground">
              제외한 선택 입력: {excluded.map((r) => r.inputName).join(", ")}
            </p>
          )}

          {issues && (
            <div role="alert" className="rounded-xl border border-destructive/25 bg-destructive/10 p-4 text-sm">
              <p className="font-semibold text-destructive">아직 열 맞추기 결과를 확정할 수 없습니다</p>
              <ul className="mt-2 flex list-disc flex-col gap-1 pl-5 text-destructive/90">
                {issues.map((i) => (
                  <li key={i}>{i}</li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <div className="flex flex-col-reverse gap-3 border-t border-border px-5 py-5 sm:flex-row sm:items-center sm:justify-between">
          <Button variant="outline" onClick={onReupload} className="border-warning/40 bg-warning/10 text-warning-strong hover:bg-warning/15 sm:min-w-56">
            <Upload className="size-4" />
            다른 데이터 연결
          </Button>
          <Button onClick={confirm} disabled={busy} className="sm:min-w-56">
            {busy ? <LoaderCircle className="animate-spin" /> : null}
            매핑 확정 후 자동 전처리
            <ArrowRight />
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}

/* ================================================================== 5. 자동 전처리 (AI-Ready 생성) */

export function LivePreprocessingStep({
  session,
  rows,
  dataset,
  onGenerated,
  onBack,
  onNext,
}: {
  session: LiveSession
  rows: LiveMappingRow[]
  dataset: AIReadyDataset | null
  onGenerated: (d: AIReadyDataset) => void
  onBack: () => void
  onNext: () => void
}) {
  const [issues, setIssues] = useState<string[] | null>(null)
  const [preview, setPreview] = useState<string[][] | null>(null)
  const [waiting, setWaiting] = useState(false)
  const [stalled, setStalled] = useState(false)
  const [checking, setChecking] = useState(false)
  // 화면을 떠난 뒤에 온 답은 쓰지 않는다
  const here = useRef(true)
  useEffect(() => {
    here.current = true
    return () => {
      here.current = false
    }
  }, [])

  const finish = (r: Awaited<ReturnType<typeof generateDataset>>) => {
    if (r.ok) {
      onGenerated(r.dataset)
      toast.success("AI-Ready 데이터셋을 생성했습니다")
    } else {
      setIssues(r.issues)
      setStalled(Boolean(r.stalled))
    }
  }

  useEffect(() => {
    if (dataset) return
    let alive = true
    generateDataset(session, () => alive && setWaiting(true)).then((r) => alive && finish(r))
    return () => {
      alive = false
    }
  }, [dataset, session, onGenerated])

  const checkAgain = async () => {
    setChecking(true)
    const r = await checkGenerate(session)
    if (!here.current) return
    setChecking(false)
    if (r) finish(r)
  }

  useEffect(() => {
    if (!dataset) return
    fetchDatasetPreview(dataset.ai_ready_dataset_id).then(setPreview).catch(() => setPreview([]))
  }, [dataset])

  const used = rows.filter((r) => r.column && r.status !== "excluded" && !(r.status === "review" && r.decision === "ignore"))
  const checks = dataset ? Object.entries(dataset.validation.checks) : []

  return (
    <Card className="overflow-hidden py-0">
      <CardContent className="p-0">
        <div className="flex flex-col gap-4 border-b border-border px-6 py-6 sm:flex-row sm:items-start sm:justify-between">
          <StepHeader n={5} title="자동 전처리">
            확정된 열 맞추기 결과대로 필요한 컬럼만 추출해 표준 데이터를 만들고, 공통 전처리(품질 평가·표기 정리)와 특화 전처리(모델 입력 맞춤 코드 생성·검증)를 거쳐 AI-Ready 데이터셋을 만듭니다. 전처리 에이전트(Gemma)가 돌아 몇 분 걸립니다.
          </StepHeader>
          <Badge
            className={cn(
              "gap-1.5 self-start rounded-full px-3 py-1",
              dataset
                ? "border-success/25 bg-success/10 text-success"
                : issues
                  ? "border-destructive/25 bg-destructive/10 text-destructive"
                  : "border-primary/25 bg-primary/10 text-primary",
            )}
          >
            {dataset ? <CircleCheck className="size-3.5" /> : issues ? <CircleX className="size-3.5" /> : <LoaderCircle className="size-3.5 animate-spin" />}
            {dataset ? "전처리 완료" : stalled ? "확인 필요" : issues ? "생성 실패" : "전처리 진행 중"}
          </Badge>
        </div>

        {!dataset ? (
          <div className="px-5 py-5">
            <section className="mx-auto flex max-w-3xl flex-col gap-4 rounded-xl border border-border bg-muted/10 px-6 py-8">
              {issues ? (
                <div role="alert" className="text-sm">
                  <p className="font-semibold text-destructive">{stalled ? "아직 결과를 확인하지 못했습니다" : "AI-Ready 데이터셋을 만들지 못했습니다"}</p>
                  <ul className="mt-2 flex list-disc flex-col gap-1 pl-5 text-destructive/90">
                    {issues.map((i) => (
                      <li key={i}>{i}</li>
                    ))}
                  </ul>
                  {stalled && (
                    <div className="mt-3 flex flex-wrap items-center gap-3">
                      <Button variant="outline" size="sm" data-testid="preprocess-check" disabled={checking} onClick={() => void checkAgain()}>
                        {checking ? "확인하는 중" : "상태 다시 확인"}
                      </Button>
                      <span className="text-muted-foreground">작업 번호 {session.buildId}</span>
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex items-center gap-4">
                  <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                    <Sparkles className="size-6 animate-pulse" />
                  </span>
                  <div>
                    <h3 className="text-lg font-semibold">학습 데이터를 생성하고 있습니다</h3>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {session.legacy.record_count.toLocaleString()}행에서 {used.length}개 컬럼을 추출하는 중입니다.
                    </p>
                    {waiting && (
                      <p className="mt-2 text-sm text-muted-foreground" role="status" data-testid="preprocess-waiting">
                        오래 걸려 작업 번호로 이어서 확인하는 중입니다 (작업 번호 {session.buildId})
                      </p>
                    )}
                  </div>
                </div>
              )}
            </section>
          </div>
        ) : (
          <div className="flex flex-col gap-6 px-5 py-5">
            <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label="전처리 결과 요약">
              {[
                { icon: Database, title: "원본 컬럼", value: String(session.legacy.column_count), suffix: "개", desc: "레거시 데이터 컬럼", cls: "bg-primary/10 text-primary" },
                { icon: Columns3, title: "학습 데이터 컬럼", value: String(dataset.column_count), suffix: "개", desc: dataset.columns.join(", "), cls: "bg-success/10 text-success" },
                { icon: Filter, title: "사용하지 않은 컬럼", value: String(Math.max(session.legacy.column_count - dataset.column_count, 0)), suffix: "개", desc: "모델 입력과 무관한 컬럼", cls: "bg-warning/10 text-warning-strong" },
                { icon: Rows3, title: "최종 데이터", value: dataset.record_count.toLocaleString("ko-KR"), suffix: `행 × ${dataset.column_count} 컬럼`, desc: dataset.validation.passed ? "입력 적합성 검증 통과" : "검증 경고 있음", cls: "bg-chart-4/10 text-chart-4" },
              ].map((s) => (
                <div key={s.title} className="rounded-xl border border-border bg-background p-5">
                  <div className="flex items-start gap-4">
                    <span className={cn("flex size-11 shrink-0 items-center justify-center rounded-xl", s.cls)}>
                      <s.icon className="size-5" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-muted-foreground">{s.title}</p>
                      <div className="mt-1 flex flex-wrap items-baseline gap-1.5">
                        <strong className="font-mono text-2xl font-bold tracking-tight tabular-nums">{s.value}</strong>
                        <span className="text-sm font-medium text-muted-foreground">{s.suffix}</span>
                      </div>
                      <p className="mt-1.5 truncate text-xs leading-5 text-muted-foreground" title={s.desc}>
                        {s.desc}
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </section>

            {checks.length > 0 && (
              <section className="flex flex-wrap gap-2" aria-label="입력 적합성 검증">
                {checks.map(([k, ok]) => (
                  <Badge
                    key={k}
                    variant="outline"
                    className={cn("gap-1 font-normal", ok ? "border-success/25 text-success" : "border-destructive/25 text-destructive")}
                    title={k}
                  >
                    {ok ? <Check className="size-3" /> : <CircleX className="size-3" />}
                    {CHECK_LABEL[k] ?? k}
                  </Badge>
                ))}
              </section>
            )}
            {dataset.validation.issues.length > 0 && (
              <ul className="flex flex-col gap-1 rounded-lg bg-warning/10 p-3 text-xs text-warning-strong">
                {dataset.validation.issues.map((i) => (
                  <li key={i.message}>
                    <span className="font-medium">{SEVERITY_LABEL[i.severity] ?? i.severity}</span> · {i.message}
                  </li>
                ))}
              </ul>
            )}

            <PreprocessingCard record={dataset.lineage?.specialized} />

            <CatalogCard dataset={dataset} />

            <section className="flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <h3 className="font-semibold">AI-Ready 데이터 미리보기</h3>
                <Badge variant="secondary" className="font-normal">상위 5행</Badge>
              </div>
              {preview === null ? (
                <LoadingState label="미리보기를 불러오는 중" rows={3} />
              ) : preview.length > 1 ? (
                <PreviewTable columns={preview[0]} rows={preview.slice(1)} />
              ) : (
                <p className="text-sm text-muted-foreground">미리보기를 불러오지 못했습니다.</p>
              )}
            </section>
          </div>
        )}

        <div className="flex flex-col gap-3 border-t border-border px-5 py-5 lg:flex-row lg:items-center lg:justify-between">
          {dataset ? (
            <a
              href={downloadUrl(dataset.ai_ready_dataset_id)}
              download
              className={cn(buttonVariants({ variant: "outline" }), "border-success/40 bg-success/10 text-success hover:bg-success/15")}
            >
              <Download className="size-4" />
              데이터 다운로드
            </a>
          ) : (
            <span aria-hidden />
          )}
          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            <Button variant="outline" onClick={onBack}>
              <ArrowLeft className="size-4" />
              이전: 데이터 검증
            </Button>
            <Button onClick={onNext} disabled={!dataset} className="sm:min-w-56">
              다음: 학습 설정
              <ArrowRight className="size-4" />
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

/* ================================================================== AAS 카탈로그 */

const LAYER_LABEL: Record<string, string> = {
  landing: "landing (외부 원천)",
  raw: "raw (업로드 원본)",
  standardized: "standardized (표준화 CSV)",
  "ai-ready": "ai-ready (학습 데이터)",
  external: "외부 위치",
}

/** 생성된 데이터셋이 AAS 카탈로그(ai-ready 버킷)에 어떻게 등록됐는지 */
const QUALITY_LABEL: Record<string, string> = { accuracy: "정확성", relevance: "관련성", completeness: "완전성", conciseness: "표현 일관성" }

/** 공통 · 특화 전처리 결과(전처리 에이전트) — DatasetEngine 이 AI Works 테이블에도 같은 내용을 남긴다 */
function PreprocessingCard({ record }: { record?: PreprocessingRecord }) {
  if (!record) return null
  if (record.status === "skipped") {
    return <p className="rounded-lg bg-muted/40 p-3 text-xs text-muted-foreground">공통 · 특화 전처리를 건너뛰었습니다 — {record.note}</p>
  }
  const c = record.common
  const sp = record.specialized
  return (
    <section className="grid gap-3 lg:grid-cols-2" aria-label="공통 · 특화 전처리">
      <Card size="sm">
        <CardHeader>
          <CardTitle>공통 전처리</CardTitle>
          <CardAction>
            <Badge variant="secondary" className="font-normal">품질 평가 · 표기 정리</Badge>
          </CardAction>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
        <div className="flex flex-wrap gap-2">
          {Object.entries(c?.quality_criteria ?? {}).map(([k, passed]) => (
            <Badge key={k} variant="outline" className={cn("gap-1 font-normal", passed ? "border-success/25 text-success" : "border-warning/25 text-warning-strong")}>
              {passed ? <Check className="size-3" /> : <CircleX className="size-3" />}
              {QUALITY_LABEL[k] ?? k}
            </Badge>
          ))}
        </div>
        {(c?.quality_findings ?? []).length > 0 && (
          <ul className="flex flex-col gap-1 text-xs text-muted-foreground">
            {(c?.quality_findings ?? []).map((f, i) => (
              <li key={i}>
                <span className="font-medium text-foreground">{QUALITY_LABEL[f.criterion] ?? f.criterion}</span>
                {f.columns.length > 0 && ` (${f.columns.join(", ")})`} — {f.evidence}
              </li>
            ))}
          </ul>
        )}
        <p className="text-xs text-muted-foreground">표기 정리 {c?.cleaning_changes ?? 0}건 · 행 순서와 정답 열은 그대로 둡니다</p>
        </CardContent>
      </Card>
      <Card size="sm">
        <CardHeader>
          <CardTitle>특화 전처리</CardTitle>
          <CardAction>
            <Badge variant={sp?.validation_passed ? "outline" : "destructive"} className={cn("gap-1 font-normal", sp?.validation_passed && "border-success/25 text-success")}>
              {sp?.validation_passed ? <Check className="size-3" /> : <CircleX className="size-3" />}
              {sp?.validation_passed ? "모델 입력 검증 통과" : "모델 입력 검증 실패"}
            </Badge>
          </CardAction>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
        <ul className="flex list-disc flex-col gap-1 pl-5 text-xs text-muted-foreground">
          {(sp?.plan ?? []).map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
        <p className="text-xs text-muted-foreground">
          모델 입력 크기 {sp?.output_shape ? sp.output_shape.join(" × ") : "-"} · 뺀 행 {sp?.dropped_row_positions?.length ?? 0}개(정답 열에서도 뺌) · 전처리 코드 {sp?.attempts ?? 0}번 만듦
        </p>
        {sp?.error && <ErrorState title="특화 전처리에서 문제가 있었습니다" message={sp.error} />}
        </CardContent>
      </Card>
    </section>
  )
}

function CatalogCard({ dataset }: { dataset: AIReadyDataset }) {
  const cat = dataset.catalog
  const [env, setEnv] = useState<AasEnvironment | null>(null)
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  if (!cat?.aas_id) return null

  const rows: { layer: string; uri: string | null | undefined; note: string }[] = [
    {
      layer: cat.layers?.standardized ? "raw" : cat.layers?.source_layer ?? "external",
      uri: cat.layers?.raw,
      note: cat.layers?.standardized ? "업로드한 원본 그대로" : "원천 데이터 위치",
    },
    ...(cat.layers?.standardized ? [{ layer: "standardized", uri: cat.layers.standardized, note: "UTF-8 CSV 로 표준화" }] : []),
    { layer: "ai-ready", uri: cat.prefix, note: "data · aas.json · mapping-spec.json" },
  ]

  const openViewer = async () => {
    if (!env) {
      setLoading(true)
      try {
        setEnv((await catalogApi.datasetAas(dataset.ai_ready_dataset_id)) as unknown as AasEnvironment)
      } catch (e) {
        toast.error(`AAS 를 불러오지 못했습니다: ${(e as Error).message}`)
        setLoading(false)
        return
      }
      setLoading(false)
    }
    setOpen(true)
  }

  return (
    <section className="flex flex-col gap-3 rounded-xl border border-primary/25 bg-primary/5 p-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            <Network className="size-4 text-primary" />
            AAS 카탈로그에 등록됨
          </h3>
          <p className="mt-1 font-mono text-xs text-muted-foreground">{cat.aas_id}</p>
        </div>
        <div className="flex gap-2">
          <Button
            size="sm"
            onClick={openViewer}
            disabled={loading}
            className="border-primary/25 bg-primary/10 text-primary hover:border-primary/40 hover:bg-primary/15"
            variant="outline"
          >
            {loading ? <LoaderCircle className="animate-spin" /> : <Network />}
            AAS 구조 보기
          </Button>
          <a
            href={catalogAasUrl(dataset.ai_ready_dataset_id)}
            target="_blank"
            rel="noreferrer"
            className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
          >
            <Download className="size-4" />
            aas.json
          </a>
        </div>
      </div>
      <p className="text-xs leading-5 text-muted-foreground">
        데이터셋 AAS = AIDatasetForManufacturing(크기·입력/정답 변수·컬럼 통계) + DataSchema(컬럼 의미·semanticId) +
        DataLineage(계층별 위치·열 맞추기 결과·기준 모델 AAS 참조). 별도 카탈로그 DB 없이 ai-ready 버킷의 aas.json 이 카탈로그입니다.
      </p>
      <ol className="flex flex-col gap-1.5">
        {rows.map((r, i) => (
          <li key={r.layer} className="flex flex-col gap-0.5 rounded-lg bg-background px-3 py-2 text-xs sm:flex-row sm:items-center sm:gap-3">
            <span className="flex shrink-0 items-center gap-1.5 font-medium sm:w-48">
              <span className="flex size-4 items-center justify-center rounded-full bg-primary/15 text-[10px] text-primary">{i + 1}</span>
              {LAYER_LABEL[r.layer] ?? r.layer}
            </span>
            <span className="min-w-0 flex-1 truncate font-mono text-muted-foreground" title={r.uri ?? ""}>
              {r.uri ?? "-"}
            </span>
            <span className="shrink-0 text-muted-foreground">{r.note}</span>
          </li>
        ))}
      </ol>
      {env && (
        <AasViewerDialog
          open={open}
          onOpenChange={setOpen}
          title={dataset.name}
          versions={[
            {
              version: `v${dataset.version ?? "1"}`,
              date: new Date().toISOString().slice(0, 10),
              author: "dataset-engine",
              note: "AI-Ready 생성 시 자동 생성",
              tree: parseAasTree(env),
            },
          ]}
        />
      )}
    </section>
  )
}
