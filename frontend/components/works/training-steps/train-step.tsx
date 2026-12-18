import { ArrowRight } from "lucide-react"
import Link from "next/link"
import { useId } from "react"

import { TermBubble } from "@/components/ui/term-tip"
import { EngineLogLive } from "@/components/works/engine-log"
import { DemoNote, KeyValues, TechDetails } from "@/components/works/primitives"
import type { Dataset, Model, TrainModelInfo, TrainParam } from "@/lib/data-source/contract"
import { jobFailureMessage } from "@/lib/deploy-engine/messages"
import { frameworkWord } from "@/lib/register/code-words"
import type { TrainRunView } from "@/lib/training/run-snapshot"
import { genericLine, koreanOr } from "@/lib/text/plain-issue"
import { cn } from "@/lib/utils"
import type { Blocked } from "@/lib/works/train/blocked"
import type { PrepDataset } from "@/lib/works/train/prep-state"
import { paramTipKey, TRAIN_GLOSSARY } from "@/lib/works/train/glossary"
import { isTerminal, progressOf, statusText } from "@/lib/works/train/run-view"
import { countParam, paramError, problemTypeWord, paramLabel, paramWhy, rangeHint, sourceText, splitError, splitMethodError, splitMethodsOf, SPLIT_METHOD_LABELS, type Split, type TrainForm } from "@/lib/works/train/settings"

type Props = {
  model: Model
  dataset: Pick<Dataset, "name"> | null
  fileName: string | null
  info: TrainModelInfo | null
  /** 실제 출처: 2 · 3단계에서 만든 학습 데이터. 주면 목록에서 고르는 칸이 없고 이것만 쓴다(null 이면 아직 못 만든 것). 없으면(undefined) 견본 — 목록에서 고른다. */
  made?: PrepDataset | null
  /** 고른 데이터셋의 열 이름. 화면이 아는 경우에만 — 없으면 시간 열을 글로 적게 한다. */
  columns?: string[] | null
  form: TrainForm
  onForm: (next: TrainForm) => void
  blocked: Blocked | null
  run: TrainRunView | null
  onStart: () => void
  onRead: () => void
  onCancel: () => void
  onSettings: () => void
  /** 엔진이 돌려준 오류(코드 그대로 + 코드에 맞는 글). 없으면 null. */
  problem?: { code: string; message: string } | null
  /** 멈추기를 이미 보냈다. */
  canceling?: boolean
  onResult: () => void
  onGo: (to: "model" | "data" | "prep") => void
  headingRef?: React.Ref<HTMLHeadingElement>
}

const INPUT = "h-11 min-w-0 rounded-lg border border-input bg-card px-3 text-[15px] outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"

function ParamInput({ p, info, form, onForm }: { p: TrainParam; info: TrainModelInfo; form: TrainForm; onForm: Props["onForm"] }) {
  const id = useId()
  const algorithm = info.contract.algorithm ?? ""
  const value = form.params[p.name] ?? ""
  const error = paramError(p, value)
  const hint = rangeHint(p)
  const why = paramWhy(p.name)
  const tip = paramTipKey(algorithm, p.name)
  const set = (text: string) => onForm({ ...form, params: { ...form.params, [p.name]: text } })
  return (
    <div className="flex flex-col gap-1.5">
      <span className="flex items-center gap-1">
        <label htmlFor={id} className="font-semibold">{paramLabel(algorithm, p.name)}</label>
        {tip ? <TermBubble {...TRAIN_GLOSSARY[tip]} /> : null}
      </span>
      {p.type === "choice" ? (
        <select value={value} onChange={(e) => set(e.target.value)} className={INPUT} id={id}>
          {(p.choices ?? []).map((c) => <option key={c}>{c}</option>)}
        </select>
      ) : (
        <input type="number" value={value} min={p.minimum ?? undefined} max={p.maximum ?? undefined} step={p.type === "int" ? 1 : "any"} onChange={(e) => set(e.target.value)} aria-invalid={error !== null} className={INPUT} id={id} />
      )}
      {error ? <span role="alert" className="text-sm text-destructive">{error}</span> : hint ? <span className="text-sm text-muted-foreground">{hint}</span> : null}
      <span className="text-sm text-muted-foreground">{sourceText(p, info.aasParams, value)}</span>
      {why ? <span className="text-sm text-muted-foreground">왜: {why}</span> : null}
    </div>
  )
}

