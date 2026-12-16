import type { Dataset, Model, SeriesDemo, TaskType } from "@/lib/data-source/contract"
import type { InferenceLane } from "@/lib/works/inference-lane"

/**
 * Inference input/output contract of the time series and image lanes, derived
 * from the model's registered metadata (`inputs`, `outputs`) and its linked
 * dataset (`columns`, `distribution`). Values the registry does not define come
 * from the data entrance (`SeriesDemo`); this file holds no sample values.
 */

export type SeriesChannel = {
  name: string
  label: string
  unit?: string
  required: boolean
  /** Not in the registry. null when the source has no range for this column. */
  range: { min: number; max: number } | null
}

export type ImageInputSpec = {
  kind: "image"
  task: TaskType
  accept: string
  tensorShape: string
  description: string
  classes: string[]
}

export type SeriesInputSpec = {
  kind: "timeseries"
  task: TaskType
  windowLength: number
  channels: SeriesChannel[]
  tensorShape: string
  description: string
  /** Optional timestamp column. Not defined in the registry schema. */
  timestamp: { name: "timestamp"; required: false; demo: true }
  faultLabels: string[]
  /** Not in the registry; demo cut-off for "이상" status. */
  threshold: { value: number; demo: true }
}

export type InputSpec = ImageInputSpec | SeriesInputSpec

function parseWindowLength(shape: string): number {
  const dims = shape.replace(/[[\]\s]/g, "").split(",").map(Number)
  return dims.length >= 3 && Number.isFinite(dims[1]) ? dims[1] : 1
}

function classLabels(dataset: Dataset) {
  return dataset.distribution.filter((d) => d.value > 0).map((d) => d.label)
}

/** null for lanes these two components do not draw (table, unsupported). */
export function inputSpecOf(model: Model, dataset: Dataset, lane: InferenceLane, ranges: SeriesDemo["ranges"] | null): InputSpec | null {
  const tensor = model.inputs[0]
  if (lane === "timeseries") {
    const numeric = dataset.columns.filter((c) => c.type === "number")
    return {
      kind: "timeseries",
      task: model.task,
      windowLength: parseWindowLength(tensor?.shape ?? ""),
      tensorShape: tensor?.shape ?? "-",
      description: tensor?.description ?? model.input,
      channels: numeric.map((c) => ({
        name: c.name,
        label: c.label,
        unit: c.unit,
        required: c.required ?? false,
        range: ranges?.[c.name] ?? null,
      })),
      timestamp: { name: "timestamp", required: false, demo: true },
      faultLabels: classLabels(dataset),
      threshold: { value: 0.5, demo: true },
    }
  }
  if (lane === "image")
    return {
      kind: "image",
      task: model.task,
      accept: model.task === "OCR" ? "image/png,image/jpeg,image/tiff" : "image/png,image/jpeg",
      tensorShape: tensor?.shape ?? "-",
      description: model.input,
      classes: classLabels(dataset),
    }
  return null
}

/* ------------------------------ time series ------------------------------ */

export type SeriesRow = { timestamp?: string; values: Record<string, number | null> }

export type SeriesIssue = { row?: number; column?: string; message: string }

/** Deterministic demo window that matches the spec (length × channels). */
export function sampleSeries(spec: SeriesInputSpec, demo: SeriesDemo, withSpike = true): SeriesRow[] {
  const start = Date.UTC(2026, 10, 24, 0, 0, 0)
  return Array.from({ length: spec.windowLength }, (_, i) => {
    const spike = withSpike && i > spec.windowLength * 0.72 && i < spec.windowLength * 0.8
    const values: Record<string, number | null> = {}
    for (const ch of spec.channels) {
      const wave = demo.waves[ch.name] ?? demo.fallbackWave
      const base = wave.base + Math[wave.fn](i / wave.period) * wave.amp
      const bump = spike ? wave.bump : 0
      values[ch.name] = Math.round((base + bump) * 100) / 100
    }
    return { timestamp: new Date(start + i * 1000).toISOString().slice(11, 19), values }
  })
}

export function parseSeriesCsv(text: string, spec: SeriesInputSpec): { rows: SeriesRow[]; issues: SeriesIssue[] } {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  const issues: SeriesIssue[] = []
  if (lines.length < 2) return { rows: [], issues: [{ message: "머리글과 값이 있는 CSV가 필요해요." }] }
  const header = lines[0].split(",").map((h) => h.trim())
  const missing = spec.channels.filter((c) => c.required && !header.includes(c.name))
  if (missing.length) {
    return { rows: [], issues: [{ message: `필수 열이 없어요: ${missing.map((m) => m.name).join(", ")}` }] }
  }
  const tsIdx = header.indexOf("timestamp")
  const rows = lines.slice(1).map((line) => {
    const cells = line.split(",").map((c) => c.trim())
    const values: Record<string, number | null> = {}
    for (const ch of spec.channels) {
      const raw = cells[header.indexOf(ch.name)]
      values[ch.name] = raw === undefined || raw === "" ? null : Number(raw)
    }
    return { timestamp: tsIdx >= 0 ? cells[tsIdx] : undefined, values }
  })
  return { rows, issues }
}

