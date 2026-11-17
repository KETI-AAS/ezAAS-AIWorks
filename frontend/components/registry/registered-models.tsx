import Link from "next/link"
import { Badge } from "@astryxdesign/core/Badge"
import { Banner } from "@astryxdesign/core/Banner"
import { Card } from "@astryxdesign/core/Card"
import { Heading } from "@astryxdesign/core/Heading"
import { HStack } from "@astryxdesign/core/HStack"
import { Text } from "@astryxdesign/core/Text"

import { EngineVerdict } from "@/components/registry/engine-verdict"
import { listRegistrations } from "@/lib/registry/registrations"
import { toDatasetLines, toModelLines, toPairLines } from "@/lib/registry/registration-rows"

// 0078: 올린 줄(모델 · 짝 · 데이터셋)을 Astryx Heading · Banner · Card · Text · Badge 로.
// 시험이 잡는 것은 그대로: data-testid(db-rows · db-model-row · db-pair-row · db-dataset-row · engine-verdict) ·
// 줄 안의 이름 글 · 「추론 화면」 링크. 줄은 ul · li 를 지킨다(ListItem 은 data-testid 를 받지 않음).

function Shell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section data-testid="db-rows" className="px-4 py-6 md:px-8">
      <div className="mb-3">
        <Heading level={2}>{title}</Heading>
      </div>
      {children}
    </section>
  )
}

function Notice({ children, status = "info" }: { children: React.ReactNode; status?: "info" | "warning" }) {
  return <Banner status={status} title={children} collapsible={false} />
}

function DbBadge() {
  return <Badge variant="neutral" label="DB" />
}

function Row({ testId, children }: { testId: string; children: React.ReactNode }) {
  return (
    <li data-testid={testId}>
      <Card padding={3}>
        <HStack gap={4} align="center" wrap="wrap">
          <DbBadge />
          {children}
        </HStack>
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
    return <Shell title={title}><Notice status="warning">등록 서비스에 닿지 못해 올린 모델을 읽지 못했다{code}</Notice></Shell>
  }
  if (r.items.length === 0) return <Shell title={title}><Empty what="모델" /></Shell>
  return (
    <Shell title={title}>
      <ul className="flex flex-col gap-2">
        {toModelLines(r.items).map((m) => (
          <Row key={m.versionId} testId="db-model-row">
            <Text weight="semibold">{m.name}</Text>
            <Text>작업 {m.task ?? "—"}</Text>
            <Text>판 {m.versionId}</Text>
            <Text>AAS {m.aasIdentifier ?? "—"}{m.aasVersion ? ` (${m.aasVersion})` : ""}</Text>
            <Text>
              데이터셋 {m.datasetName}
              {m.datasetUndecided ? " (미정)" : m.datasetCurrentVersion ? ` · 현재 판 ${m.datasetCurrentVersion}` : ""}
            </Text>
            <Text type="supporting"><EngineVerdict versionId={m.versionId} /></Text>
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
    return <Shell title={title}><Notice status="warning">등록 서비스에 닿지 못해 올린 짝을 읽지 못했다{code}</Notice></Shell>
  }
  if (r.items.length === 0) return <Shell title={title}><Empty what="짝" /></Shell>
  return (
    <Shell title={title}>
      <ul className="flex flex-col gap-2">
        {toPairLines(r.items).map((p) => (
          <Row key={p.pairNo} testId="db-pair-row">
            <Text>짝 {p.pairNo}</Text>
            <Text weight="semibold">모델 {p.modelName}</Text>
            <Text>데이터셋 {p.datasetName}{p.datasetUndecided ? " (미정)" : ""}</Text>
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
    return <Shell title={title}><Notice status="warning">등록 서비스에 닿지 못해 올린 데이터셋을 읽지 못했다{code}</Notice></Shell>
  }
  if (r.items.length === 0) return <Shell title={title}><Empty what="데이터셋" /></Shell>
  return (
    <Shell title={title}>
      <ul className="flex flex-col gap-2">
        {toDatasetLines(r.items).map((d) => (
          <Row key={d.datasetId} testId="db-dataset-row">
            <Text weight="semibold">{d.name}</Text>
            <Text>번호 {d.datasetId}</Text>
            <Text>제품 AAS {d.productAasIdentifier ?? "—"}</Text>
            <Text>{d.undecided ? "미정" : d.currentVersion ? `현재 판 ${d.currentVersion}` : "현재 판 —"}</Text>
            <Text>쓰는 판 {d.usedByVersions}개</Text>
          </Row>
        ))}
      </ul>
    </Shell>
  )
}

export function SampleHeading() {
  return (
    <div className="px-4 pt-6 md:px-8">
      <Heading level={2}>견본(개발 시드) — DB 행 아님</Heading>
    </div>
  )
}
