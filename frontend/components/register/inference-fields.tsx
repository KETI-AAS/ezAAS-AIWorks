"use client"

// 등록 2 단계 Model 칸의 「추론에 필요한 정보」: 입력 종류 · 출력 대상 · 출력 이름 · 문제 종류 · 클래스 값. 값은 register-workflow 가 들고, 여기는 그리기만 한다.
// 입력 종류 · 출력 이름은 AAS 에서 엔진이 읽는 꼴로 채워졌으면 잠긴다(lockedFields).
import { OkMark, SourceLine } from "@/components/register/step2/field-parts"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import type { InferenceGapField, InferencePrefill } from "@/lib/aas/ai-submodel"
import { FIELD_NAME, SOURCE_WORDS } from "@/lib/register/field-names"
import { FILL_WORDS, NOTE_TEXT } from "@/lib/register/question-text"
import { inferenceFieldOk } from "@/lib/register/question-flow"
import { MODALITY_OPTIONS, PROBLEM_NOTES, PROBLEM_OPTIONS, fieldReason, lockedFields, originLine, unchanged, type InferenceForm, parseOutputNames } from "@/lib/register/inference-fields"

function FieldBox({
  label,
  origin,
  testId,
  required = true,
  lockedNote = false,
  error = null,
  after,
  mark = null,
  children,
}: {
  mark?: string | null // 칸이 통과했을 때의 낱말
  after?: React.ReactNode // 출처 · 까닭 줄 아래에 놓는 것(칸 값의 출처가 아래 것의 출처로 읽히지 않게)
  label: string
  origin: string | null
  testId: string
  required?: boolean
  lockedNote?: boolean
  error?: string | null // 이 칸이 막힌 까닭(만진 뒤에만 넘어온다). 칸 쪽은 aria-invalid · aria-describedby 로 잇는다
  children: React.ReactNode
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-2">
        <label className="text-sm font-semibold text-foreground">
          {label}
          {required && <span className="ml-1 text-destructive" aria-hidden="true">*</span>}
        </label>
        {mark && <OkMark word={mark} />}
      </div>
      {children}
      <SourceLine text={origin} testId={`${testId}-origin`} />
      {lockedNote && (
        <p className="text-xs text-muted-foreground" data-testid={`${testId}-locked`}>
          AAS 에 적힌 값이라 여기서 바꿀 수 없습니다
        </p>
      )}
      {error && (
        <p id={errorId(testId)} className="text-sm text-destructive" data-testid={`${testId}-error`}>
          {error}
        </p>
      )}
      {after}
    </div>
  )
}

/** 까닭 글의 id. 칸의 aria-describedby 가 가리킨다. */
const errorId = (testId: string) => `${testId}-error`
/** 까닭이 보일 때만 붙는 접근성 속성. */
const errorAria = (testId: string, error: string | null | undefined) =>
  error ? ({ "aria-invalid": true, "aria-describedby": errorId(testId) } as const) : {}

type Option = { value: string; label: string }

