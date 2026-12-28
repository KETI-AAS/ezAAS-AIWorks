import { NO_RECORD, type ReportGroupView, type RowsGroupView, type TableGroupView } from "@/lib/training/report-view"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"

const noText = (no: number | null) => (no === null ? "-" : String(no))

function RowsTable({ g }: { g: RowsGroupView }) {
  return (
    <Table className="w-full text-left text-sm">
      <TableHeader className="text-muted-foreground">
        <TableRow>
          <TableHead className="w-14 py-1 pr-2 whitespace-normal">번호</TableHead>
          <TableHead className="w-44 py-1 pr-2 whitespace-normal">이름</TableHead>
          <TableHead className="w-56 py-1 pr-2 whitespace-normal">AI 엔진 칸</TableHead>
          <TableHead className="py-1 whitespace-normal">값</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {g.rows.map((r) => {
          const key = r.no === null ? "unlisted" : String(r.no)
          return (
            <TableRow key={`${key}-${r.path}`} className="border-t border-border align-top" data-testid={`report-row-${key}`} data-path={r.path} data-missing={r.missing ? "true" : undefined}>
              <TableCell className="py-1 pr-2 tabular-nums whitespace-normal">{noText(r.no)}</TableCell>
              <TableCell className="py-1 pr-2 whitespace-normal">{r.label}</TableCell>
              <TableCell className="py-1 pr-2 whitespace-normal">
                <code className="break-all text-xs">{r.path}</code>
              </TableCell>
              <TableCell
                className={`whitespace-pre-wrap break-all py-1 ${r.missing ? "font-medium text-warning-strong" : r.empty ? "text-muted-foreground/60" : ""}`}
                data-testid={`report-value-${key}`}
              >
                {r.text}
              </TableCell>
            </TableRow>
          )
        })}
      </TableBody>
    </Table>
  )
}

function EventsTable({ g }: { g: TableGroupView }) {
  return (
    <div className="overflow-x-auto">
      <Table className="w-full text-left text-xs" data-testid="report-events">
        <TableHeader className="text-muted-foreground">
          <TableRow>
            {g.columns.map((c) => (
              <TableHead key={c.path} className="py-1 pr-3 align-top whitespace-normal">
                <div className="tabular-nums">{noText(c.no)}</div>
                <div>{c.label}</div>
                <code className="break-all">{c.path}</code>
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {g.lines.length === 0 && (
            <TableRow>
              <TableCell className="py-1 text-muted-foreground/60 whitespace-normal" colSpan={Math.max(1, g.columns.length)}>
                {NO_RECORD}
              </TableCell>
            </TableRow>
          )}
          {g.lines.map((line, i) => (
            <TableRow key={i} className="border-t border-border align-top">
              {line.map((t, j) => (
                <TableCell key={j} className="whitespace-pre-wrap break-all py-1 pr-3">
                  {t}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}

// 묶음마다 제목 + 표. 칸 목록 · 값 글은 report-view 가 정한다.
export function TrainResultRows({ groups }: { groups: ReportGroupView[] }) {
  return (
    <div className="flex flex-col gap-4">
      {groups.map((g) => (
        <section key={g.group} className="flex flex-col gap-1" data-testid={`report-group-${g.group}`}>
          <h4 className="text-sm font-semibold">{g.groupLabel}</h4>
          {g.kind === "rows" ? <RowsTable g={g} /> : <EventsTable g={g} />}
        </section>
      ))}
    </div>
  )
}
