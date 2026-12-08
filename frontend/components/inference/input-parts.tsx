"use client"

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { SHORT_REASON, summarizeIssues, type CellIssue, type CellNotice } from "@/lib/inference/checks"
import { rangeWord, type InputField } from "@/lib/inference/contract"

const rangeText = (f: InputField) =>
  f.trainMin !== undefined || f.trainMax !== undefined ? `${rangeWord([f])} ${f.trainMin ?? ""}~${f.trainMax ?? ""}` : null

// 칸 이름은 모델의 입력 이름 그대로다. 길면 줄을 바꿔 보인다.
export function FieldTitle({ f }: { f: InputField }) {
  const range = rangeText(f)
  const title = (
    <span className="break-words font-mono text-xs font-semibold leading-tight">
      {/* 긴 이름은 글자 중간이 아니라 밑줄 뒤에서 줄을 바꾼다. */}
      {f.name.split("_").map((part, i, all) => (
        <span key={i}>
          {part}
          {i < all.length - 1 ? (
            <>
              _<wbr />
            </>
          ) : null}
        </span>
      ))}
      {f.required ? <span className="ml-0.5 text-destructive">*</span> : null}
    </span>
  )
  return (
    <span className="flex flex-col gap-0.5">
      {f.description ? (
        <Tooltip>
          <TooltipTrigger render={<span tabIndex={0} className="w-fit cursor-help underline decoration-dotted underline-offset-2" />}>
            {title}
          </TooltipTrigger>
          <TooltipContent>{f.description}</TooltipContent>
        </Tooltip>
      ) : (
        title
      )}
      {f.unit ? <span className="text-[11px] font-normal leading-tight text-muted-foreground">단위 {f.unit}</span> : null}
      {range ? <span className="text-[11px] font-normal leading-tight text-muted-foreground">{range}</span> : null}
    </span>
  )
}

// 칸 안 표시: 짧은 말만. 전체 문장은 title 과 aria-label 에 둔다.
export function Messages({ errors, notices }: { errors: CellIssue[]; notices: CellNotice[] }) {
  return (
    <>
      {errors.map((e) => (
        <p
          key={e.reason}
          data-testid="cell-error"
          role="alert"
          title={e.message}
          aria-label={e.message}
          className="mt-0.5 truncate text-[11px] text-destructive"
        >
          {SHORT_REASON[e.reason]}
        </p>
      ))}
      {notices.map((n) => (
        <p
          key={n.reason}
          data-testid="range-notice"
          title={n.message}
          aria-label={n.message}
          className="mt-0.5 truncate text-[11px] text-amber-700 dark:text-amber-400"
        >
          범위 밖
        </p>
      ))}
    </>
  )
}

// 표 위 요약: 고칠 칸 수와 앞의 문장 세 개.
export function IssueSummary({ errors, testId = "issue-summary" }: { errors: CellIssue[]; testId?: string }) {
  if (errors.length === 0) return null
  const { count, first } = summarizeIssues(errors)
  return (
    <div data-testid={testId} role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm">
      <p className="font-medium text-destructive">입력을 고칠 곳 {count}칸</p>
      <ul className="mt-1 flex flex-col gap-0.5 text-xs text-muted-foreground">
        {first.map((m, i) => (
          <li key={i}>{m}</li>
        ))}
        {count > first.length ? <li>… 외 {count - first.length}칸</li> : null}
      </ul>
    </div>
  )
}
