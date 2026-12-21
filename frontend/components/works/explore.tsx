"use client"

import { ArrowRight, ChevronDown, Search, X } from "lucide-react"
import Image from "next/image"
import Link from "next/link"
import { useMemo, useState } from "react"

import type { TaskType } from "@/lib/works/ver2-registry-data"
import { cn } from "@/lib/utils"
import { TASK_KO, taskLabel } from "@/lib/works/plain"
import { DATA_CATEGORY_BY_TYPE, DETAIL_TYPES_BY_CATEGORY, TASK_TYPES } from "@/lib/works/register-fields"

import type { AssetPair as LivePair, Dataset as LiveDataset, Model as LiveModel } from "@/lib/registry-data"

type Mode = "models" | "datasets" | "pairs"

const MODES: { id: Mode; label: string; href: string; hint: string }[] = [
  { id: "pairs", label: "AI Asset Pair", href: "/pairs", hint: "모델과 학습 데이터의 연결 관계" },
  { id: "models", label: "AI 모델", href: "/models", hint: "등록된 AI 모델" },
  { id: "datasets", label: "AI 학습 데이터셋", href: "/datasets", hint: "등록된 학습 데이터셋" },
]

const PAGE_SIZE = 8

type Row = {
  id: string
  search: string
  facets: Record<FacetKey, string>
  sortName: string
}

type FacetKey = "task" | "dataType" | "industry"

const FACETS: { key: FacetKey; label: string; modes: Mode[] }[] = [
  { key: "task", label: "모델 역할", modes: ["models", "datasets", "pairs"] },
  { key: "dataType", label: "유형", modes: ["models", "datasets", "pairs"] },
  { key: "industry", label: "산업 분야", modes: ["models", "datasets", "pairs"] },
]

const FIXED_OPTIONS: Partial<Record<FacetKey, readonly string[]>> = {
  task: TASK_TYPES,
  dataType: Object.keys(DETAIL_TYPES_BY_CATEGORY),
}

function facetOptionLabel(key: FacetKey, value: string) {
  if (key === "task") return taskLabel(value)
  return key === "dataType" ? value.replace(/ 데이터$/, "") : value
}

function buildRows(mode: Mode, models: LiveModel[], datasets: LiveDataset[], assetPairs: LivePair[]): Row[] {
  if (mode === "models") {
    return models.map((m) => ({
      id: m.id,
      sortName: m.name,
      search: [m.name, m.purpose, m.description, ...m.tags].join(" ").toLowerCase(),
      facets: { task: m.task, dataType: DATA_CATEGORY_BY_TYPE[m.dataType], industry: m.industry },
    }))
  }
  if (mode === "datasets") {
    return datasets.map((d) => ({
      id: d.id,
      sortName: d.name,
      search: [d.name, d.description, ...d.tags].join(" ").toLowerCase(),
      facets: { task: d.task, dataType: DATA_CATEGORY_BY_TYPE[d.dataType], industry: d.industry },
    }))
  }
  return assetPairs.map((p) => {
    const m = models.find((m) => m.id === p.model.id)
    const dataType = datasets.find((d) => d.id === p.dataset.id)?.dataType ?? m?.dataType
    return {
      id: p.id,
      sortName: p.model.name,
      search: [p.model.name, p.dataset.name, p.description].join(" ").toLowerCase(),
      facets: { task: p.task, dataType: dataType ? DATA_CATEGORY_BY_TYPE[dataType] : "", industry: m?.industry ?? "" },
    }
  })
}

type Selection = Partial<Record<FacetKey, string[]>>

function matchesSelection(row: Row, sel: Selection, skip?: FacetKey) {
  return (Object.keys(sel) as FacetKey[]).every((k) => k === skip || !sel[k]?.length || sel[k]!.includes(row.facets[k]))
}

