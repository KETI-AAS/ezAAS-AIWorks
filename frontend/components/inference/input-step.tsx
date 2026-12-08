"use client"

import { ArrowLeft, Database, Download, LoaderCircle, Play, Server } from "lucide-react"
import Link from "next/link"
import { useState, type ReactNode } from "react"

import { CsvPanel } from "@/components/inference/csv-panel"
import { InputForm } from "@/components/inference/input-form"
import { OutputAside } from "@/components/inference/output-aside"
import { downloadCsv } from "@/components/inference/results/download-csv"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Separator } from "@/components/ui/separator"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import type { InputState } from "@/hooks/use-input-state"
import { isTableContract, type ContractProblem, type InferenceContract } from "@/lib/inference/contract"
import { csvTemplateFileName, csvTemplateText } from "@/lib/inference/csv-template"
import type { SampleRows } from "@/lib/inference/sample-notes"
import { fileHintText, inputProgress, sizeHintText, type Gate, type InputProgress, type InputTab } from "@/lib/inference/run-gate"
import { modelEntryHref } from "@/lib/registry/model-links"

type Props = {
  modelId: string
  contract: InferenceContract
  notes: ContractProblem[]
  // 데이터셋 이름이 있을 때만 띠 머리에 보인다.
  datasetName?: string | null
  input: InputState
  gate: Gate
  busy: boolean
  // 모델이 켜져 있으면 크기 안내가 「바로 결과가 나옵니다」 로 말한다.
  serving: boolean
  sampleRows?: Promise<SampleRows | null> | null
  onRun: () => void
  onClear: () => void
  // 실행 단추 위에 놓을 알림(실패 글)
  notice?: ReactNode
  // 맨 아래 접힘 「지난 결과」
  past?: ReactNode
}

function ProgressBox({ progress }: { progress: InputProgress }) {
  return (
    <div className="min-w-36 rounded-xl border border-primary/15 bg-background/80 px-4 py-3 shadow-sm" data-testid="input-progress">
      {progress.kind === "cells" ? (
        <>
          <div className="flex items-center justify-between gap-4 text-sm">
            <span className="text-muted-foreground">입력 완료</span>
            <strong className="font-mono text-primary">
              {progress.done} / {progress.total}
            </strong>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted">
            <span className="block h-full rounded-full bg-primary transition-[width] duration-300" style={{ width: `${progress.percent}%` }} />
          </div>
        </>
      ) : (
        <p className="text-sm">{progress.lines === null ? "줄을 읽지 못했습니다" : `${progress.lines}줄 읽음`}</p>
      )}
    </div>
  )
}

function Band({ datasetName, progress }: { datasetName: string | null; progress: InputProgress }) {
  return (
    <div className="border-b border-border bg-gradient-to-r from-primary/10 via-primary/5 to-transparent px-6 py-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          {datasetName ? (
            <div className="mb-1.5 flex items-center gap-2 text-sm font-medium text-primary" data-testid="dataset-name">
              <Database className="size-4 shrink-0" />
              <span className="break-all">{datasetName}</span>
            </div>
          ) : null}
          <h2 className="text-xl font-semibold">추론 입력 (Inference input)</h2>
          <p className="mt-1 text-sm text-muted-foreground">모델이 받는 피처 (Feature)만 보입니다. 필수 피처(*)를 모두 채우면 추론할 수 있습니다.</p>
        </div>
        <ProgressBox progress={progress} />
      </div>
    </div>
  )
}

function JsonInput({ input }: { input: InputState }) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-xs text-muted-foreground">줄마다 칸 이름을 키로 쓴 JSON 배열을 붙여 넣습니다.</p>
      <Textarea className="min-h-56 font-mono" aria-label="입력 JSON" value={input.jsonText} onChange={(e) => input.setJsonText(e.target.value)} />
      {input.jsonError ? (
        <p role="alert" data-testid="json-error" className="text-xs text-destructive">
          {input.jsonError}
        </p>
      ) : null}
    </div>
  )
}

function CsvInput({ modelId, contract, input, busy }: Pick<Props, "modelId" | "contract" | "input" | "busy">) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">칸 이름이 모델의 입력 이름과 같은 CSV 를 올립니다. 줄이 많을 때 씁니다.</p>
        <Button
          variant="outline"
          size="sm"
          data-testid="csv-template-download"
          onClick={() => downloadCsv(csvTemplateText(contract.inputs), csvTemplateFileName(modelId))}
        >
          <Download />
          CSV 양식 받기
        </Button>
      </div>
      <CsvPanel
        key={input.csvKey}
        inputs={contract.inputs}
        outputs={contract.outputs}
        rows={input.rows}
        onRowsChange={input.loadRows}
        onFileLoaded={input.setCsv}
        disabled={busy}
      />
    </div>
  )
}

