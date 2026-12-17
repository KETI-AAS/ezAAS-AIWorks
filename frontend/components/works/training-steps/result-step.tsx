"use client"

import { RotateCcw } from "lucide-react"
import Link from "next/link"
import { useState } from "react"

import { EngineLogFold } from "@/components/works/engine-log"
import { DemoNote, KeyValues, NextAction, StatusTag, TechDetails } from "@/components/works/primitives"
import type { Loaded, Model, TrainMetric, TrainRegisterDraft, TrainRegistration } from "@/lib/data-source/contract"
import type { TrainRunView } from "@/lib/training/run-snapshot"
import { registerView, type RegisterView } from "@/lib/works/train/register-view"
import { compareRows, metricRows, negativeR2, NOT_YET, reportScore, recordRows, statusText, verdictText, type CompareBase, type CompareRow } from "@/lib/works/train/run-view"
import type { Split } from "@/lib/works/train/settings"

export type RegisterAction = (jobId: number, draft: TrainRegisterDraft) => Promise<Loaded<TrainRegistration>>

export type RegisterAnswer = { kind: "idle" } | { kind: "busy" } | { kind: "failed" } | { kind: "answer"; loaded: Loaded<TrainRegistration> }

const TASK_WORDS = { Classification: "분류 (Classification)", Regression: "회귀 (Regression)" }

function answerText(answer: RegisterAnswer): string | null {
  if (answer.kind === "failed") return "등록 요청을 보내지 못했어요. 다시 눌러 주세요."
  if (answer.kind !== "answer") return null
  if (answer.loaded.state !== "ok") return "등록 기능 아직 없음"
  const { result, sample } = answer.loaded.data
  const said = result.state === "already" ? `이미 등록한 학습이에요 — 모델 버전 ${result.ai_model_version_id}` : `등록했어요 — 모델 버전 ${result.ai_model_version_id}`
  return sample ? `견본 — 등록 흉내만 했어요. 모델 목록에는 생기지 않아요. (${said})` : said
}

export function RegisterPanel({ view, answer, onRegister }: { view: RegisterView; answer: RegisterAnswer; onRegister: () => void }) {
  const draft = view.kind === "ready" || view.kind === "not_set" ? view.draft : null
  const said = answerText(answer)
  const done = answer.kind === "answer" && answer.loaded.state === "ok"
  return (
    <div className="flex flex-col gap-3 rounded-2xl bg-card p-6 ring-1 ring-border">
      <h3 className="text-lg font-semibold">학습 결과 등록</h3>
      {draft ? <KeyValues items={[{ label: "새 모델 이름", value: draft.name }, { label: "종류", value: TASK_WORDS[draft.taskType] }]} /> : null}
      {view.note ? <p className="text-[15px] text-muted-foreground">{view.note}</p> : null}
      {view.kind === "linked" ? null : (
        <button type="button" onClick={onRegister} disabled={!draft || done || answer.kind === "busy"} className="h-12 rounded-lg bg-primary px-6 font-semibold text-primary-foreground hover:bg-primary/90 disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground">
          {answer.kind === "busy" ? "등록하는 중…" : "학습 결과 등록"}
        </button>
      )}
      {said ? <p role="status" className="text-[15px]">{said}</p> : null}
      <Link href="/register" className="text-sm font-medium text-primary hover:underline">받은 파일을 직접 올리려면</Link>
    </div>
  )
}

export const NEGATIVE_R2_NOTE = "R² 가 0 보다 작아요 — 평가 데이터에서 평균값만 답하는 것보다 못했어요."

