"use client"

// 등록 2 · 3단계에 붙는 「자동 읽기 · 확인」 조각(카드 0360, 사람 12-28 표). 판정은 lib/register 의 함수가 하고 여기는 보이기만 한다.
// 파일 칸은 동료 화면(register-form 의 FileField)의 것을 그대로 쓴다 — 여기서 파일을 받지 않는다.
import { AlertTriangle, ChevronRight } from "lucide-react"
import { useEffect, useMemo, useState } from "react"

import { MatchTable } from "@/components/works/register-input/match-table"
import { factRows } from "@/components/works/register-input/model-materials"
import { PackagePanel } from "@/components/works/register-input/package-panel"
import { ReviewSteps } from "@/components/works/register-input/review-steps"
import type { Notice } from "@/lib/register/before-register"
import type { DatasetHead } from "@/lib/register/bundle/auto-input"
import { bundleGap } from "@/lib/register/bundle/zip-map"
import type { HubDataset } from "@/lib/register/hub-dataset"
import type { AasFacts, MissingKey } from "@/lib/register/draft"
import { modelInputsOf, truthOfFacts } from "@/lib/register/input-truth"
import { buildMatch } from "@/lib/register/model-match"
import { applyMatch, countFiles, initialSteps, reviewModelFile, type RefInput, type Review, type ReviewStep } from "@/lib/register/model-review"
import type { ModelReadOut } from "@/lib/register/serving-package"

export type ModelRead = ModelReadOut & { steps: ReviewStep[]; refInput: RefInput | null }

const UNREADABLE = "파일을 읽지 못했어요."

/** 등록을 막는 까닭: 막힌 걸음의 글, 없으면 엔진이 거절할 묶음의 까닭. items 는 다 읽은 .zip 에만 있다(파일 하나 · zip64 는 null 이라 막지 않는다). */
const failNoteOf = (r: Review): string | null => r.steps.find((s) => s.state === "fail")?.note ?? (r.items ? bundleGap(r.items) : null)

/** 고른 모델 파일을 읽는다. 파일이 바뀌면 다시 읽기 전까지 「읽는 중」(done=false)이다. */
export function useModelRead(file: File | null): ModelRead | null {
  const [read, setRead] = useState<ModelRead | null>(null)
  useEffect(() => {
    if (!file) return
    let alive = true
    const base = { of: file, facts: null, items: null, refInput: null, failNote: null }
    reviewModelFile(file, (steps) => {
      if (alive) setRead({ ...base, steps, done: false })
    }).then(
      (r) => {
        if (alive) setRead({ of: file, steps: r.steps, facts: r.facts, items: r.items, refInput: r.refInput ?? null, done: true, failNote: failNoteOf(r) })
      },
      () => {
        if (alive) setRead({ ...base, steps: initialSteps(file.name).map((s, i) => ({ ...s, state: i === 0 ? "fail" : "skip" })), done: true, failNote: UNREADABLE })
      },
    )
    return () => {
      alive = false
    }
  }, [file])
  if (!file) return null
  return read?.of === file ? read : { of: file, steps: initialSteps(file.name), facts: null, items: null, refInput: null, done: false, failNote: null }
}

