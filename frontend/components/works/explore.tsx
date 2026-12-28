"use client"

import { ArrowRight, ChevronDown, GraduationCap, Search, X } from "lucide-react"
import Image from "next/image"
import Link from "next/link"
import type React from "react"
import { useMemo, useState } from "react"

import { InferAction, InferBadge } from "@/components/works/infer-action"
import type { InferenceEntry } from "@/lib/data-source/contract"
import type { TaskType } from "@/lib/works/ver2-registry-data"
import { pairMetric } from "@/lib/registry/catalog-adapter"
import { NO_METRIC } from "@/lib/registry-data"
import { cn } from "@/lib/utils"
import { TASK_KO, taskLabel } from "@/lib/works/plain"
import { DATA_CATEGORY_BY_TYPE, DETAIL_TYPES_BY_CATEGORY, TASK_TYPES } from "@/lib/works/register-fields"

import { datasetLabelNames } from "@/lib/registry/dataset-labels"
import type { AssetPair as LivePair, Dataset as LiveDataset, Model as LiveModel } from "@/lib/registry-data"

type Mode = "models" | "datasets" | "pairs"

const MODES: { id: Mode; label: string; href: string; hint: string }[] = [
  { id: "pairs", label: "AI 학습 조합", href: "/pairs", hint: "모델과 학습 데이터의 연결 관계" },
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

export function Explore({ mode, initialTask, models, datasets, assetPairs, inference, catalogError }: {
  mode: Mode; initialTask?: TaskType | null; models: LiveModel[]; datasets: LiveDataset[]; assetPairs: LivePair[]; catalogError?: string
  /** 모델 번호 → 추론 가능 판정. 없는 모델은 막지 않는다. */
  inference?: Record<string, InferenceEntry>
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
        {/* 세 칸 너비를 똑같이(가장 긴 설명에 맞춘 고정 너비) */}
        <nav aria-label="찾아볼 대상" className="grid grid-cols-3 gap-1 rounded-xl border border-border bg-card p-1 lg:w-[720px]">
          {MODES.map((m) => (
            <Link
              key={m.id}
              href={`${m.href}${taskParam}`}
              aria-current={mode === m.id ? "page" : undefined}
              className={cn("flex min-w-0 flex-col rounded-lg px-4 py-2 text-left", mode === m.id ? "bg-primary text-primary-foreground" : "text-foreground hover:bg-muted")}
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
                {mode === "models" ? <ModelRow m={models.find((m) => m.id === r.id)!} entry={inference?.[r.id]} /> : mode === "datasets" ? <DatasetRow d={datasets.find((d) => d.id === r.id)!} models={models} /> : <PairRow p={assetPairs.find((p) => p.id === r.id)!} />}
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

/* ------------------------------------------------------------------ */
/* 카드 — 세 목록이 같은 틀(그림 · 내용 · 단추)과 같은 단추 크기를 쓴다      */
/* ------------------------------------------------------------------ */

const BUTTON = "inline-flex h-10 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-[15px] font-semibold md:w-32 md:flex-none"
const BUTTON_OUTLINE = cn(BUTTON, "border border-border bg-card hover:border-primary/40 hover:text-primary")
const BUTTON_PRIMARY = cn(BUTTON, "bg-primary text-primary-foreground hover:bg-primary/90")

/** 비었거나 「—」(값 없음)인 글은 카드에 보이지 않는다 */
const known = (v: string | undefined | null): v is string => !!v && v !== "—"

/** corner: 카드 오른쪽 위에 붙는 작은 숫자(좋아요처럼). 있으면 단추는 오른쪽 아래로 내려 겹치지 않게 한다. */
function CardShell({ href, image, children, actions, corner }: {
  href: string; image?: string; children: React.ReactNode; actions: React.ReactNode; corner?: React.ReactNode
}) {
  return (
    <article className="relative grid grid-cols-[64px_minmax(0,1fr)] items-center gap-4 rounded-xl border border-border bg-card p-4 md:grid-cols-[72px_minmax(0,1fr)_auto]">
      {corner ? <div className="absolute right-4 top-3">{corner}</div> : null}
      <Link href={href} className="relative size-16 self-start overflow-hidden rounded-lg bg-muted md:size-[72px] md:self-center" tabIndex={-1}>
        <Image src={image || "/placeholder.svg"} alt="" fill sizes="72px" className="object-cover" />
      </Link>
      <div className={cn("flex min-w-0 flex-col gap-1.5", corner && "pr-12 md:pr-0")}>{children}</div>
      <div className={cn("col-span-2 flex gap-2 md:col-span-1", corner && "md:self-end")}>{actions}</div>
    </article>
  )
}

function CardTitle({ href, name, badge, extra }: { href: string; name: string; badge?: string; extra?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <h2 className="text-lg font-semibold tracking-tight">
        <Link href={href} className="hover:underline">
          {name}
        </Link>
      </h2>
      {badge ? <span className="rounded-md bg-secondary px-2 py-0.5 text-xs font-medium text-primary">{badge}</span> : null}
      {extra}
    </div>
  )
}

/** 「· 」로 이은 짧은 사실 줄. 빈 값은 빠진다. */
function Facts({ items }: { items: React.ReactNode[] }) {
  const shown = items.filter(Boolean)
  if (!shown.length) return null
  return (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
      {shown.map((item, i) => (
        <span key={i} className="inline-flex items-center gap-2">
          {i > 0 ? <span aria-hidden>·</span> : null}
          {item}
        </span>
      ))}
    </p>
  )
}

/** 「내 데이터로 학습」에서 이 모델로 성공한 학습 수 — 좋아요처럼 기호와 숫자만 보인다(뜻은 마우스를 올리면 · 화면 읽기 프로그램에) */
function TrainUse({ count }: { count: number }) {
  const label = `내 데이터로 학습에 ${count.toLocaleString("ko-KR")}번 쓰였어요`
  return (
    <span className="inline-flex items-center gap-1 text-sm font-semibold tabular-nums text-muted-foreground" title={label}>
      <GraduationCap aria-hidden className="size-4 text-primary" />
      <span aria-hidden>{count.toLocaleString("ko-KR")}</span>
      <span className="sr-only">{label}</span>
    </span>
  )
}

function Metric({ m }: { m: LiveModel }) {
  const metric = pairMetric(m)
  if (metric.value === NO_METRIC) return null
  return (
    <span>
      {metric.label} <strong className="font-semibold text-foreground tabular-nums">{metric.value}</strong>
    </span>
  )
}

function ModelRow({ m, entry }: { m: LiveModel; entry?: InferenceEntry }) {
  const href = `/models/${m.id}`
  const summary = m.purpose || m.description
  // 카드에는 출력 설명만(AAS Outputs 의 설명 글, 열 이름은 뺀 것). 입력은 항목이 많아 한 줄에 다 담기지 않으므로 상세 화면에서 본다
  const outputs = (m.outputDescriptions ?? []).join(" / ")
  const io = outputs ? (
    <p className="flex min-w-0 items-baseline gap-2">
      <span className="shrink-0 text-[13px] font-medium text-foreground/70">출력</span>
      <span className="min-w-0 text-[15px] font-medium text-foreground">{outputs}</span>
    </p>
  ) : null
  return (
    <CardShell
      href={href}
      image={m.image}
      corner={<TrainUse count={m.trainUseCount ?? 0} />}
      actions={
        <>
          <InferAction href={`/models/${m.id}/deploy`} entry={entry} className={BUTTON_PRIMARY}>
            추론해보기 <ArrowRight aria-hidden className="size-4" />
          </InferAction>
          <Link href={href} className={BUTTON_OUTLINE}>
            자세히 보기
          </Link>
        </>
      }
    >
      <CardTitle href={href} name={m.name} badge={taskLabel(m.task)} extra={<InferBadge entry={entry} />} />
      {summary ? <p className="line-clamp-1 text-[15px] text-muted-foreground">{summary}</p> : null}
      {io}
      <Facts items={[<Metric key="metric" m={m} />, known(m.framework) && m.framework, known(m.version) && `v${m.version}`]} />
    </CardShell>
  )
}

function DatasetRow({ d, models }: { d: LiveDataset; models: LiveModel[] }) {
  const href = `/datasets/${d.id}`
  const users = models.filter((m) => m.datasetId === d.id)
  const labelCount = datasetLabelNames(d).length || d.classCount
  return (
    <CardShell
      href={href}
      image={d.image}
      actions={
        <Link href={href} className={BUTTON_OUTLINE}>
          자세히 보기
        </Link>
      }
    >
      <CardTitle href={href} name={d.name} badge={`${TASK_KO[d.task] ?? d.task}용`} />
      {d.description ? <p className="line-clamp-1 text-[15px] text-muted-foreground">{d.description}</p> : null}
      <Facts
        items={[
          known(d.totalSamples) && <strong key="n" className="font-semibold text-foreground">{d.totalSamples}건</strong>,
          d.dataType,
          // 전체 라벨 수(입력 열 + 목표 변수, 열 정보가 없으면 클래스 수). 상세 화면과 같은 규칙
          labelCount > 0 && `라벨 ${labelCount}개`,
        ]}
      />
      <p className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-muted-foreground">이 데이터로 배운 AI</span>
        {users.length
          ? users.map((u) => (
              <Link key={u.id} href={`/models/${u.id}`} className="rounded-md bg-secondary px-2 py-0.5 font-medium text-primary hover:underline">
                {u.name}
              </Link>
            ))
          : <span className="text-muted-foreground">아직 없음</span>}
      </p>
    </CardShell>
  )
}

/**
 * 학습 조합 카드 — 다른 두 카드와 일부러 모양이 다르다. 「이 데이터셋으로 학습해 → 이 모델이 만들어졌다」가 한눈에 읽히도록
 * 왼쪽 데이터셋 상자 → 가운데 「학습」 화살표 → 오른쪽 모델 상자로 그린다. 상자를 누르면 각 상세, 단추는 조합 상세로 간다.
 */
function PairRow({ p }: { p: LivePair }) {
  const href = `/pairs/${p.id}`
  const d = p.dataset
  const m = p.model
  const metric = pairMetric(m)
  return (
    <article className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
      <h2 className="sr-only">{`${d.name} 데이터셋으로 학습한 ${m.name} 모델`}</h2>
      {/* 윗줄: 모델 역할 · 한 줄 설명 */}
      <div className="flex items-center gap-3 text-sm">
        <span className="shrink-0 rounded-md bg-secondary px-2 py-0.5 text-xs font-medium text-primary">{taskLabel(p.task)}</span>
        <span className="line-clamp-1 min-w-0 flex-1 text-muted-foreground">{p.description}</span>
      </div>

      {/* 데이터셋 → 학습 → 모델 → 맨 오른쪽 자세히 보기. 두 상자가 남는 너비를 나눠 갖고, 단추 칸은 단추만큼만 */}
      <div className="grid items-stretch gap-3 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_auto]">
        <PairSide
          href={`/datasets/${d.id}`}
          image={d.image}
          kind="학습 데이터셋"
          name={d.name}
          facts={[known(d.totalSamples) && `${d.totalSamples}건`, known(d.target) && `목표 변수 ${d.target}`]}
        />
        <div aria-hidden className="flex items-center justify-center gap-2 text-primary md:flex-col md:gap-1 md:px-2">
          <span className="text-xs font-semibold">학습해서</span>
          <ArrowRight className="size-5 max-md:rotate-90" />
          <span className="text-xs font-semibold">생성</span>
        </div>
        <PairSide
          href={`/models/${m.id}`}
          image={m.image}
          kind="생성된 AI 모델"
          name={m.name}
          facts={[metric.value !== NO_METRIC && `${metric.label} ${metric.value}`, known(m.framework) && m.framework]}
          highlight
        />
        <Link href={href} className={cn(BUTTON_OUTLINE, "self-center md:ml-2")}>
          자세히 보기
        </Link>
      </div>
    </article>
  )
}

function PairSide({ href, image, kind, name, facts, highlight }: {
  href: string; image?: string; kind: string; name: string; facts: (string | false)[]; highlight?: boolean
}) {
  const shown = facts.filter(Boolean) as string[]
  return (
    <Link
      href={href}
      className={cn(
        "flex min-w-0 items-center gap-3 rounded-lg border p-3 transition-colors hover:border-primary/40",
        highlight ? "border-primary/20 bg-primary/5" : "border-border bg-muted/40",
      )}
    >
      <span className="relative size-12 shrink-0 overflow-hidden rounded-md bg-muted">
        <Image src={image || "/placeholder.svg"} alt="" fill sizes="48px" className="object-cover" />
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="text-xs font-medium text-muted-foreground">{kind}</span>
        <span className="truncate font-semibold text-foreground">{name}</span>
        {shown.length ? <span className="truncate text-xs text-muted-foreground">{shown.join(" · ")}</span> : null}
      </span>
    </Link>
  )
}
