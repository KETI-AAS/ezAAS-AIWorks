"use client"

import { ListChecks, Play, Power } from "lucide-react"
import Link from "next/link"
import { useEffect, useMemo, useState } from "react"
import { toast } from "sonner"

import { ContractBlocked } from "@/components/inference/contract-blocked"
import type { CsvFileInfo } from "@/components/inference/csv-panel"
import { InputCardHead } from "@/components/inference/input-card-head"
import { InputForm } from "@/components/inference/input-form"
import { ResultPanel } from "@/components/inference/result-panel"
import { ServingStatus } from "@/components/inference/run-status"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import { TooltipProvider } from "@/components/ui/tooltip"
import { useBackgroundJobs } from "@/components/jobs/background-job-provider"
import { useInferenceRun } from "@/hooks/use-inference-run"
import { useInputLimits } from "@/hooks/use-run-history"
import { useModelServing } from "@/hooks/use-model-serving"
import type { Binding } from "@/lib/de/bindings"
import { baselineFill, isUntouched, whenSampleRows } from "@/lib/inference/baseline-fill"
import { blockedMessage, checkRows, fileVerdict, formatBytes, sizeVerdict } from "@/lib/inference/checks"
import { isFileField, isTableContract, type ContractResult } from "@/lib/inference/contract"
import { checkFileFormat, filePlan } from "@/lib/inference/file-input"
import { inputLook, WORKBENCH_GRID } from "@/lib/inference/input-look"
import { tableFilePlan } from "@/lib/inference/table-file"
import { contractSourceLine, csvMissingReason } from "@/lib/inference/workbench-text"
import { emptyRow, jsonBodyStats, jsonToRows, parseJsonRows, rowsToJsonText, type TextRow } from "@/lib/inference/row-text"
import type { SampleRows } from "@/lib/inference/sample-notes"
import { servingTitle } from "@/lib/jobs/serving-watch"
import { answerCheckWord } from "@/lib/register/code-words"
import type { Model } from "@/lib/registry-data"
import { modelEntryHref } from "@/lib/registry/model-links"