export function Explore({ mode, initialTask, models, datasets, assetPairs, catalogError }: {
  mode: Mode; initialTask?: TaskType | null; models: LiveModel[]; datasets: LiveDataset[]; assetPairs: LivePair[]; catalogError?: string
}) {
  const [selection, setSelection] = useState<Selection>(initialTask ? { task: [initialTask] } : {})
  const [query, setQuery] = useState("")
  const [sort, setSort] = useState<"name" | "default">("default")
  const [visible, setVisible] = useState(PAGE_SIZE)
  const [collapsed, setCollapsed] = useState<Partial<Record<FacetKey, boolean>>>({})

  const all = useMemo(() => buildRows(mode, models, datasets, assetPairs), [mode, models, datasets, assetPairs])
  const facets = FACETS.filter((f) => f.modes.includes(mode))
  const q = query.trim().toLowerCase()
  const textMatch = (r: Row) => !q || r.search.includes(q)

  const rows = useMemo(() => {
    const out = all.filter((r) => textMatch(r) && matchesSelection(r, selection))
    return sort === "name" ? [...out].sort((a, b) => a.sortName.localeCompare(b.sortName, "ko")) : out
    // eslint-disable-next-line react-hooks/exhaustive-deps -- textMatch derives from q
  }, [all, selection, q, sort])

  const options = (key: FacetKey) => {
    const fixed = FIXED_OPTIONS[key]
    const counts = new Map<string, number>(fixed?.map((value) => [value, 0]))
    for (const r of all) {
      const v = r.facets[key]
      if (!v) continue
      if (!counts.has(v)) counts.set(v, 0)
      if (textMatch(r) && matchesSelection(r, selection, key)) counts.set(v, counts.get(v)! + 1)
    }
    const entries = [...counts.entries()]
    return fixed ? entries : entries.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "ko"))
  }

  const toggle = (key: FacetKey, value: string) => {
    setVisible(PAGE_SIZE)
    setSelection((prev) => {
      const cur = prev[key] ?? []
      const next = cur.includes(value) ? cur.filter((v) => v !== value) : [...cur, value]
      return { ...prev, [key]: next }
    })
  }

  const active = (Object.entries(selection) as [FacetKey, string[]][]).flatMap(([k, vs]) => vs.map((v) => ({ k, v })))
  const clearAll = () => {
    setSelection({})
    setQuery("")
    setVisible(PAGE_SIZE)
  }
  const taskParam = selection.task?.length === 1 ? `?task=${encodeURIComponent(selection.task[0])}` : ""
  const shown = rows.slice(0, visible)

  return (
    <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-8 px-4 py-10 md:px-8">
      <header className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex flex-col gap-2">
          <h1 className="text-4xl font-bold tracking-tight">AI 학습 조합</h1>
          <p className="text-lg text-muted-foreground">원하는 AI 모델과 데이터셋을 찾아보세요.</p>
        </div>
        <nav aria-label="찾아볼 대상" className="flex gap-1 rounded-xl border border-border bg-card p-1">
          {MODES.map((m) => (
            <Link
              key={m.id}
              href={`${m.href}${taskParam}`}
              aria-current={mode === m.id ? "page" : undefined}
              className={cn("flex flex-col rounded-lg px-4 py-2 text-left", mode === m.id ? "bg-primary text-primary-foreground" : "text-foreground hover:bg-muted")}
            >
              <span className="text-[15px] font-semibold">{m.label}</span>
              <span className={cn("text-xs", mode === m.id ? "text-primary-foreground" : "text-muted-foreground")}>{m.hint}</span>
            </Link>
          ))}
        </nav>
      </header>

      <div className="grid gap-8 lg:grid-cols-[280px_minmax(0,1fr)]">
        <aside aria-label="필터" className="flex flex-col gap-6 lg:sticky lg:top-24 lg:max-h-[calc(100vh-7rem)] lg:self-start lg:overflow-y-auto lg:pr-2">
          <label className="relative">
            <span className="sr-only">모델명, 데이터셋명 또는 키워드 검색</span>
            <Search aria-hidden className="absolute left-3.5 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" />
            <input
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                setVisible(PAGE_SIZE)
              }}
              placeholder="모델명, 데이터셋명 또는 키워드 검색"
              className="h-12 w-full rounded-xl border border-input bg-card pl-11 pr-4 text-[15px] outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
            />
          </label>
          <button type="button" onClick={clearAll} disabled={!active.length && !query} className="self-start rounded-lg border border-border px-3 py-1.5 text-sm font-medium hover:bg-card disabled:cursor-not-allowed disabled:opacity-50">
            필터 초기화
          </button>
          {facets.map((f) => {
            const opts = options(f.key)
            if (!opts.length) return null
            const expanded = !collapsed[f.key]
            return (
              <div key={f.key} className="flex flex-col gap-2">
                <button
                  type="button"
                  id={`filter-${f.key}-label`}
                  aria-expanded={expanded}
                  aria-controls={`filter-${f.key}-options`}
                  onClick={() => setCollapsed((prev) => ({ ...prev, [f.key]: !prev[f.key] }))}
                  className="flex items-center justify-between gap-2 py-1 text-left text-sm font-semibold text-muted-foreground hover:text-foreground"
                >
                  {f.label}
                  <ChevronDown aria-hidden className={cn("size-4 transition-transform", expanded && "rotate-180")} />
                </button>
                <fieldset id={`filter-${f.key}-options`} aria-labelledby={`filter-${f.key}-label`} hidden={!expanded} className={cn(expanded && "flex flex-col gap-1")}>
                {opts.map(([value, count]) => {
                  const checked = selection[f.key]?.includes(value) ?? false
                  const disabled = count === 0 && !checked
                  return (
                    <label
                      key={value}
                      className={cn(
                        "flex items-center gap-3 rounded-lg px-3 py-2 text-[15px]",
                        checked && "bg-secondary text-primary",
                        disabled ? "cursor-not-allowed text-muted-foreground opacity-60" : "cursor-pointer hover:bg-card",
                      )}
                    >
                      <input type="checkbox" checked={checked} disabled={disabled} onChange={() => toggle(f.key, value)} className="size-4 accent-[var(--primary)]" />
                      <span className="flex-1">{facetOptionLabel(f.key, value)}</span>
                      <span className="text-sm tabular-nums text-muted-foreground">{count}</span>
                    </label>
                  )
                })}
                </fieldset>
              </div>
            )
          })}
        </aside>

        <section aria-labelledby="result-count" className="flex flex-col gap-4">
          {catalogError && <p role="alert" className="rounded-lg border border-destructive/30 bg-card p-4 text-sm text-destructive">{catalogError}</p>}
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <p id="result-count" aria-live="polite" className="text-[15px]">
              <strong className="font-semibold">{rows.length}개</strong>
              <span className="text-muted-foreground"> / 전체 {all.length}개</span>
            </p>
            <label className="flex items-center gap-2 text-sm">
              <span className="text-muted-foreground">정렬</span>
              <select
                value={sort}
                onChange={(e) => setSort(e.target.value as typeof sort)}
                className="h-9 rounded-lg border border-input bg-card px-2 outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="default">추천순</option>
                <option value="name">이름순</option>
              </select>
            </label>
          </div>

          {active.length || q ? (
            <ul aria-label="적용한 조건" className="flex flex-wrap items-center gap-2">
              {q ? (
                <li>
                <button type="button" onClick={() => setQuery("")} className="inline-flex items-center gap-1.5 rounded-full bg-secondary px-3 py-1.5 text-sm font-medium text-secondary-foreground">
                    {`"${query.trim()}"`} <X aria-hidden className="size-3.5" />
                    <span className="sr-only">검색어 지우기</span>
                  </button>
                </li>
              ) : null}
              {active.map(({ k, v }) => (
                <li key={`${k}:${v}`}>
                  <button type="button" onClick={() => toggle(k, v)} className="inline-flex items-center gap-1.5 rounded-full bg-secondary px-3 py-1.5 text-sm font-medium text-secondary-foreground">
                    {facetOptionLabel(k, v)} <X aria-hidden className="size-3.5" />
                    <span className="sr-only">조건 빼기</span>
                  </button>
                </li>
              ))}
              <li>
                <button type="button" onClick={clearAll} className="px-2 text-sm font-medium text-primary hover:underline">
                  모두 지우기
                </button>
              </li>
            </ul>
          ) : null}

          {rows.length === 0 ? (
            <div className="flex flex-col items-start gap-3 rounded-2xl border border-dashed border-border bg-card p-10">
              <p className="text-lg font-semibold">조건에 맞는 항목이 없어요</p>
              <p className="text-[15px] text-muted-foreground">조건을 하나씩 빼 보거나 모두 지워 보세요.</p>
              <button type="button" onClick={clearAll} className="rounded-lg border border-border px-4 py-2 text-[15px] font-medium hover:bg-muted">
                조건 초기화
              </button>
            </div>
          ) : null}

          <ul className="flex flex-col gap-3">
            {shown.map((r) => (
              <li key={r.id}>
                {mode === "models" ? <ModelRow m={models.find((m) => m.id === r.id)!} /> : mode === "datasets" ? <DatasetRow d={datasets.find((d) => d.id === r.id)!} models={models} /> : <PairRow p={assetPairs.find((p) => p.id === r.id)!} />}
              </li>
            ))}
          </ul>

          {rows.length > visible ? (
            <button
              type="button"
              onClick={() => setVisible((v) => v + PAGE_SIZE)}
              className="self-center rounded-lg border border-border bg-card px-5 py-3 text-[15px] font-semibold hover:bg-muted"
            >
              {Math.min(PAGE_SIZE, rows.length - visible)}개 더 보기 ({visible}/{rows.length})
            </button>
          ) : rows.length > PAGE_SIZE ? (
            <p className="text-center text-sm text-muted-foreground">모두 봤어요</p>
          ) : null}
        </section>
      </div>
    </div>
  )
}

