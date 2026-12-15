"use client"

import { HISTORY_NOT_SERVED, useRunHistory } from "@/hooks/use-run-history"
import type { LocalRun } from "@/hooks/use-inference-run"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { provenanceWord } from "@/lib/inference/provenance"
import { EmptyState, ErrorState, LoadingState } from "@/components/states"

const when = (iso: string) => {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString("ko-KR", { hour12: false })
}

export type PickedRow = { resultId: number; local: LocalRun | null }

type Props = {
  versionId: number | null
  refreshKey: string
  session: LocalRun[]
  selectedId: number | null
  onSelect: (row: PickedRow) => void
}

type Row = {
  resultId: number
  createdAt: string
  inputRows: number
  predictions: number
  ms: number | null
  fromJob: boolean
  provenance: unknown
  local: LocalRun | null
}

export function RunHistory({ versionId, refreshKey, session, selectedId, onSelect }: Props) {
  const h = useRunHistory(versionId, refreshKey)

  // 이력 경로가 없으면 이 탭에서 실행한 것만 보인다. 만들어 낸 값은 넣지 않는다.
  const rows: Row[] = h.notServed
    ? session.map((s) => ({
        resultId: s.resultId,
        createdAt: s.createdAt,
        inputRows: s.inputRows,
        predictions: s.predictionCount,
        ms: s.executionMs,
        fromJob: s.fromJob,
        provenance: s.provenance,
        local: s,
      }))
    : h.items.map((i) => ({
        resultId: i.result_id,
        createdAt: i.created_at,
        inputRows: i.input_row_count,
        predictions: i.prediction_count,
        ms: i.execution_ms,
        fromJob: i.inference_job_id !== null || i.continued_by_job !== null,
        provenance: i.provenance,
        local: null,
      }))

  return (
    <div className="flex flex-col gap-3" data-testid="run-history">
      {h.notServed ? (
        <p className="text-sm text-muted-foreground" data-testid="history-not-served">
          {HISTORY_NOT_SERVED} 아래는 이 화면에서 실행한 것입니다.
        </p>
      ) : null}
      {h.error ? (
        <ErrorState title="실행 기록을 읽지 못했습니다" message={h.error} onRetry={h.reload} retryLabel="다시 읽기" />
      ) : null}

      {rows.length === 0 ? (
        h.loading ? (
          <LoadingState label="기록을 읽는 중" rows={3} />
        ) : (
          <EmptyState
            title={h.notServed ? "이 화면에서 실행한 것이 아직 없습니다" : "아직 실행 기록이 없습니다"}
            description="추론을 실행하면 여기에 기록이 쌓입니다."
          />
        )
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border">
          <Table className="w-full border-collapse text-sm">
            <TableHeader className="bg-muted/35 text-left text-xs">
              <TableRow>
                {["결과", "만든 때", "입력 줄 수", "결과 줄 수", "걸린 시간(ms)", "처리 방식", "출처"].map((t) => (
                  <TableHead key={t} className="border-b border-border px-3 py-2 font-semibold whitespace-normal">
                    {t}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow
                  key={r.resultId}
                  data-testid="history-row"
                  data-selected={selectedId === r.resultId}
                  className={`cursor-pointer hover:bg-accent/50 ${selectedId === r.resultId ? "bg-primary/10" : ""}`}
                  onClick={() => onSelect({ resultId: r.resultId, local: r.local })}
                >
                  <TableCell className="border-b border-border px-3 py-2 font-mono whitespace-normal">
                    <button type="button" className="underline-offset-2 hover:underline">
                      {r.resultId}
                    </button>
                  </TableCell>
                  <TableCell className="border-b border-border px-3 py-2 whitespace-normal">{when(r.createdAt)}</TableCell>
                  <TableCell className="border-b border-border px-3 py-2 font-mono whitespace-normal">{r.inputRows}</TableCell>
                  <TableCell className="border-b border-border px-3 py-2 font-mono whitespace-normal">{r.predictions}</TableCell>
                  <TableCell className="border-b border-border px-3 py-2 font-mono whitespace-normal">{r.ms ?? "-"}</TableCell>
                  <TableCell className="border-b border-border px-3 py-2 whitespace-normal">{r.fromJob ? "작업으로 처리" : "바로 처리"}</TableCell>
                  <TableCell className="border-b border-border px-3 py-2 whitespace-normal" data-testid="history-provenance">
                    {provenanceWord(r.provenance)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {!h.notServed && h.nextBefore !== null ? (
        <Button variant="outline" size="sm" className="self-start" onClick={h.more} disabled={h.loading}>
          더 보기
        </Button>
      ) : null}
    </div>
  )
}
