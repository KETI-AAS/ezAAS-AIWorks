import Link from "next/link"

import { EngineVerdict } from "@/components/registry/engine-verdict"
import { Badge } from "@/components/ui/badge"
import { listRegistrations } from "@/lib/registry/registrations"
import { toDatasetLines, toModelLines, toPairLines } from "@/lib/registry/registration-rows"

function Shell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section data-testid="db-rows" className="px-4 py-6 md:px-8">
      <h2 className="mb-3 text-lg font-semibold">{title}</h2>
      {children}
    </section>
  )
}

function Notice({ children }: { children: React.ReactNode }) {
  return <p className="rounded-md border border-border bg-muted/30 px-4 py-3 text-sm">{children}</p>
}

function DbBadge() {
  return <Badge variant="outline" className="shrink-0">DB</Badge>
}

const ROW = "flex flex-wrap items-center gap-x-4 gap-y-1 rounded-md border border-border px-4 py-3 text-sm"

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
          <li key={m.versionId} data-testid="db-model-row" className={ROW}>
            <DbBadge />
            <span className="font-medium">{m.name}</span>
            <span>작업 {m.task ?? "—"}</span>
            <span>판 {m.versionId}</span>
            <span>AAS {m.aasIdentifier ?? "—"}{m.aasVersion ? ` (${m.aasVersion})` : ""}</span>
            <span>
              데이터셋 {m.datasetName}
              {m.datasetUndecided ? " (미정)" : m.datasetCurrentVersion ? ` · 현재 판 ${m.datasetCurrentVersion}` : ""}
            </span>
            <span className="text-muted-foreground"><EngineVerdict versionId={m.versionId} /></span>
            <Link href={m.deployHref} className="underline">추론 화면</Link>
          </li>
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
          <li key={p.pairNo} data-testid="db-pair-row" className={ROW}>
            <DbBadge />
            <span>짝 {p.pairNo}</span>
            <span className="font-medium">모델 {p.modelName}</span>
            <span>데이터셋 {p.datasetName}{p.datasetUndecided ? " (미정)" : ""}</span>
          </li>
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
          <li key={d.datasetId} data-testid="db-dataset-row" className={ROW}>
            <DbBadge />
            <span className="font-medium">{d.name}</span>
            <span>번호 {d.datasetId}</span>
            <span>제품 AAS {d.productAasIdentifier ?? "—"}</span>
            <span>{d.undecided ? "미정" : d.currentVersion ? `현재 판 ${d.currentVersion}` : "현재 판 —"}</span>
            <span>쓰는 판 {d.usedByVersions}개</span>
          </li>
        ))}
      </ul>
    </Shell>
  )
}

export function SampleHeading() {
  return <h2 className="px-4 pt-6 text-lg font-semibold md:px-8">견본(개발 시드) — DB 행 아님</h2>
}
