"use client"

// 모델 · 짝 상세만 쓰는 작은 부품: 엔진 입력 칸 표 · 출력 표 · 도구를 고친 출처 줄 · 성능 출처 줄.
import { useSyncExternalStore } from "react"

import { sourceLine, valueText } from "@/lib/register/conflict-fix"
import { VISIBILITY_WORDS, type Visibility } from "@/lib/register/model-card"
import { AAS_METRICS_LINE, type EngineIo, type SupportedFramework } from "@/lib/registry/detail-view"

const HEAD = "border-b border-border bg-muted/40 text-left text-xs text-muted-foreground"

/** 추론 때 실제로 넣는 칸(엔진 input-contract). 계약이 없으면 까닭 한 줄만 보인다. */
export function EngineInputTable({ io }: { io: EngineIo }) {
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
            {io.inputs.map((f) => (
              <tr key={f.name} className="border-b border-border/60 last:border-0">
                <td className="break-all px-3 py-2 font-mono text-xs font-medium">{f.name}</td>
                <td className="px-3 py-2 text-xs">{f.dtype}</td>
                <td className="px-3 py-2 text-xs">{f.required ? "필수" : "선택"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">추론할 때 AI 엔진이 실제로 받는 칸입니다. 모두 {io.inputs.length}칸입니다.</p>
    </div>
  )
}

/** 출력 표(v1 의 항목 · 차원 · 결과 자리). rows 는 부르는 쪽이 만든다. */
export function OutputTable({ rows }: { rows: { name: string; shape: string; description: string }[] }) {
  return (
    <div className="overflow-hidden rounded-xl border border-border">
      <table className="w-full text-sm">
        <thead>
          <tr className={HEAD}>
            <th className="px-3 py-2 font-medium">항목</th>
            <th className="px-3 py-2 font-medium">차원</th>
            <th className="px-3 py-2 font-medium">결과</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.name} className="border-b border-border/60 last:border-0">
              <td className="break-all px-3 py-2 font-mono text-xs font-medium">{r.name}</td>
              <td className="px-3 py-2 font-mono text-xs">{r.shape}</td>
              <td className="px-3 py-2 text-muted-foreground">{r.description}</td>
            </tr>
          ))}
        </tbody>
      </table>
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

/** 등록 때 사람이 적은 세 줄. 공개 범위는 저장 · 표시만 하고 아직 아무것도 막지 않는다 — 그 말을 값 곁에 적는다. */
export function RegisteredCard({ summary, keywords, visibility }: { summary: string; keywords: string[]; visibility: Visibility }) {
  return (
    <div className="flex flex-col gap-2" data-testid="registered-card">
      <p className="whitespace-pre-line break-words text-base leading-7 text-muted-foreground">개요: {summary || "—"}</p>
      <p className="break-words text-sm text-muted-foreground">키워드: {keywords.length ? keywords.join(" · ") : "—"}</p>
      <p className="text-sm text-muted-foreground">공개 범위: {VISIBILITY_WORDS[visibility]} — 아직 적용되지 않음</p>
      <p className="text-xs text-muted-foreground">등록 때 적음</p>
    </div>
  )
}
