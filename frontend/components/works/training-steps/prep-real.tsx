import { ArrowLeft, ArrowRight, CheckCircle2 } from "lucide-react"

import { StatusTag, type Tone } from "@/components/works/primitives"
import { PrepLines, PrepProblemBox } from "@/components/works/training-steps/prep-lines"
import { humanLines } from "@/lib/text/plain-issue"
import { candidateOf, type PrepRow, type PrepStatus } from "@/lib/works/train/prep-rows"
import type { GenerateHow, PrepDataset, PrepState } from "@/lib/works/train/prep-state"

const STATUS: Record<PrepStatus, { label: string; tone: Tone }> = {
  matched: { label: "자동 연결", tone: "success" },
  suggested: { label: "확인 필요", tone: "warning" },
  unmatched: { label: "짝 없음", tone: "danger" },
  excluded: { label: "쓰지 않음", tone: "neutral" },
}

const PRIMARY = "inline-flex h-12 items-center justify-center gap-2 rounded-lg bg-primary px-6 font-semibold text-primary-foreground hover:bg-primary/90 disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground"
const SECONDARY = "text-[15px] font-medium text-primary hover:underline"

type Props = {
  fileName: string
  state: PrepState
  /** 사람이 고쳐 가며 보는 짝 줄. 엔진에는 「만들기」 를 누를 때 한 번에 보낸다. */
  rows: PrepRow[]
  onChoose: (inputId: string, column: string | null) => void
  onRetry: () => void
  /** 확정하고 만들기. 앞서 만든 것을 쓸지(reuse) · 새로 만들지(new) · 알아서(auto). */
  onGenerate: (how: GenerateHow) => void
  onBack: () => void
  onNext: () => void
  headingRef?: React.Ref<HTMLHeadingElement>
}

/** 앞서 만든 학습 데이터를 알리는 한 줄. */
export const reuseLine = (d: PrepDataset): string =>
  `이미 만든 학습 데이터를 써요 — ${d.name ?? "이름 없음"} · ${d.rows === null ? "행 수 아직 없음" : `${d.rows.toLocaleString("ko-KR")}행`} · ${d.columns === null ? "열 수 아직 없음" : `열 ${d.columns.toLocaleString("ko-KR")}개`}`

const tally = (rows: PrepRow[], s: PrepStatus) => rows.filter((r) => r.status === s).length