function ModelRow({ m }: { m: LiveModel }) {
  return (
    <article className="rounded-xl border border-border bg-card">
      <div className="grid grid-cols-[64px_minmax(0,1fr)] items-center gap-4 p-3 md:grid-cols-[72px_minmax(0,1fr)_auto]">
        <Link href={`/models/${m.id}`} className="relative size-16 overflow-hidden rounded-lg bg-muted md:size-[72px]" tabIndex={-1}>
          <Image src={m.image || "/placeholder.svg"} alt="" fill sizes="72px" className="object-cover" />
        </Link>
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h2 className="text-lg font-semibold tracking-tight">
              <Link href={`/models/${m.id}`} className="hover:underline">
                {m.name}
              </Link>
            </h2>
            <span className="text-sm font-medium text-primary">{taskLabel(m.task)}</span>
          </div>
          <p className="truncate text-[15px] text-muted-foreground">{m.purpose}</p>
          <p className="flex flex-wrap items-center gap-x-1.5 text-sm">
            <span className="text-muted-foreground">입력</span>
            <span className="font-medium">{m.input || '—'}</span>
            <ArrowRight aria-label="결과" className="size-3.5 text-muted-foreground" />
            <span className="font-medium">{m.output || '—'}</span>
          </p>
        </div>
        <div className="col-span-2 flex flex-col items-stretch gap-3 md:col-span-1 md:items-end">
          <div className="flex flex-wrap gap-2">
            <Link href={`/models/${m.id}`} className="inline-flex flex-1 items-center justify-center rounded-lg border border-border bg-card px-4 py-2.5 text-[15px] font-semibold hover:border-primary/40 hover:text-primary md:flex-none">
              자세히 보기
            </Link>
            <Link href={`/models/${m.id}/deploy`} className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-[15px] font-semibold text-primary-foreground hover:bg-primary/90 md:flex-none">
              추론해보기 <ArrowRight aria-hidden className="size-4" />
            </Link>
          </div>
        </div>
      </div>
      <details className="group border-t border-border">
        <summary className="flex cursor-pointer list-none items-center gap-1 px-4 py-2 text-sm text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden">
          <ChevronDown aria-hidden className="size-4 transition-transform group-open:rotate-180" /> 상세 사양
        </summary>
        <dl className="grid gap-x-6 gap-y-2 px-4 pb-4 text-sm sm:grid-cols-2">
          {[
            ["입력 형식", m.input],
            ["출력", m.output],
            ["데이터 · 산업", `${m.dataType} · ${m.industry}`],
            ["프레임워크", m.framework],
          ].map(([k, v]) => (
            <div key={k} className="flex gap-2">
              <dt className="w-24 shrink-0 text-muted-foreground">{k}</dt>
              <dd className="min-w-0">{v}</dd>
            </div>
          ))}
        </dl>
      </details>
    </article>
  )
}