/** 모델 파일 칸 아래: 읽은 차례 · 알아낸 것 · AAS 와 대조 · (zip 이면) 묶음 안. */
export function ModelAutoCheck({ scope, read, facts, head, headPending, target, chosenProblem }: { scope: number; read: ModelRead | null; facts: AasFacts; head: DatasetHead | null; /** 데이터셋을 읽는 중 */ headPending: boolean; target: string; /** AAS 에 없어 파일에서 정한 문제 유형 */ chosenProblem: string }) {
  const got = read?.done ? read.facts : null
  const columns = head?.ok ? head.columns : null
  const all = useMemo(() => (head?.ok ? (head.targetFound && target ? [...head.columns, target] : head.columns) : null), [head, target])
  const modelInputs = useMemo(() => (got ? modelInputsOf(got, read?.refInput ?? null) : null), [got, read?.refInput])
  const truth = useMemo(() => truthOfFacts(facts, modelInputs, all), [facts, modelInputs, all])
  if (!read) return null
  const fileName = (read.of as File).name
  const table = got && got.kind !== "unreadable" ? buildMatch({ fileName, got, facts, chosenProblem, truth, modelInputs, datasetColumns: columns }) : null
  const rows = got ? factRows(got) : []
  return (
    <section aria-label="모델 파일 자동 확인" data-model-read={read.done ? "done" : "reading"} className="flex flex-col gap-4 rounded-xl border border-border bg-muted/30 p-4 md:p-5">
      <ReviewSteps steps={read.done ? applyMatch(read.steps, table, headPending && (got?.kind === "lightgbm" || got?.kind === "xgboost")) : read.steps} reading={!read.done} />
      {rows.length > 0 ? (
        <dl data-model-facts className="grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-[max-content_1fr]">
          {rows.map((row) => (
            <div key={row.label} className="contents">
              <dt className="text-muted-foreground">{row.label}</dt>
              <dd className="min-w-0 break-words font-medium">{row.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {table ? <MatchTable table={table} /> : null}
      {got?.kind === "zip" && read.items ? (
        <Fold label={`올린 묶음 안 보기 — 파일 ${countFiles(read.items)}개`} testId="package-contents">
          <PackagePanel scope={scope} file={read.of} items={read.items} />
        </Fold>
      ) : null}
    </section>
  )
}

/** 데이터셋 파일 칸 아래: AASX 에서 가져온 결과 한 줄. 알릴 것이 없으면(자리가 비었음 · 사람이 다른 파일을 올림) 그리지 않는다. */
export function HubDatasetLine({ got, current, onChoose }: { got: HubDataset | { kind: "loading" } | null; current: File | null; onChoose: (name: string) => void }) {
  if (!got || got.kind === "none") return null
  if (got.kind === "file" ? current !== got.file : current !== null) return null
  const text = {
    loading: "AAS 에 든 데이터셋 파일을 찾고 있어요.",
    // 이 화면의 읽기(readDatasetHead · labelsFromDataset)는 CSV 만 안다. 엑셀은 가져와도 「다음」 으로 못 가므로 그 자리에서 말한다
    file:
      got.kind === "file" && !got.file.name.toLowerCase().endsWith(".csv")
        ? "AAS 에 든 엑셀 파일을 가져왔어요. 이 화면은 CSV 만 읽을 수 있어요. 같은 내용의 CSV 파일로 바꿔 올려 주세요."
        : "AAS 에 든 데이터셋 파일을 가져왔어요. 다른 파일로 바꿀 수 있어요.",
    choose: "AAS 에 데이터셋 파일이 여러 개 있어요. 쓸 파일을 골라 주세요.",
    no_table: "AAS 에 든 파일은 데이터셋이 아니에요. 데이터셋 파일을 올려 주세요.",
    not_utf8: "AAS 에 든 데이터셋 파일이 UTF-8 로 저장되지 않아 읽지 못했어요. UTF-8 로 저장한 데이터셋 파일을 올려 주세요.",
    not_extracted: "AAS 에 적힌 데이터셋 파일을 AASX 안에서 찾지 못했어요. 데이터셋 파일을 올려 주세요.",
    failed: "AAS 에 든 데이터셋 파일을 가져오지 못했어요. 데이터셋 파일을 올려 주세요.",
  }[got.kind]
  return (
    <div role="status" data-hub-dataset={got.kind} className="flex flex-col gap-2 text-sm text-muted-foreground md:col-span-2">
      <p>{text}</p>
      {got.kind === "choose" ? (
        <div className="flex flex-wrap gap-2">
          {got.names.map((name) => (
            <button key={name} type="button" onClick={() => onChoose(name)} className="rounded-lg border border-border bg-card px-3 py-2 font-semibold text-foreground hover:bg-muted">
              {name}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  )
}

/** 접힌 한 줄. 열었을 때만 안을 그린다. */
export function Fold({ label, testId, defaultOpen = false, children }: { label: string; testId: string; defaultOpen?: boolean; children: React.ReactNode }) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <details data-testid={testId} open={open} onToggle={(e) => setOpen(e.currentTarget.open)} className="group/fold rounded-lg border border-border bg-card">
      <summary className="flex cursor-pointer list-none items-center gap-1.5 px-3 py-2 text-sm font-medium text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden">
        <ChevronRight aria-hidden className="size-4 transition-transform group-open/fold:rotate-90" />
        {label}
      </summary>
      {open ? <div className="border-t border-border p-3">{children}</div> : null}
    </details>
  )
}

/** 3단계 카드 위: 등록 전에 확인할 것. 막지 않는다. */
export function RegisterNotices({ notices, onFix }: { notices: readonly Notice[]; onFix: (field: MissingKey) => void }) {
  if (notices.length === 0) return null
  return (
    <section data-register-notices aria-labelledby="register-notices-title" className="flex flex-col gap-3 rounded-xl bg-warning/10 p-4">
      <h4 id="register-notices-title" className="flex items-center gap-2 text-base font-semibold">
        <AlertTriangle aria-hidden className="size-4" /> 등록 전에 확인해 주세요
      </h4>
      <ul className="flex flex-col gap-2">
        {notices.map((n) => (
          <li key={n.id} data-notice={n.id} className="flex flex-col gap-2 rounded-lg bg-card px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between">
            <span className="min-w-0 break-words text-[15px] leading-relaxed">{n.text}</span>
            {/* 언어 알림은 이 화면에 고칠 칸이 없다 */}
            {n.id === "language" ? null : (
              <button type="button" onClick={() => onFix(n.field)} className="shrink-0 self-start rounded-lg border border-border bg-card px-3 py-2 text-sm font-semibold text-primary hover:bg-primary/10">
                고치러 가기
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