function SplitMethod({ info, columns, form, onForm }: Pick<Props, "info" | "columns" | "form" | "onForm">) {
  const id = useId()
  const methods = splitMethodsOf(info)
  const error = splitMethodError(form, info)
  const timeBased = form.splitMethod === "time_based"
  return (
    <div className="flex flex-col gap-3">
      <div role="radiogroup" aria-labelledby={`${id}-name`} className="flex flex-col gap-2">
        <span className="flex items-center gap-1">
          <span id={`${id}-name`} className="font-semibold">{TRAIN_GLOSSARY.splitMethod.term}</span>
          <TermBubble {...TRAIN_GLOSSARY.splitMethod} />
        </span>
        <div className="flex flex-wrap gap-4">
          {methods.map((m) => (
            <label key={m} className="flex items-center gap-2 text-[15px]">
              <input type="radio" name={`${id}-method`} value={m} checked={form.splitMethod === m} onChange={() => onForm({ ...form, splitMethod: m })} className="size-4 accent-primary" />
              {SPLIT_METHOD_LABELS[m]}
            </label>
          ))}
        </div>
      </div>
      {timeBased ? (
        <div className="flex flex-col gap-1.5">
          <span className="flex items-center gap-1">
            <label htmlFor={`${id}-time`} className="font-semibold">{TRAIN_GLOSSARY.timeColumn.term}</label>
            <TermBubble {...TRAIN_GLOSSARY.timeColumn} />
          </span>
          {columns && columns.length > 0 ? (
            <select id={`${id}-time`} value={form.timeColumn} onChange={(e) => onForm({ ...form, timeColumn: e.target.value })} aria-invalid={error !== null} className={INPUT}>
              <option value="">골라 주세요</option>
              {columns.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          ) : (
            <input id={`${id}-time`} value={form.timeColumn} onChange={(e) => onForm({ ...form, timeColumn: e.target.value })} aria-invalid={error !== null} placeholder="시간이 적힌 열의 이름" className={INPUT} />
          )}
          {error ? <span role="alert" className="text-sm text-destructive">{error}</span> : null}
        </div>
      ) : null}
      <p className="text-sm text-muted-foreground">왜: 공정 데이터는 시간 순서로 나누어야 미래 값이 학습에 섞이지 않아요.</p>
    </div>
  )
}

function SplitFields({ info, columns, form, onForm }: Pick<Props, "info" | "columns" | "form" | "onForm">) {
  const split = form.split
  const error = splitError(split)
  const total = split[0] + split[1] + split[2]
  return (
    <div className="rounded-xl border border-border p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">데이터 분할 비율</h3>
        <span className={cn("text-sm font-semibold tabular-nums", error ? "text-destructive" : "text-primary")}>합계 {total}%</span>
      </div>
      <div className="mt-4"><SplitMethod info={info} columns={columns} form={form} onForm={onForm} /></div>
      <p className="mt-5 text-sm text-muted-foreground">학습·검증·평가에 사용할 비율을 정해 주세요. 각 항목은 최소 5%, 합계는 100%여야 해요.</p>
      <div className="mt-5 grid gap-3 sm:grid-cols-3">
        {["학습 (Train)", "검증 (Validation)", "평가 (Test)"].map((label, index) => (
          <label key={label} className="flex flex-col gap-2 text-sm font-medium">
            {label}
            <span className="flex items-center rounded-lg border border-input bg-card pr-3 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20">
              <input
                type="number"
                min={5}
                max={90}
                step={1}
                value={split[index]}
                onChange={(e) => onForm({ ...form, split: split.map((v, at) => (at === index ? Number(e.target.value) : v)) as Split })}
                aria-invalid={split[index] < 5 || split[index] > 90}
                className="min-w-0 w-full bg-transparent px-3 py-2.5 text-right text-base font-semibold tabular-nums outline-none"
              />
              <span className="text-muted-foreground">%</span>
            </span>
          </label>
        ))}
      </div>
      <div aria-hidden className="mt-5 flex h-2.5 overflow-hidden rounded-full bg-muted">
        {!error ? <>
          <span className="bg-primary" style={{ width: `${split[0]}%` }} />
          <span className="bg-primary/60" style={{ width: `${split[1]}%` }} />
          <span className="bg-primary/25" style={{ width: `${split[2]}%` }} />
        </> : null}
      </div>
      {error ? <p role="alert" className="mt-3 text-sm text-destructive">{error}</p> : null}
    </div>
  )
}

/** 2 · 3단계에서 만든 학습 데이터. 이름 · 행 수는 AI 엔진에서 다시 읽은 값이다. */
function MadeData({ made, onGo }: { made: PrepDataset | null; onGo: Props["onGo"] }) {
  if (made === null) {
    return (
      <div role="status" className="flex flex-col items-start gap-1.5 rounded-xl border border-border p-5">
        <span className="font-semibold">학습 데이터</span>
        <p className="text-[15px]">아직 만든 학습 데이터가 없어요.</p>
        <button type="button" onClick={() => onGo("data")} className="inline-flex items-center gap-1 text-[15px] font-semibold text-primary hover:underline">
          2단계로 가서 파일 올리기 <ArrowRight aria-hidden className="size-4" />
        </button>
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-1 rounded-xl border border-border p-5">
      <span className="font-semibold">학습 데이터</span>
      <span className="break-all text-[15px]">{made.name ?? `데이터셋 ${made.id}`}</span>
      <span className="text-sm tabular-nums text-muted-foreground">
        {made.rows === null ? "행 수 아직 없음" : `${made.rows.toLocaleString("ko-KR")}행`}
        {made.columns === null ? "" : ` · 열 ${made.columns.toLocaleString("ko-KR")}개`}
      </span>
      <span className="text-sm text-muted-foreground">2 · 3단계에서 올려 만든 데이터예요. 이 데이터로 학습해요.</span>
    </div>
  )
}

function Settings({ info, made, onGo, columns, form, onForm }: Pick<Props, "info" | "made" | "onGo" | "columns" | "form" | "onForm">) {
  const algorithm = info?.contract.algorithm ?? null
  const count = info && algorithm ? info.contract.params.find((p) => p.name === countParam(algorithm)) : undefined
  const others = info ? info.contract.params.filter((p) => p !== count) : []
  return (
    <div className="flex flex-col gap-5">
      {made !== undefined ? <MadeData made={made} onGo={onGo} /> : null}
      {info && made === undefined ? (
        <label className="flex flex-col gap-1.5">
          <span className="font-semibold">학습 데이터</span>
          <select value={form.datasetId ?? ""} onChange={(e) => onForm({ ...form, datasetId: e.target.value ? Number(e.target.value) : null })} className={INPUT}>
            <option value="">골라 주세요</option>
            {info.datasets.map((d) => (
              <option key={d.ai_ready_dataset_id} value={d.ai_ready_dataset_id}>
                {d.name ?? `데이터셋 ${d.ai_ready_dataset_id}`}{d.record_count !== null ? ` · ${d.record_count.toLocaleString("ko-KR")}행` : ""}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {info && count ? (
        <div className="rounded-xl border border-primary/20 bg-primary/[0.04] p-5">
          <ParamInput p={count} info={info} form={form} onForm={onForm} />
        </div>
      ) : (
        <p className="rounded-xl border border-border p-5 text-[15px] text-muted-foreground">학습 설정 아직 없음</p>
      )}
      <SplitFields info={info} columns={columns} form={form} onForm={onForm} />
      {info ? (
        <details className="rounded-xl border border-border p-5">
          <summary className="cursor-pointer font-semibold">세부 설정</summary>
          <div className="mt-4 grid gap-5 md:grid-cols-2">
            {others.map((p) => <ParamInput key={p.name} p={p} info={info} form={form} onForm={onForm} />)}
            <label className="flex flex-col gap-1.5">
              <span className="font-semibold">나누는 순서 값 (Seed)</span>
              <input value={form.seed} onChange={(e) => onForm({ ...form, seed: e.target.value })} className={INPUT} />
              <span className="text-sm text-muted-foreground">왜: 같은 값이면 데이터가 같은 방법으로 나뉘어요. 비우면 매번 달라요.</span>
            </label>
          </div>
        </details>
      ) : null}
      {info ? (
        <div className="flex flex-col gap-3 rounded-xl border border-border p-5">
          <label className="flex items-center gap-2 font-semibold">
            <input type="checkbox" checked={form.thresholdOn} onChange={(e) => onForm({ ...form, thresholdOn: e.target.checked })} className="size-4 accent-primary" />
            합격 문턱 쓰기
          </label>
          {form.thresholdOn ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <select aria-label="합격 지표" value={form.metric} onChange={(e) => onForm({ ...form, metric: e.target.value })} className={INPUT}>
                {info.metrics.map((m) => <option key={m.name} value={m.name}>{m.name} ({m.higher_is_better ? "클수록 좋음" : "작을수록 좋음"})</option>)}
              </select>
              <input type="number" step="any" aria-label="합격 문턱" placeholder="문턱 값" value={form.threshold} onChange={(e) => onForm({ ...form, threshold: e.target.value })} className={INPUT} />
            </div>
          ) : null}
          <p className="text-sm text-muted-foreground">왜: 문턱을 정하면 못 미친 모델은 등록되지 않아요.</p>
        </div>
      ) : null}
    </div>
  )
}

export const PROGRESS_NOTE = "학습이 짧으면 진행 막대가 한 번에 끝날 수 있어요."

function Running({ run, split }: { run: TrainRunView; split: Split }) {
  const progress = progressOf(run.job)
  const failed = run.job.status === "failed" ? run.job.error : null
  return (
    <div className="flex flex-col gap-4" aria-live="polite">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-lg font-medium">{statusText(run.job)}</span>
        {progress ? <span className="text-4xl font-bold tabular-nums">{progress.percent}%</span> : null}
      </div>
      <div className="h-3 overflow-hidden rounded-full bg-muted">
        {progress ? <div className="h-full rounded-full bg-primary" style={{ width: `${progress.percent}%` }} /> : null}
      </div>
      <p className="text-[15px] tabular-nums text-muted-foreground">{progress ? `반복 ${progress.done} / ${progress.total}` : "진행률 아직 없음"}</p>
      <p className="text-sm text-muted-foreground">{PROGRESS_NOTE}</p>
      {run.logLines?.lines.length ? (
        <EngineLogLive logs={run.logLines} kind="train" />
      ) : run.logs?.length ? (
        <pre aria-label="학습 로그" className="max-h-48 overflow-auto rounded-lg bg-muted/60 p-3 text-xs leading-relaxed">{run.logs.join("\n")}</pre>
      ) : (
        <p className="text-[15px] text-muted-foreground">학습 로그 아직 없음</p>
      )}
      {failed ? (
        <p role="alert" data-error-code={failed.code ?? undefined} className="rounded-lg bg-destructive/10 p-3 text-[15px] text-destructive">
          {jobFailureMessage(failed.code)}
        </p>
      ) : null}
      <p className="text-[15px] text-muted-foreground">학습 {split[0]}% · 검증 {split[1]}% · 평가 {split[2]}%로 데이터를 나눠 사용해요.</p>
    </div>
  )
}

const HEADINGS: Record<string, string> = { succeeded: "학습이 끝났어요", failed: "학습하지 못했어요", canceled: "학습을 멈췄어요" }
const SECONDARY = "rounded-lg border border-border px-5 py-3 font-semibold hover:bg-muted"
const PRIMARY = "h-12 rounded-lg bg-primary px-6 font-semibold text-primary-foreground hover:bg-primary/90 disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground"

export function TrainStep(p: Props) {
  const { run, blocked } = p
  const status = run?.job.status
  return (
    <section aria-labelledby="t-train" className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_400px]">
      <div className="flex flex-col gap-6 rounded-2xl bg-card p-6 ring-1 ring-border md:p-8">
        <h2 ref={p.headingRef} tabIndex={-1} id="t-train" className="text-2xl font-bold outline-none">
          {status === undefined ? "어떻게 학습할까요?" : (HEADINGS[status] ?? "AI가 내 데이터를 배우고 있어요")}
        </h2>
        {run ? <Running run={run} split={p.form.split} /> : <Settings info={p.info} made={p.made} onGo={p.onGo} columns={p.columns} form={p.form} onForm={p.onForm} />}
        {p.problem ? (
          <p role="alert" data-problem-code={p.problem.code} className="rounded-lg bg-destructive/10 p-3 text-[15px] text-destructive">
            {koreanOr(p.problem.message, genericLine(true))}
          </p>
        ) : null}
        {!run && blocked ? (
          <div role="status" className="flex flex-col items-start gap-1.5 rounded-xl bg-warning/12 p-4 ring-1 ring-warning/50">
            <p className="font-semibold">{blocked.text}</p>
            <p className="text-[15px] text-muted-foreground">{blocked.fix}</p>
            {blocked.go === "register" ? (
              <Link href="/register" className="inline-flex items-center gap-1 text-[15px] font-semibold text-primary hover:underline">자산 등록으로 <ArrowRight aria-hidden className="size-4" /></Link>
            ) : blocked.go ? (
              <button type="button" onClick={() => p.onGo(blocked.go as "model" | "data" | "prep")} className="inline-flex items-center gap-1 text-[15px] font-semibold text-primary hover:underline">
                {blocked.go === "model" ? "1단계로" : blocked.go === "data" ? "2단계로" : "3단계로"} <ArrowRight aria-hidden className="size-4" />
              </button>
            ) : null}
          </div>
        ) : null}
        <div className="flex flex-wrap gap-3">
          {status === undefined ? (
            <button type="button" onClick={p.onStart} disabled={blocked !== null} className={PRIMARY}>학습 시작</button>
          ) : status === "succeeded" ? (
            <button type="button" onClick={p.onResult} className={PRIMARY}>학습 결과 보기</button>
          ) : isTerminal(status) ? (
            <button type="button" onClick={p.onSettings} className={SECONDARY}>설정으로 돌아가기</button>
          ) : (
            <>
              <button type="button" onClick={p.onRead} className={PRIMARY}>상태 새로 읽기</button>
              <button type="button" onClick={p.onCancel} disabled={p.canceling} className={cn(SECONDARY, "disabled:cursor-not-allowed disabled:text-muted-foreground")}>{p.canceling ? "멈추는 중…" : "학습 멈추기"}</button>
            </>
          )}
        </div>
      </div>
      <aside className="flex flex-col gap-4">
        <div className="flex flex-col gap-3 rounded-2xl bg-card p-6 ring-1 ring-border">
          <h3 className="text-lg font-semibold">이렇게 학습해요</h3>
          <KeyValues
            items={[
              { label: "바탕 AI", value: `${p.model.name} ${p.model.version}` },
              { label: "내 데이터", value: p.fileName ?? "아직 없음" },
              { label: "기본 데이터", value: p.dataset?.name ?? "-" },
              { label: "프레임워크", value: p.model.framework || "모름" },
            ]}
          />
        </div>
        <TechDetails title="학습 설정 (기술 정보)" hint="알고리즘, 문제 종류, 분할 비율">
          <KeyValues
            items={[
              { label: "알고리즘", value: p.info?.contract.algorithm ? frameworkWord(p.info.contract.algorithm) : "아직 없음" },
              { label: "문제 종류", value: p.info?.contract.problem_type ? problemTypeWord(p.info.contract.problem_type) : "아직 없음" },
              { label: "학습 / 검증 / 평가 비율", value: p.form.split.map((v) => `${v}%`).join(" / ") },
              { label: "나누는 방식", value: SPLIT_METHOD_LABELS[p.form.splitMethod] ?? "엔진이 정한 방식" },
            ]}
          />
        </TechDetails>
        {run?.note ? <DemoNote>{run.note}</DemoNote> : null}
      </aside>
    </section>
  )
}
