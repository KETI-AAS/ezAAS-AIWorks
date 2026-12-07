"use client"

// 모델 묶음 물음의 재료 칸(카드 0226): 한계 글 · 모델 파일 · 실행 코드 · 기준 입력 · 기준 답 · 이미 만든 zip.
// 모델 자산 유형이 「모델 패키지」일 때만 그린다 — 다른 유형은 custom-model 의 옛 칸 그대로다.
// 칸 글은 lib/register/question-text.ts, 무엇이 되고 안 되나와 도구 갈래는 lib/register/bundle/tools.ts.
import { AssetFileField, Field } from "@/components/register/step2/field-parts"
import type { ModelView } from "@/components/register/step2/custom-model"
import { MODEL_ACCEPT, TOOL_LIMITS } from "@/lib/register/bundle/tools"
import { FIELD_TEXT, NOTE_TEXT } from "@/lib/register/question-text"
import type { FieldId } from "@/lib/register/step2-fields"
import { cn } from "@/lib/utils"

type FileFieldProps = {
  label: string
  help: string
  rule?: string
  required?: boolean
  testId: string
  fieldKey: string
  accept: string
  file: File | null
  onChange: (file: File | null) => void
  problem: string | null
  disabled: boolean
}

/** 이름 · 「왜 주나」 한 줄 · 점선 상자 · 받는 꼴 한 줄. */
function BundleFile(p: FileFieldProps) {
  return (
    <Field label={p.label} required={p.required}>
      <p className="text-xs text-muted-foreground" data-testid={`${p.testId}-help`}>{p.help}</p>
      <AssetFileField testId={p.testId} fieldKey={p.fieldKey} accept={p.accept} file={p.file} onChange={p.onChange} problem={p.problem} disabled={p.disabled} />
      {p.rule && <p className="text-xs text-muted-foreground">{p.rule}</p>}
    </Field>
  )
}

const textOf = (id: FieldId) => {
  const t = FIELD_TEXT[id]
  return { label: t?.label ?? "", help: t?.help ?? "", rule: t?.rule }
}

function Limits() {
  return (
    <div className="rounded-xl border border-border bg-muted/40 px-4 py-3" data-testid="bundle-limits">
      <p className="text-sm font-medium">{NOTE_TEXT.limitsTitle}</p>
      <ul className="mt-1 list-disc pl-5 text-xs leading-relaxed text-muted-foreground">
        {TOOL_LIMITS.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </div>
  )
}

/** 사람이 주는 실행 코드 두 칸. */
function OwnCode({ m }: { m: ModelView }) {
  const b = m.bundle
  return (
    <>
      <BundleFile
        label={NOTE_TEXT.entryLabel} help={NOTE_TEXT.entryHelp} required={b.judged.plan?.kind === "own-code"}
        testId="asset-file-entry" fieldKey="entry" accept=".py" file={b.entry} onChange={b.setEntry}
        problem={b.entry && b.entry.name !== "entry.py" ? `${b.entry.name} 은(는) 묶음에 entry.py 라는 이름으로 담깁니다` : null} disabled={m.submitting}
      />
      <BundleFile
        label={NOTE_TEXT.requirementsLabel} help={NOTE_TEXT.requirementsHelp}
        testId="asset-file-requirements" fieldKey="requirements" accept=".txt" file={b.requirements} onChange={b.setRequirements}
        problem={null} disabled={m.submitting}
      />
    </>
  )
}

export function ModelWeightsView({ m }: { m: ModelView }) {
  const plan = m.bundle.judged.plan
  return (
    <>
      <Limits />
      <BundleFile
        {...textOf("file")} required testId="asset-file-weights" fieldKey="file" accept={MODEL_ACCEPT}
        file={m.file} onChange={m.setFile} problem={m.bundle.judged.modelGap} disabled={m.submitting}
      />
      {m.bundle.judged.modelNote && (
        <p className="text-xs text-foreground [overflow-wrap:anywhere]" data-testid="bundle-model-note">{m.bundle.judged.modelNote}</p>
      )}
      {plan?.kind === "own-code" ? (
        <OwnCode m={m} />
      ) : (
        <details className="rounded-xl border border-border bg-muted/40 px-4 py-3" data-testid="own-code-details">
          <summary className="cursor-pointer text-sm font-medium">{NOTE_TEXT.ownCodeSummary}</summary>
          <div className="mt-3 flex flex-col gap-4">
            <OwnCode m={m} />
          </div>
        </details>
      )}
    </>
  )
}

export function ReferenceInputView({ m }: { m: ModelView }) {
  const b = m.bundle
  return (
    <div className="flex flex-col gap-1.5">
      <BundleFile
        {...textOf("refInput")} required testId="asset-file-ref-input" fieldKey="refInput" accept=".csv,.json"
        file={b.refInput} onChange={b.setRefInput} problem={b.judged.inputGap} disabled={m.submitting}
      />
      {b.judged.columnsLine && <p className="text-xs text-foreground [overflow-wrap:anywhere]" data-testid="bundle-columns">{b.judged.columnsLine}</p>}
    </div>
  )
}

export function ReferenceAnswerView({ m }: { m: ModelView }) {
  const b = m.bundle
  return (
    <div className="flex flex-col gap-1.5">
      <BundleFile
        {...textOf("refAnswer")} required testId="asset-file-ref-answer" fieldKey="refAnswer" accept=".csv,.json"
        file={b.refAnswer} onChange={b.setRefAnswer} problem={b.judged.answerGap} disabled={m.submitting}
      />
      {b.judged.classNote && <p className="text-xs text-foreground [overflow-wrap:anywhere]" data-testid="bundle-class-note">{b.judged.classNote}</p>}
    </div>
  )
}

export function BundleZipView({ m }: { m: ModelView }) {
  const b = m.bundle
  const lines = b.zipSeen?.lines ?? []
  return (
    <details className="rounded-xl border border-border bg-muted/40 px-4 py-3" data-testid="bundle-zip-details" open={b.zip ? true : undefined}>
      <summary className="cursor-pointer text-sm font-medium">{NOTE_TEXT.zipSummary}</summary>
      <div className="mt-3 flex flex-col gap-1.5">
        <p className="text-xs text-muted-foreground">{NOTE_TEXT.zipHelp}</p>
        <AssetFileField testId="asset-file-model" fieldKey="zip" accept=".zip" file={b.zip} onChange={b.setZip} problem={m.zipProblem} disabled={m.submitting} />
        {b.zip && <p className="text-xs text-foreground">{NOTE_TEXT.zipWins}</p>}
        {b.zip && lines.length > 0 && (
          <ul className="mt-1 font-mono text-xs leading-relaxed" data-testid="bundle-zip-tree">
            {lines.map((line, i) => (
              <li key={i} data-bad={line.bad ? "true" : undefined} className={cn("whitespace-pre-wrap [overflow-wrap:anywhere]", line.bad ? "text-destructive" : "text-muted-foreground")}>
                {line.text}
              </li>
            ))}
          </ul>
        )}
      </div>
    </details>
  )
}
