// 데이터셋 파일에서 읽은 값(0234) — 서비스가 준 요약을 화면 글로 옮기는 곳. React 없음.
// 꼴 · 상태 낱말은 여기 표를 거쳐 한글로만 보인다. 서비스가 세지 못한 수(null)는 줄 자체를 만들지 않는다.
import { formatBytes } from "@/lib/inference/checks"

/** 이보다 큰 파일은 고를 때 보내지 않는다 — 요약은 「등록」 때 올리기에서 만들어져 상세에 보인다. 한도는 이 한 곳. */
export const INSPECT_MAX_BYTES = 200_000_000

export type DatasetSummary = {
  format: string
  sizeBytes: number | null
  status: "read" | "unsupported" | "failed" | "timeout" | "too_large"
  rows: number | null
  columns: number | null
  columnNames: string[]
  columnTypes: string[]
  files: { count: number; byExtension: [string, number][]; other: number; hasLabelFile: boolean } | null
  /** 타깃 열의 값마다 몇 줄(많은 것부터). 서비스가 타깃 열을 알고 값이 몇 가지뿐일 때만 있다. */
  labels?: { column: string; counts: { label: string; value: number }[] }
}

const STATUS_NOTE: Record<DatasetSummary["status"], string | null> = {
  read: null,
  unsupported: "이 형식은 파일 안을 읽지 못합니다. 크기만 보입니다.",
  failed: "파일 안을 읽다가 실패했습니다. 파일이 깨졌는지 확인해 주세요.",
  timeout: "읽는 시간이 넘어 행 수를 다 세지 못했습니다.",
  too_large: "너무 커서 다 세지 않았습니다.",
}
export const TOO_BIG_TO_PICK = "큰 파일은 등록 뒤 상세에 요약이 보입니다."
const TYPE_WORD: Record<string, string> = { integer: "정수", number: "실수", boolean: "참 · 거짓", text: "글", empty: "빈 칸", datetime: "날짜 · 시각", other: "그 밖" }

const rec = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null)
const count = (v: unknown): number | null => (typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : null)
const words = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [])

/** 서비스 요약 몸통 → 화면 값. 꼴이 틀리면 null(없는 것으로 본다). */
export function parseSummary(v: unknown): DatasetSummary | null {
  const r = rec(v)
  const status = r?.status
  if (!r || typeof r.format !== "string" || typeof status !== "string" || !Object.hasOwn(STATUS_NOTE, status)) return null
  const files = rec(r.files)
  const total = count(files?.count)
  const labels = rec(r.labels)
  const counts = Object.entries(rec(labels?.counts) ?? {})
    .flatMap(([label, n]) => (count(n) === null ? [] : [{ label, value: n as number }]))
    .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label))
  return {
    ...(typeof labels?.column === "string" && counts.length ? { labels: { column: labels.column, counts } } : {}),
    format: r.format,
    sizeBytes: count(r.size_bytes),
    status: status as DatasetSummary["status"],
    rows: count(r.rows),
    columns: count(r.columns),
    columnNames: words(r.column_names),
    columnTypes: words(r.column_types),
    files: files && total !== null
      ? {
          count: total,
          byExtension: Object.entries(rec(files.by_extension) ?? {}).flatMap(([k, n]) => (count(n) === null ? [] : [[k, n as number] as [string, number]])),
          other: count(files.other) ?? 0,
          hasLabelFile: files.has_label_file === true,
        }
      : null,
  }
}

const num = (n: number) => n.toLocaleString("ko-KR")

export type SummaryLine = { label: string; value: string }

/** 보이는 줄(있는 값만). 열 이름은 따로(columnLine) 접어 보인다. */
export function summaryLines(s: DatasetSummary): SummaryLine[] {
  const out: SummaryLine[] = []
  if (s.rows !== null) out.push({ label: "행 수", value: num(s.rows) })
  if (s.columns !== null) out.push({ label: "열 수", value: num(s.columns) })
  if (s.files) {
    const kinds = s.files.byExtension.map(([ext, n]) => `${ext} ${num(n)}`)
    if (s.files.other) kinds.push(`그 밖 ${num(s.files.other)}`)
    out.push({ label: "파일 수", value: num(s.files.count) })
    out.push({ label: "확장자별", value: kinds.join(" · ") || "—" })
    out.push({ label: "라벨 파일", value: s.files.hasLabelFile ? "있음(이름이 label · annotation · classes)" : "이름으로는 찾지 못함" })
  }
  out.push({ label: "파일 형식", value: s.format === "other" ? "그 밖" : s.format.toUpperCase() })
  if (s.format === "xlsx" && s.columns !== null) out.push({ label: "읽은 시트", value: "첫 시트만" })
  if (s.sizeBytes !== null) out.push({ label: "크기", value: formatBytes(s.sizeBytes) })
  return out
}

// 데이터셋 상세에서 타일 · 줄이 이미 보이는 값
const SHOWN_ELSEWHERE = ["행 수", "열 수", "파일 수", "파일 형식", "크기"]
export const extraLines = (s: DatasetSummary): SummaryLine[] => summaryLines(s).filter((l) => !SHOWN_ELSEWHERE.includes(l.label))
/** 위에서 보인 값을 빼고도 더 보일 것(열 이름 · 묶음 속 · 읽지 못한 까닭)이 있는가. */
export const hasExtras = (s: DatasetSummary): boolean => extraLines(s).length > 0 || s.columnNames.length > 0 || STATUS_NOTE[s.status] !== null

export const statusNote = (s: DatasetSummary): string | null => STATUS_NOTE[s.status]

/** 「이름(꼴)」 목록. 열 수가 이름보다 많으면 남은 수를 끝에 적는다. */
export function columnLine(s: DatasetSummary): string | null {
  if (!s.columnNames.length) return null
  const shown = s.columnNames.map((name, i) => {
    const kind = TYPE_WORD[s.columnTypes[i] ?? ""]
    return `${name || "(이름 없음)"}${kind ? `(${kind})` : ""}`
  })
  const rest = (s.columns ?? s.columnNames.length) - s.columnNames.length
  return rest > 0 ? `${shown.join(" · ")} · 그 밖 ${num(rest)}개` : shown.join(" · ")
}
