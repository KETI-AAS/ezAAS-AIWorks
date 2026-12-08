"use client"

// 상세 화면이 쓰는 작은 부품: 엔진 입력 칸 표 · 출력 표 · 도구를 고친 출처 줄 · 성능 출처 줄.
import { useSyncExternalStore } from "react"

import { useLongList } from "@/components/ui/long-list"
import { sourceLine, valueText } from "@/lib/register/conflict-fix"
import { SOURCE_WORDS } from "@/lib/register/field-names"
import { VISIBILITY_WORDS, type Visibility } from "@/lib/register/model-card"
import { AAS_METRICS_LINE, type EngineIo, type SupportedFramework } from "@/lib/registry/detail-view"

const HEAD = "border-b border-border bg-muted/40 text-left text-xs text-muted-foreground"

/** 표의 이름 칸: 글자 중간에서 줄을 바꾸지 않는다. 넘치면 말줄임, 마우스를 올리면 전체 이름.
 *  폭은 부르는 칸이 정한다 — 좁은 2단 배치에서도 표가 밖으로 밀리지 않아야 한다. */
function NameText({ name, className }: { name: string; className: string }) {
  return (
    <span className={`block truncate ${className}`} title={name}>
      {name}
    </span>
  )
}

/** 추론 때 실제로 넣는 칸(엔진 input-contract). 계약이 없으면 까닭 한 줄만 보인다. */
export function EngineInputTable({ io, foldOver }: { io: EngineIo; foldOver?: number }) {
  const { shown, toggle } = useLongList(io.kind === "ready" ? io.inputs : [], foldOver)
  if (io.kind !== "ready") {
    return (
      <p className="rounded-xl border border-dashed border-border bg-muted/40 p-4 text-sm text-muted-foreground" data-testid="input-not-ready">
        {io.line}
      </p>
    )
  }
  return (
    <div className="flex flex-col gap-2">
      <div className="overflow-hidden rounded-lg border border-border">
        <table className="w-full text-sm" data-testid="input-columns">
          <thead>
            <tr className={HEAD}>
              <th className="px-3 py-2 font-medium">칸 이름</th>
              <th className="px-3 py-2 font-medium">자료형</th>
              <th className="px-3 py-2 font-medium">필수</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((f) => (
              <tr key={f.name} className="border-b border-border/60 last:border-0">
                <td className="w-full max-w-0 px-3 py-2 font-mono text-xs font-medium"><NameText name={f.name} className="min-w-32" /></td>
                <td className="px-3 py-2 text-xs">{f.dtype}</td>
                <td className="px-3 py-2 text-xs">{f.required ? "필수" : "선택"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {toggle}
      <p className="text-xs text-muted-foreground">추론할 때 AI 엔진이 실제로 받는 칸입니다. 모두 {io.inputs.length}칸입니다.</p>
    </div>
  )
}

/** 출력 표(v1 의 항목 · 차원 · 결과 자리). rows 는 부르는 쪽이 만든다. hideEmptyColumns 면 모든 줄이 「—」 인 열은 그리지 않는다. */
export function OutputTable({ rows, foldOver, hideEmptyColumns, note }: { rows: { name: string; shape: string; description: string }[]; foldOver?: number; hideEmptyColumns?: boolean; note?: string }) {
  const { shown, toggle } = useLongList(rows, foldOver)
  const filled = (key: "shape" | "description") => !hideEmptyColumns || rows.some((r) => r[key] !== "—")
  const [shape, description] = [filled("shape"), filled("description")]
  return (
    <div className="flex flex-col gap-2">
      <div className="overflow-hidden rounded-xl border border-border">
        <table className="w-full text-sm" data-testid="output-columns">
          <thead>
            <tr className={HEAD}>
              <th className="px-3 py-2 font-medium">항목</th>
              {shape && <th className="px-3 py-2 font-medium">차원</th>}
              {description && <th className="px-3 py-2 font-medium">결과</th>}
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.name} className="border-b border-border/60 last:border-0">
                <td className="px-3 py-2 font-mono text-xs font-medium"><NameText name={r.name} className="min-w-24 max-w-36" /></td>
                {shape && <td className="px-3 py-2 font-mono text-xs">{r.shape}</td>}
                {description && <td className="px-3 py-2 text-muted-foreground">{r.description}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {toggle}
      {note && <p className="text-xs text-muted-foreground">{note}</p>}
    </div>
  )
}

export const OUTPUT_SIZE_NOTE = "차원은 AI 엔진 명세에서 읽었습니다."

/** 엔진 출력 줄의 「차원 · 결과」. 차원을 모르면 「—」. */
export const engineOutputRows = (outputs: { name: string; meaning: string; size?: number }[]) =>
  outputs.map((o) => ({ name: o.name, shape: o.size !== undefined ? String(o.size) : "—", description: o.meaning }))

/** AAS Inputs/Dimension<번호>/Information 글 그대로. 어느 칸의 글인지 AAS 에 없어 위 표(AI 엔진 칸)와 짝짓지 않는다. */
export function AasInputNotes({ notes, io }: { notes?: string[]; io?: EngineIo }) {
  if (!notes?.length) return null
  const engine = io?.kind === "ready" ? io.inputs.length : null
  return (
    <div className="mt-4 rounded-lg border border-border p-3" data-testid="aas-input-notes">
      <p className="text-xs font-medium">AAS 에 적힌 입력 설명 {notes.length}칸 ({SOURCE_WORDS.aas})</p>
      <ol className="mt-2 list-decimal pl-5 text-xs">
        {notes.map((n, i) => (
          <li key={i} className="break-words">{n}</li>
        ))}
      </ol>
      <p className="mt-2 text-xs text-muted-foreground">
        어느 입력 칸의 설명인지는 AAS 에 적혀 있지 않습니다.
        {engine !== null && engine !== notes.length ? ` AAS 는 ${notes.length}칸, AI 엔진은 ${engine}칸을 받습니다.` : ""}
      </p>
    </div>
  )
}

const noSubscribe = () => () => {}

/** 「직접 고침 · AAS 값은 …」 — 어긋남 자리(0188)와 같은 글. 시각은 브라우저 시간대라 서버가 그릴 때는 앞부분만 낸다. */
export function FrameworkSource({ framework }: { framework: SupportedFramework }) {
  const inBrowser = useSyncExternalStore(noSubscribe, () => true, () => false)
  const o = framework.override
  if (!o) return null
  return (
    <span className="text-xs text-muted-foreground" data-testid="framework-source">
      {inBrowser ? sourceLine(o) : `직접 고침 · AAS 값은 ${valueText(o.aasValue)}`}
    </span>
  )
}

export function MetricsSource({ fromAas }: { fromAas: boolean }) {
  if (!fromAas) return null
  return (
    <p className="mt-2 text-xs text-muted-foreground" data-testid="metrics-source">
      {AAS_METRICS_LINE}
    </p>
  )
}

/** 등록 때 사람이 적은 세 줄. 공개 범위는 내려받기에만 적용된다 — 그 말을 값 곁에 적는다. */
export function RegisteredCard({ summary, keywords, visibility }: { summary: string; keywords: string[]; visibility: Visibility }) {
  return (
    <div className="flex flex-col gap-2" data-testid="registered-card">
      <p className="whitespace-pre-line break-words text-base leading-7 text-muted-foreground">개요: {summary || "—"}</p>
      <p className="break-words text-sm text-muted-foreground">키워드: {keywords.length ? keywords.join(" · ") : "—"}</p>
      <p className="text-sm text-muted-foreground">공개 범위: {VISIBILITY_WORDS[visibility]} — 내려받기에만 적용됩니다</p>
      <p className="text-xs text-muted-foreground">등록 때 적음</p>
    </div>
  )
}
