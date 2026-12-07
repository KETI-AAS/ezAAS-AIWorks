"use client"

// 데이터셋 묶음의 특별한 칸(카드 0225): 데이터셋 파일(D1) · 읽은 데이터 카테고리 · 고른 파일 줄(D2). D3(대조)은 0222 가 목록에 칸을 넣는다.
// 글 · 고르기 · 긴 글 · 키워드 칸(세부 유형 · 제목 · 적용 과제 · 공개 범위 · 개요 · 키워드)은 칸 목록과 field-view 가 그린다.
import { FIELD_NAME, SOURCE_WORDS } from "@/lib/register/field-names"
import { AssetFileField, Field, LockedBox } from "@/components/register/step2/field-parts"
import type { DatasetForm } from "@/components/register/step2/form-options"
import { formatBytes } from "@/lib/inference/checks"
import { NOTE_TEXT } from "@/lib/register/question-text"

export type DatasetView = {
  form: DatasetForm
  setForm: (next: DatasetForm) => void
  file: File | null
  setFile: (file: File | null) => void
  fileProblem: string | null
  submitting: boolean
  category: string
  fileType: string
  detailTypeOptions: string[]
  knownKeywords: string[]
  onRegisterKeyword: (keyword: string) => void
}

function extensionOf(name: string) {
  const dot = name.lastIndexOf(".")
  return dot >= 0 ? name.slice(dot + 1).toLowerCase() : ""
}

export function DatasetFileView({ d }: { d: DatasetView }) {
  return (
    <Field label={FIELD_NAME.datasetFile} required>
      <AssetFileField testId="asset-file-dataset" fieldKey="dsFile" accept="" file={d.file} onChange={d.setFile} problem={d.fileProblem} disabled={d.submitting} />
      <p className="text-xs text-muted-foreground">CSV · Parquet · 이미지 묶음 .zip 등 학습에 쓴 파일을 그대로 올려 주세요.</p>
    </Field>
  )
}

export function DatasetCategoryView({ d }: { d: DatasetView }) {
  return (
    <Field label={FIELD_NAME.datasetCategory} source={SOURCE_WORDS.aasFileType}>
      <LockedBox value={d.category} />
      <p className="text-xs text-muted-foreground">AAS 파일 형식 칸(<span className="font-mono">Metadata.Filetype</span>): {d.fileType || "—"}</p>
    </Field>
  )
}

export function DatasetFileReadView({ d }: { d: DatasetView }) {
  const { file } = d
  return (
    <Field label={NOTE_TEXT.datasetRead}>
      <div data-testid="dataset-file-read">
        <LockedBox value={file ? `${file.name} · ${formatBytes(file.size)}${extensionOf(file.name) ? ` · ${extensionOf(file.name)}` : ""}` : "—"} />
      </div>
      <p className="text-xs text-muted-foreground">{NOTE_TEXT.datasetReadHelp}</p>
    </Field>
  )
}
