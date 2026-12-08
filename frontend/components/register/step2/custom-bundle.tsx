"use client"

// 모델 묶음의 재료 칸(카드 0226 · 0237): 올리기 방법 고르기(한계 글) · 모델 파일 · 실행 코드 · 라이브러리 목록 · 기준 입력 · 기준 답 · 이미 만든 zip. 칸마다 물음 하나다.
// 모델 자산 유형이 「모델 패키지」일 때만 그린다 — 다른 유형은 custom-model 의 옛 칸 그대로다.
// 칸 글은 lib/register/question-text.ts, 무엇이 되고 안 되나와 도구 갈래는 lib/register/bundle/tools.ts.
import { CircleAlert, CircleCheck } from "lucide-react"
import { useState } from "react"

import { AssetFileField, Field, SourceLine } from "@/components/register/step2/field-parts"
import type { ModelView } from "@/components/register/step2/custom-model"
import type { BundleMaterials } from "@/hooks/use-bundle-materials"
import { Button } from "@/components/ui/button"
import { MISSING_ENTRY } from "@/lib/register/bundle/materials"
import { answerOutputsNote } from "@/lib/register/column-checks"
import { zipMetaGaps, type ZipMetaGap } from "@/lib/register/bundle/zip-meta"
import { problemWord } from "@/lib/register/code-words"
import { MODEL_ACCEPT, TOOL_LIMITS } from "@/lib/register/bundle/tools"
import { ROLE_NAME, type Role, type ZipRow } from "@/lib/register/bundle/zip-map"
import { FIELD_NAME } from "@/lib/register/field-names"
import type { ModelPath } from "@/lib/register/question-flow"
import { autoRowName, autoRowsLine, autoSource, FIELD_TEXT, FILL_WORDS, NOTE_TEXT } from "@/lib/register/question-text"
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
  checking?: boolean
  contentChecked?: boolean
}

