"use client"

import { cn } from "@/lib/utils"
import type { Draft } from "@/lib/register/draft"
import { FIELD_NAME, WHY } from "@/lib/register/field-names"
import { VISIBILITY_OPTIONS } from "@/lib/works/register-fields"

import { FieldError, FieldHead, fieldId } from "./fields"

const CHOICES: { value: Draft["visibility"]; label: string }[] = [{ value: "", label: "고르지 않음" }, ...VISIBILITY_OPTIONS.map((value) => ({ value, label: value }))]

/** 2단계 맨 끝: 공개 범위 한 번과 「다음」. `blocker` 는 「다음」 이 안 되는 까닭이고, 갈 수 있으면 null 이다. */
export function PairVisibility({ scope, value, error, blocker, onChange, onNext }: { scope: number; value: Draft["visibility"]; error?: string; blocker: string | null; onChange: (value: Draft["visibility"]) => void; onNext: () => void }) {
  const id = fieldId(scope, "pair.visibility")
  const ready = blocker === null
  return (
    <>
      <fieldset data-visibility-field className="flex min-w-0 flex-col gap-3 rounded-2xl bg-card p-5 ring-1 ring-border md:px-7">
        <legend className="sr-only">{FIELD_NAME.visibility}</legend>
        <div aria-hidden>
          <FieldHead label={FIELD_NAME.visibility} done={!!value} />
        </div>
        <p className="text-sm leading-relaxed text-muted-foreground">{WHY.visibility}</p>
        <div className="grid h-11 grid-cols-3 gap-1 rounded-lg bg-muted p-1 md:max-w-md">
          {CHOICES.map((choice, index) => (
            <label
              key={choice.label}
              className={cn(
                "flex cursor-pointer items-center justify-center rounded-md text-[15px] font-medium has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
                value === choice.value ? "bg-card text-foreground shadow-sm" : "text-muted-foreground",
              )}
            >
              <input type="radio" id={index === 0 ? id : undefined} name={id} value={choice.value} checked={value === choice.value} onChange={() => onChange(choice.value)} className="sr-only" />
              {choice.label}
            </label>
          ))}
        </div>
        {error ? <FieldError id={`${id}-error`}>{error}</FieldError> : null}
      </fieldset>
      <div className="flex flex-col gap-3 sm:items-end">
        {blocker ? (
          <p id={`${id}-blocker`} data-next-blocker className="text-sm leading-relaxed text-muted-foreground sm:text-right">
            아직 다음으로 갈 수 없어요. {blocker}
          </p>
        ) : null}
        <button
          type="button"
          onClick={onNext}
          aria-disabled={!ready}
          aria-describedby={blocker ? `${id}-blocker` : undefined}
          className={cn("h-12 w-full rounded-lg px-6 text-base font-semibold sm:w-auto", ready ? "bg-primary text-primary-foreground hover:bg-primary/90" : "bg-muted text-muted-foreground hover:bg-muted/80")}
        >
          다음: 등록 내용 확인하기 →
        </button>
      </div>
    </>
  )
}