export function InferenceWorkbench({
  model,
  binding,
  contract: result,
  sampleRows,
  laterLine = null,
}: {
  model: Pick<Model, "id" | "name">
  binding: Binding | null
  contract: ContractResult
  sampleRows?: Promise<SampleRows | null> | null
  // 학습으로 생긴 뒤 판이면 「학습으로 생긴 버전 · 등록은 버전 N」 한 줄(0171)
  laterLine?: string | null
}) {
  const versionId = binding?.versionId ?? null
  const { serving, loadError, refresh, sleep } = useModelServing(versionId)
  const { trackInferenceJob, watchServing, smallRuns, trackRequest } = useBackgroundJobs()
  const limits = useInputLimits(versionId)
  // 이 화면을 떠났다 돌아와 이어받은 작은 추론의 입력 줄(결과 옆에 보인다). 이 화면에서 누른 것은 onRun 이 채운다.
  const [adopted, setAdopted] = useState<Record<string, unknown>[] | null>(null)
  const run = useInferenceRun(
    versionId,
    binding?.compositionId ?? null,
    serving?.state,
    refresh,
    (jobId, doneResultId) => trackInferenceJob({ jobId, doneResultId, modelId: model.id, versionId: versionId ?? 0, title: model.name }),
    { runs: smallRuns, modelId: model.id, title: model.name, onAdopt: setAdopted, track: trackRequest },
  )
  // 모델이 켜지는 중이면 이 화면을 떠나도 공급자가 지켜본다(위 띠 칩 · 끝 알림). 같은 판은 한 번만 건다.
  const waking = serving?.state === "waking"
  useEffect(() => {
    if (waking && versionId !== null) watchServing({ versionId, modelId: model.id, title: servingTitle(model.name, versionId) })
  }, [waking, versionId, model.id, model.name, watchServing])
  // 잡도 모델을 켠다. 실행 단계나 잡 상태가 바뀔 때 다시 읽어 머리글이 낡지 않게 한다. waking 을 읽으면 그 뒤는 상태 알림이 맡는다.
  const jobStatus = run.job?.status
  useEffect(() => {
    if (run.phase !== "idle") void refresh()
  }, [run.phase, jobStatus, refresh])
  const onlineWord = serving?.state === "on" ? "→ 바로 결과가 나옵니다" : "→ 모델을 켠 뒤 결과가 나옵니다"

  const contract = result.ok ? result.contract : null
  const inputs = useMemo(() => contract?.inputs ?? [], [contract])
  const [rows, setRows] = useState<TextRow[]>(() => [emptyRow(inputs)])
  const [tab, setTab] = useState<string>("table")
  const [jsonText, setJsonText] = useState("[]")
  const [jsonError, setJsonError] = useState<string | null>(null)
  const [submitted, setSubmitted] = useState(false)
  // 실행을 누른 순간의 입력. 나중에 입력을 고쳐도 이미 나온 결과 옆의 값은 바뀌지 않는다.
  const [sent, setSent] = useState<{ rows: Record<string, unknown>[]; outOfRange?: number[]; file?: File | null } | null>(null)
  // 파일 칸의 파일. 글자 줄과 따로 둔다.
  // CSV 로 들어온 표의 원본 파일. 줄이 손으로 바뀌면 보낼 것과 달라지므로 지운다.
  const [csv, setCsv] = useState<CsvFileInfo | null>(null)
  const [files, setFiles] = useState<Record<string, File | null>>({})
  // 등록 묶음의 기준 입력이 오면 첫 줄로 입력 표를 한 번 채운다(0299 · 사람 12-08 「기준 입력은 데이터셋 첫 줄 자동」).
  // 그리는 중(Suspense 의 use)에 부모 상태를 바꾸지 않으려고 여기서 기다린다. 사람이 먼저 친 값은 덮지 않는다.
  useEffect(() => {
    if (!sampleRows) return
    let live = true
    // 서버가 넘긴 thenable 에 then().catch() 를 바로 잇지 않는다 — whenSampleRows 가 진짜 프로미스로 감싼다.
    void whenSampleRows(sampleRows, (s) => {
      const fill = live && s ? baselineFill(inputs, s) : null
      if (fill) setRows((prev) => (isUntouched(prev) ? fill : prev))
    })
    return () => {
      live = false
    }
  }, [sampleRows, inputs])

  const busy = run.phase === "uploading" || run.phase === "sending" || run.phase === "waiting" || run.phase === "job"
  const checked = useMemo(() => checkRows(inputs, rows), [inputs, rows])
  // JSON 탭은 진행 알림마다 다시 그려진다. 글자가 바뀔 때만 읽고 세도록 묶어 둔다.
  const jsonStats = useMemo(() => (tab === "json" ? jsonBodyStats(jsonText) : null), [tab, jsonText])
  const turnOff = async () => {
    const r = await sleep()
    if (r && r.kind === "ok") toast.info("모델을 끄는 중입니다")
    else if (r) toast.error(r.message)
  }

  const sourceText = contractSourceLine(result)
  // 기준 답 없이 준비한 판이면 머리에 「답 대조 안 함」 과 설명 한 줄(0299). 낱말은 표를 거친다(오류 패턴 1).
  const answerWord = contract?.answerCheck ? answerCheckWord(contract.answerCheck) : null

  const header = (
    <Card size="sm">
      <CardContent className="flex flex-col gap-4 py-1 md:flex-row md:items-center md:justify-between">
        <div className="min-w-0">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <Badge variant="outline">추론</Badge>
            {binding ? <Badge variant="secondary" className="font-mono">버전 번호 {binding.versionId}</Badge> : null}
          </div>
          <h1 className="text-balance text-2xl font-semibold tracking-tight">{model.name}</h1>
          {laterLine ? (
            <p className="mt-1 text-sm text-muted-foreground" data-testid="later-version-line">
              {laterLine}
            </p>
          ) : null}
          <p className="mt-1.5 text-sm text-muted-foreground">
            {contract ? `입력 ${contract.inputs.length}칸 · 출력 ${contract.outputs.length}칸${sourceText ? " · " : ""}` : ""}
            {sourceText ? <span data-testid="contract-source">{sourceText}</span> : null}
            {contract?.source === "engine" && contract.provenance !== "real" ? (
              <Badge variant="outline" className="ml-2" data-testid="contract-provenance-badge">
                {contract.provenance === "simulated" ? "예시 자료(실제 아님)" : "실제 값인지 모름"}
              </Badge>
            ) : null}
          </p>
          {answerWord ? (
            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-sm text-muted-foreground" data-testid="answer-check">
              <Badge variant="outline">{answerWord.label}</Badge>
              <span>{answerWord.note}</span>
            </div>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {/* 추론 못 하는 판은 서빙 상태 글 · 끄기 단추를 숨기고 아래 까닭 카드 하나만(0171 걷기 ④-2 · 관제 11-28 04:5x) */}
          {result.ok ? <ServingStatus serving={serving} loadError={loadError} connected={binding !== null} canRun={result.ok} /> : null}
          <Button variant="outline" nativeButton={false} render={<Link href={modelEntryHref(model.id)} />}>
            모델 상세
          </Button>
          {result.ok ? (
            <Button variant="destructive" onClick={() => void turnOff()} disabled={!binding || serving?.state !== "on"}>
              <Power />
              모델 끄기
            </Button>
          ) : null}
        </div>
      </CardContent>
    </Card>
  )

  const root = (children: React.ReactNode) => (
    <div
      className="mx-auto flex w-full max-w-7xl flex-col gap-4 px-4 py-6 md:px-8"
      data-testid="inference-workbench"
      data-version-id={binding?.versionId ?? ""}
    >
      {header}
      {children}
    </div>
  )

  if (!result.ok || !contract) return root(<ContractBlocked problems={result.ok ? [] : result.problems} source={result.ok ? "aas" : result.source} />)

  const hasFile = inputs.some(isFileField)
  const plan = filePlan(inputs)
  const chosen = plan.kind === "single" ? (files[plan.field.name] ?? null) : null
  const filledOthers = plan.kind === "single" ? plan.others.filter((n) => (rows[0]?.[n] ?? "").trim() !== "") : []
  const formatBad = plan.kind === "single" && chosen !== null && !checkFileFormat(plan.field, chosen).ok
  // 크기 안내는 보내는 값의 글자 수로 센다. 어느 길로 갈지는 DE 가 정하고, 화면은 상한을 알 때만 보내기 전에 막는다.
  const hintRows = tab === "json" ? (jsonStats ? jsonStats.rows : null) : checked.rows.length
  const hintBytes = tab === "json" ? (jsonStats ? jsonStats.bytes : 0) : checked.bytes
  const verdict = sizeVerdict(hintBytes, limits)
  const fileCheck = chosen ? fileVerdict(chosen.size, limits) : null
  // 표 CSV 가 상한 안의 큰 파일이면 파일 그대로 넣는다. 그때 줄 JSON 크기는 보내는 값이 아니다.
  const tablePlan =
    tab === "table" && csv && !hasFile
      ? tableFilePlan({
          fileBytes: csv.file.size,
          missingRequired: csv.missingRequired,
          extraColumns: csv.extraColumns,
          errorCount: checked.errors.length,
          limits,
        })
      : null
  const fileJob = tablePlan?.route === "file-job"
  const tableBlocked = tablePlan?.route === "blocked" ? tablePlan : null
  const tooLarge = !hasFile && !fileJob && verdict.route === "blocked" ? verdict : null
  const fileTooLarge = fileCheck && fileCheck.route === "blocked" ? fileCheck : null
  // 표 탭에서 올린 CSV 에 필수 칸이 없으면 단추를 끄고 까닭을 말한다(줄을 보내도 실행 때 필수 오류로 막힌다).
  const csvMissing = tab === "table" && csv && !hasFile ? csvMissingReason(csv.missingRequired) : null
  const reason = !binding
    ? "AI 엔진에 연결되지 않은 모델입니다."
    : plan.kind === "blocked"
      ? plan.reason
      : csvMissing
        ? csvMissing
        : filledOthers.length > 0
        ? `AI 엔진은 지금 파일 하나만 받아서 ${filledOthers.join(", ")} 값은 보낼 수 없습니다. 비워 주세요.`
        : formatBad
          ? "고른 파일의 형식이 맞지 않아 실행할 수 없습니다."
          : fileTooLarge && chosen
            ? `고른 파일이 ${formatBytes(chosen.size)} 로 큰 추론 상한 ${formatBytes(fileTooLarge.limit)} 을 넘어 보낼 수 없습니다.`
            : tableBlocked && csv
              ? `고른 파일이 ${formatBytes(csv.file.size)} 로 큰 추론 상한 ${formatBytes(tableBlocked.limit)} 을 넘어 보낼 수 없습니다.`
              : tooLarge
                ? blockedMessage(hintBytes, tooLarge.limit)
                : null
  const fileMissing = submitted && plan.kind === "single" && !chosen ? [plan.field.name] : []
  const disabled = busy

  const switchTab = (next: string) => {
    if (next === "json" && tab === "table") {
      setJsonText(rowsToJsonText(inputs, rows))
      setJsonError(null)
    }
    if (next === "table" && tab === "json") {
      const back = jsonToRows(inputs, jsonText)
      if (back) {
        setRows(back)
        setCsv(null)
      }
    }
    setTab(next)
  }

  const onRun = () => {
    if (reason || busy) return
    setSubmitted(true)
    if (plan.kind === "single") {
      if (!chosen) return
      const fileRows = [{ [plan.field.name]: chosen.name }]
      setSent({ rows: fileRows, file: chosen })
      void run.runFile(chosen, fileRows)
      return
    }
    if (tab === "json") {
      const p = parseJsonRows(jsonText)
      if (!p.ok) {
        setJsonError(p.message)
        return
      }
      setJsonError(null)
      setSent({ rows: p.rows })
      run.run(p.rows)
      return
    }
    if (fileJob && csv) {
      // 파일 결과 표도 줄 길과 같이 학습 범위 밖 줄을 표시한다(앞 줄 표 · CSV 가 같은 번호를 쓴다).
      setSent({ rows: checked.rows, outOfRange: [...new Set(checked.notices.map((n) => n.row))] })
      void run.runTableFile(csv.file, checked.rows)
      return
    }
    if (checked.errors.length > 0) return
    setSent({ rows: checked.rows, outOfRange: [...new Set(checked.notices.map((n) => n.row))] })
    run.run(checked.rows)
  }

  const label = isTableContract(contract) ? "표 입력" : "입력"
  const look = inputLook(contract)

  return (
    <TooltipProvider>
      {root(
        <div className={WORKBENCH_GRID} data-testid="workbench-grid">
          <Card className="min-w-0 rounded-2xl" data-testid="input-card" data-look={look}>
            <CardContent className="flex min-w-0 flex-col gap-4 py-4">
              <InputCardHead look={look} contract={contract} modelId={model.id} />
              <Tabs value={tab} onValueChange={switchTab} className="gap-3">
                <TabsList>
                  <TabsTrigger value="table">직접 입력</TabsTrigger>
                  {hasFile ? null : <TabsTrigger value="json">JSON</TabsTrigger>}
                </TabsList>
                <TabsContent value="table">
                  <InputForm
                    contract={contract}
                    rows={rows}
                    onRowsChange={(next) => {
                      setRows(next)
                      setCsv(null)
                    }}
                    onCsvFile={setCsv}
                    errors={submitted ? checked.errors : []}
                    notices={checked.notices}
                    sampleRows={sampleRows}
                    disabled={disabled}
                    files={files}
                    onFileChange={(name, file) => setFiles((prev) => ({ ...prev, [name]: file }))}
                    fileMissing={fileMissing}
                  />
                </TabsContent>
                <TabsContent value="json" className="flex flex-col gap-2">
                  <Textarea
                    className="min-h-56 font-mono"
                    aria-label="입력 JSON"
                    value={jsonText}
                    onChange={(e) => {
                      setJsonText(e.target.value)
                      setJsonError(null)
                    }}
                  />
                  {jsonError ? (
                    <p role="alert" data-testid="json-error" className="text-xs text-destructive">
                      {jsonError}
                    </p>
                  ) : null}
                </TabsContent>
              </Tabs>

              {hintRows !== null && !hasFile ? (
                <p className="text-sm text-muted-foreground" data-testid="size-hint">
                  {fileJob && csv
                    ? `${label} ${hintRows}줄 · ${formatBytes(csv.file.size)} → 파일 그대로 큰 추론으로 넣습니다`
                    : `${label} ${hintRows}줄 · ${formatBytes(hintBytes)} ${
                        verdict.route === "blocked"
                          ? `→ 너무 큽니다(상한 ${formatBytes(verdict.limit)}). 보내지 않습니다`
                          : verdict.route === "online"
                            ? onlineWord
                            : "→ 큰 추론으로 넘어갑니다"
                      }`}
                  {tablePlan?.route === "rows" && tablePlan.reason ? ` ${tablePlan.reason}` : ""}
                </p>
              ) : null}

              {hasFile && chosen && fileCheck && fileCheck.route !== "blocked" ? (
                <p className="text-sm text-muted-foreground" data-testid="file-size-hint">
                  파일 {formatBytes(chosen.size)} {fileCheck.route === "online" ? onlineWord : "→ 큰 추론으로 넘어갑니다"}
                </p>
              ) : null}

              <div className="flex flex-wrap items-center gap-3">
                <Button onClick={onRun} disabled={!!reason || busy}>
                  <Play />
                  추론해 보기
                </Button>
                {reason ? (
                  <p className="text-sm text-muted-foreground" data-testid="run-disabled-reason">
                    {reason}
                  </p>
                ) : null}
              </div>

              {result.notes.length > 0 ? (
                <details className="rounded-lg border border-border px-3 py-2 text-sm" data-testid="contract-notes">
                  <summary className="cursor-pointer font-medium">입력 정보 확인 {result.notes.length}건</summary>
                  <ul className="mt-2 flex flex-col gap-1.5">
                    {result.notes.map((n, i) => (
                      <li key={`${n.path}-${i}`}>
                        <span className="break-all font-mono text-xs">{n.path}</span>
                        <span className="block text-muted-foreground">{n.message}</span>
                      </li>
                    ))}
                  </ul>
                </details>
              ) : null}
            </CardContent>
          </Card>

          <Card className="min-w-0 rounded-2xl lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto" data-testid="result-card">
            <CardContent className="flex min-w-0 flex-col gap-4 py-4">
              <div className="flex items-start gap-3">
                <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-full bg-secondary text-primary">
                  <ListChecks className="size-4" />
                </span>
                <h2 className="pt-1.5 text-base font-semibold">결과</h2>
              </div>
              <ResultPanel run={run} contract={contract} versionId={versionId} sent={sent ?? (adopted ? { rows: adopted } : null)} />
            </CardContent>
          </Card>
        </div>,
      )}
    </TooltipProvider>
  )
}
