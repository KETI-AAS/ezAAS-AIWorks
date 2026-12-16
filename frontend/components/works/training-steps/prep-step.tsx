import { ArrowDown, ArrowLeft, ArrowRight, Database, Filter, Rows3, Sparkles } from "lucide-react"
import { useState } from "react"

import type { TrainModelInfo } from "@/lib/data-source/contract"
import { cn } from "@/lib/utils"
import type { FileRead } from "@/lib/works/train/file-read"
import { mappingRows, type Mapping } from "@/lib/works/train/flow"

type Props = {
  fileName: string
  /** null = 읽는 중 */
  read: FileRead | null
  info: TrainModelInfo | null
  mapping: Mapping
  onMap: (name: string, column: string) => void
  onBack: () => void
  onNext: () => void
  headingRef?: React.Ref<HTMLHeadingElement>
}

function RawTable({ read }: { read: Extract<FileRead, { kind: "ok" }> }) {
  return (
    <>
      <div role="region" aria-label="원본 CSV 미리보기" tabIndex={0} className="overflow-x-auto rounded-lg border border-border focus-visible:outline-2 focus-visible:outline-primary">
        <table className="w-full border-collapse text-left text-sm">
          <thead className="border-b border-border bg-secondary text-secondary-foreground">
            <tr>
              <th scope="col" className="px-3 py-2.5 text-center font-semibold">행</th>
              {read.headers.map((column, index) => (
                <th key={index} scope="col" className="whitespace-nowrap px-4 py-2.5 font-semibold">{column || `열 ${index + 1}`}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border tabular-nums">
            {read.head.map((record, index) => (
              <tr key={index} className="even:bg-muted/30 hover:bg-secondary/50">
                <th scope="row" className="px-3 py-2.5 text-center font-medium text-muted-foreground">{index + 1}</th>
                {read.headers.map((_, columnIndex) => (
                  <td key={columnIndex} className="whitespace-pre px-4 py-2.5">
                    {record[columnIndex] || <span className="text-muted-foreground" aria-label="빈 값">—</span>}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-sm text-muted-foreground">전체 {read.rowCount.toLocaleString("ko-KR")}행</p>
    </>
  )
}

function MappingPanel({ read, info, mapping, onMap }: Pick<Props, "read" | "info" | "mapping" | "onMap">) {
  if (!info) return <p className="text-sm text-muted-foreground">모델 입력 정의 아직 없음</p>
  if (read === null) return <p className="text-sm text-muted-foreground">파일을 읽는 중이에요.</p>
  if (read.kind !== "ok") return <p className="text-sm text-muted-foreground">올린 파일의 머리줄을 읽지 못해 짝을 고를 수 없어요. {read.why}</p>
  return (
    <ul className="flex flex-col gap-3">
      {mappingRows(info, mapping).map((row) => (
        <li key={`${row.role}:${row.name}`} className="grid items-center gap-2 md:grid-cols-2">
          <span className="text-[15px] font-medium">
            {row.name}
            <span className="ml-2 text-sm font-normal text-muted-foreground">{row.role === "target" ? "맞히는 열" : "모델 입력"}</span>
          </span>
          {row.role === "target" ? (
            <span className="text-sm text-muted-foreground">{read.headers.includes(row.name) ? "파일에 같은 이름의 열이 있어요" : "파일에 같은 이름의 열이 없어요"}</span>
          ) : (
            <select aria-label={`${row.name} 에 넣을 열`} value={row.column ?? ""} onChange={(e) => onMap(row.name, e.target.value)} className="h-10 min-w-0 rounded-lg border border-border bg-card px-3 text-sm">
              <option value="">열을 골라 주세요</option>
              {read.headers.map((h, i) => <option key={i} value={h}>{h}</option>)}
            </select>
          )}
        </li>
      ))}
    </ul>
  )
}

export function PrepOverview({ initialStage = 0, ...p }: Props & { initialStage?: number }) {
  const [stage, setStage] = useState(initialStage)
  const csv = p.fileName.toLowerCase().endsWith(".csv")
  const panels = [
    { title: "원본 확인", heading: csv ? "원본 CSV · 처음 5행" : "원본 파일", icon: Database },
    { title: "기본 데이터 정리", heading: "기본 정리 작업", icon: Sparkles },
    { title: "정리 결과 확인", heading: "데이터 검사", icon: Filter },
    { title: "AI 모델 입력에 맞추기", heading: "모델 입력과 내 열의 짝", icon: Rows3 },
  ]
  const previous = panels[stage - 1]
  const next = panels[stage + 1]
  return (
    <section aria-labelledby="t-prep-overview" className="overflow-hidden rounded-xl border border-border bg-card">
      <header className="flex items-start gap-3 border-b border-border px-6 py-6">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">3</span>
        <div>
          <h2 id="t-prep-overview" ref={p.headingRef} tabIndex={-1} className="text-xl font-semibold outline-none">자동 전처리</h2>
          <p className="mt-1 text-sm text-muted-foreground">원본을 확인하고, 모델 입력에 맞는 열을 골라요.</p>
        </div>
      </header>
      <div className="space-y-4 px-6 py-5">
        <ol className="flex flex-col xl:flex-row" aria-label="전처리 흐름">
          {panels.map(({ title, icon: Icon }, index) => (
            <li key={title} className="flex min-w-0 flex-1 flex-col xl:flex-row xl:items-center">
              <button type="button" aria-expanded={stage === index} aria-controls={stage === index ? "preprocessing-preview-detail" : undefined} onClick={() => setStage(index)}
                className={cn("flex min-w-0 flex-1 items-center gap-2 rounded-xl border p-3 text-left text-sm font-semibold hover:bg-muted/40", stage === index ? "border-primary bg-primary/5 ring-1 ring-primary" : "border-border")}>
                <Icon aria-hidden className="size-4 shrink-0 text-primary" /> {title}
              </button>
              {index < panels.length - 1 && (
                <>
                  <ArrowDown aria-hidden className="my-1 size-4 self-center text-muted-foreground xl:hidden" />
                  <ArrowRight aria-hidden className="mx-1 hidden size-4 shrink-0 text-muted-foreground xl:block" />
                </>
              )}
            </li>
          ))}
        </ol>
        <div id="preprocessing-preview-detail" className="space-y-3 rounded-xl border border-border p-4">
          <h3 className="font-semibold">{panels[stage].heading}</h3>
          {stage === 0 ? (
            <>
              <p className="break-all text-sm text-muted-foreground">{p.fileName}</p>
              {p.read === null ? <p className="text-sm text-muted-foreground">파일을 읽는 중이에요.</p> : p.read.kind === "ok" ? <RawTable read={p.read} /> : <p className="text-sm text-muted-foreground">{p.read.why}</p>}
            </>
          ) : stage === 1 ? (
            <p className="text-sm text-muted-foreground">전처리 아직 없음</p>
          ) : stage === 2 ? (
            <p className="text-sm text-muted-foreground">검사 결과 아직 없음</p>
          ) : (
            <MappingPanel read={p.read} info={p.info} mapping={p.mapping} onMap={p.onMap} />
          )}
        </div>
      </div>
      <footer className="flex flex-wrap justify-end gap-2 border-t border-border px-6 py-5">
        <button type="button" onClick={previous ? () => setStage(stage - 1) : p.onBack} className="inline-flex h-9 items-center gap-2 rounded-lg border border-border px-3 text-sm font-semibold hover:bg-muted">
          <ArrowLeft aria-hidden className="size-4" /> 이전: {previous?.title ?? "데이터 업로드"}
        </button>
        <button type="button" onClick={next ? () => setStage(stage + 1) : p.onNext} className="inline-flex h-9 items-center gap-2 rounded-lg bg-primary px-3 text-sm font-semibold text-primary-foreground hover:bg-primary/90">
          다음: {next?.title ?? "정리 항목 확인"} <ArrowRight aria-hidden className="size-4" />
        </button>
      </footer>
    </section>
  )
}

export function PrepReview(p: Props) {
  const rows = mappingRows(p.info, p.mapping).filter((r) => r.role === "input")
  const left = rows.filter((r) => !r.column).length
  const known = p.info !== null
  return (
    <section aria-labelledby="t-prep" className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-2">
          <h2 ref={p.headingRef} tabIndex={-1} id="t-prep" className="text-2xl font-bold outline-none">
            {p.fileName}의 열을 확인해 주세요
          </h2>
          <p className="text-[15px] text-muted-foreground">
            {!known ? "모델 입력 정의 아직 없음" : left > 0 ? `${left}칸은 짝을 직접 골라 주세요.` : "모든 입력에 짝을 골랐어요."}
          </p>
        </div>
        <div className="rounded-2xl bg-card p-5 ring-1 ring-border">
          <MappingPanel read={p.read} info={p.info} mapping={p.mapping} onMap={p.onMap} />
        </div>
      </div>
      <aside className="flex flex-col gap-4 lg:sticky lg:top-24 lg:self-start">
        <div className="flex flex-col gap-4 rounded-2xl bg-card p-6 ring-1 ring-border">
          <h3 className="text-lg font-semibold">정리 결과</h3>
          <dl className="grid grid-cols-3 gap-2 text-center">
            {[
              { k: "이은 칸", v: known ? String(rows.length - left) : "아직 없음" },
              { k: "남은 칸", v: known ? String(left) : "아직 없음" },
              { k: "뺀 항목", v: "아직 없음" },
            ].map((s) => (
              <div key={s.k} className="flex flex-col gap-1 rounded-lg bg-muted/60 p-3">
                <dt className="text-sm text-muted-foreground">{s.k}</dt>
                <dd className="text-lg font-bold tabular-nums">{s.v}</dd>
              </div>
            ))}
          </dl>
          <button type="button" onClick={p.onNext} className="inline-flex h-12 items-center justify-center gap-2 rounded-lg bg-primary font-semibold text-primary-foreground hover:bg-primary/90">
            다음: 추가 학습 <ArrowRight aria-hidden className="size-4" />
          </button>
          <button type="button" onClick={p.onBack} className="text-[15px] font-medium text-primary hover:underline">
            다른 파일 올리기
          </button>
        </div>
      </aside>
    </section>
  )
}
