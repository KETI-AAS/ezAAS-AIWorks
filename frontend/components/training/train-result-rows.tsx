import { NO_RECORD, type ReportGroupView, type RowsGroupView, type TableGroupView } from "@/lib/training/report-view"

const noText = (no: number | null) => (no === null ? "-" : String(no))

function RowsTable({ g }: { g: RowsGroupView }) {
  return (
    <table className="w-full text-left text-sm">
      <thead className="text-muted-foreground">
        <tr>
          <th className="w-14 py-1 pr-2">번호</th>
          <th className="w-44 py-1 pr-2">이름</th>
          <th className="w-56 py-1 pr-2">AI 엔진 칸</th>
          <th className="py-1">값</th>
        </tr>
      </thead>
      <tbody>
        {g.rows.map((r) => {
          const key = r.no === null ? "unlisted" : String(r.no)
          return (
            <tr key={`${key}-${r.path}`} className="border-t border-border align-top" data-testid={`report-row-${key}`} data-path={r.path} data-missing={r.missing ? "true" : undefined}>
              <td className="py-1 pr-2 tabular-nums">{noText(r.no)}</td>
              <td className="py-1 pr-2">{r.label}</td>
              <td className="py-1 pr-2">
                <code className="break-all text-xs">{r.path}</code>
              </td>
              <td
                className={`whitespace-pre-wrap break-all py-1 ${r.missing ? "font-medium text-amber-700" : r.empty ? "text-muted-foreground/60" : ""}`}
                data-testid={`report-value-${key}`}
              >
                {r.text}
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

function EventsTable({ g }: { g: TableGroupView }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-xs" data-testid="report-events">
        <thead className="text-muted-foreground">
          <tr>
            {g.columns.map((c) => (
              <th key={c.path} className="py-1 pr-3 align-top">
                <div className="tabular-nums">{noText(c.no)}</div>
                <div>{c.label}</div>
                <code className="break-all">{c.path}</code>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {g.lines.length === 0 && (
            <tr>
              <td className="py-1 text-muted-foreground/60" colSpan={Math.max(1, g.columns.length)}>
                {NO_RECORD}
              </td>
            </tr>
          )}
          {g.lines.map((line, i) => (
            <tr key={i} className="border-t border-border align-top">
              {line.map((t, j) => (
                <td key={j} className="whitespace-pre-wrap break-all py-1 pr-3">
                  {t}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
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
