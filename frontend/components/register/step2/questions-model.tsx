"use client"

// 모델 묶음 물음 넷: 모델 파일(M1) · 파이썬 판(M2, 넘길 수 있음) · 제목 · 적용 과제(M3) · 모델 소개(M4).
import { TaskMismatchNotice } from "@/components/register/task-mismatch-notice"
import { AssetFileField, Field, FieldRule, KeywordField } from "@/components/register/step2/field-parts"
import { modelAssetOptions, taskItems, visibilityOptions, type ModelAssetOption, type ModelAssetType, type ModelForm } from "@/components/register/step2/form-options"
import { QuestionShell, type QuestionNav } from "@/components/register/step2/question-shell"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { keywordsGap, summaryGap } from "@/lib/register/model-card"
import { BUTTON_TEXT, NOTE_TEXT } from "@/lib/register/question-text"

export type ModelView = {
  form: ModelForm
  setForm: (next: ModelForm) => void
  file: File | null
  setFile: (file: File | null) => void
  fileProblem: string | null
  selectedAsset: ModelAssetOption
  submitting: boolean
  pythonVersion: string
  setPythonVersion: (value: string) => void
  taskMismatch: string | null
  onBackToProblem: () => void
  knownKeywords: string[]
  onRegisterKeyword: (keyword: string) => void
}

function ModelFileQuestion({ m, nav }: { m: ModelView; nav: QuestionNav }) {
  const { form, selectedAsset } = m
  return (
    <QuestionShell id="M1" nav={nav}>
      {selectedAsset.source === "file" ? (
        <Field label={`${selectedAsset.label} 파일`} required>
          <AssetFileField
            key={selectedAsset.value}
            testId="asset-file-model"
            fieldKey="file"
            accept={selectedAsset.accept || ""}
            file={m.file}
            onChange={m.setFile}
            problem={m.fileProblem}
            disabled={m.submitting}
          />
          <p className="text-xs text-muted-foreground">지원 형식: {selectedAsset.accept?.split(",").join(", ")}</p>
        </Field>
      ) : (
        <Field label={selectedAsset.referenceLabel || "모델 참조"} required>
          <Input
            value={form.artifactReference}
            onChange={(event) => m.setForm({ ...form, artifactReference: event.target.value })}
            placeholder={selectedAsset.referencePlaceholder}
            className="h-11 px-4 font-mono text-sm"
          />
        </Field>
      )}
      {selectedAsset.dependencyLabel && (
        <Field label={selectedAsset.dependencyLabel} required>
          <Input
            value={form.dependencyReference}
            onChange={(event) => m.setForm({ ...form, dependencyReference: event.target.value })}
            placeholder={selectedAsset.dependencyPlaceholder}
            className="h-11 px-4"
          />
        </Field>
      )}
      <details className="rounded-xl border border-border bg-muted/40 px-4 py-3" data-testid="asset-type-details">
        <summary className="flex cursor-pointer flex-wrap items-baseline gap-x-2 gap-y-0.5 text-sm font-medium">
          <span className="whitespace-nowrap">{NOTE_TEXT.assetTypeSummary}</span>{" "}
          <span className="text-xs font-normal text-muted-foreground">{NOTE_TEXT.assetTypeHelp}</span>
        </summary>
        <div className="mt-3 flex flex-col gap-3">
          <Select
            value={form.assetType}
            onValueChange={(value) => {
              m.setFile(null)
              m.setForm({ ...form, assetType: value as ModelAssetType, artifactReference: "", dependencyReference: "" })
            }}
          >
            <SelectTrigger data-reg-field="assetType" className="h-11 w-full rounded-lg">
              {/* 고른 값의 이름을 보인다(목록을 열기 전에도 「package」 같은 값 글자가 아니라 「모델 패키지」) */}
              <SelectValue>{(v: string | null) => modelAssetOptions.find((o) => o.value === v)?.label ?? ""}</SelectValue>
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
            <p className="text-sm font-medium text-foreground">{selectedAsset.examples}</p>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{selectedAsset.description}</p>
          </div>
        </div>
      </details>
    </QuestionShell>
  )
}

