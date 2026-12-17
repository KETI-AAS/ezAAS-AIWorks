// 3단계 「검토 및 등록」. ver2 「이대로 등록할까요?」 겉모양에 등록 전 알림 · 보낼 값 · 오류를 앉혔다. 훅 없음.
import { AlertTriangle, ArrowLeft, Boxes, Check, Database, Loader2, Pencil } from "lucide-react"

import { cn } from "@/lib/utils"
import type { RegError } from "@/lib/data-source/contract"
import type { Notice } from "@/lib/register/before-register"
import type { MissingKey } from "@/lib/register/draft"
import { errorView } from "@/lib/register/error-words"
import { FIELD_NAME } from "@/lib/register/field-names"
import type { ReviewGroups, ReviewRow } from "@/lib/register/review-rows"

type Props = {
  groups: ReviewGroups
  notices: readonly Notice[]
  error: RegError | null
  sending: boolean
  onEdit: () => void
  onRegister: () => void
  /** 「고치러 가기」: 2단계의 그 칸으로 */
  onFix: (field: MissingKey) => void
  /** 「다른 Instance 고르기」: 1단계로 */
  onPickOther: () => void
}

const link = "shrink-0 self-start rounded-lg border border-border bg-card px-3 py-2 text-sm font-semibold text-primary hover:bg-primary/10"

export function ReviewStep({ groups, notices, error, sending, onEdit, onRegister, onFix, onPickOther }: Props) {
  const failure = error ? errorView(error) : null
  const action = failure?.action ?? null
  return (
    <div className="flex flex-col gap-6 rounded-2xl bg-card p-6 ring-1 ring-border md:p-8">
      <div className="flex flex-col gap-1">
        <h3 className="text-xl font-semibold">이대로 등록할까요?</h3>
        <p className="text-[15px] text-muted-foreground">아래 값 그대로 등록해요.</p>
      </div>

      {notices.length > 0 ? (
        <section data-register-notices aria-labelledby="register-notices-title" className="flex flex-col gap-3 rounded-xl bg-warning/15 p-4">
          <h4 id="register-notices-title" className="flex items-center gap-2 text-base font-semibold">
            <AlertTriangle aria-hidden className="size-4" /> 등록 전에 확인해 주세요
          </h4>
          <p className="text-sm text-muted-foreground">알려 드리는 것이에요. 이대로도 등록할 수 있어요.</p>
          <ul className="flex flex-col gap-2">
            {notices.map((notice) => (
              <li key={notice.id} data-notice={notice.id} className="flex flex-col gap-2 rounded-lg bg-card px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between">
                <span className="min-w-0 break-words text-[15px] leading-relaxed">{notice.text}</span>
                <button type="button" disabled={sending} onClick={() => onFix(notice.field)} className={link}>
                  고치러 가기
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-2">
        <Group icon={Boxes} title="모델 정보" rows={groups.model} />
        <Group icon={Database} title="데이터셋 정보" rows={groups.dataset} />
      </div>
      <p data-review-visibility className="flex flex-wrap items-center gap-2 rounded-xl bg-muted/40 px-5 py-4 text-[15px]">
        <Check aria-hidden className="size-4 text-success" />
        <span className="text-muted-foreground">{FIELD_NAME.visibility}</span>
        <span className="font-semibold">{groups.visibility}</span>
      </p>

      {failure ? (
        <div role="alert" data-register-error data-error-code={error?.code} className="flex flex-col gap-3 rounded-xl bg-destructive/10 p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="flex min-w-0 items-start gap-2 text-[15px] font-medium leading-relaxed text-destructive">
            <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0" />
            {failure.text}
          </p>
          {action?.kind === "fix" ? (
            <button type="button" onClick={() => onFix(action.field)} className={link}>
              고치러 가기
            </button>
          ) : action?.kind === "pick" ? (
            <button type="button" onClick={onPickOther} className={link}>
              다른 Instance 고르기
            </button>
          ) : null}
        </div>
      ) : null}

      <div className="flex flex-col gap-4 border-t border-border pt-5 md:flex-row md:items-center md:justify-between">
        <button type="button" disabled={sending} onClick={onEdit} className="inline-flex items-center gap-2 self-start rounded-lg px-4 py-3 text-[15px] font-semibold hover:bg-muted disabled:cursor-not-allowed disabled:text-muted-foreground">
          <ArrowLeft aria-hidden className="size-4" /> <Pencil aria-hidden className="size-4" /> 수정하기
        </button>
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:gap-5" aria-live="polite">
          {sending ? <span className="text-sm text-muted-foreground">끝날 때까지 이 화면을 닫지 말아 주세요.</span> : null}
          <button type="button" disabled={sending} onClick={onRegister} className="inline-flex h-12 items-center justify-center gap-2 rounded-lg bg-accent px-6 text-base font-semibold text-accent-foreground hover:bg-accent/85 disabled:cursor-not-allowed disabled:opacity-60">
            {sending ? (
              <>
                <Loader2 aria-hidden className="size-5 animate-spin" /> 등록하고 있어요
              </>
            ) : (
              "등록하기"
            )}
          </button>
        </div>
      </div>
    </div>
  )
}

function Group({ icon: Icon, title, rows }: { icon: typeof Boxes; title: string; rows: readonly ReviewRow[] }) {
  return (
    <div className="flex min-w-0 flex-col gap-4 rounded-xl bg-muted/40 p-5">
      <h4 className="flex items-center gap-2 text-lg font-semibold">
        <Icon aria-hidden className="size-4 text-primary" /> {title}
      </h4>
      <dl className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
        {rows.map((row) => (
          <div key={row.label} className={cn("flex min-w-0 flex-col gap-0.5", row.span && "sm:col-span-2")}>
            <dt className="text-sm text-muted-foreground">{row.label}</dt>
            <dd className="break-words text-[15px] font-medium leading-relaxed text-pretty">{row.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