function RowView({ row, columns, disabled, onChoose }: { row: PrepRow; columns: string[]; disabled: boolean; onChoose: Props["onChoose"] }) {
  const cand = candidateOf(row)
  const st = STATUS[row.status]
  const choices = columns.includes(row.column ?? "") || row.column === null ? columns : [row.column, ...columns]
  return (
    <li className="grid items-start gap-2 py-3 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
      <span className="text-[15px] font-medium">
        {row.inputName}
        <span className="ml-2 text-sm font-normal text-muted-foreground">{row.isTarget ? "맞히는 열" : row.required ? "모델 입력" : "선택 입력"}</span>
        {row.meaning !== "-" ? <span className="block text-sm font-normal text-muted-foreground">{row.meaning}</span> : null}
      </span>
      <StatusTag tone={st.tone}>{st.label}</StatusTag>
      <span className="flex min-w-0 flex-col gap-1">
        <select aria-label={`${row.inputName} 에 넣을 열`} disabled={disabled} value={row.column ?? ""} onChange={(e) => onChoose(row.inputId, e.target.value || null)} className="h-10 min-w-0 rounded-lg border border-border bg-card px-3 text-sm disabled:opacity-60">
          <option value="">{row.required && !row.isTarget ? "열을 골라 주세요" : "쓰지 않음"}</option>
          {choices.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        {cand?.summary ? <span className="text-sm text-muted-foreground">{cand.summary}</span> : null}
        {cand?.conversion ? <span className="text-sm text-muted-foreground">단위 변환 {cand.conversion}</span> : null}
        {cand?.mismatches.length ? <span className="text-sm text-destructive">맞지 않는 점: {cand.mismatches.join(" · ")}</span> : null}
        {cand?.unknowns.length ? <span className="text-sm text-muted-foreground">확인 못 한 점: {cand.unknowns.join(" · ")}</span> : null}
      </span>
    </li>
  )
}

/** 실제 3단계: 엔진이 낸 짝 검토를 사람이 확인하고, 확정해서 학습 데이터를 만든다. */
export function PrepReal(p: Props) {
  const { state } = p
  const busy = state.running !== null
  const mapping = state.stage === "ingested" || state.running === "map"
  const reviewed = state.stage === "reviewed" || state.stage === "generated" || state.running === "generate"
  const made = state.stage === "generated" && state.dataset !== null
  return (
    <section aria-labelledby="t-prep-real" className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-2">
          <h2 ref={p.headingRef} tabIndex={-1} id="t-prep-real" className="text-2xl font-bold outline-none">
            {p.fileName}의 열을 모델 입력에 맞춰요
          </h2>
          <p className="text-[15px] text-muted-foreground">AI 엔진이 모델이 필요로 하는 입력과 올린 파일의 열을 비교해 짝을 제안해요. 확인하고 학습 데이터를 만드세요.</p>
        </div>

        {state.stage === "none" ? (
          <p role="status" className="rounded-xl border border-border p-5 text-[15px] text-muted-foreground">
            {state.running === "ingest" ? "파일을 올리는 중이에요. 끝나면 짝 맞추기를 시작해요." : "파일을 올리지 못했어요. 2단계로 돌아가 다시 올려 주세요."}
          </p>
        ) : null}

        {mapping ? (
          <div className="flex flex-col gap-4 rounded-2xl bg-card p-5 ring-1 ring-border">
            <PrepLines lines={state.lines} op="map" />
            {!busy && state.problem === null ? <p className="text-[15px] text-muted-foreground">짝 맞추기를 아직 시작하지 않았어요.</p> : null}
            {state.problem && state.running === null ? (
              <button type="button" onClick={p.onRetry} className={SECONDARY}>
                다시 시도하기
              </button>
            ) : null}
          </div>
        ) : null}

        {reviewed ? (
          <div className="flex flex-col gap-4 rounded-2xl bg-card p-5 ring-1 ring-border">
            <ul aria-label="모델 입력과 내 열의 짝" className="flex flex-col divide-y divide-border">
              {p.rows.map((row) => (
                <RowView key={row.inputId} row={row} columns={state.columns} disabled={busy || made} onChoose={p.onChoose} />
              ))}
            </ul>
            {state.blocking.length > 0 ? (
              <div role="status" className="flex flex-col gap-1 rounded-lg bg-warning/12 p-3 text-sm ring-1 ring-warning/50">
                <p className="font-semibold">엔진이 아직 막고 있는 것</p>
                <ul className="list-disc pl-5">
                  {humanLines(state.blocking).map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        ) : null}

        {state.running === "generate" || state.lines.some((l) => l.op === "generate") ? (
          <div className="flex flex-col gap-4 rounded-2xl bg-card p-5 ring-1 ring-border">
            <PrepLines lines={state.lines} op="generate" />
          </div>
        ) : null}

        {state.problem ? <PrepProblemBox problem={state.problem} /> : null}

        {state.found && !made ? (
          <div role="status" className="flex flex-col gap-2 rounded-2xl bg-warning/12 p-5 ring-1 ring-warning/50">
            <p className="font-semibold">같은 모델 · 같은 파일로 만든 학습 데이터가 있어요</p>
            <p className="text-[15px]">{reuseLine(state.found)}</p>
            <p className="text-sm text-muted-foreground">짝을 고쳤다면 새로 만드는 편이 맞아요. 그대로라면 만들어 둔 것을 써도 돼요.</p>
          </div>
        ) : null}

        {made && state.dataset?.reused ? (
          <div className="flex flex-col items-start gap-3 rounded-2xl bg-success/10 p-5">
            <span className="flex items-center gap-2 font-semibold text-success">
              <CheckCircle2 aria-hidden className="size-5" /> {reuseLine(state.dataset)}
            </span>
            <button type="button" onClick={() => p.onGenerate("new")} disabled={busy} className={SECONDARY}>
              새로 만들기
            </button>
          </div>
        ) : null}

        {made && state.dataset && !state.dataset.reused ? (
          <div className="flex flex-col gap-3 rounded-2xl bg-success/10 p-5">
            <span className="flex items-center gap-2 font-semibold text-success">
              <CheckCircle2 aria-hidden className="size-5" /> 학습 데이터를 만들었어요
            </span>
            <dl className="grid grid-cols-3 gap-3">
              {[
                { k: "이름", v: state.dataset.name ?? "아직 없음" },
                { k: "행", v: state.dataset.rows === null ? "아직 없음" : `${state.dataset.rows.toLocaleString("ko-KR")}행` },
                { k: "열", v: state.dataset.columns === null ? "아직 없음" : `${state.dataset.columns.toLocaleString("ko-KR")}개` },
              ].map((s) => (
                <div key={s.k} className="min-w-0 rounded-xl bg-card p-3">
                  <dt className="text-sm text-muted-foreground">{s.k}</dt>
                  <dd className="break-all text-base font-bold tabular-nums">{s.v}</dd>
                </div>
              ))}
            </dl>
            {state.dataset.notes.length > 0 ? (
              <ul aria-label="엔진 검사 알림" className="list-disc pl-5 text-sm text-muted-foreground">
                {humanLines(state.dataset.notes).map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}
      </div>

      <aside className="flex flex-col gap-4 lg:sticky lg:top-24 lg:self-start">
        <div className="flex flex-col gap-4 rounded-2xl bg-card p-6 ring-1 ring-border">
          <h3 className="text-lg font-semibold">짝 맞추기 결과</h3>
          <dl className="grid grid-cols-3 gap-2 text-center">
            {[
              { k: "자동 연결", v: reviewed ? String(tally(p.rows, "matched")) : "아직 없음" },
              { k: "확인 필요", v: reviewed ? String(tally(p.rows, "suggested")) : "아직 없음" },
              { k: "짝 없음", v: reviewed ? String(tally(p.rows, "unmatched")) : "아직 없음" },
            ].map((s) => (
              <div key={s.k} className="flex flex-col gap-1 rounded-lg bg-muted/60 p-3">
                <dt className="text-sm text-muted-foreground">{s.k}</dt>
                <dd className="text-lg font-bold tabular-nums">{s.v}</dd>
              </div>
            ))}
          </dl>
          {made ? (
            <button type="button" onClick={p.onNext} className={PRIMARY}>
              다음: 추가 학습 <ArrowRight aria-hidden className="size-4" />
            </button>
          ) : state.found && state.stage === "reviewed" && !busy ? (
            <>
              <button type="button" onClick={() => p.onGenerate("reuse")} className={PRIMARY}>
                이미 만든 것 쓰기
              </button>
              <button type="button" onClick={() => p.onGenerate("new")} className={SECONDARY}>
                새로 만들기
              </button>
            </>
          ) : (
            <button type="button" onClick={() => p.onGenerate("auto")} disabled={state.stage !== "reviewed" || busy} className={PRIMARY}>
              {state.running === "generate" ? "만드는 중…" : "확정하고 학습 데이터 만들기"}
            </button>
          )}
          <button type="button" onClick={p.onBack} className="inline-flex items-center gap-1 text-[15px] font-medium text-primary hover:underline">
            <ArrowLeft aria-hidden className="size-4" /> 다른 파일 올리기
          </button>
        </div>
      </aside>
    </section>
  )
}
