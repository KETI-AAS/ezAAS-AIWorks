"use client"

// 데이터셋 묶음 물음 셋: 데이터셋 파일(D1) · 데이터 꼴(D2) · 데이터셋 소개(D4). D3(대조)은 0222 가 question-flow 에서 켠다.
import { AssetFileField, Field, FieldRule, KeywordField, LockedBox } from "@/components/register/step2/field-parts"
import { taskItems, visibilityOptions, type DatasetForm } from "@/components/register/step2/form-options"
import { QuestionShell, type QuestionNav } from "@/components/register/step2/question-shell"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { formatBytes } from "@/lib/inference/checks"
import { keywordsGap, summaryGap } from "@/lib/register/model-card"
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

function FileQuestion({ d, nav }: { d: DatasetView; nav: QuestionNav }) {
  return (
    <QuestionShell id="D1" nav={nav}>
      <Field label="데이터셋 파일" required>
        <AssetFileField testId="asset-file-dataset" fieldKey="dsFile" accept="" file={d.file} onChange={d.setFile} problem={d.fileProblem} disabled={d.submitting} />
        <p className="text-xs text-muted-foreground">CSV · Parquet · 이미지 묶음 .zip 등 학습에 쓴 파일을 그대로 올려 주세요.</p>
      </Field>
    </QuestionShell>
  )
}

function ShapeQuestion({ d, nav }: { d: DatasetView; nav: QuestionNav }) {
  const { form, file } = d
  return (
    <QuestionShell id="D2" nav={nav}>
      <div className="grid gap-5 md:grid-cols-2">
        <Field label="데이터 카테고리" auto>
          <LockedBox value={d.category} />
          <p className="text-xs text-muted-foreground">AAS 파일 형식 칸(<span className="font-mono">Metadata.Filetype</span>): {d.fileType || "—"}</p>
        </Field>
        <Field label="세부 유형" required>
          <Select value={form.detailType} onValueChange={(value) => d.setForm({ ...form, detailType: value as string })}>
            <SelectTrigger data-reg-field="dsDetailType" className="h-10 w-full rounded-lg"><SelectValue placeholder="세부 유형 선택" /></SelectTrigger>
            <SelectContent>{d.detailTypeOptions.map((type) => <SelectItem key={type} value={type}>{type}</SelectItem>)}</SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">카테고리에 맞는 데이터의 구체적인 성격을 선택해 주세요.</p>
        </Field>
      </div>
      <Field label={NOTE_TEXT.datasetRead}>
        <div data-testid="dataset-file-read">
          <LockedBox value={file ? `${file.name} · ${formatBytes(file.size)}${extensionOf(file.name) ? ` · ${extensionOf(file.name)}` : ""}` : "—"} />
        </div>
        <p className="text-xs text-muted-foreground">{NOTE_TEXT.datasetReadHelp}</p>
      </Field>
    </QuestionShell>
  )
}

function IntroQuestion({ d, nav }: { d: DatasetView; nav: QuestionNav }) {
  const { form } = d
  return (
    <QuestionShell id="D4" nav={nav}>
      <Field label="제목" required>
        <Input data-reg-field="dsTitle" value={form.title} onChange={(event) => d.setForm({ ...form, title: event.target.value })} placeholder="데이터셋 제목을 입력해 주세요" className="h-11 px-4" />
        <p className="text-xs text-muted-foreground">AAS 에 데이터셋 이름이 없을 때만 이 제목이 새 데이터셋의 이름이 됩니다.</p>
      </Field>
      <div className="grid gap-5 md:grid-cols-2">
        <Field label="적용 과제" required>
          <Select items={taskItems} value={form.task} onValueChange={(value) => d.setForm({ ...form, task: value as string })}>
            <SelectTrigger data-reg-field="dsTask" className="h-10 w-full rounded-lg"><SelectValue placeholder="과제 선택" /></SelectTrigger>
            <SelectContent>{taskItems.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">이 데이터셋이 쓰이는 일의 갈래입니다 — 등록 때 서버에 저장됩니다.</p>
        </Field>
        <Field label="공개 범위" required>
          <Select value={form.visibility} onValueChange={(value) => d.setForm({ ...form, visibility: value as string })}>
            <SelectTrigger data-reg-field="dsLicense" className="h-10 w-full rounded-lg"><SelectValue /></SelectTrigger>
            <SelectContent>{visibilityOptions.map((option) => <SelectItem key={option} value={option}>{option}</SelectItem>)}</SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">누가 볼 수 있는지를 고르는 칸입니다 — 저장되고, 데이터셋 파일 내려받기에만 적용됩니다.</p>
        </Field>
      </div>
      <Field label="개요" required>
        <Textarea data-reg-field="dsSummary" value={form.summary} onChange={(event) => d.setForm({ ...form, summary: event.target.value })} placeholder="데이터셋의 내용과 활용 목적을 설명해 주세요" className="min-h-28" />
        <p className="text-xs text-muted-foreground">데이터셋이 무엇이고 어디에 쓰는지 적는 칸입니다 — 이 데이터셋을 처음 등록한 사람의 개요가 상세에 보입니다.</p>
        <FieldRule gap={summaryGap(form.summary)} rule="500자까지 저장합니다." />
      </Field>
      <Field label="키워드" required>
        <KeywordField fieldId="dsKeywords" value={form.keywords} suggestions={d.knownKeywords} onChange={(keywords) => d.setForm({ ...form, keywords })} onRegister={d.onRegisterKeyword} />
        <p className="text-xs text-muted-foreground">단어를 입력하거나 기존 키워드를 선택해 주세요.</p>
        <FieldRule gap={keywordsGap(form.keywords)} rule="10개까지 · 하나는 30자까지 저장합니다." />
      </Field>
    </QuestionShell>
  )
}

export function DatasetQuestion({ id, dataset, nav }: { id: "D1" | "D2" | "D4"; dataset: DatasetView; nav: QuestionNav }) {
  if (id === "D1") return <FileQuestion d={dataset} nav={nav} />
  if (id === "D2") return <ShapeQuestion d={dataset} nav={nav} />
  return <IntroQuestion d={dataset} nav={nav} />
}