/** 고르는 칸(입력 종류 · 문제 종류). help 는 칸 아래 뜻 한 줄. 트리거에는 고른 글이, 비었으면 placeholder 가 보인다. */
function SelectBox({
  label,
  testId,
  placeholder,
  options,
  value,
  origin,
  help,
  locked = false,
  error = null,
  ok = false,
  onChange,
}: {
  ok?: boolean
  label: string
  testId: string
  placeholder: string
  options: Option[]
  value: string
  origin: string | null
  help?: string
  locked?: boolean // AAS 값이라 화면에서 바꾸지 않는 칸
  error?: string | null
  onChange: (value: string) => void
}) {
  return (
    <FieldBox label={label} testId={testId} origin={origin} lockedNote={locked} error={error} mark={ok ? FILL_WORDS.picked : null}>
      <Select value={value} disabled={locked} onValueChange={(v) => onChange((v as string) ?? "")}>
        <SelectTrigger className="h-10 w-full rounded-lg" data-testid={testId} {...errorAria(testId, error)}>
          <SelectValue placeholder={placeholder}>
            {(v: string | null) => options.find((o) => o.value === v)?.label ?? placeholder}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          {options.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
        </SelectContent>
      </Select>
      {help && <p className="text-xs text-muted-foreground">{help}</p>}
    </FieldBox>
  )
}

/** 글을 적는 칸(출력 대상 · 출력 이름). help 는 칸 아래 안내 줄. */
function TextBox({
  label,
  testId,
  placeholder,
  value,
  origin,
  help,
  locked = false,
  error = null,
  ok = false,
  onChange,
}: {
  ok?: boolean
  label: string
  testId: string
  placeholder: string
  value: string
  origin: string | null
  help?: string
  locked?: boolean // AAS 값이라 화면에서 바꾸지 않는 칸
  error?: string | null
  onChange: (value: string) => void
}) {
  return (
    <FieldBox label={label} testId={testId} origin={origin} lockedNote={locked} error={error} mark={ok ? FILL_WORDS.typed : null}>
      <Input value={value} onChange={(e) => onChange(e.target.value)} disabled={locked} placeholder={placeholder} className="h-11 px-4" data-testid={testId} {...errorAria(testId, error)} />
      {help && <p className="text-xs text-muted-foreground">{help}</p>}
    </FieldBox>
  )
}

/** 클래스 값: 분류일 때만 쓴다. 회귀면 칸을 그리지 않는다(0231 기준 3 · 관제 12-07). 힌트(명판 출력 설명 · AAS 클래스 이름)는 값을 대신 채우지 않는다. */
function ClassValuesBox({
  value,
  regression,
  outputRaw,
  classNameHints,
  prefilled,
  answerValues,
  extra,
  locked = false,
  error = null,
  ok = false,
  onChange,
}: {
  ok?: boolean
  value: string
  regression: boolean
  locked?: boolean // AAS 값이라 화면에서 바꾸지 않는다
  prefilled: string // AAS 에서 미리 채운 글(없으면 "")
  answerValues: string // 기준 답에서 뽑은 글(없으면 "")
  extra?: React.ReactNode // 칸 아래: 기준 답에서 채우기
  outputRaw: string | null
  classNameHints: string[]
  error?: string | null
  onChange: (value: string) => void
}) {
  if (regression) return null
  return (
    <FieldBox label={FIELD_NAME.classValues} testId="inference-class-values" required={!regression} origin={regression ? "회귀 모델은 라벨이 없습니다" : labelOrigin(value, prefilled, answerValues)} lockedNote={locked && !regression} error={error} after={regression ? null : extra} mark={ok ? FILL_WORDS.typed : null}>
      <Input
        value={regression ? "" : value}
        onChange={(e) => onChange(e.target.value)}
        disabled={regression || locked}
        placeholder="값은 ; 로 나눠 적습니다 (예: O;P)"
        className="h-11 px-4"
        data-testid="inference-class-values"
        {...errorAria("inference-class-values", error)}
      />
      <p className="text-xs text-muted-foreground">모델이 내는 라벨을 그대로 적습니다(예: O;P 또는 0;1).</p>
      {outputRaw && !regression && (
        <p className="text-xs text-muted-foreground" data-testid="inference-class-hint-output">
          AAS 의 출력 설명: "{outputRaw.length > 80 ? `${outputRaw.slice(0, 80)}…` : outputRaw}"
        </p>
      )}
      {classNameHints.length > 0 && !regression && (
        <p className="text-xs text-muted-foreground" data-testid="inference-class-hint-names">
          AAS 의 클래스 이름: {classNameHints.join(" · ")}{prefilled ? " (AI 엔진은 AAS 의 값을 화면 값보다 먼저 씁니다)" : ""}
        </p>
      )}
    </FieldBox>
  )
}

/** 라벨 칸의 출처: AAS 가 먼저, 다음이 기준 답, 그 밖은 직접 입력. 비었으면 무엇을 해야 하는지. */
function labelOrigin(value: string, aas: string, answer: string): string | null {
  if (aas && value === aas) return SOURCE_WORDS.aas
  if (answer && value === answer) return SOURCE_WORDS.answerFile
  if (value.trim()) return SOURCE_WORDS.typed
  return aas ? null : NOTE_TEXT.labelsMissing
}

export function InferenceFields({
  form,
  prefill,
  gap,
  gapField = null,
  touched = new Set<InferenceGapField>(),
  onTouch,
  classNameHints,
  classPrefill = "",
  answerValues = "",
  classExtra,
  show,
  onChange,
}: {
  form: InferenceForm
  prefill: InferencePrefill
  gap: string | null // 칸이 비었거나 규칙을 어길 때의 까닭(없으면 null)
  gapField?: InferenceGapField | null // 그 까닭이 걸린 칸. 사람이 그 칸을 만진 뒤에는 칸 아래에, 그 전에는 아래 한 줄에 보인다
  touched?: ReadonlySet<InferenceGapField> // 사람이 만진 칸(값은 register-workflow 가 들고 있다)
  onTouch?: (field: InferenceGapField) => void // 칸을 바꿀 때 불린다
  classNameHints: string[] // AAS 데이터셋의 클래스 이름 칸(힌트 글)
  classPrefill?: string // 분류 값 칸을 AAS 에서 미리 채운 글
  answerValues?: string // 기준 답에서 뽑은 라벨 글
  classExtra?: React.ReactNode
  show?: readonly InferenceGapField[] // 이 칸들만 그린다(한 번에 한 물음 · 0224). 없으면 다섯 칸 전부 + 제목
  onChange: (next: InferenceForm) => void
}) {
  const same = unchanged(form, prefill)
  const { modality, outputTarget, outputNames, problem } = prefill
  const locked = lockedFields(prefill, classPrefill) // 입력 종류 · 출력 이름 · 라벨: 엔진이 AAS 값을 먼저 읽으므로 AAS 에서 읽은 칸은 잠근다
  const set = (patch: Partial<InferenceForm>, field: InferenceGapField) => {
    onTouch?.(field)
    onChange({ ...form, ...patch })
  }
  const detail = gap && gapField ? { field: gapField, reason: gap } : null
  const reasonOf = (field: InferenceGapField) => fieldReason(detail, touched, field)
  const shownUnderField = !!detail && touched.has(detail.field) // 칸 아래에 보이면 아래 한 줄은 같은 글을 되풀이하지 않는다
  const has = (field: InferenceGapField) => !show || show.includes(field)
  const check = { ...form, outputNames: parseOutputNames(form.outputNames), classValues: parseOutputNames(form.classValues) }
  const okOf = (field: InferenceGapField) => inferenceFieldOk(field, check)
  const gapHere = !show || (!!gapField && show.includes(gapField)) // 그리지 않는 칸의 까닭은 그 칸이 열릴 때 보인다
  return (
    <div className="flex flex-col gap-4" data-testid="inference-fields">
      {!show && <h3 className="text-base font-semibold">추론에 필요한 정보</h3>}
      {has("modality") && <SelectBox
        label={FIELD_NAME.modality}
        help="모델이 받는 데이터의 모달리티입니다 — 표(정형 · Tabular) · 이미지 (Image) · 소리 (Audio)."
        testId="inference-modality"
        placeholder="모달리티 선택"
        options={MODALITY_OPTIONS}
        value={form.modality}
        origin={originLine({ current: form.modality, unchanged: same.modality, from: modality.from, raw: modality.raw, emptyNote: NOTE_TEXT.modalityMissing })}
        locked={locked.modality}
        error={reasonOf("modality")}
        ok={okOf("modality")}
        onChange={(v) => set({ modality: v }, "modality")}
      />}
      {has("outputTarget") && <TextBox
        label={FIELD_NAME.target}
        help="표의 타깃(정답) 열 — 엑셀의 열과 같은 뜻입니다(표 모델만)."
        testId="inference-target"
        placeholder="타깃 열 이름 (예: label)"
        value={form.outputTarget}
        origin={originLine({ current: form.outputTarget, unchanged: same.outputTarget, from: outputTarget.from, raw: outputTarget.raw, emptyNote: NOTE_TEXT.targetMissing })}
        error={reasonOf("outputTarget")}
        ok={okOf("outputTarget")}
        onChange={(v) => set({ outputTarget: v }, "outputTarget")}
      />}
      {has("outputNames") && <TextBox
        label={FIELD_NAME.outputNames}
        testId="inference-names"
        placeholder="이름은 ; 로 나눠 적습니다 (예: label;prob_P)"
        value={form.outputNames}
        origin={originLine({ current: form.outputNames, unchanged: same.outputNames, from: outputNames.from, raw: outputNames.raw, emptyNote: NOTE_TEXT.outputsMissing })}
        locked={locked.outputNames}
        help="출력 이름은 모델이 내놓는 답의 항목 이름과 같아야 합니다. 답이 값 하나이면 타깃 열 이름을 하나 적어 주세요."
        error={reasonOf("outputNames")}
        ok={okOf("outputNames")}
        onChange={(v) => set({ outputNames: v }, "outputNames")}
      />}
      {has("problem") && <SelectBox
        label={FIELD_NAME.problem}
        help="분류는 정해진 값 가운데 하나를 맞히고, 회귀는 숫자를 예측합니다. AI 엔진이 추론 · 학습에 쓰고, 모델 목록의 분류 · 회귀 배지도 이 값을 따릅니다."
        testId="inference-problem"
        placeholder="문제 유형 선택"
        options={PROBLEM_OPTIONS}
        value={form.problem}
        origin={originLine({ current: form.problem, unchanged: same.problem, from: problem.from, raw: null, emptyNote: problem.note ? PROBLEM_NOTES[problem.note] : null })}
        error={reasonOf("problem")}
        ok={okOf("problem")}
        onChange={(v) => set({ problem: v }, "problem")}
      />}
      {has("classValues") && <ClassValuesBox
        value={form.classValues}
        regression={form.problem === "regression"}
        outputRaw={outputNames.raw}
        classNameHints={classNameHints}
        prefilled={classPrefill}
        locked={locked.classValues}
        answerValues={answerValues}
        extra={classExtra}
        error={reasonOf("classValues")}
        ok={okOf("classValues")}
        onChange={(v) => set({ classValues: v }, "classValues")}
      />}
      {gap && !shownUnderField && gapHere && (
        <p className="text-xs text-destructive" data-testid="inference-gap">
          {gap}
        </p>
      )}
      {has("modality") && <p className="text-xs text-muted-foreground">AAS 자료는 바꾸지 않습니다 — 여기 적은 값은 등록 기록에 따로 남습니다.</p>}
    </div>
  )
}
