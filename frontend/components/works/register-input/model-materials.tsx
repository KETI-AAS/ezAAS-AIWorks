"use client"

import { cn } from "@/lib/utils"
import { withPath, type Draft, type DraftCheck, type MissingKey } from "@/lib/register/draft"
import { FIELD_NAME, WHY } from "@/lib/register/field-names"
import type { ModelPath } from "@/lib/register/step2-choice"

import { FieldError, FieldHead, fieldId, FileSlot } from "./fields"

const PATHS: { value: ModelPath; label: string; help: string }[] = [
  { value: "zip", label: "묶음(zip) 하나로", help: "실행 코드와 모델을 이미 zip 하나로 묶어 뒀어요." },
  { value: "files", label: "파일 하나씩", help: "모델 파일만 있어요. 묶는 일은 화면이 해요." },
]

type Props = {
  scope: number
  draft: Draft
  check: DraftCheck
  error: (key: MissingKey) => string | undefined
  onChange: (next: (draft: Draft) => Draft) => void
}

export function ModelMaterials({ scope, draft, check, error, onChange }: Props) {
  const id = (key: MissingKey) => fieldId(scope, key)
  const pathError = error("model.path")
  return (
    <div className="flex flex-col gap-6">
      <fieldset className="flex min-w-0 flex-col gap-2">
        <legend className="sr-only">{FIELD_NAME.path}</legend>
        <div aria-hidden>
          <FieldHead label={FIELD_NAME.path} done={draft.path !== null} />
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          {PATHS.map((option, index) => (
            <label
              key={option.value}
              className={cn(
                "flex cursor-pointer flex-col gap-1 rounded-xl border-2 p-4 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
                draft.path === option.value ? "border-primary bg-primary/5" : pathError ? "border-destructive/60" : "border-border bg-card hover:bg-muted/50",
              )}
            >
              <input
                type="radio"
                id={index === 0 ? id("model.path") : undefined}
                name={id("model.path")}
                value={option.value}
                checked={draft.path === option.value}
                onChange={() => onChange((d) => withPath(d, option.value))}
                className="sr-only"
              />
              <span className="text-[15px] font-semibold">{option.label}</span>
              <span className="text-sm leading-relaxed text-muted-foreground">{option.help}</span>
            </label>
          ))}
        </div>
        {pathError ? <FieldError id={`${id("model.path")}-error`}>{pathError}</FieldError> : null}
        {draft.droppedFile && !draft.modelFile ? <p className="text-sm text-muted-foreground">올리는 방법을 바꿔서 고른 파일({draft.droppedFile})을 비웠어요.</p> : null}
      </fieldset>

      {draft.path === null ? null : (
        <FileSlot
          id={id("model.file")}
          label={draft.path === "zip" ? FIELD_NAME.zipFile : FIELD_NAME.modelFile}
          why={draft.path === "zip" ? WHY.zipFile : WHY.modelFile}
          file={draft.modelFile}
          state={check.states.model}
          done={check.states.model.kind === "ok"}
          error={error("model.file")}
          onChange={(modelFile) => onChange((d) => ({ ...d, modelFile, droppedFile: null }))}
        />
      )}

      {draft.path === "files" && !check.passThrough ? (
        <>
          <FileSlot
            id={id("model.input")}
            label={FIELD_NAME.refInput}
            why={WHY.refInput}
            file={draft.inputFile}
            state={check.states.input}
            done={check.states.input.kind === "ok"}
            error={error("model.input")}
            okText="데이터셋 파일 첫 줄로 채웠어요"
            onChange={(inputFile) => onChange((d) => ({ ...d, inputFile }))}
          />
          <FileSlot
            id={id("model.answer")}
            label={FIELD_NAME.refAnswer}
            why={WHY.refAnswer}
            file={draft.answerFile}
            state={check.states.answer}
            error={error("model.answer")}
            onChange={(answerFile) => onChange((d) => ({ ...d, answerFile }))}
          />
        </>
      ) : null}
    </div>
  )
}
