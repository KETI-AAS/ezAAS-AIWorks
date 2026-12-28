import { Table, TableBody, TableCell, TableHead, TableRow } from "@/components/ui/table"
import type { TrainRunReport } from "@/lib/training/report-body"
import { detailRows, summaryRows, type SummaryRow } from "@/lib/training/result-summary"

function Rows({ rows }: { rows: SummaryRow[] }) {
  return (
    <Table className="w-full text-left text-sm">
      <TableBody>
        {rows.map((r) => (
          <TableRow key={r.label} className="border-t border-border align-top" data-testid={r.testId} data-missing={r.missing ? "true" : undefined}>
            <TableHead className="w-52 py-1 pr-2 align-top font-medium whitespace-normal">{r.label}</TableHead>
            <TableCell className={`whitespace-pre-wrap break-all py-1 ${r.missing ? "text-muted-foreground/60" : ""}`}>{r.text}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

// 쓰는 사람이 볼 요약. 기술 값은 접어 둔다.
export function TrainResultRows({ report }: { report: TrainRunReport }) {
  const details = detailRows(report)
  return (
    <div className="flex flex-col gap-2">
      <section data-testid="train-summary">
        <Rows rows={summaryRows(report)} />
      </section>
      {details.length > 0 && (
        <details data-testid="train-details">
          <summary className="cursor-pointer text-sm font-semibold">자세히</summary>
          <Rows rows={details} />
        </details>
      )}
    </div>
  )
}
