// 3단계 「검토 및 등록」. ver2 「이대로 등록할까요?」 겉모양에 등록 전 알림 · 보낼 값 · 오류를 앉혔다. 훅 없음.
// 12-23 사람: 「모델 정보, aas, 데이터셋 이 세게가 pair를 이룬다는 점을 … 깔끔하고 명확하게」 — 세 카드가 「AI 페어」 한 틀 안에서 + 로 이어진다.
import { AlertTriangle, ArrowLeft, Boxes, ChevronRight, Database, Link2, Loader2, Network, Pencil, Plus } from "lucide-react"

import type { RegError } from "@/lib/data-source/contract"
import type { Notice } from "@/lib/register/before-register"
import type { MissingKey } from "@/lib/register/draft"
import { errorView } from "@/lib/register/error-words"
import { FIELD_NAME } from "@/lib/register/field-names"
import { cn } from "@/lib/utils"
import type { AasReview, ReviewGroups, ReviewRow } from "@/lib/register/review-rows"

type Props = {
  groups: ReviewGroups
  /** 1단계에서 고른 Instance(AAS). 없으면 이름 없이 자리만 그린다. */
  aas?: AasReview | null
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

export function ReviewStep({ groups, aas = null, notices: all, error, sending, onEdit, onRegister, onFix, onPickOther }: Props) {
  // 0343: 프로그래밍 언어 알림은 화면에서 고칠 칸이 없어 「고치러 가기」 목록이 아니라 모델 카드 안에 둔다.
  const modelCaution = all.find((n) => n.id === "language") ?? null
  const notices = all.filter((n) => n.id !== "language")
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

      <section data-review-pair aria-labelledby="review-pair-title" className="flex flex-col gap-4 rounded-2xl bg-primary/5 p-4 ring-1 ring-primary/20 md:p-5">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <h4 id="review-pair-title" className="flex flex-wrap items-center gap-x-2 gap-y-1 text-lg font-semibold">
            <Link2 aria-hidden className="size-5 text-primary" /> AI 페어 (AI pair)
            <span className="text-sm font-normal text-muted-foreground">셋이 한 짝으로 등록돼요</span>
          </h4>
          <p data-review-visibility className="flex flex-wrap items-center gap-2 self-start rounded-full bg-card px-3 py-1 text-sm ring-1 ring-border sm:self-auto">
            <span className="text-muted-foreground">{FIELD_NAME.visibility}</span>
            <span className="font-semibold">{groups.visibility}</span>
          </p>
        </div>
        <div className="grid items-stretch gap-2 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_auto_minmax(0,1fr)]">
          <PairCard part="aas" icon={Network} kind="AAS (Model Hub)" heading={aas?.name ?? ""} rows={aas?.rows.slice(0, 2) ?? []} more={aas?.rows.slice(2) ?? []} />
          <Joint />
          <PairCard part="model" icon={Boxes} kind="모델 (Model)" {...split(groups.model, FIELD_NAME.title, MODEL_KEYS)} caution={modelCaution?.text ?? null} />
          <Joint />
          <PairCard part="dataset" icon={Database} kind="데이터셋 (Dataset)" {...split(groups.dataset, FIELD_NAME.datasetName, DATASET_KEYS)} />
        </div>
      </section>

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

/** 카드에 먼저 보일 줄. 나머지는 「나머지 n개」 에 접는다. */
const MODEL_KEYS = [FIELD_NAME.zipFile, FIELD_NAME.task, FIELD_NAME.target]
const DATASET_KEYS = [FIELD_NAME.datasetFile, FIELD_NAME.detailType]

/** 제목 줄은 카드 머리로, 핵심 줄은 앞에, 나머지는 접을 줄로. 줄을 빼거나 더하지 않는다. */
function split(rows: readonly ReviewRow[], headingLabel: string, keys: readonly string[]): { heading: string; rows: ReviewRow[]; more: ReviewRow[] } {
  const heading = rows.find((r) => r.label === headingLabel)?.value ?? ""
  const rest = rows.filter((r) => r.label !== headingLabel)
  return { heading, rows: rest.filter((r) => keys.includes(r.label)), more: rest.filter((r) => !keys.includes(r.label)) }
}

function Joint() {
  return (
    <div aria-hidden className="flex items-center justify-center py-0.5 lg:px-0.5 lg:py-0">
      <span className="flex size-7 items-center justify-center rounded-full bg-card text-primary ring-1 ring-primary/30">
        <Plus className="size-4" />
      </span>
    </div>
  )
}

function PairCard({ part, icon: Icon, kind, heading, rows, more = [], caution = null }: { part: string; icon: typeof Boxes; kind: string; heading: string; rows: readonly ReviewRow[]; more?: readonly ReviewRow[]; /** 놓치면 안 될 알림(막지 않는다) */ caution?: string | null }) {
  return (
    <div data-review-card={part} className={cn("flex min-w-0 flex-col gap-3 rounded-xl bg-card p-4 ring-1", caution ? "ring-warning/70" : "ring-border")}>
      <div className="flex items-start gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <Icon aria-hidden className="size-5" />
        </span>
        <div className="flex min-w-0 flex-col">
          <span className="text-xs font-semibold text-muted-foreground">{kind}</span>
          <span className="break-words text-base font-semibold leading-snug">{heading || "—"}</span>
        </div>
      </div>
      {caution ? (
        <p role="note" data-review-caution className="flex items-start gap-2 rounded-lg border border-warning/60 bg-warning/10 px-3 py-2.5 text-sm leading-relaxed">
          <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span className="min-w-0">
            <span className="block font-semibold">추론은 안 돼요 — 등록만 돼요</span>
            {caution}
          </span>
        </p>
      ) : null}
      {rows.length ? <Rows rows={rows} /> : null}
      {more.length ? (
        <details className="group mt-auto border-t border-border pt-2 text-sm">
          <summary className="flex cursor-pointer list-none items-center gap-1 font-medium text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden">
            <ChevronRight aria-hidden className="size-4 transition-transform group-open:rotate-90" /> 나머지 {more.length}개
          </summary>
          <div className="pt-2">
            <Rows rows={more} />
          </div>
        </details>
      ) : null}
    </div>
  )
}

function Rows({ rows }: { rows: readonly ReviewRow[] }) {
  return (
    <dl className="flex flex-col gap-2">
      {rows.map((row) => (
        <div key={row.label} className="flex min-w-0 flex-col">
          <dt className="text-xs text-muted-foreground">{row.label}</dt>
          <dd className="break-words text-sm font-medium leading-relaxed">{row.value}</dd>
        </div>
      ))}
    </dl>
  )
}