function DatasetRow({ d, models }: { d: LiveDataset; models: LiveModel[] }) {
  const users = models.filter((m) => m.datasetId === d.id)
  return (
    <article className="grid gap-5 rounded-2xl border border-border bg-card p-4 md:grid-cols-[160px_minmax(0,1fr)] md:items-center">
      <Link href={`/datasets/${d.id}`} className="relative aspect-[4/3] overflow-hidden rounded-xl bg-muted" tabIndex={-1}>
        <Image src={d.image || "/placeholder.svg"} alt="" fill sizes="160px" className="object-cover" />
      </Link>
      <div className="flex min-w-0 flex-col gap-2">
        <p className="text-sm text-muted-foreground">
          <span className="font-medium text-primary">{(TASK_KO[d.task] ?? d.task)}용</span> · {d.dataType} · {d.totalSamples}건 · {d.industry}
        </p>
        <h2 className="text-xl font-semibold tracking-tight">
          <Link href={`/datasets/${d.id}`} className="hover:underline">
            {d.name}
          </Link>
        </h2>
        <p className="line-clamp-2 text-[15px] leading-relaxed text-muted-foreground">{d.description}</p>
        <p className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">이 데이터로 배운 AI:</span>
          {users.length
            ? users.map((u) => (
                <Link key={u.id} href={`/models/${u.id}`} className="rounded-md bg-secondary px-2 py-0.5 font-medium text-primary hover:underline">
                  {u.name}
                </Link>
              ))
            : "아직 없음"}
        </p>
      </div>
    </article>
  )
}

