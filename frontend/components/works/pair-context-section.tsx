import { Factory, Target } from "lucide-react"

// 적용 환경 · 활용 목적은 AAS 값이 아니라 등록 뒤 LLM(Ollama)이 만들어 넣는 글이다(asset_description_store).
// 만들어지지 않았으면(LLM 미연결 등) 칸을 통째로 숨긴다. 하나만 있으면 있는 것만 보인다.
export function PairContextSection({ environment, purpose }: { environment?: string | null; purpose?: string | null }) {
  const items = [
    { label: "적용 환경", Icon: Factory, text: environment?.trim() },
    { label: "활용 목적", Icon: Target, text: purpose?.trim() },
  ].filter((item) => item.text)
  if (items.length === 0) return null
  return (
    <section aria-labelledby="context-title" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 id="context-title" className="text-xl font-semibold">적용 환경 및 배경</h2>
          <p className="text-sm text-muted-foreground">AI 모델과 데이터셋의 메타데이터를 기반으로 생성한 설명입니다.</p>
        </div>
      </div>
      <div className={`grid gap-6 rounded-2xl border border-border bg-card p-5 md:p-6 ${items.length > 1 ? "md:grid-cols-2" : ""}`}>
        {items.map(({ label, Icon, text }) => (
          <div key={label} className="flex min-w-0 flex-col gap-3">
            <h3 className="flex items-center gap-3 text-lg font-bold">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-secondary text-primary">
                <Icon aria-hidden className="size-5" />
              </span>
              {label}
            </h3>
            <p className="text-[15px] leading-relaxed text-muted-foreground">{text}</p>
          </div>
        ))}
      </div>
    </section>
  )
}
