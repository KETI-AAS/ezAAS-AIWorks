// 데이터셋 파일에서 읽은 값 한 덩이(0234) — 등록 2 단계와 데이터셋 상세가 같이 쓴다. 줄 · 글은 lib/register/dataset-summary 가 만든다.
import { columnLine, extraLines, statusNote, summaryLines, type DatasetSummary } from "@/lib/register/dataset-summary"

/** extrasOnly: 행 · 열 · 형식 · 크기를 화면의 다른 자리가 이미 보일 때(데이터셋 상세) 나머지만 보인다. */
export function DatasetSummaryBlock({ summary, extrasOnly = false }: { summary: DatasetSummary; extrasOnly?: boolean }) {
  const note = statusNote(summary)
  const columns = columnLine(summary)
  const lines = extrasOnly ? extraLines(summary) : summaryLines(summary)
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm" data-testid="dataset-summary">
      {lines.length > 0 && (
        <dl className="grid grid-cols-[6rem_minmax(0,1fr)] gap-x-3 gap-y-1">
          {lines.map((line) => (
            <div key={line.label} className="contents">
              <dt className="text-muted-foreground">{line.label}</dt>
              <dd className="[overflow-wrap:anywhere]">{line.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {columns && (
        <details>
          <summary className="cursor-pointer text-muted-foreground">열 이름 — 첫 줄을 읽은 것</summary>
          <p className="mt-1 max-h-40 overflow-y-auto [overflow-wrap:anywhere]">{columns}</p>
        </details>
      )}
      {note && <p className="text-xs text-muted-foreground">{note}</p>}
    </div>
  )
}
