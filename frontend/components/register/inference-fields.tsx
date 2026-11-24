"use client"

// 등록 2 단계 Model 칸의 「추론에 필요한 정보」: 입력 종류 · 출력 대상 · 출력 이름. 값은 register-workflow 가 들고, 여기는 그리기만 한다.
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import type { InferencePrefill } from "@/lib/aas/ai-submodel"
import { MODALITY_OPTIONS, originLine, unchanged, type InferenceForm } from "@/lib/register/inference-fields"

function FieldBox({ label, origin, testId, children }: { label: string; origin: string | null; testId: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-sm font-semibold text-foreground">
        {label}
        <span className="ml-1 text-destructive" aria-hidden="true">*</span>
      </label>
      {children}
      {origin && (
        <p className="text-xs text-muted-foreground" data-testid={`${testId}-origin`}>
          {origin}
        </p>
      )}
    </div>
  )
}

export function InferenceFields({
  form,
  prefill,
  gap,
  onChange,
}: {
  form: InferenceForm
  prefill: InferencePrefill
  gap: string | null // 세 칸 중 비었을 때의 까닭(없으면 null)
  onChange: (next: InferenceForm) => void
}) {
  const same = unchanged(form, prefill)
  const { modality, outputTarget, outputNames } = prefill
  return (
    <div className="flex flex-col gap-4" data-testid="inference-fields">
      <h3 className="text-base font-semibold">추론에 필요한 정보</h3>
      <FieldBox
        label="입력 종류"
        testId="inference-modality"
        origin={originLine({ current: form.modality, unchanged: same.modality, from: modality.from, raw: modality.raw })}
      >
        <Select value={form.modality} onValueChange={(value) => onChange({ ...form, modality: (value as string) ?? "" })}>
          <SelectTrigger className="h-10 w-full rounded-lg" data-testid="inference-modality">
            <SelectValue placeholder="입력 종류 선택">
              {(value: string | null) => MODALITY_OPTIONS.find((o) => o.value === value)?.label ?? "입력 종류 선택"}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {MODALITY_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
          </SelectContent>
        </Select>
      </FieldBox>
      <FieldBox
        label="출력 대상"
        testId="inference-target"
        origin={originLine({ current: form.outputTarget, unchanged: same.outputTarget, from: outputTarget.from, raw: outputTarget.raw })}
      >
        <Input
          value={form.outputTarget}
          onChange={(event) => onChange({ ...form, outputTarget: event.target.value })}
          placeholder="모델이 맞히는 열 이름 (예: label)"
          className="h-11 px-4"
          data-testid="inference-target"
        />
      </FieldBox>
      <FieldBox
        label="출력 이름"
        testId="inference-names"
        origin={originLine({ current: form.outputNames, unchanged: same.outputNames, from: outputNames.from, raw: outputNames.raw })}
      >
        <Input
          value={form.outputNames}
          onChange={(event) => onChange({ ...form, outputNames: event.target.value })}
          placeholder="이름은 ; 로 나눠 적습니다 (예: label;prob_P)"
          className="h-11 px-4"
          data-testid="inference-names"
        />
        <p className="text-xs text-muted-foreground">출력 이름은 모델이 내는 답의 열쇠와 같아야 합니다. 답이 값 하나이면 출력 대상 이름 하나를 적으세요.</p>
      </FieldBox>
      {gap && (
        <p className="text-xs text-destructive" data-testid="inference-gap">
          {gap}
        </p>
      )}
      <p className="text-xs text-muted-foreground">AAS 자료는 바꾸지 않습니다 — 여기 적은 값은 등록 기록에 따로 남습니다.</p>
    </div>
  )
}