/** 엔진이 돌려준 모든 지표의 표. 기존 모델 점수가 없는 줄은 「—」. 줄이 없으면 아무것도 그리지 않는다. */
export function CompareTable({ rows, negativeR2: weak = false }: { rows: CompareRow[]; negativeR2?: boolean }) {
  if (rows.length === 0) return null
  return (
    <div className="flex flex-col gap-2">
      <table aria-label="기존 모델과 이번 학습 비교" className="w-full text-left text-[15px]">
        <thead>
          <tr className="text-sm text-muted-foreground">
            <th className="py-2 font-medium">지표</th>
            <th className="py-2 font-medium">기존 모델</th>
            <th className="py-2 font-medium">이번 학습</th>
            <th className="py-2 font-medium">차이</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.name} className="border-t border-border">
              <td className="py-2">{r.label}</td>
              <td className="py-2 tabular-nums" title={r.baseTitle || undefined}>{r.base}</td>
              <td className="py-2 font-semibold tabular-nums" title={r.nowTitle}>{r.now}</td>
              <td className={r.better === null ? "py-2 tabular-nums" : r.better ? "py-2 font-semibold tabular-nums text-success" : "py-2 font-semibold tabular-nums text-destructive"} title={r.diffTitle || undefined}>{r.word ? `${r.diff} · ${r.word}` : r.diff}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {rows.some((r) => r.hasBase) ? <p className="text-sm text-muted-foreground">기존 모델 점수는 모델을 등록할 때 적어 둔 값이라, 이번 학습의 평가 데이터와 다를 수 있어요.</p> : null}
      {weak ? <p className="text-sm text-muted-foreground">{NEGATIVE_R2_NOTE}</p> : null}
    </div>
  )
}

