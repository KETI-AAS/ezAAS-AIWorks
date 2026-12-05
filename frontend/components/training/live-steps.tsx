"use client"

/**
 * AI Training 2~5단계의 "실제 연결 모드" 화면.
 * NEXT_PUBLIC_DATASET_ORCHESTRATION_API_URL 이 설정된 경우 training-workbench 가 mock 단계 대신 사용한다.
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
  FileSpreadsheet,
  Filter,
  FolderSearch,
  Info,
  LoaderCircle,
  Rows3,
  Sparkles,
  Upload,
} from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { toast } from "sonner"

import { Badge } from "@/components/ui/badge"
import { Button, buttonVariants } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Separator } from "@/components/ui/separator"
import { type AIReadyDataset, downloadUrl, fetchDatasetPreview } from "@/lib/api/dataset-orchestration"
import {
  type LiveMappingRow,
  type LiveSession,
  type LiveStatus,
  SOURCE_PRESETS,
  candidateOf,
  confirmMapping,
  connectAndAnalyze,
  encodingOf,
  generateDataset,
  selectColumn,
} from "@/lib/training-orchestration"
import { cn } from "@/lib/utils"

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

function LiveBadge() {
  return (
    <Badge variant="outline" className="gap-1.5 rounded-full border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-900/50 dark:bg-sky-950/40 dark:text-sky-400">
      <span className="size-1.5 rounded-full bg-sky-500" />
      Dataset Orchestration 연결됨
    </Badge>
  )
}

function confidenceColor(value: number): string {
  if (value >= 0.8) return "bg-emerald-500"
  if (value >= 0.5) return "bg-amber-500"
  return "bg-red-500"
}

const STATUS_STYLE: Record<LiveStatus, { label: string; className: string }> = {
  auto: {
    label: "자동 매핑",
    className: "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-400",
  },
  review: {
    label: "검토 필요",
    className: "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-500",
  },
  missing: {
    label: "후보 없음",
    className: "border-red-200 bg-red-50 text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-400",
  },
  excluded: { label: "제외", className: "" },
}

function StatusBadge({ status }: { status: LiveStatus }) {
  const s = STATUS_STYLE[status]
  return status === "excluded" ? <Badge variant="secondary">{s.label}</Badge> : <Badge className={s.className}>{s.label}</Badge>
}

function PreviewTable({ columns, rows }: { columns: string[]; rows: (string | null)[][] }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-border">
      <table className="w-full min-w-[640px] text-sm">
        <thead>
          <tr className="border-b border-border bg-muted/40 text-left">
            {columns.map((c) => (
              <th key={c} className="whitespace-nowrap px-3 py-2.5 font-mono text-xs font-medium text-muted-foreground">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i} className="border-b border-border last:border-0">
              {row.map((cell, j) => (
                <td key={j} className="whitespace-nowrap px-3 py-2.5 font-mono text-xs tabular-nums">
                  {cell ?? <span className="text-muted-foreground">-</span>}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function fmt(v: unknown): string | null {
  if (v === null || v === undefined) return null
  if (typeof v === "number") return Number.isInteger(v) ? String(v) : v.toFixed(4).replace(/0+$/, "")
  return String(v)
}

/* ================================================================== 2. 데이터 연결 */

