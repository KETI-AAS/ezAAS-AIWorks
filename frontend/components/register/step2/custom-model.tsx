"use client"

// 모델 묶음의 특별한 칸(카드 0225): 모델 파일(또는 참조) · 모델 자산 유형 · 파이썬 판 · 태스크 밑 알림.
// 글 · 고르기 · 긴 글 · 키워드 칸(제목 · 태스크 · 공개 범위 · 개요 · 키워드)은 칸 목록과 field-view 가 그린다.
import { TaskMismatchNotice } from "@/components/register/task-mismatch-notice"
import { PathChoiceView } from "@/components/register/step2/custom-bundle"
import { AssetFileField, Field, LockedBox, SourceLine } from "@/components/register/step2/field-parts"
import { modelAssetOptions, type ModelAssetOption, type ModelAssetType, type ModelForm } from "@/components/register/step2/form-options"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import type { BundleMaterials } from "@/hooks/use-bundle-materials"
import { FIELD_NAME, SOURCE_WORDS } from "@/lib/register/field-names"
import type { ModelPath } from "@/lib/register/question-flow"
import { BUTTON_TEXT, NOTE_TEXT } from "@/lib/register/question-text"

export type ModelView = {
  form: ModelForm
  setForm: (next: ModelForm) => void
  file: File | null
  setFile: (file: File | null) => void
  fileProblem: string | null
  /** 모델 패키지의 재료(세 칸 · zip)와 점검(0226) */
  bundle: BundleMaterials
  zipProblem: string | null
  /** 올리기 방법 고르기(0237) — 다른 방법에서 고른 파일은 비우고 pathNote 로 알린다 */
  choosePath: (path: ModelPath) => void
  pathNote: string | null
  selectedAsset: ModelAssetOption
  submitting: boolean
  pythonVersion: string
  /** AAS 명판이 밝힌 버전(없으면 null) — 있으면 고르지 않는다 */
  aasPythonVersion: string | null
  setPythonVersion: (value: string) => void
  taskMismatch: string | null
  onBackToProblem: () => void
  knownKeywords: string[]
  onRegisterKeyword: (keyword: string) => void
}

export function ModelFileView({ m }: { m: ModelView }) {
  const { form, selectedAsset } = m
  if (selectedAsset.value === "package") return <PathChoiceView m={m} />
  return (
    <>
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
    </>
  )
}

export function AssetTypeView({ m }: { m: ModelView }) {
  const { form, selectedAsset } = m
  return (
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
  )
}

export function PythonVersionView({ m }: { m: ModelView }) {
  if (m.aasPythonVersion) {
    return (
      <Field label={FIELD_NAME.python}>
        <div data-reg-field="pyVer" data-testid="python-from-aas">
          <LockedBox value={m.aasPythonVersion} />
        </div>
        <SourceLine text={SOURCE_WORDS.aas} testId="python-origin" />
      </Field>
    )
  }
  return (
    <Field label={FIELD_NAME.python}>
      <Select value={m.pythonVersion || "none"} onValueChange={(value) => m.setPythonVersion(value === "none" ? "" : (value as string))}>
        <SelectTrigger data-reg-field="pyVer" className="h-10 w-full rounded-lg"><SelectValue>{(v: string | null) => (!v || v === "none" ? NOTE_TEXT.pythonNone : v)}</SelectValue></SelectTrigger>
        <SelectContent>
          {[["none", NOTE_TEXT.pythonNone], ["3.9", "3.9"], ["3.12", "3.12"]].map(([value, label]) => (
            <SelectItem key={value} value={value}>{label}</SelectItem>
          ))}
        </SelectContent>
      </Select>
      <SourceLine text={m.pythonVersion ? SOURCE_WORDS.typed : NOTE_TEXT.pythonMissing} testId="python-origin" />
    </Field>
  )
}

/** 태스크 칸 밑: 추론 칸의 문제 종류와 엇갈리면 알리고(등록은 막지 않는다) 문제 종류 물음으로 돌아가는 단추. */
export function TaskMismatchBelow({ m }: { m: ModelView }) {
  return (
    <>
      <TaskMismatchNotice text={m.taskMismatch} testId="task-mismatch" />
      {m.taskMismatch && (
        <div>
          <Button variant="outline" size="sm" onClick={m.onBackToProblem} data-testid="task-mismatch-back">
            {BUTTON_TEXT.backToProblem}
          </Button>
        </div>
      )}
    </>
  )
}
