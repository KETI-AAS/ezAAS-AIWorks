"use client"

// 모델 묶음의 특별한 칸(카드 0225): 모델 파일(또는 참조) · 모델 자산 유형 · 파이썬 판.
// 글 · 고르기 · 긴 글 · 키워드 칸(제목 · 공개 범위 · 개요 · 키워드)은 칸 목록과 field-view 가 그린다.
import { PathChoiceView } from "@/components/register/step2/custom-bundle"
import { AssetFileField, Field, LockedBox, SourceLine } from "@/components/register/step2/field-parts"
import { modelAssetOptions, type ModelAssetOption, type ModelAssetType, type ModelForm } from "@/components/register/step2/form-options"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import type { BundleMaterials } from "@/hooks/use-bundle-materials"
import { BASE_MODEL_MAX_CHARS, FROM_SCRATCH_CHOICE, NO_BASE_MODEL_ANSWER } from "@/lib/register/base-model"
import { FIELD_NAME, SOURCE_WORDS } from "@/lib/register/field-names"
import { isRegistrableAsset } from "@/lib/register/old-flow"
import type { AnsweredInference, ZipMeta } from "@/lib/register/bundle/zip-meta"
import type { ModelPath } from "@/lib/register/question-flow"
import { FILL_WORDS, NOTE_TEXT } from "@/lib/register/question-text"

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
  /** AAS 명판이 밝힌 바탕 모델 이름(없으면 null) — 있으면 묻지 않는다(0259) */
  aasBaseModel: string | null
  knownKeywords: string[]
  onRegisterKeyword: (keyword: string) => void
  /** AAS 묶음에서 적은 출력 이름 · 바꾸기 — 기준 답 물음이 기준 답 열과 맞대어 다르면 한 번 눌러 바꾼다(0256 감사 6) */
  outputNames: string[]
  setOutputNames: (names: string[]) => void
  /** 라벨을 기준 답 파일에서 채웠다 — 기준 답 물음은 「넘김」 으로 그 파일을 비우지 않는다(검수 72) */
  answerFillsLabels: boolean
  /** 앞에서 적은 추론 칸(A3 · A4) · 묶음 meta.json 값으로 바꾸기 — zip 물음이 맞대어 다르면 한 번 눌러 바꾼다(0256 감사 5) */
  answered: AnsweredInference
  applyZipMeta: (meta: ZipMeta) => void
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
        <Field label={selectedAsset.referenceLabel || "모델 참조"} required mark={form.artifactReference.trim() ? FILL_WORDS.typed : null}>
          <Input
            value={form.artifactReference}
            onChange={(event) => m.setForm({ ...form, artifactReference: event.target.value })}
            placeholder={selectedAsset.referencePlaceholder}
            className="h-11 px-4 font-mono text-sm"
          />
        </Field>
      )}
      {selectedAsset.dependencyLabel && (
        <Field label={selectedAsset.dependencyLabel} required mark={form.dependencyReference.trim() ? FILL_WORDS.typed : null}>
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
            {modelAssetOptions.map((option) => {
              const off = !isRegistrableAsset(option.value)
              return (
                <SelectItem key={option.value} value={option.value} disabled={off} data-testid={`asset-type-${option.value}`}>
                  {option.label} · {option.examples}
                  {off && <span className="text-xs text-muted-foreground"> — {NOTE_TEXT.assetTypeNotYet}</span>}
                </SelectItem>
              )
            })}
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

export function BaseModelView({ m }: { m: ModelView }) {
  if (m.aasBaseModel) {
    return (
      <Field label={FIELD_NAME.baseModel}>
        <div data-reg-field="baseModel" data-testid="base-model-from-aas">
          <LockedBox value={m.aasBaseModel} />
        </div>
        <SourceLine text={SOURCE_WORDS.aas} testId="base-model-origin" />
      </Field>
    )
  }
  const value = m.form.baseModel ?? ""
  const none = value === NO_BASE_MODEL_ANSWER
  const set = (baseModel: string) => m.setForm({ ...m.form, baseModel })
  return (
    <Field label={FIELD_NAME.baseModel} mark={value.trim() ? (none ? FILL_WORDS.picked : FILL_WORDS.typed) : null}>
      <Input
        data-reg-field="baseModel"
        value={none ? "" : value}
        onChange={(event) => set(event.target.value)}
        disabled={none || m.submitting}
        maxLength={BASE_MODEL_MAX_CHARS}
        placeholder="예: Qwen2.5-7B"
        aria-label={FIELD_NAME.baseModel}
        className="h-11 px-4"
      />
      <label className="flex cursor-pointer items-center gap-2 text-sm">
        <input type="checkbox" className="size-4 accent-primary" checked={none} disabled={m.submitting} onChange={(event) => set(event.target.checked ? NO_BASE_MODEL_ANSWER : "")} data-testid="base-model-none" />
        {FROM_SCRATCH_CHOICE}
      </label>
      <SourceLine text="이 모델이 어떤 모델에서 출발했는지 한 번만 묻습니다. 모르면 비워 두어도 됩니다." />
    </Field>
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
    <Field label={FIELD_NAME.python} mark={m.pythonVersion ? FILL_WORDS.picked : null}>
      <Select value={m.pythonVersion} onValueChange={(value) => m.setPythonVersion((value as string) ?? "")}>
        <SelectTrigger data-reg-field="pyVer" className="h-10 w-full rounded-lg"><SelectValue placeholder={NOTE_TEXT.pythonPlaceholder}>{(v: string | null) => v || NOTE_TEXT.pythonPlaceholder}</SelectValue></SelectTrigger>
        <SelectContent>
          {["3.9", "3.12"].map((value) => (
            <SelectItem key={value} value={value}>{value}</SelectItem>
          ))}
        </SelectContent>
      </Select>
      <SourceLine text={m.pythonVersion ? SOURCE_WORDS.typed : NOTE_TEXT.pythonMissing} testId="python-origin" />
    </Field>
  )
}
