"use client"

// 등록 2 단계 Model 칸의 「추론에 필요한 정보」: 입력 종류 · 출력 대상 · 출력 이름 · 문제 종류 · 클래스 값. 값은 register-workflow 가 들고, 여기는 그리기만 한다.
// 입력 종류 · 출력 이름은 AAS 에서 엔진이 읽는 꼴로 채워졌으면 잠긴다(lockedFields).
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import type { InferencePrefill } from "@/lib/aas/ai-submodel"
import { MODALITY_OPTIONS, PROBLEM_NOTES, PROBLEM_OPTIONS, lockedFields, originLine, unchanged, type InferenceForm } from "@/lib/register/inference-fields"

function FieldBox({
  label,
  origin,
  testId,
  required = true,
  lockedNote = false,
  children,
}: {
  label: string
  origin: string | null
  testId: string
  required?: boolean
  lockedNote?: boolean
  children: React.ReactNode
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-sm font-semibold text-foreground">
        {label}
        {required && <span className="ml-1 text-destructive" aria-hidden="true">*</span>}
      </label>
      {children}
      {origin && (
        <p className="text-xs text-muted-foreground" data-testid={`${testId}-origin`}>
          {origin}
        </p>
      )}
      {lockedNote && (
        <p className="text-xs text-muted-foreground" data-testid={`${testId}-locked`}>
          AAS 에 적힌 값이라 여기서 바꿀 수 없습니다
        </p>
      )}
    </div>
  )
}

type Option = { value: string; label: string }