function PythonQuestion({ m, nav }: { m: ModelView; nav: QuestionNav }) {
  return (
    <QuestionShell id="M2" nav={nav}>
      <Field label="파이썬 판">
        <Select value={m.pythonVersion || "none"} onValueChange={(value) => m.setPythonVersion(value === "none" ? "" : (value as string))}>
          <SelectTrigger data-reg-field="pyVer" className="h-10 w-full rounded-lg"><SelectValue placeholder="고르지 않음" /></SelectTrigger>
          <SelectContent>
            {[["none", "고르지 않음"], ["3.9", "3.9"], ["3.12", "3.12"]].map(([value, label]) => (
              <SelectItem key={value} value={value}>{label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
    </QuestionShell>
  )
}

function TitleQuestion({ m, nav }: { m: ModelView; nav: QuestionNav }) {
  const { form } = m
  return (
    <QuestionShell id="M3" nav={nav}>
      <Field label="제목" required>
        <Input data-reg-field="title" value={form.title} onChange={(event) => m.setForm({ ...form, title: event.target.value })} placeholder="모델 제목을 입력해 주세요" className="h-11 px-4" />
        <p className="text-xs text-muted-foreground">등록한 모델의 이름입니다 — 모델 목록과 상세에 보입니다.</p>
      </Field>
      <Field label="적용 과제" required>
        <Select items={taskItems} value={form.task} onValueChange={(value) => m.setForm({ ...form, task: value as string })}>
          <SelectTrigger data-reg-field="task" className="h-10 w-full rounded-lg"><SelectValue placeholder="과제 선택" /></SelectTrigger>
          <SelectContent>{taskItems.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">이 모델이 하는 일의 갈래입니다 — 목록 · 찾기에 쓰입니다. 추론 칸의 「문제 종류」 와는 따로 정합니다.</p>
        <TaskMismatchNotice text={m.taskMismatch} testId="task-mismatch" />
        {m.taskMismatch && (
          <div>
            <Button variant="outline" size="sm" onClick={m.onBackToProblem} data-testid="task-mismatch-back">
              {BUTTON_TEXT.backToProblem}
            </Button>
          </div>
        )}
      </Field>
    </QuestionShell>
  )
}

function IntroQuestion({ m, nav }: { m: ModelView; nav: QuestionNav }) {
  const { form } = m
  return (
    <QuestionShell id="M4" nav={nav}>
      <Field label="공개 범위" required>
        <Select value={form.license} onValueChange={(value) => m.setForm({ ...form, license: value as string })}>
          <SelectTrigger data-reg-field="license" className="h-10 w-full rounded-lg"><SelectValue /></SelectTrigger>
          <SelectContent>{visibilityOptions.map((option) => <SelectItem key={option} value={option}>{option}</SelectItem>)}</SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">저장해 모델 상세에 보입니다 — 아직 적용되지 않아 누구나 볼 수 있습니다.</p>
      </Field>
      <Field label="개요" required>
        <Textarea data-reg-field="summary" value={form.summary} onChange={(event) => m.setForm({ ...form, summary: event.target.value })} placeholder="모델의 목적과 활용 방식을 설명해 주세요" className="min-h-28" />
        <FieldRule gap={summaryGap(form.summary)} rule="500자까지 저장합니다 — 모델 상세에 그대로 보입니다." />
      </Field>
      <Field label="키워드" required>
        <KeywordField fieldId="keywords" value={form.keywords} suggestions={m.knownKeywords} onChange={(keywords) => m.setForm({ ...form, keywords })} onRegister={m.onRegisterKeyword} />
        <p className="text-xs text-muted-foreground">입력하거나 기존 키워드를 눌러 모델에 추가해 주세요.</p>
        <FieldRule gap={keywordsGap(form.keywords)} rule="10개까지 · 하나는 30자까지 저장합니다." />
      </Field>
    </QuestionShell>
  )
}

export function ModelQuestion({ id, model, nav }: { id: "M1" | "M2" | "M3" | "M4"; model: ModelView; nav: QuestionNav }) {
  if (id === "M1") return <ModelFileQuestion m={model} nav={nav} />
  if (id === "M2") return <PythonQuestion m={model} nav={nav} />
  if (id === "M3") return <TitleQuestion m={model} nav={nav} />
  return <IntroQuestion m={model} nav={nav} />
}
