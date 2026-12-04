import { Info } from "lucide-react"
import Link from "next/link"

import { EngineVerdict } from "@/components/registry/engine-verdict"
import { Alert, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent } from "@/components/ui/card"
import { listRegistrations } from "@/lib/registry/registrations"
import { taskWord } from "@/lib/register/code-words"
import { SHOW_SAMPLE_DATA } from "@/lib/visibility"
import { toDatasetLines, toModelLines, toPairLines } from "@/lib/registry/registration-rows"

// 등록한 줄(모델 · 짝 · 데이터셋)을 9월 판(982659c)의 부품(shadcn Alert · Card · Badge)과 토큰으로 그린다. 흐름 · 칸은 그대로다.
// 시험이 잡는 것은 그대로: data-testid(db-rows · db-model-row · db-pair-row · db-dataset-row · engine-verdict) ·
// 줄 안의 이름 글 · 「추론하기」 링크. 줄은 ul · li 를 지킨다.

function Shell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section data-testid="db-rows" className="px-4 py-6 md:px-8">
      <h2 className="mb-3 text-xl font-semibold tracking-tight">{title}</h2>
      {children}
    </section>
  )
}

// 9월(982659c) 목록에 없던 「등록한 …」 줄은 접어 둔다(0186). 비었거나 못 읽은 때의 알림은 접지 않는다(Shell).
function Fold({ title, count, hint, children }: { title: string; count: number; hint: string; children: React.ReactNode }) {
  return (
    <section data-testid="db-rows" className="mx-auto w-full max-w-7xl px-4 pb-8 md:px-8">
      <details className="rounded-2xl border border-border bg-card p-4">
        <summary data-testid="db-rows-toggle" className="cursor-pointer">
          <h2 className="inline text-base font-semibold">{title}</h2>
          <span className="ml-2 text-sm text-muted-foreground">{count}건 · {hint}</span>
        </summary>
        <div className="pt-3">{children}</div>
      </details>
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
      아직 등록한 {what}이 없습니다. <Link href="/register" className="underline">자산 등록으로 가기</Link>
    </Notice>
  )
}

export async function RegisteredModels() {
  const r = await listRegistrations()
  const title = "등록한 모델"
  if (r.kind !== "ok") {
    const code = r.kind === "error" ? ` (${r.code})` : ""
    return <Shell title={title}><Notice>등록 서버에 연결하지 못해 등록한 모델을 불러오지 못했습니다. 잠시 뒤 다시 시도해 주세요.{code}</Notice></Shell>
  }
  if (r.items.length === 0) return <Shell title={title}><Empty what="모델" /></Shell>
  const lines = toModelLines(r.items)
  return (
    <Fold title={title} count={lines.length} hint="번호와 AI 엔진 확인 상태 보기">
      <ul className="flex flex-col gap-2">
        {lines.map((m) => (
          <Row key={m.versionId} testId="db-model-row">
            <span className="font-semibold">{m.name}</span>
            <span>과제 {m.task ? taskWord(m.task) : "—"}</span>
            <span>버전 {m.versionId}</span>
            <span>AAS {m.aasIdentifier ?? "—"}{m.aasVersion ? ` (${m.aasVersion})` : ""}</span>
            <span>
              {m.datasetUndecided
                ? "데이터셋 정보 없음"
                : `데이터셋 ${m.datasetName}${m.datasetCurrentVersion ? ` · 현재 버전 ${m.datasetCurrentVersion}` : ""}`}
            </span>
            <span className="text-xs text-muted-foreground"><EngineVerdict versionId={m.versionId} /></span>
            <Link href={m.deployHref} className="underline">추론하기</Link>
          </Row>
        ))}
      </ul>
    </Fold>
  )
}

export async function RegisteredPairs() {
  const r = await listRegistrations()
  const title = "등록한 짝"
  if (r.kind !== "ok") {
    const code = r.kind === "error" ? ` (${r.code})` : ""
    return <Shell title={title}><Notice>등록 서버에 연결하지 못해 등록한 짝을 불러오지 못했습니다. 잠시 뒤 다시 시도해 주세요.{code}</Notice></Shell>
  }
  if (r.items.length === 0) return <Shell title={title}><Empty what="짝" /></Shell>
  const lines = toPairLines(r.items)
  return (
    <Fold title={title} count={lines.length} hint="짝 번호 보기">
      <ul className="flex flex-col gap-2">
        {lines.map((p) => (
          <Row key={p.pairNo} testId="db-pair-row">
            <span>짝 {p.pairNo}</span>
            <span className="font-semibold">모델 {p.modelName}</span>
            <span>{p.datasetUndecided ? "데이터셋 정보 없음" : `데이터셋 ${p.datasetName}`}</span>
          </Row>
        ))}
      </ul>
    </Fold>
  )
}

export async function RegisteredDatasets() {
  const r = await listRegistrations()
  const title = "등록한 데이터셋"
  if (r.kind !== "ok") {
    const code = r.kind === "error" ? ` (${r.code})` : ""
    return <Shell title={title}><Notice>등록 서버에 연결하지 못해 등록한 데이터셋을 불러오지 못했습니다. 잠시 뒤 다시 시도해 주세요.{code}</Notice></Shell>
  }
  if (r.items.length === 0) return <Shell title={title}><Empty what="데이터셋" /></Shell>
  const lines = toDatasetLines(r.items)
  return (
    <Fold title={title} count={lines.length} hint="번호와 쓰는 버전 수 보기">
      <ul className="flex flex-col gap-2">
        {lines.map((d) => (
          <Row key={d.datasetId} testId="db-dataset-row">
            <span className="font-semibold">{d.name}</span>
            <span>번호 {d.datasetId}</span>
            <span>제품 AAS {d.productAasIdentifier ?? "—"}</span>
            <span>{d.undecided ? "정보 없음" : d.currentVersion ? `현재 버전 ${d.currentVersion}` : "현재 버전 —"}</span>
            <span>쓰는 버전 {d.usedByVersions}개</span>
          </Row>
        ))}
      </ul>
    </Fold>
  )
}

// 읽기 길(/catalog/…)이 막힌 때의 알림. 예시 자료를 보이는 판에서는 아래가 예시만이라는 말을 잇는다 — 진짜 줄이 없다고 읽히지 않게 말한다.
// 오류 코드는 화면에 쓰지 않고 data-code 에 둔다(개발자가 열어 본다).
export function CatalogNotice({ what, code }: { what: string; code?: string }) {
  return (
    <div className="px-4 pt-4 md:px-8" data-testid="catalog-notice" data-code={code}>
      <Notice>
        등록 서버에 연결하지 못해 {what}을 불러오지 못했습니다.
        {SHOW_SAMPLE_DATA ? " 아래는 예시 자료(실제 아님)만 보입니다." : " 잠시 뒤 다시 시도해 주세요."}
        {code ? ` (${code})` : ""}
      </Notice>
    </div>
  )
}

// 예시 자료를 보일 때만 그린다(lib/visibility.ts). 숨기면 아무것도 그리지 않는다.
export function SampleHeading() {
  if (!SHOW_SAMPLE_DATA) return null
  return (
    <div className="px-4 pt-6 md:px-8">
      <h2 className="text-xl font-semibold tracking-tight">전체 목록 — 「DB」 표시는 등록한 실제 줄 · 「예시」 표시는 예시 자료(실제 아님)</h2>
    </div>
  )
}