/** 고르는 칸(입력 종류 · 문제 종류). 트리거에는 고른 글이, 비었으면 placeholder 가 보인다. */
function SelectBox({
  label,
  testId,
  placeholder,
  options,
  value,
  origin,
  locked = false,
  onChange,
}: {
  label: string
  testId: string
  placeholder: string
  options: Option[]
  value: string
  origin: string | null
  locked?: boolean // AAS 값이라 화면에서 바꾸지 않는 칸
  onChange: (value: string) => void
}) {
  return (
    <FieldBox label={label} testId={testId} origin={origin} lockedNote={locked}>
      <Select value={value} disabled={locked} onValueChange={(v) => onChange((v as string) ?? "")}>
        <SelectTrigger className="h-10 w-full rounded-lg" data-testid={testId}>
          <SelectValue placeholder={placeholder}>
            {(v: string | null) => options.find((o) => o.value === v)?.label ?? placeholder}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          {options.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
        </SelectContent>
      </Select>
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
  onChange,
}: {
  label: string
  testId: string
  placeholder: string
  value: string
  origin: string | null
  help?: string
  locked?: boolean // AAS 값이라 화면에서 바꾸지 않는 칸
  onChange: (value: string) => void
}) {
  return (
    <FieldBox label={label} testId={testId} origin={origin} lockedNote={locked}>
      <Input value={value} onChange={(e) => onChange(e.target.value)} disabled={locked} placeholder={placeholder} className="h-11 px-4" data-testid={testId} />
      {help && <p className="text-xs text-muted-foreground">{help}</p>}
    </FieldBox>
  )
}

/** 클래스 값: 분류일 때만 쓴다. 회귀면 꺼 두고 까닭을 보인다. 힌트(명판 출력 설명 · AAS 클래스 이름)는 값을 대신 채우지 않는다. */
function ClassValuesBox({
  value,
  regression,
  outputRaw,
  classNameHints,
  onChange,
}: {
  value: string
  regression: boolean
  outputRaw: string | null
  classNameHints: string[]
  onChange: (value: string) => void
}) {
  return (
    <FieldBox label="분류 값" testId="inference-class-values" required={!regression} origin={regression ? "회귀 모델은 분류 값이 없습니다" : null}>
      <Input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={regression}
        placeholder="값은 ; 로 나눠 적습니다 (예: O;P)"
        className="h-11 px-4"
        data-testid="inference-class-values"
      />
      <p className="text-xs text-muted-foreground">모델이 내는 분류 답 값을 그대로 적습니다(예: O;P 또는 0;1).</p>
      {outputRaw && (
        <p className="text-xs text-muted-foreground" data-testid="inference-class-hint-output">
          AAS 의 출력 설명: "{outputRaw.length > 80 ? `${outputRaw.slice(0, 80)}…` : outputRaw}"
        </p>
      )}
      {classNameHints.length > 0 && (
        <p className="text-xs text-muted-foreground" data-testid="inference-class-hint-names">
          AAS 의 클래스 이름: {classNameHints.join(" · ")}
        </p>
      )}
    </FieldBox>
  )
}

export function InferenceFields({
  form,
  prefill,
  gap,
  classNameHints,
  onChange,
}: {
  form: InferenceForm
  prefill: InferencePrefill
  gap: string | null // 칸이 비었거나 규칙을 어길 때의 까닭(없으면 null)
  classNameHints: string[] // AAS 데이터셋의 클래스 이름 칸(값 연결 없음, 힌트로만)
  onChange: (next: InferenceForm) => void
}) {
  const same = unchanged(form, prefill)
  const { modality, outputTarget, outputNames, problem } = prefill
  const locked = lockedFields(prefill) // 입력 종류 · 출력 이름: 엔진이 AAS 값을 먼저 읽으므로 AAS 에서 읽은 칸은 잠근다
  const set = (patch: Partial<InferenceForm>) => onChange({ ...form, ...patch })
  return (
    <div className="flex flex-col gap-4" data-testid="inference-fields">
      <h3 className="text-base font-semibold">추론에 필요한 정보</h3>
      <SelectBox
        label="입력 종류"
        testId="inference-modality"
        placeholder="입력 종류 선택"
        options={MODALITY_OPTIONS}
        value={form.modality}
        origin={originLine({ current: form.modality, unchanged: same.modality, from: modality.from, raw: modality.raw })}
        locked={locked.modality}
        onChange={(v) => set({ modality: v })}
      />
      <TextBox
        label="맞히는 열"
        testId="inference-target"
        placeholder="모델이 맞히는 열 이름 (예: label)"
        value={form.outputTarget}
        origin={originLine({ current: form.outputTarget, unchanged: same.outputTarget, from: outputTarget.from, raw: outputTarget.raw })}
        onChange={(v) => set({ outputTarget: v })}
      />
      <TextBox
        label="출력 이름"
        testId="inference-names"
        placeholder="이름은 ; 로 나눠 적습니다 (예: label;prob_P)"
        value={form.outputNames}
        origin={originLine({ current: form.outputNames, unchanged: same.outputNames, from: outputNames.from, raw: outputNames.raw })}
        locked={locked.outputNames}
        help="출력 이름은 모델이 내놓는 답의 항목 이름과 같아야 합니다. 답이 값 하나이면 맞히는 열 이름을 하나 적어 주세요."
        onChange={(v) => set({ outputNames: v })}
      />
      <SelectBox
        label="문제 종류"
        testId="inference-problem"
        placeholder="문제 종류 선택"
        options={PROBLEM_OPTIONS}
        value={form.problem}
        origin={originLine({ current: form.problem, unchanged: same.problem, from: problem.from, raw: null, emptyNote: problem.note ? PROBLEM_NOTES[problem.note] : null })}
        onChange={(v) => set({ problem: v })}
      />
      <ClassValuesBox
        value={form.classValues}
        regression={form.problem === "regression"}
        outputRaw={outputNames.raw}
        classNameHints={classNameHints}
        onChange={(v) => set({ classValues: v })}
      />
      {gap && (
        <p className="text-xs text-destructive" data-testid="inference-gap">
          {gap}
        </p>
      )}
      <p className="text-xs text-muted-foreground">AAS 자료는 바꾸지 않습니다 — 여기 적은 값은 등록 기록에 따로 남습니다.</p>
    </div>
  )
}
