import { ArrowRight, CheckCircle2, Search } from "lucide-react"
import Image from "next/image"
import { useState } from "react"

import type { Model } from "@/lib/data-source/contract"
import { cn } from "@/lib/utils"
import { useCaseOf } from "@/lib/works/plain"
import { DATA_CATEGORY_BY_TYPE, DETAIL_TYPES_BY_CATEGORY, TASK_TYPES } from "@/lib/works/hub-register-fields"

const FILTER_CLASS = "h-11 min-w-0 rounded-lg border border-border bg-card px-3 text-[15px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"

export function ModelStep({ models, selectedId, onChoose, onNext, headingRef }: {
  models: Model[]
  selectedId: string
  onChoose: (id: string) => void
  onNext: () => void
  headingRef?: React.Ref<HTMLHeadingElement>
}) {
  const [query, setQuery] = useState("")
  const [task, setTask] = useState("")
  const [dataType, setDataType] = useState("")
  const term = query.trim().toLowerCase()
  const shown = models.filter((m) =>
    (!task || m.task === task) &&
    (!dataType || DATA_CATEGORY_BY_TYPE[m.dataType] === dataType) &&
    (!term || [m.name, ...m.tags].join(" ").toLowerCase().includes(term)),
  )
  return (
    <section aria-labelledby="t-model" className="flex flex-col gap-5">
      <h2 ref={headingRef} tabIndex={-1} id="t-model" className="text-2xl font-bold outline-none">
        학습할 AI 모델을 선택해 주세요.
      </h2>
      <div className="flex flex-col gap-2">
        <div className="grid gap-3 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
          <label className="relative">
            <span className="sr-only">모델명 또는 키워드 검색</span>
            <Search aria-hidden className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="모델명 또는 키워드 검색" className={cn(FILTER_CLASS, "w-full pl-9")} />
          </label>
          <select aria-label="적용 Task" value={task} onChange={(e) => setTask(e.target.value)} className={FILTER_CLASS}>
            <option value="">적용 Task 전체</option>
            {TASK_TYPES.map((t) => <option key={t}>{t}</option>)}
          </select>
          <select aria-label="데이터 유형" value={dataType} onChange={(e) => setDataType(e.target.value)} className={FILTER_CLASS}>
            <option value="">데이터 유형 전체</option>
            {Object.keys(DETAIL_TYPES_BY_CATEGORY).map((t) => <option key={t}>{t}</option>)}
          </select>
        </div>
        <p aria-live="polite" className="text-sm text-muted-foreground">
          {shown.length ? `모델 ${shown.length}개` : "검색 조건에 맞는 모델이 없어요."}
        </p>
      </div>
      <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {shown.map((m) => {
          const selected = m.id === selectedId
          return (
            <li key={m.id}>
              <button
                type="button"
                onClick={() => onChoose(m.id)}
                aria-pressed={selected}
                className={cn(
                  "flex w-full items-center gap-4 rounded-2xl bg-card p-4 text-left ring-1 transition",
                  selected ? "ring-2 ring-primary" : "ring-border hover:ring-foreground/30",
                )}
              >
                <Image src={m.image || "/placeholder.svg"} alt="" width={120} height={90} className="h-16 w-24 rounded-lg object-cover" />
                <span className="flex min-w-0 flex-col gap-1">
                  <span className="text-sm text-primary">{useCaseOf(m.task).problem}</span>
                  <span className="font-semibold leading-snug">{m.name}</span>
                  <span className="text-xs text-muted-foreground">{m.framework || "프레임워크 모름"}</span>
                </span>
                {selected ? <CheckCircle2 aria-hidden className="ml-auto size-5 shrink-0 text-primary" /> : null}
              </button>
            </li>
          )
        })}
      </ul>
      <div className="flex justify-end">
        <button
          type="button"
          disabled={!shown.some((m) => m.id === selectedId)}
          onClick={onNext}
          className="inline-flex h-12 items-center gap-2 rounded-lg bg-primary px-6 font-semibold text-primary-foreground hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
        >
          다음: 데이터 업로드 <ArrowRight aria-hidden className="size-4" />
        </button>
      </div>
    </section>
  )
}