// 입력 꼴. 파일 모델은 탭 없이 파일 칸, 표 모델은 「직접 입력 · CSV · JSON」, 칸을 쌓는 모델은 「직접 입력 · JSON」.
function InputBody(p: Pick<Props, "modelId" | "contract" | "input" | "gate" | "busy" | "sampleRows">) {
  const { contract, input, gate, busy } = p
  const missingFile = input.submitted && gate.plan.kind === "single" && !gate.chosen ? [gate.plan.field.name] : []
  const form = (
    <InputForm
      contract={contract}
      rows={input.rows}
      onRowsChange={input.editRows}
      onUseCsv={() => input.switchTab("csv")}
      errors={input.submitted ? input.checked.errors : []}
      notices={input.checked.notices}
      sampleRows={p.sampleRows}
      disabled={busy}
      files={input.files}
      onFileChange={input.setFile}
      fileMissing={missingFile}
    />
  )
  if (gate.hasFile) return form
  const table = isTableContract(contract)
  return (
    <Tabs value={input.tab} onValueChange={(v) => input.switchTab(v as InputTab)} className="gap-3">
      <TabsList>
        <TabsTrigger value="table" data-testid="input-mode-table">
          직접 입력
        </TabsTrigger>
        {table ? (
          <TabsTrigger value="csv" data-testid="input-mode-csv">
            CSV
          </TabsTrigger>
        ) : null}
        <TabsTrigger value="json" data-testid="input-mode-json">
          JSON
        </TabsTrigger>
      </TabsList>
      <TabsContent value="table">{form}</TabsContent>
      {table ? (
        <TabsContent value="csv" keepMounted>
          <CsvInput modelId={p.modelId} contract={contract} input={input} busy={busy} />
        </TabsContent>
      ) : null}
      <TabsContent value="json">
        <JsonInput input={input} />
      </TabsContent>
    </Tabs>
  )
}

// 실행 단추 위의 크기 안내 한 줄(줄 입력 · 파일 입력).
function SizeHints({ contract, input, gate, serving }: Pick<Props, "contract" | "input" | "gate" | "serving">) {
  const json = input.tab === "json"
  const rows = json ? (input.jsonStats ? input.jsonStats.rows : null) : input.checked.rows.length
  const bytes = json ? (input.jsonStats ? input.jsonStats.bytes : 0) : input.checked.bytes
  const label = isTableContract(contract) ? "표 입력" : "입력"
  const fileHint = fileHintText(gate.chosen, gate.fileCheck, serving)
  return (
    <>
      {rows !== null && !gate.hasFile ? (
        <p className="text-sm text-muted-foreground" data-testid="size-hint">
          {sizeHintText({ label, rows, bytes, gate, csvBytes: input.csv ? input.csv.file.size : null, serving })}
        </p>
      ) : null}
      {gate.hasFile && fileHint ? (
        <p className="text-sm text-muted-foreground" data-testid="file-size-hint">
          {fileHint}
        </p>
      ) : null}
    </>
  )
}

function Notes({ notes }: { notes: ContractProblem[] }) {
  if (notes.length === 0) return null
  return (
    <details className="rounded-lg border border-border px-3 py-2 text-sm" data-testid="contract-notes">
      <summary className="cursor-pointer font-medium">입력 정보 확인 {notes.length}건</summary>
      <ul className="mt-2 flex flex-col gap-1.5">
        {notes.map((n, i) => (
          <li key={`${n.path}-${i}`}>
            <span className="break-all font-mono text-xs">{n.path}</span>
            <span className="block text-muted-foreground">{n.message}</span>
          </li>
        ))}
      </ul>
    </details>
  )
}

const progressOf = (p: Pick<Props, "contract" | "input">): InputProgress =>
  inputProgress({
    tab: p.input.tab,
    inputs: p.contract.inputs,
    rows: p.input.rows,
    files: p.input.files,
    csvLoaded: p.input.csv !== null,
    jsonRows: p.input.jsonStats ? p.input.jsonStats.rows : null,
  })

// 걸음 ① 입력 카드. 왼쪽 입력 · 오른쪽 「모델이 반환하는 결과」 · 아래 단추 · 맨 아래 띠.
// 맨 아래 접힘 「지난 결과」. 펼친 뒤에만 그린다(이력 읽기도 그때) — 걸음 ③ 의 접힘과 같은 꼴.
function PastFold({ children }: { children: ReactNode }) {
  const [seen, setSeen] = useState(false)
  return (
    <details
      className="rounded-md border border-border bg-card px-3 py-2"
      data-testid="input-past-fold"
      onToggle={(e) => e.currentTarget.open && setSeen(true)}
    >
      <summary className="cursor-pointer text-sm font-medium">지난 결과</summary>
      {seen ? <div className="mt-2">{children}</div> : null}
    </details>
  )
}

export function InputStep(p: Props) {
  return (
    <Card className="overflow-hidden" data-testid="input-card">
      <Band datasetName={p.datasetName ?? null} progress={progressOf(p)} />
      <CardContent className="flex flex-col gap-6 py-6">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_240px]">
          <div className="min-w-0">
            <InputBody modelId={p.modelId} contract={p.contract} input={p.input} gate={p.gate} busy={p.busy} sampleRows={p.sampleRows} />
          </div>
          <OutputAside contract={p.contract} />
        </div>
        {p.notice}
        <SizeHints contract={p.contract} input={p.input} gate={p.gate} serving={p.serving} />
        <Separator />
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" nativeButton={false} render={<Link href={modelEntryHref(p.modelId)} />}>
              <ArrowLeft />
              이전 단계
            </Button>
            <Button variant="ghost" onClick={p.onClear} disabled={p.busy} data-testid="clear-input">
              입력 지우기
            </Button>
          </div>
          <Button size="lg" onClick={p.onRun} disabled={!!p.gate.reason || p.busy}>
            {p.busy ? <LoaderCircle className="animate-spin" /> : <Play />}
            입력값으로 추론하기
          </Button>
        </div>
        {p.gate.reason ? (
          <p className="text-sm text-muted-foreground" data-testid="run-disabled-reason">
            {p.gate.reason}
          </p>
        ) : null}
        <Notes notes={p.notes} />
        <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/30 px-4 py-3 text-sm text-muted-foreground" data-testid="history-note">
          <Server className="size-4 shrink-0" />
          결과는 이 모델의 추론 이력에 남습니다.
        </div>
        {p.past ? <PastFold>{p.past}</PastFold> : null}
      </CardContent>
    </Card>
  )
}