export function ResultStep({ run, base, compare = null, directions = [], split, exampleHref, register, onRestart, modelHref, headingRef }: {
  run: TrainRunView | null
  /** 바탕 AI. 다시 보기 쪽에서는 모른다. */
  base: Pick<Model, "name" | "version"> | null
  /** 기존 모델의 점수(등록 서비스 모델 상세). 모르면 null — 비교 표를 그리지 않는다. */
  compare?: CompareBase | null
  /** 엔진이 알려 준 지표 방향(클수록 좋음 여부). */
  directions?: TrainMetric[]
  split: Split | null
  exampleHref: string | null
  register: RegisterAction
  onRestart: (() => void) | null
  modelHref: string | null
  headingRef?: React.Ref<HTMLHeadingElement>
}) {
  const [answer, setAnswer] = useState<RegisterAnswer>({ kind: "idle" })
  if (!run) {
    return (
      <section aria-labelledby="t-result" className="flex flex-col items-start gap-5 rounded-2xl bg-card p-6 ring-1 ring-border md:p-8">
        <h2 ref={headingRef} tabIndex={-1} id="t-result" className="text-2xl font-bold outline-none">학습 결과 아직 없음</h2>
        <p className="text-[15px] text-muted-foreground">학습을 마치면 점수와 등록 단추가 여기에 보여요.</p>
        <div className="flex flex-wrap gap-3">
          {exampleHref ? <Link href={exampleHref} className="rounded-lg bg-primary px-5 py-3 font-semibold text-primary-foreground hover:bg-primary/90">예시 학습 기록 보기</Link> : null}
          {onRestart ? <button type="button" onClick={onRestart} className="rounded-lg border border-border px-5 py-3 font-semibold hover:bg-muted">데이터 올리러 가기</button> : null}
        </div>
      </section>
    )
  }
  const view = registerView(run)
  const press = () => {
    if (view.kind !== "ready" && view.kind !== "not_set") return
    setAnswer({ kind: "busy" })
    register(run.jobId, view.draft).then((loaded) => setAnswer({ kind: "answer", loaded }), () => setAnswer({ kind: "failed" }))
  }
  const finished = run.job.status === "succeeded"
  const score = reportScore(run.report)
  const verdict = verdictText(run.report)
  const metrics = metricRows(run.report)
  const compared = compareRows(compare, run.report, directions)
  const headline = score ? compared.find((r) => r.name === score.name && r.hasBase) ?? null : null
  const newName = view.kind === "ready" || view.kind === "not_set" ? view.draft.name : "새 모델"
  return (
    <section aria-labelledby="t-result" className="flex flex-col gap-6">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-4 rounded-2xl bg-card p-6 ring-1 ring-border md:p-8">
          <StatusTag tone={finished ? "success" : "warning"}>{finished ? "학습 완료" : statusText(run.job)}</StatusTag>
          <h2 ref={headingRef} tabIndex={-1} id="t-result" className="text-3xl font-bold leading-tight text-balance outline-none">
            {finished ? "학습이 끝났어요" : "이 학습의 기록이에요"}
          </h2>
          {base ? <p className="text-lg leading-relaxed">{base.name} {base.version} → {newName}</p> : null}
          {verdict ? <p className="text-[15px] font-medium text-primary">{verdict}</p> : null}
          {split ? <p className="text-sm text-muted-foreground">데이터 분할: 학습 {split[0]}% · 검증 {split[1]}% · 평가 {split[2]}%</p> : null}
          <div className="mt-2 grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-1 rounded-xl bg-muted/60 p-5">
              <span className="text-sm text-muted-foreground">기존 대비</span>
              {headline ? (
                <>
                  <span className="text-2xl font-bold tabular-nums" title={headline.diffTitle}>{headline.diff}</span>
                  <span className="text-sm text-muted-foreground">
                    {headline.label}: 기존 <span title={headline.baseTitle}>{headline.base}</span> → 이번 <span title={headline.nowTitle}>{headline.now}</span>
                    {headline.word ? ` · ${headline.word}` : ""}
                  </span>
                </>
              ) : (
                <>
                  <span className="text-2xl font-bold text-muted-foreground">{NOT_YET}</span>
                  <span className="text-sm text-muted-foreground">첫 학습은 맞대 볼 값이 없어요.</span>
                </>
              )}
            </div>
            <div className="flex flex-col gap-1 rounded-xl bg-success/10 p-5">
              <span className="text-sm text-success">이번 학습{score ? ` · ${score.label}` : ""}</span>
              <span className="text-3xl font-bold tabular-nums" title={score?.full}>{score ? score.value : NOT_YET}</span>
            </div>
          </div>
          <CompareTable rows={compared} negativeR2={negativeR2(run.report)} />
          <KeyValues items={recordRows(run)} />
          {run.note ? <DemoNote>{run.note}</DemoNote> : null}
        </div>
        <div className="flex flex-col gap-4">
          <RegisterPanel view={view} answer={answer} onRegister={press} />
          <div className="flex flex-col gap-3 rounded-2xl bg-secondary p-6">
            <h3 className="text-lg font-semibold text-primary">이 결과를 어떻게 봐야 하나요?</h3>
            <ul className="flex flex-col gap-2 text-[15px] leading-relaxed">
              <li>점수는 학습에 쓰지 않고 떼어 둔 데이터로 잰 값이에요.</li>
              <li>점수만으로 판단하기보다 실제 데이터를 몇 건 넣어 결과를 눈으로 확인해 보세요.</li>
              <li>현장에 쓰기 전에는 사람이 함께 점검하는 것이 좋아요.</li>
            </ul>
          </div>
          {onRestart ? (
            <button type="button" onClick={onRestart} className="inline-flex items-center gap-2 self-start rounded-lg border border-border bg-card px-4 py-2.5 font-medium hover:bg-muted">
              <RotateCcw aria-hidden className="size-4" /> 다른 데이터로 다시 학습
            </button>
          ) : null}
        </div>
      </div>
      <EngineLogFold logs={run.logLines} kind="train" />
      <NextAction
        title="내 학습 기록을 확인해 보세요"
        description="이 브라우저에서 마친 학습은 마이페이지에서 다시 볼 수 있어요."
        primary={{ href: "/my", label: "마이페이지에서 보기" }}
        secondary={modelHref ? { href: modelHref, label: "기본 모델 보기" } : undefined}
      />
      <TechDetails title="세부 성능 지표 (기술 정보)">
        {metrics.length ? (
          <table className="w-full text-left text-[15px]">
            <thead>
              <tr className="text-sm text-muted-foreground">
                <th className="py-2 font-medium">지표</th>
                <th className="py-2 font-medium">이번 학습</th>
              </tr>
            </thead>
            <tbody>
              {metrics.map((m) => (
                <tr key={m.name} className="border-t border-border">
                  <td className="py-2">{m.label}</td>
                  <td className="py-2 font-semibold tabular-nums" title={m.full}>{m.value}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="py-2 text-[15px] text-muted-foreground">{NOT_YET}</p>
        )}
      </TechDetails>
      <p className="text-sm text-muted-foreground">
        다른 AI도 살펴보려면{" "}
        <Link href="/models" className="font-medium text-primary hover:underline">AI 찾아보기</Link>
        로 가세요.
      </p>
    </section>
  )
}