function PairRow({ p }: { p: LivePair }) {
  return (
    <Link
      href={`/pairs/${p.id}`}
      className="group grid items-center gap-4 rounded-2xl border border-border bg-card p-4 transition-shadow hover:shadow-md md:grid-cols-[1fr_auto_1fr_auto]"
    >
      <PairAsset image={p.dataset.image} label="이 데이터로 배워서" name={p.dataset.name} />
      <ArrowRight aria-hidden className="size-5 text-muted-foreground max-md:rotate-90" />
      <PairAsset image={p.model.image} label="이 일을 해요" name={p.model.name} />
      <span className="inline-flex items-center gap-1 text-[15px] font-semibold text-primary group-hover:underline">
        상세 정보 보기 <ArrowRight aria-hidden className="size-4" />
      </span>
    </Link>
  )
}

function PairAsset({ image, label, name }: { image?: string; label: string; name: string }) {
  return (
    <div className="flex min-w-0 items-center gap-4">
      <Image src={image || "/placeholder.svg"} alt="" width={64} height={64} className="size-14 shrink-0 rounded-lg object-cover" />
      <div className="flex min-w-0 flex-col">
        <span className="text-sm font-medium text-primary">{label}</span>
        <span className="font-bold text-foreground">{name}</span>
      </div>
    </div>
  )
}