export function validateSeries(rows: SeriesRow[], spec: SeriesInputSpec): SeriesIssue[] {
  const issues: SeriesIssue[] = []
  if (rows.length < spec.windowLength) {
    issues.push({ message: `값이 ${rows.length}줄이에요. 이 AI는 연속된 ${spec.windowLength}줄이 필요해요.` })
  }
  rows.forEach((r, i) => {
    for (const ch of spec.channels) {
      const v = r.values[ch.name]
      if (v === null || v === undefined) {
        if (ch.required) issues.push({ row: i + 1, column: ch.name, message: `${i + 1}번째 줄 ${ch.label} 값이 비어 있어요.` })
      } else if (!Number.isFinite(v)) {
        issues.push({ row: i + 1, column: ch.name, message: `${i + 1}번째 줄 ${ch.label} 값이 숫자가 아니에요.` })
      }
    }
  })
  return issues
}

/** Values outside the known range. A warning only — it never blocks a run. */
export function rangeWarnings(rows: SeriesRow[], spec: SeriesInputSpec): SeriesIssue[] {
  return rows.flatMap((r, i) =>
    spec.channels.flatMap((ch) => {
      const v = r.values[ch.name]
      if (!ch.range || typeof v !== "number" || !Number.isFinite(v) || (v >= ch.range.min && v <= ch.range.max)) return []
      return [{ row: i + 1, column: ch.name, message: `${i + 1}번째 줄 ${ch.label} ${v}${ch.unit ?? ""}가 범위(${ch.range.min}–${ch.range.max}) 밖이에요.` }]
    }),
  )
}

/** What stops a single typed value from being used. Being out of range does not. */
export function channelError(ch: SeriesChannel, raw: string | undefined): string | null {
  const v = (raw ?? "").trim()
  if (!v) return ch.required ? "값을 입력해 주세요." : null
  return Number.isFinite(Number(v)) ? null : "숫자만 입력할 수 있어요."
}

export function channelWarning(ch: SeriesChannel, raw: string | undefined): string | null {
  const v = (raw ?? "").trim()
  const n = Number(v)
  if (!v || !ch.range || !Number.isFinite(n) || (n >= ch.range.min && n <= ch.range.max)) return null
  return `범위 밖이에요 (${ch.range.min}–${ch.range.max} ${ch.unit ?? ""}). 그대로 실행할 수 있어요.`
}

export function seriesToCsv(rows: SeriesRow[], spec: SeriesInputSpec) {
  const head = ["timestamp", ...spec.channels.map((c) => c.name)].join(",")
  const body = rows.map((r) => [r.timestamp ?? "", ...spec.channels.map((c) => r.values[c.name] ?? "")].join(","))
  return [head, ...body].join("\n")
}

/** Demo result following the registered output contract (anomaly_score, fault_type, rul_days). */
export function demoSeriesResult(rows: SeriesRow[], spec: SeriesInputSpec, demo: SeriesDemo) {
  const vib = spec.channels.find((c) => c.name === demo.watchChannel)?.name ?? spec.channels[0]?.name
  const values = rows.map((r) => r.values[vib] ?? 0)
  const mean = values.reduce((a, b) => a + b, 0) / Math.max(values.length, 1)
  const peakIdx = values.reduce((best, v, i) => (v > values[best] ? i : best), 0)
  const ratio = values[peakIdx] / Math.max(mean, 0.0001)
  const score = Math.min(0.98, Math.max(0.04, (ratio - 1) / 2.4))
  const anomalous = score >= spec.threshold.value
  const faultIndex = anomalous ? Math.min(1, spec.faultLabels.length - 1) : 0
  const windowStart = Math.max(0, peakIdx - 10)
  const windowEnd = Math.min(rows.length - 1, peakIdx + 10)
  return {
    score: Math.round(score * 100) / 100,
    anomalous,
    faultType: spec.faultLabels[faultIndex] ?? "-",
    rulDays: anomalous ? 18 : 120,
    peakIdx,
    window: [windowStart, windowEnd] as [number, number],
  }
}

