"use client"

// 데이터셋 묶음의 특별한 칸(카드 0225): 데이터셋 파일(D1) · 읽은 데이터 카테고리 · 고른 파일 줄(D2). D3(대조)은 0222 가 목록에 칸을 넣는다.
// 글 · 고르기 · 긴 글 · 키워드 칸(세부 유형 · 제목 · 공개 범위 · 개요 · 키워드)은 칸 목록과 field-view 가 그린다.
import { DatasetSummaryBlock } from "@/components/register/step2/dataset-summary-block"
import { datasetTargetNote } from "@/lib/register/column-checks"
import { TOO_BIG_TO_PICK } from "@/lib/register/dataset-summary"
import { FIELD_NAME, SOURCE_WORDS } from "@/lib/register/field-names"
import type { DatasetRead } from "@/lib/register/use-dataset-summary"
import { AssetFileField, Field, LockedBox, SourceLine } from "@/components/register/step2/field-parts"
import type { DatasetForm } from "@/components/register/step2/form-options"
import { formatBytes } from "@/lib/inference/checks"
import { NOTE_TEXT } from "@/lib/register/question-text"

export type DatasetView = {
  form: DatasetForm
  setForm: (next: DatasetForm) => void
  file: File | null
  setFile: (file: File | null) => void
  /** 고른 파일에서 읽은 값(0234) */
  read: DatasetRead
  fileProblem: string | null
  submitting: boolean
  category: string
  fileType: string
  detailTypeOptions: string[]
  knownKeywords: string[]
  onRegisterKeyword: (keyword: string) => void
  /** AAS 묶음에서 적은 타깃 열 — 읽은 파일 열에 없으면 알린다(0256 감사 7) */
  target: string
  /** 카테고리를 데이터셋 파일 확장자에서 정했나(아니면 AAS 파일 형식 칸) · 입력 모달리티와 다를 때의 알림(0256 감사 14) */
  categoryFromFile: boolean
  modalityNote: string | null
}

const READ_TEXT: Record<DatasetRead["state"], string> = {
  none: NOTE_TEXT.datasetReadHelp,
  reading: "파일 안을 읽는 중입니다.",
  done: "AAS · 모델과 맞대어 보지는 않습니다.",
  too_big: TOO_BIG_TO_PICK,
  failed: "파일 안을 지금 읽지 못했습니다. 등록은 그대로 할 수 있습니다.",
}

function extensionOf(name: string) {
  const dot = name.lastIndexOf(".")
  return dot >= 0 ? name.slice(dot + 1).toLowerCase() : ""
}

export function DatasetFileView({ d }: { d: DatasetView }) {
  return (
    <Field label={FIELD_NAME.datasetFile} required>
      <AssetFileField testId="asset-file-dataset" fieldKey="dsFile" accept="" file={d.file} onChange={d.setFile} problem={d.fileProblem} contentChecked={false} disabled={d.submitting} />
      <p className="text-xs text-muted-foreground">CSV · Parquet · 이미지 묶음 .zip 등 학습에 쓴 파일을 그대로 올려 주세요.</p>
    </Field>
  )
}

export function DatasetCategoryView({ d }: { d: DatasetView }) {
  return (
    <Field label={FIELD_NAME.datasetCategory} source={d.categoryFromFile ? SOURCE_WORDS.datasetFileFormat : d.fileType ? SOURCE_WORDS.aasFileType : NOTE_TEXT.noFileType}>
      <LockedBox value={d.categoryFromFile || d.fileType ? d.category : ""} />
      <p className="text-xs text-muted-foreground">AAS 파일 형식 칸(<span className="font-mono">Metadata.Filetype</span>): {d.fileType || "—"}</p>
      {d.modalityNote && <p className="text-xs text-destructive [overflow-wrap:anywhere]" role="alert" data-testid="dataset-modality-note">{d.modalityNote}</p>}
    </Field>
  )
}

function TargetNote({ names, target }: { names: string[]; target: string }) {
  const text = datasetTargetNote(names, target)
  return text ? <p className="text-xs text-destructive [overflow-wrap:anywhere]" role="alert" data-testid="dataset-target-note">{text}</p> : null
}

export function DatasetFileReadView({ d }: { d: DatasetView }) {
  const { file } = d
  return (
    <Field label={NOTE_TEXT.datasetRead}>
      <div data-testid="dataset-file-read">
        <LockedBox value={file ? `${file.name} · ${formatBytes(file.size)}${extensionOf(file.name) ? ` · ${extensionOf(file.name)}` : ""}` : "—"} />
      </div>
      <SourceLine text={file ? SOURCE_WORDS.datasetFile : null} testId="origin-dataset-file" />
      {d.read.state === "done" && <DatasetSummaryBlock summary={d.read.summary} />}
      {d.read.state === "done" && <TargetNote names={d.read.summary.columnNames} target={d.target} />}
      <p className="text-xs text-muted-foreground" aria-live="polite">{READ_TEXT[d.read.state]}</p>
    </Field>
  )
}
