import { Info } from "lucide-react"
import Link from "next/link"

import { EngineVerdict } from "@/components/registry/engine-verdict"
import { Alert, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent } from "@/components/ui/card"
import { listRegistrations } from "@/lib/registry/registrations"
import { toDatasetLines, toModelLines, toPairLines } from "@/lib/registry/registration-rows"

// 올린 줄(모델 · 짝 · 데이터셋)을 9월 판(982659c)의 부품(shadcn Alert · Card · Badge)과 토큰으로 그린다. 흐름 · 칸은 그대로다.
// 시험이 잡는 것은 그대로: data-testid(db-rows · db-model-row · db-pair-row · db-dataset-row · engine-verdict) ·
// 줄 안의 이름 글 · 「추론 화면」 링크. 줄은 ul · li 를 지킨다.

function Shell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section data-testid="db-rows" className="px-4 py-6 md:px-8">
      <h2 className="mb-3 text-xl font-semibold tracking-tight">{title}</h2>
      {children}
    </section>
  )
}

function Notice({ children }: { children: React.ReactNode }) {
  // 장애 알림도 연한 안내 띠로 보인다(사람 11-17: 노란 경고 띠가 너무 튐 · 11-25: ver2 노랑은 단추 · 강조에만, 안내 상자는 옅은 바탕 + 진한 테두리). 글은 그대로.
  return (
    <Alert role="note" className="border-border bg-primary/5 text-foreground">
      <Info />
      <AlertTitle>{children}</AlertTitle>
    </Alert>
  )
}

function DbBadge() {
  return <Badge variant="outline">DB</Badge>
}

function Row({ testId, children }: { testId: string; children: React.ReactNode }) {
  return (
    <li data-testid={testId}>
      <Card className="gap-0 py-0">
        <CardContent className="flex flex-wrap items-center gap-x-4 gap-y-1 p-3 text-sm">
          <DbBadge />
          {children}
        </CardContent>
      </Card>
    </li>
  )
}

function Empty({ what }: { what: string }) {
  return (
    <Notice>
      아직 올린 {what}이 없다 — <Link href="/register" className="underline">올리기</Link>
    </Notice>
  )
}

export async function RegisteredModels() {
  const r = await listRegistrations()
  const title = "올린 모델 — Registry DB"
  if (r.kind !== "ok") {
    const code = r.kind === "error" ? ` (${r.code})` : ""
    return <Shell title={title}><Notice>등록 서비스에 닿지 못해 올린 모델을 읽지 못했다{code}</Notice></Shell>
  }
  if (r.items.length === 0) return <Shell title={title}><Empty what="모델" /></Shell>
  return (
    <Shell title={title}>
      <ul className="flex flex-col gap-2">
        {toModelLines(r.items).map((m) => (
          <Row key={m.versionId} testId="db-model-row">
            <span className="font-semibold">{m.name}</span>
            <span>작업 {m.task ?? "—"}</span>
            <span>판 {m.versionId}</span>
            <span>AAS {m.aasIdentifier ?? "—"}{m.aasVersion ? ` (${m.aasVersion})` : ""}</span>
            <span>
              데이터셋 {m.datasetName}
              {m.datasetUndecided ? " (미정)" : m.datasetCurrentVersion ? ` · 현재 판 ${m.datasetCurrentVersion}` : ""}
            </span>
            <span className="text-xs text-muted-foreground"><EngineVerdict versionId={m.versionId} /></span>
            <Link href={m.deployHref} className="underline">추론 화면</Link>
          </Row>
        ))}
      </ul>
    </Shell>
  )
}

export async function RegisteredPairs() {
  const r = await listRegistrations()
  const title = "올린 짝 — Registry DB"
  if (r.kind !== "ok") {
    const code = r.kind === "error" ? ` (${r.code})` : ""
    return <Shell title={title}><Notice>등록 서비스에 닿지 못해 올린 짝을 읽지 못했다{code}</Notice></Shell>
  }
  if (r.items.length === 0) return <Shell title={title}><Empty what="짝" /></Shell>
  return (
    <Shell title={title}>
      <ul className="flex flex-col gap-2">
        {toPairLines(r.items).map((p) => (
          <Row key={p.pairNo} testId="db-pair-row">
            <span>짝 {p.pairNo}</span>
            <span className="font-semibold">모델 {p.modelName}</span>
            <span>데이터셋 {p.datasetName}{p.datasetUndecided ? " (미정)" : ""}</span>
          </Row>
        ))}
      </ul>
    </Shell>
  )
}

export async function RegisteredDatasets() {
  const r = await listRegistrations()
  const title = "올린 데이터셋 — Registry DB"
  if (r.kind !== "ok") {
    const code = r.kind === "error" ? ` (${r.code})` : ""
    return <Shell title={title}><Notice>등록 서비스에 닿지 못해 올린 데이터셋을 읽지 못했다{code}</Notice></Shell>
  }
  if (r.items.length === 0) return <Shell title={title}><Empty what="데이터셋" /></Shell>
  return (
    <Shell title={title}>
      <ul className="flex flex-col gap-2">
        {toDatasetLines(r.items).map((d) => (
          <Row key={d.datasetId} testId="db-dataset-row">
            <span className="font-semibold">{d.name}</span>
            <span>번호 {d.datasetId}</span>
            <span>제품 AAS {d.productAasIdentifier ?? "—"}</span>
            <span>{d.undecided ? "미정" : d.currentVersion ? `현재 판 ${d.currentVersion}` : "현재 판 —"}</span>
            <span>쓰는 판 {d.usedByVersions}개</span>
          </Row>
        ))}
      </ul>
    </Shell>
  )
}

// 읽기 길(/catalog/…)이 막힌 때의 알림. 막히면 견본 줄만 보인다 — 진짜 줄이 없다고 읽히지 않게 말한다.
export function CatalogNotice({ what, code }: { what: string; code?: string }) {
  return (
    <div className="px-4 pt-4 md:px-8" data-testid="catalog-notice">
      <Notice>등록 서비스에 닿지 못해 DB 의 {what}을 목록에 싣지 못했다{code ? ` (${code})` : ""} — 아래는 견본 줄만 보인다</Notice>
    </div>
  )
}

export function SampleHeading() {
  return (
    <div className="px-4 pt-6 md:px-8">
      <h2 className="text-xl font-semibold tracking-tight">전체 목록 — 「DB」 표시는 등록 DB 의 진짜 줄 · 「견본」 표시는 개발 시드</h2>
    </div>
  )
}
