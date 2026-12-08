"use client"

// 칸 목록(lib/register/step2-fields.ts)의 text · textarea · select · keywords 칸을 그리는 한 곳(카드 0225).
// 칸마다 글 · 이름 · 설명 · 저장 상한 줄은 FIELD_TEXT, 어떤 칸이 어느 물음에 있는지는 목록이 정한다. 생김새는 카드 0224 의 물음 컴포넌트가 칸마다 직접 그리던 것과 같다.
import { Field, FieldRule, KeywordField, SourceLine } from "@/components/register/step2/field-parts"
import { taskItems, visibilityOptions } from "@/components/register/step2/form-options"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { FIELD_TEXT, FILL_WORDS } from "@/lib/register/question-text"
import { originWord, type PrefillOne } from "@/lib/register/prefill"
import { limitGap, stdFieldOk, type StdField } from "@/lib/register/step2-fields"

/** 고르기 칸의 보기 목록. detailType 은 데이터 카테고리에 따라 달라 화면이 넘긴다. */
export type FieldOptions = { detailType: readonly string[] }

type Choice = { value: string; label: string }

function choicesOf(f: StdField, options: FieldOptions): Choice[] {
  if (f.options === "tasks") return taskItems
  if (f.options === "visibility") return visibilityOptions.map((v) => ({ value: v, label: v }))
  if (f.options === "detailType") return options.detailType.map((v) => ({ value: v, label: v }))
  return []
}

export function FieldView({
  def,
  value,
  onChange,
  options,
  keywords,
  below,
  prefill,
}: {
  def: StdField
  value: string
  onChange: (value: string) => void
  options: FieldOptions
  keywords: { suggestions: string[]; onRegister: (keyword: string) => void }
  /** 칸 설명 아래에 붙는 것(예: 칸 값에 붙는 알림). */
  below?: React.ReactNode
  /** 이미 가진 값으로 미리 채웠으면 그 값과 출처(lib/register/prefill) — 그대로면 출처 줄이 그 출처를 말한다. */
  prefill?: PrefillOne
}) {
  const text = FIELD_TEXT[def.id]
  if (!text) throw new Error(`칸 글이 없는 칸: ${def.id}`) // 목록 시험이 미리 잡는다
  const help = text.help ? <p className="text-xs text-muted-foreground">{text.help}</p> : null
  // 미리 채운 값 그대로면 그 출처, 아니면 사람이 적은 것이다. 공개 범위는 처음 값이 있어 붙이지 않는다
  const origin = def.options !== "visibility" ? <SourceLine text={originWord(value, prefill)} testId={`origin-${def.id}`} /> : null
  const rule = def.limit && text.rule ? <FieldRule gap={limitGap(def, value)} rule={text.rule} /> : null

  // 빈 칸에는 표시가 없다(선택 칸 포함)
  const mark = value.trim() && stdFieldOk(def, value) ? (def.kind === "select" ? FILL_WORDS.picked : FILL_WORDS.typed) : null

  if (def.kind === "text") {
    return (
      <Field label={text.label} required={def.required} mark={mark}>
        <Input data-reg-field={def.id} value={value} onChange={(event) => onChange(event.target.value)} placeholder={text.placeholder} className="h-11 px-4" />
        {help}
        {rule}
        {origin}
        {below}
      </Field>
    )
  }
  if (def.kind === "textarea") {
    return (
      <Field label={text.label} required={def.required} mark={mark}>
        <Textarea data-reg-field={def.id} value={value} onChange={(event) => onChange(event.target.value)} placeholder={text.placeholder} className="min-h-28" />
        {help}
        {rule}
        {origin}
        {below}
      </Field>
    )
  }
  if (def.kind === "keywords") {
    return (
      <Field label={text.label} required={def.required} mark={mark}>
        <KeywordField fieldId={def.id} value={value} suggestions={keywords.suggestions} onChange={onChange} onRegister={keywords.onRegister} />
        {help}
        {rule}
        {origin}
        {below}
      </Field>
    )
  }
  const choices = choicesOf(def, options)
  return (
    <Field label={text.label} required={def.required} mark={mark}>
      <Select items={def.options === "tasks" ? taskItems : undefined} value={value} onValueChange={(v) => onChange(v as string)}>
        <SelectTrigger data-reg-field={def.id} className="h-10 w-full rounded-lg">
          <SelectValue placeholder={text.placeholder} />
        </SelectTrigger>
        <SelectContent>
          {choices.map((c) => (
            <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>
          ))}
        </SelectContent>
      </Select>
      {help}
      {origin}
      {below}
    </Field>
  )
}