/** 이름 · 「왜 주나」 한 줄 · 점선 상자 · 받는 꼴 한 줄. */
function BundleFile(p: FileFieldProps) {
  return (
    <Field label={p.label} required={p.required}>
      <p className="text-xs text-muted-foreground" data-testid={`${p.testId}-help`}>{p.help}</p>
      <AssetFileField testId={p.testId} fieldKey={p.fieldKey} accept={p.accept} file={p.file} onChange={p.onChange} problem={p.problem} disabled={p.disabled} checking={p.checking} contentChecked={p.contentChecked} />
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

const PATHS: readonly { path: ModelPath; label: string; help: string }[] = [
  { path: "zip", label: NOTE_TEXT.pathZip, help: NOTE_TEXT.pathZipHelp },
  { path: "files", label: NOTE_TEXT.pathFiles, help: NOTE_TEXT.pathFilesHelp },
]

/** M1(모델 패키지): 무엇이 되고 안 되나 · 올리기 방법 고르기 하나. 고른 방법의 칸만 다음 물음들에 나온다(0237). */
export function PathChoiceView({ m }: { m: ModelView }) {
  return (
    <>
      <Limits />
      <div role="radiogroup" className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {PATHS.map((p) => {
          const on = m.bundle.path === p.path
          return (
            <button
              key={p.path} type="button" role="radio" aria-checked={on} disabled={m.submitting}
              data-testid={`model-path-${p.path}`} onClick={() => m.choosePath(p.path)}
              className={cn("flex flex-col gap-1 rounded-xl border px-4 py-3 text-left", on ? "border-primary bg-primary/10" : "border-border bg-card")}
            >
              <span className="text-sm font-medium">{p.label}</span>
              <span className="text-xs text-muted-foreground">{p.help}</span>
            </button>
          )
        })}
      </div>
      {m.pathNote && <p className="text-xs text-foreground [overflow-wrap:anywhere]" role="status" data-testid="model-path-note">{m.pathNote}</p>}
    </>
  )
}

/** 노란 알림 한 줄 — 알리기만 하고 막지 않는다(0237 4-3 · 검수 72). */
function Warn({ text, testId }: { text: string | null; testId: string }) {
  if (!text) return null
  return (
    <p className="rounded-lg border border-amber-400/60 bg-amber-50 px-3 py-2 text-xs text-amber-950 [overflow-wrap:anywhere] dark:bg-amber-950/30 dark:text-amber-100" role="status" data-testid={testId}>
      {text}
    </p>
  )
}

export function WeightsView({ m }: { m: ModelView }) {
  const { fileBlock, entryNeeded, modelGap, modelNote } = m.bundle.judged
  // 실행 코드를 주면 풀리는 것은 막는 글(붉은 글)이 아니라 다음 물음으로 안내하는 글이다
  const after = entryNeeded && !m.bundle.entry ? (modelGap ? `${modelGap} — ${NOTE_TEXT.entryToRun}` : `${MISSING_ENTRY} — ${NOTE_TEXT.entryAfter}`) : null
  const note = after ?? modelNote
  return (
    <>
      <BundleFile
        {...textOf("file")} required testId="asset-file-weights" fieldKey="file" accept={MODEL_ACCEPT}
        file={m.file} onChange={m.setFile} problem={fileBlock} disabled={m.submitting}
      />
      {note && <p className="text-xs text-foreground [overflow-wrap:anywhere]" data-testid="bundle-model-note">{note}</p>}
      <Warn text={m.bundle.checks.extension} testId="bundle-extension-note" />
    </>
  )
}

export function EntryView({ m }: { m: ModelView }) {
  const b = m.bundle
  return (
    <>
      <BundleFile
        label={NOTE_TEXT.entryLabel} help={NOTE_TEXT.entryHelp} required={b.judged.entryNeeded}
        testId="asset-file-entry" fieldKey="entry" accept=".py" file={b.entry} onChange={b.setEntry}
        problem={null} contentChecked={false} disabled={m.submitting}
      />
      {b.entry && b.entry.name !== "entry.py" && (
        <p className="text-xs text-foreground [overflow-wrap:anywhere]" data-testid="bundle-entry-name">{`${b.entry.name} 은(는) 묶음에 entry.py 라는 이름으로 담깁니다`}</p>
      )}
      {b.judged.entryNeeded && !b.entry && b.judged.modelGap && (
        <p className="text-xs text-foreground [overflow-wrap:anywhere]" data-testid="bundle-entry-why">{b.judged.modelGap}</p>
      )}
    </>
  )
}

export function RequirementsView({ m }: { m: ModelView }) {
  const b = m.bundle
  return (
    <BundleFile
      label={NOTE_TEXT.requirementsLabel} help={NOTE_TEXT.requirementsHelp}
      testId="asset-file-requirements" fieldKey="requirements" accept=".txt" file={b.requirements} onChange={b.setRequirements}
      problem={null} contentChecked={false} disabled={m.submitting}
    />
  )
}

/** 데이터셋 앞 줄에서 채운 표: 열 하나가 한 줄, 데이터 줄이 한 열. 칸은 고칠 수 있고 열은 늘리거나 빼지 않는다. */
function AutoTableView({ table, disabled }: { table: Extract<BundleMaterials["auto"], { state: "table" }>; disabled: boolean }) {
  return (
    <div className="max-h-80 overflow-auto rounded-xl border border-border" data-testid="bundle-auto-table">
      <table className="w-full text-xs">
        <thead className="sticky top-0 bg-muted">
          <tr>
            <th className="px-3 py-2 text-left font-medium">{NOTE_TEXT.autoColumn}</th>
            {table.rows.map((_, r) => (
              <th key={r} className="px-2 py-2 text-left font-medium whitespace-nowrap">{autoRowName(r)}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.columns.map((column, c) => (
            <tr key={column} className="border-t border-border">
              <th scope="row" className="max-w-40 px-3 py-1 text-left font-mono font-normal [overflow-wrap:anywhere]">{column}</th>
              {table.rows.map((row, r) => (
                <td key={r} className="px-2 py-1">
                  <input
                    aria-label={`${column} ${autoRowName(r)}`} value={row[c]} disabled={disabled}
                    onChange={(event) => table.setCell(r, c, event.target.value)}
                    className="w-full min-w-24 rounded-md border border-border bg-card px-2 py-1 font-mono"
                  />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function ReferenceInputView({ m, target }: { m: ModelView; target: string }) {
  const b = m.bundle
  if (b.auto.state === "reading") return <p className="text-xs text-muted-foreground" role="status">{NOTE_TEXT.autoReading}</p>
  if (b.auto.state === "table") {
    return (
      <Field label={FIELD_NAME.refInput} required>
        <AutoTableView table={b.auto} disabled={m.submitting} />
        <SourceLine text={autoSource(target, b.auto.targetFound, b.auto.edited)} testId="bundle-auto-source" />
        <Warn text={b.checks.transformed} testId="bundle-transformed-note" />
        {b.judged.inputGap && (
          <p className="text-xs text-destructive [overflow-wrap:anywhere]" data-testid="bundle-auto-gap">{`${b.judged.inputGap} — ${NOTE_TEXT.autoGapHelp}`}</p>
        )}
      </Field>
    )
  }
  return (
    <div className="flex flex-col gap-1.5">
      {b.auto.state === "failed" && <p className="text-xs text-foreground [overflow-wrap:anywhere]" data-testid="bundle-auto-failed">{b.auto.reason}</p>}
      <BundleFile
        {...textOf("refInput")} required testId="asset-file-ref-input" fieldKey="refInput" accept=".csv,.json"
        file={b.refInput} onChange={b.setRefInput} problem={b.judged.inputGap} checking={!!b.refInput && !b.input} disabled={m.submitting}
      />
      {b.judged.columnsLine && <p className="text-xs text-foreground [overflow-wrap:anywhere]" data-testid="bundle-columns">{b.judged.columnsLine}</p>}
      <Warn text={b.checks.transformed} testId="bundle-transformed-note" />
    </div>
  )
}

/** 기준 입력을 자동으로 채웠을 때의 처음 값은 「넘김」 이다 — 답을 올리려면 고른다(검수 72). */
function AnswerChoice({ upload, onSkip, onUpload, disabled }: { upload: boolean; onSkip: () => void; onUpload: () => void; disabled: boolean }) {
  const choices = [
    { on: !upload, label: NOTE_TEXT.answerSkip, testId: "ref-answer-skip", pick: onSkip },
    { on: upload, label: NOTE_TEXT.answerUpload, testId: "ref-answer-upload", pick: onUpload },
  ]
  return (
    <>
      <p className="text-xs text-foreground [overflow-wrap:anywhere]" data-testid="bundle-answer-rule">{NOTE_TEXT.answerAutoRule}</p>
      <div role="radiogroup" className="grid grid-cols-2 gap-2">
        {choices.map((c) => (
          <button
            key={c.testId} type="button" role="radio" aria-checked={c.on} disabled={disabled} data-testid={c.testId} onClick={c.pick}
            className={cn("rounded-xl border px-3 py-2 text-sm font-medium", c.on ? "border-primary bg-primary/10" : "border-border bg-card")}
          >
            {c.label}
          </button>
        ))}
      </div>
    </>
  )
}

export function ReferenceAnswerView({ m }: { m: ModelView }) {
  const b = m.bundle
  const [wanted, setWanted] = useState(false)
  const upload = wanted || !!b.refAnswer
  const asks = !b.autoAvailable || upload
  return (
    <div className="flex flex-col gap-1.5">
      {b.autoAvailable && m.answerFillsLabels && <p className="text-xs text-foreground" data-testid="bundle-answer-labels">{NOTE_TEXT.answerKeepsLabels}</p>}
      {b.autoAvailable && !m.answerFillsLabels && (
        <AnswerChoice upload={upload} disabled={m.submitting} onUpload={() => setWanted(true)} onSkip={() => { setWanted(false); b.setRefAnswer(null) }} />
      )}
      {asks && (
        <BundleFile
          {...textOf("refAnswer")} testId="asset-file-ref-answer" fieldKey="refAnswer" accept=".csv,.json"
          file={b.refAnswer} onChange={b.setRefAnswer} problem={b.judged.answerGap} checking={!!b.refAnswer && !b.answer} disabled={m.submitting}
        />
      )}
      {!b.refAnswer && <p className="text-xs text-foreground [overflow-wrap:anywhere]" data-testid="bundle-no-answer">{NOTE_TEXT.noAnswer}</p>}
      {b.autoAvailable && b.refAnswer && (
        <>
          <Warn text={b.refInput ? null : NOTE_TEXT.answerPairAsk} testId="bundle-pair-ask" />
          <BundleFile
            {...textOf("refInput")} testId="asset-file-ref-input" fieldKey="refInput" accept=".csv,.json"
            file={b.refInput} onChange={b.setRefInput} problem={b.refInput ? b.judged.inputGap : null} checking={!!b.refInput && !b.input} disabled={m.submitting}
          />
          {b.refInput && <p className="text-xs text-muted-foreground">{NOTE_TEXT.answerPairBack}</p>}
          <Warn text={b.refInput ? b.checks.transformed : null} testId="bundle-transformed-note" />
        </>
      )}
      {b.auto.state === "table" && b.refAnswer && <p className="text-xs text-foreground" data-testid="bundle-auto-rows">{autoRowsLine(b.auto.rows.length)}</p>}
      {b.auto.state === "table" && b.judged.inputGap && <p className="text-xs text-destructive [overflow-wrap:anywhere]">{b.judged.inputGap}</p>}
      {b.judged.classNote && <p className="text-xs text-foreground [overflow-wrap:anywhere]" data-testid="bundle-class-note">{b.judged.classNote}</p>}
      <AnswerOutputsNote m={m} columns={b.judged.answerColumns} />
    </div>
  )
}

/** 기준 답 열 ↔ 출력 이름이 다르면 두 값을 보이고 한 번 눌러 출력 이름을 기준 답 열로 바꾼다(0256 감사 6). */
function AnswerOutputsNote({ m, columns }: { m: ModelView; columns: readonly string[] }) {
  const note = answerOutputsNote(columns, m.outputNames)
  if (!note) return null
  return (
    <div className="flex flex-col items-start gap-1 rounded-lg border border-amber-400/60 bg-amber-50 px-3 py-2 text-amber-950 dark:bg-amber-950/30 dark:text-amber-100" data-testid="bundle-outputs-note">
      <p className="text-xs [overflow-wrap:anywhere]">{note.text}</p>
      <Button type="button" variant="outline" size="sm" data-testid="bundle-outputs-apply" onClick={() => m.setOutputNames(note.columns)} disabled={m.submitting}>
        {NOTE_TEXT.applyAnswerOutputs}
      </Button>
    </div>
  )
}

/** 파일 줄의 표시 — 0253 칸 표시와 같은 색 · 아이콘 + 글: 겹침은 오류, 표준 이름 · 사람이 고른 역할은 체크. */
function ZipMark({ row }: { row: ZipRow }) {
  if (!row.clash && (row.role === "none" || !row.to)) return null
  const Icon = row.clash ? CircleAlert : CircleCheck
  const word = row.clash ? FILL_WORDS.error : row.standard ? NOTE_TEXT.zipStandard : FILL_WORDS.picked
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-1 font-medium", row.clash ? "text-destructive" : "text-success")} data-testid="bundle-zip-mark">
      <Icon className="size-3.5" aria-hidden="true" />
      {word}
    </span>
  )
}

/** zip 안의 파일 하나가 한 줄: 표시, 역할 고르기, 보낼 이름이 다르면 그 이름(0237 4-2). */
function ZipRows({ rows, onRole, disabled }: { rows: readonly ZipRow[]; onRole: (path: string, role: Role) => void; disabled: boolean }) {
  return (
    <ul className="max-h-96 divide-y divide-border overflow-auto rounded-xl border border-border" data-testid="bundle-zip-tree">
      {rows.map((row) => (
        <li key={row.path} data-testid="bundle-zip-row" data-path={row.path} className="flex flex-wrap items-center gap-x-2 gap-y-1 px-3 py-1.5 text-xs">
          <span className="min-w-0 flex-1 basis-40 font-mono [overflow-wrap:anywhere]">{row.path}</span>
          <ZipMark row={row} />
          {row.to !== row.path && <span className="font-mono text-muted-foreground [overflow-wrap:anywhere]">{row.to ? `→ ${row.to}` : NOTE_TEXT.zipUnsent}</span>}
          <select
            aria-label={`${row.path} ${NOTE_TEXT.zipRole}`} value={row.role} disabled={disabled}
            onChange={(event) => onRole(row.path, event.target.value as Role)}
            className="rounded-md border border-border bg-card px-2 py-1"
          >
            {row.choices.map((role) => (
              <option key={role} value={role}>{ROLE_NAME[role]}</option>
            ))}
          </select>
        </li>
      ))}
    </ul>
  )
}

export function BundleZipView({ m }: { m: ModelView }) {
  const b = m.bundle
  const seen = b.zipSeen
  return (
    <div className="flex flex-col gap-1.5">
      <AssetFileField testId="asset-file-model" fieldKey="zip" accept=".zip" file={b.zip} onChange={b.setZip} problem={m.zipProblem} checking={!!b.zip && !b.zipSeen} disabled={m.submitting} />
      {b.zip && seen && seen.rows.length > 0 && (
        <>
          <p className="text-xs text-muted-foreground">{NOTE_TEXT.zipRolesHelp}</p>
          <ZipRows rows={seen.rows} onRole={b.setZipRole} disabled={m.submitting} />
          {seen.notes.map((note) => (
            <p key={note} className="text-xs text-foreground [overflow-wrap:anywhere]" data-testid="bundle-zip-note">{note}</p>
          ))}
          <Warn text={b.checks.zipExtension} testId="bundle-extension-note" />
          <Warn text={b.checks.zipTransformed} testId="bundle-transformed-note" />
          <AnswerOutputsNote m={m} columns={b.checks.zipAnswerColumns} />
        </>
      )}
      <ZipMetaNote m={m} />
    </div>
  )
}

const ZIP_META_FIELD: Record<ZipMetaGap["field"], string> = { problem: FIELD_NAME.problem, target: FIELD_NAME.target, outputs: FIELD_NAME.outputNames, classes: FIELD_NAME.classValues }
const zipMetaValue = (g: ZipMetaGap, v: string) => (g.field === "problem" ? problemWord(v) : v)

/** 묶음 meta.json 이 앞 답과 다르면 칸마다 두 값을 보이고, 한 번 눌러 앞 답을 meta.json 값으로 바꾼다(0256 감사 5) — 엔진은 meta.json 을 먼저 읽는다. */
function ZipMetaNote({ m }: { m: ModelView }) {
  const meta = m.bundle.zip ? m.bundle.zipMeta : null
  const gaps = meta ? zipMetaGaps(meta, m.answered) : []
  if (!meta || gaps.length === 0) return null
  return (
    <div className="flex flex-col items-start gap-1 rounded-lg border border-amber-400/60 bg-amber-50 px-3 py-2 text-amber-950 dark:bg-amber-950/30 dark:text-amber-100" data-testid="bundle-zip-meta-note">
      <p className="text-xs">{NOTE_TEXT.zipMetaHead}</p>
      <ul className="text-xs [overflow-wrap:anywhere]">
        {gaps.map((g) => (
          <li key={g.field}>{`${ZIP_META_FIELD[g.field]}: 묶음 ${zipMetaValue(g, g.meta)} · 적은 값 ${zipMetaValue(g, g.answered)}`}</li>
        ))}
      </ul>
      <Button type="button" variant="outline" size="sm" data-testid="bundle-zip-meta-apply" onClick={() => m.applyZipMeta(meta)} disabled={m.submitting}>
        {NOTE_TEXT.applyZipMeta}
      </Button>
    </div>
  )
}