export function LiveUploadStep({
  session,
  onConnected,
  onReset,
  onBack,
  onNext,
}: {
  session: LiveSession | null
  onConnected: (session: LiveSession) => void
  onReset: () => void
  onBack: () => void
  onNext: () => void
}) {
  const [presetId, setPresetId] = useState(SOURCE_PRESETS[0].id)
  const [location, setLocation] = useState(SOURCE_PRESETS[0].config.location)
  const [pattern, setPattern] = useState(SOURCE_PRESETS[0].config.pattern ?? "*.csv")
  const [annotation, setAnnotation] = useState(SOURCE_PRESETS[0].config.annotation_uri ?? "")
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)

  const choose = (id: string) => {
    const p = SOURCE_PRESETS.find((x) => x.id === id)
    setPresetId(id)
    if (p) {
      setLocation(p.config.location)
      setPattern(p.config.pattern ?? "*.csv")
      setAnnotation(p.config.annotation_uri ?? "")
    }
  }

  const run = async () => {
    setBusy(true)
    setError(null)
    setProgress([])
    const name = SOURCE_PRESETS.find((p) => p.id === presetId)?.title ?? location
    try {
      const s = await connectAndAnalyze(name, { location, pattern, annotation_uri: annotation || null }, (m) =>
        setProgress((prev) => [...prev, m]),
      )
      onConnected(s)
      toast.success("데이터 연결과 분석이 완료되었습니다")
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card>
      <CardContent className="flex flex-col gap-6 py-2">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <StepHeader n={2} title="데이터 연결">
            저장소에 있는 레거시 CSV를 업로드 없이 직접 읽어 분석합니다. 파일이 많아도 서버로 옮기지 않습니다.
          </StepHeader>
          <LiveBadge />
        </div>

        {!session ? (
          <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
            <div className="flex flex-col gap-4">
              <div className="grid gap-3 md:grid-cols-2" role="radiogroup" aria-label="데이터 소스 예시">
                {SOURCE_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    role="radio"
                    aria-checked={presetId === p.id}
                    onClick={() => choose(p.id)}
                    className={cn(
                      "flex flex-col gap-1 rounded-xl border p-4 text-left transition-colors",
                      presetId === p.id ? "border-primary bg-primary/5 ring-2 ring-primary/20" : "border-border hover:bg-muted/40",
                    )}
                  >
                    <span className="flex items-center gap-2 text-sm font-medium">
                      <Database className="size-4 text-primary" />
                      {p.title}
                    </span>
                    <span className="text-xs leading-5 text-muted-foreground">{p.description}</span>
                  </button>
                ))}
              </div>

              <div className="flex flex-col gap-3 rounded-xl border border-border p-4">
                {[
                  { label: "저장 위치 (URI)", value: location, set: setLocation, ph: "s3://landing/폴더/ 또는 서버 경로" },
                  { label: "파일 패턴", value: pattern, set: setPattern, ph: "*.csv 또는 **/*.csv (하위 폴더 포함)" },
                  { label: "컬럼 정의서 (선택)", value: annotation, set: setAnnotation, ph: "s3://landing/폴더/annotation.xlsx" },
                ].map((f) => (
                  <label key={f.label} className="grid gap-1.5 text-sm">
                    <span className="font-medium">{f.label}</span>
                    <Input value={f.value} onChange={(e) => f.set(e.target.value)} placeholder={f.ph} className="font-mono text-xs" />
                  </label>
                ))}
                <Button onClick={run} disabled={busy || !location} className="mt-1">
                  {busy ? <LoaderCircle className="animate-spin" /> : <FolderSearch />}
                  {busy ? "연결 및 분석 중" : "연결하고 분석하기"}
                </Button>
                {progress.length > 0 && (
                  <ol aria-live="polite" className="flex flex-col gap-1.5 text-sm">
                    {progress.map((m, i) => {
                      const done = i < progress.length - 1 || !busy
                      return (
                        <li key={m} className={cn("flex items-center gap-2", done ? "text-muted-foreground" : "font-medium")}>
                          {done ? <Check className="size-4 text-emerald-500" /> : <LoaderCircle className="size-4 animate-spin text-primary" />}
                          {m}
                        </li>
                      )
                    })}
                  </ol>
                )}
                {error && (
                  <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                    {error}
                  </p>
                )}
              </div>
            </div>

            <aside className="flex flex-col gap-3 rounded-xl border border-border bg-muted/20 p-4">
              <div className="flex items-center gap-2">
                <Info className="size-4 text-primary" />
                <h3 className="text-sm font-semibold">데이터 수집 방식</h3>
              </div>
              <ul className="flex flex-col gap-2 text-xs leading-5 text-muted-foreground">
                <li>• CSV 커넥터가 저장 위치의 파일 목록과 헤더를 읽어 같은 구조끼리 묶습니다.</li>
                <li>• 샘플 행으로 컬럼 의미·단위·값 분포를 프로파일링하고, 전체 행 수를 집계합니다.</li>
                <li>• 컬럼 정의서가 있으면 컬럼 설명·역할을 의미 해석 근거로 사용합니다.</li>
                <li>• 한글 CSV(CP949) 인코딩을 자동 판별합니다.</li>
              </ul>
            </aside>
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
                  <Check className="size-4 shrink-0 text-emerald-500" />
                </div>
                <p className="mt-0.5 truncate font-mono text-xs text-muted-foreground">
                  {location}
                  {pattern}
                </p>
              </div>
              <Button size="sm" variant="outline" onClick={onReset}>
                다른 데이터 연결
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
                  { icon: Rows3, label: "전체 행 수", value: session.legacy.record_count.toLocaleString() },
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
                {session.groupCount > 1 ? ` 컬럼 구성이 다른 파일 묶음 ${session.groupCount}개 중 가장 큰 묶음을 사용합니다.` : ""}
              </p>
              {session.annotation?.warnings.length ? (
                <ul className="flex flex-col gap-1 rounded-lg bg-amber-50 p-3 text-xs text-amber-800 dark:bg-amber-950/40 dark:text-amber-400">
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
            다음: Semantic Mapping
            <ArrowRight />
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}

/* ================================================================== 3. Semantic Mapping */

export function LiveMappingStep({
  session,
  rows,
  onRowsChange,
  onBack,
  onNext,
}: {
  session: LiveSession
  rows: LiveMappingRow[]
  onRowsChange: (rows: LiveMappingRow[]) => void
  onBack: () => void
  onNext: () => void
}) {
  const count = (s: LiveStatus) => rows.filter((r) => r.status === s).length
  const f = session.feasibility
  const tone = (v: string) =>
    v === "feasible" ? "text-emerald-600" : v === "conditional" ? "text-amber-600" : "text-red-600"

  return (
    <Card>
      <CardContent className="flex flex-col gap-6 py-2">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <StepHeader n={3} title="Semantic Mapping">
            모델 AAS에 기술된 입력 요구조건(개념·단위·자료형)과 데이터 컬럼을 비교해 후보를 찾습니다. 근거가 부족하면 자동으로 연결하지 않습니다.
          </StepHeader>
          <div className="flex flex-wrap items-center gap-2">
            <Badge className={STATUS_STYLE.auto.className}>자동 매핑 {count("auto")}</Badge>
            <Badge className={STATUS_STYLE.review.className}>검토 필요 {count("review")}</Badge>
            {count("missing") > 0 && <Badge className={STATUS_STYLE.missing.className}>후보 없음 {count("missing")}</Badge>}
            <Badge variant="secondary">제외 {count("excluded")}</Badge>
          </div>
        </div>

        <div className="grid gap-6 2xl:grid-cols-[1fr_300px]">
          <div className="min-w-0 overflow-x-auto rounded-xl border border-border">
            <table className="w-full min-w-[820px] text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/40 text-left text-xs text-muted-foreground">
                  <th className="px-3 py-2.5 font-medium">모델 입력 (AAS)</th>
                  <th className="px-3 py-2.5 font-medium">의미</th>
                  <th className="px-3 py-2.5 font-medium">선택된 컬럼</th>
                  <th className="px-3 py-2.5 font-medium">타입</th>
                  <th className="px-3 py-2.5 font-medium">신뢰도</th>
                  <th className="px-3 py-2.5 font-medium">상태</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const c = candidateOf(row)
                  const score = row.column ? (c?.score ?? 0) : 0
                  return (
                    <tr key={row.inputId} className="border-b border-border align-top last:border-0">
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-1.5 font-mono text-xs">
                          {row.inputName}
                          {row.isTarget && <Badge variant="outline" className="h-4 px-1 text-[10px]">정답</Badge>}
                          {row.required && <span className="text-red-500" title="필수 입력">*</span>}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-xs text-muted-foreground">{row.meaning}</td>
                      <td className="px-3 py-3">
                        <select
                          value={row.column ?? ""}
                          aria-label={`${row.inputName} 매핑 컬럼`}
                          className="h-8 min-w-36 rounded-md border border-input bg-background px-2 font-mono text-xs outline-none focus:border-ring focus:ring-2 focus:ring-ring/30"
                          onChange={(e) =>
                            onRowsChange(rows.map((r) => (r.inputId === row.inputId ? selectColumn(r, e.target.value || null) : r)))
                          }
                        >
                          <option value="">{row.candidates.length ? "사용 안 함" : "후보 없음"}</option>
                          {row.candidates.map((cand) => (
                            <option key={cand.column} value={cand.column}>
                              {cand.column} ({Math.round(cand.score * 100)}%{cand.tier === "excluded" ? " · 부적합" : ""})
                            </option>
                          ))}
                        </select>
                        {c && (c.unknowns.length > 0 || c.conversion) && (
                          <p className="mt-1 max-w-56 text-[11px] leading-4 text-muted-foreground">
                            {c.conversion ? `단위 변환 ${c.conversion}` : `확인 필요: ${c.unknowns.join(", ")}`}
                          </p>
                        )}
                      </td>
                      <td className="px-3 py-3 font-mono text-xs text-muted-foreground">{row.type}</td>
                      <td className="px-3 py-3">
                        <div className="flex w-24 flex-col gap-1">
                          <span className="font-mono text-xs tabular-nums">{score.toFixed(2)}</span>
                          <span className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                            <span className={cn("block h-full rounded-full", confidenceColor(score))} style={{ width: `${score * 100}%` }} />
                          </span>
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <StatusBadge status={row.status} />
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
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
  const normal = rows.filter((r) => r.status === "auto")
  const excluded = rows.filter((r) => r.status === "excluded" && !r.required)

  const confirm = async () => {
    setBusy(true)
    setIssues(null)
    const r = await confirmMapping(session, rows)
    setBusy(false)
    if (r.ok) {
      toast.success("매핑 명세를 확정했습니다")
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
            검토가 필요한 매핑의 사용 여부를 결정합니다. 결정 내용은 매핑 명세에 근거와 함께 기록됩니다.
          </StepHeader>
          <div className="flex flex-wrap gap-2 self-start">
            <Badge variant="outline" className="rounded-full border-orange-200 bg-orange-50 px-3 py-1 text-orange-600">
              검토 필요 {reviewRows.length}
            </Badge>
            {missingRows.length > 0 && (
              <Badge variant="outline" className="rounded-full border-red-200 bg-red-50 px-3 py-1 text-red-600">
                필수 입력 누락 {missingRows.length}
              </Badge>
            )}
          </div>
        </div>

        <div className="flex flex-col gap-4 px-5 py-5">
          {missingRows.length > 0 && (
            <section className="rounded-xl border border-red-200 bg-red-50/60 p-4 dark:border-red-900/50 dark:bg-red-950/30">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-red-700 dark:text-red-400">
                <CircleX className="size-4" />
                대응되는 컬럼이 없는 필수 입력
              </h3>
              <ul className="mt-2 flex flex-wrap gap-2">
                {missingRows.map((r) => (
                  <li key={r.inputId} className="rounded-full border border-red-200 bg-background px-3 py-1 font-mono text-xs text-red-700">
                    {r.inputName} · {r.meaning}
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-xs leading-5 text-red-700/80 dark:text-red-400/80">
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
              <div className="px-5 py-10 text-center text-sm text-muted-foreground">검토가 필요한 매핑 항목이 없습니다.</div>
            ) : (
              reviewRows.map((row) => {
                const c = candidateOf(row)
                return (
                  <article key={row.inputId} className="grid gap-5 border-b border-border px-5 py-5 last:border-b-0 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)_220px] lg:items-center">
                    <div className="flex min-w-0 items-start gap-4">
                      <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
                        <AlertTriangle className="size-5" />
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-md bg-muted px-2 py-1 font-mono text-xs">{row.column}</span>
                          <ArrowRight className="size-3.5 text-muted-foreground" />
                          <span className="font-mono text-xs font-semibold">{row.inputName}</span>
                          <span className="text-xs text-muted-foreground">{row.meaning}</span>
                        </div>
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
                        <span key={m} className="text-orange-600">
                          {m}
                        </span>
                      ))}
                      {c?.conversion && <span>단위 변환: {c.conversion}</span>}
                    </div>
                    <fieldset className="grid grid-cols-2 gap-2 lg:grid-cols-1">
                      <legend className="sr-only">{row.inputName} 적용 여부</legend>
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
                          <input
                            type="radio"
                            name={`decision-${row.inputId}`}
                            checked={row.decision === value}
                            onChange={() => onRowsChange(rows.map((r) => (r.inputId === row.inputId ? { ...r, decision: value } : r)))}
                            className="size-4 accent-primary"
                          />
                          {value === "apply" ? "이 컬럼 사용" : "사용 안 함"}
                        </label>
                      ))}
                    </fieldset>
                  </article>
                )
              })
            )}
          </div>

          <details className="group rounded-xl border border-border">
            <summary className="flex cursor-pointer list-none items-center gap-3 px-5 py-4">
              <span className="flex size-6 items-center justify-center rounded-full bg-emerald-500 text-white">
                <Check className="size-3.5" />
              </span>
              <span className="font-semibold">자동 매핑 ({normal.length})</span>
            </summary>
            <div className="flex flex-wrap gap-2 border-t border-border px-5 py-4">
              {normal.length === 0 && <span className="text-xs text-muted-foreground">없음</span>}
              {normal.map((r) => (
                <span key={r.inputId} className="flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700">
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
            <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm dark:border-red-900/50 dark:bg-red-950/30">
              <p className="font-semibold text-red-700 dark:text-red-400">아직 매핑 명세를 확정할 수 없습니다</p>
              <ul className="mt-2 flex list-disc flex-col gap-1 pl-5 text-red-700/90 dark:text-red-400/90">
                {issues.map((i) => (
                  <li key={i}>{i}</li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <div className="flex flex-col-reverse gap-3 border-t border-border px-5 py-5 sm:flex-row sm:items-center sm:justify-between">
          <Button variant="outline" onClick={onReupload} className="border-orange-300 bg-orange-50 text-orange-700 hover:bg-orange-100 sm:min-w-56">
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
  const started = useRef(false)

  useEffect(() => {
    if (dataset || started.current) return
    started.current = true
    generateDataset(session).then((r) => {
      if (r.ok) {
        onGenerated(r.dataset)
        toast.success("AI-Ready 데이터셋을 생성했습니다")
      } else setIssues(r.issues)
    })
  }, [dataset, session, onGenerated])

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
            확정된 매핑 명세대로 필요한 컬럼만 저장소에서 추출해 단위 변환·자료형 변환·결측 처리 후 AI-Ready 데이터셋을 만듭니다.
          </StepHeader>
          <Badge
            className={cn(
              "gap-1.5 self-start rounded-full px-3 py-1",
              dataset
                ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                : issues
                  ? "border-red-200 bg-red-50 text-red-700"
                  : "border-blue-200 bg-blue-50 text-blue-700",
            )}
          >
            {dataset ? <CircleCheck className="size-3.5" /> : issues ? <CircleX className="size-3.5" /> : <LoaderCircle className="size-3.5 animate-spin" />}
            {dataset ? "전처리 완료" : issues ? "생성 실패" : "전처리 진행 중"}
          </Badge>
        </div>

        {!dataset ? (
          <div className="px-5 py-5">
            <section className="mx-auto flex max-w-3xl flex-col gap-4 rounded-xl border border-border bg-muted/10 px-6 py-8">
              {issues ? (
                <div role="alert" className="text-sm">
                  <p className="font-semibold text-red-700">AI-Ready 데이터셋을 만들지 못했습니다</p>
                  <ul className="mt-2 flex list-disc flex-col gap-1 pl-5 text-red-700/90">
                    {issues.map((i) => (
                      <li key={i}>{i}</li>
                    ))}
                  </ul>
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
                  </div>
                </div>
              )}
            </section>
          </div>
        ) : (
          <div className="flex flex-col gap-6 px-5 py-5">
            <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label="전처리 결과 요약">
              {[
                { icon: Database, title: "원본 컬럼", value: String(session.legacy.column_count), suffix: "개", desc: "레거시 데이터 컬럼", cls: "bg-blue-50 text-blue-600" },
                { icon: Columns3, title: "학습 데이터 컬럼", value: String(dataset.column_count), suffix: "개", desc: dataset.columns.join(", "), cls: "bg-emerald-50 text-emerald-600" },
                { icon: Filter, title: "사용하지 않은 컬럼", value: String(Math.max(session.legacy.column_count - dataset.column_count, 0)), suffix: "개", desc: "모델 입력과 무관한 컬럼", cls: "bg-orange-50 text-orange-600" },
                { icon: Rows3, title: "최종 데이터", value: dataset.record_count.toLocaleString("ko-KR"), suffix: `행 × ${dataset.column_count} 컬럼`, desc: dataset.validation.passed ? "입력 적합성 검증 통과" : "검증 경고 있음", cls: "bg-violet-50 text-violet-600" },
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
                    className={cn("gap-1 font-mono font-normal", ok ? "border-emerald-200 text-emerald-700" : "border-red-200 text-red-700")}
                  >
                    {ok ? <Check className="size-3" /> : <CircleX className="size-3" />}
                    {k}
                  </Badge>
                ))}
              </section>
            )}
            {dataset.validation.issues.length > 0 && (
              <ul className="flex flex-col gap-1 rounded-lg bg-amber-50 p-3 text-xs text-amber-800">
                {dataset.validation.issues.map((i) => (
                  <li key={i.message}>
                    [{i.severity}] {i.message}
                  </li>
                ))}
              </ul>
            )}

            <section className="flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <h3 className="font-semibold">AI-Ready 데이터 미리보기</h3>
                <Badge variant="secondary" className="font-normal">상위 5행</Badge>
              </div>
              {preview === null ? (
                <p className="text-sm text-muted-foreground">불러오는 중…</p>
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
              className={cn(buttonVariants({ variant: "outline" }), "border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100")}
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
              다음: AI Training 실행
              <ArrowRight className="size-4" />
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}
