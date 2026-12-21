import { Lock } from "lucide-react"

import type { InstanceFacts } from "@/lib/register/instance-facts"

/** 고른 Instance 카드(이름 · 작성자 · 버전 · 업데이트). 등록 2 ~ 4단계가 같이 쓴다. */
export function InstanceSummary({ facts }: { facts: InstanceFacts }) {
  const items = [
    { label: "작성자", value: facts.author || "—" },
    { label: "버전", value: facts.version || "—" },
    { label: "업데이트", value: facts.updated_at?.slice(0, 10) || "—" },
  ]
  return (
    <div className="flex flex-col overflow-hidden rounded-2xl bg-card ring-1 ring-border">
      <div className="flex flex-col gap-2 px-5 py-5 md:px-7">
        <p className="text-sm font-semibold text-muted-foreground">선택한 Instance</p>
        <h2 id="ws-title" tabIndex={-1} className="text-2xl font-bold tracking-tight text-balance outline-none md:text-[28px]">
          {facts.name}
        </h2>
      </div>
      <div className="flex flex-col gap-3 border-t border-border bg-muted/40 px-5 py-4 md:px-7">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold text-muted-foreground">
          <Lock aria-hidden className="size-3.5" /> ModelHub 연동 정보
        </p>
        <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-3">
          {items.map((it) => (
            <div key={it.label} className="flex min-w-0 flex-col gap-0.5">
              <dt className="text-[13px] text-muted-foreground">{it.label}</dt>
              <dd className="break-all text-[15px] font-semibold">{it.value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  )
}
