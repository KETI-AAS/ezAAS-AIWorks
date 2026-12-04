import { Target } from "lucide-react"

import type { InferenceContract, OutputField } from "@/lib/inference/contract"
import { pickName } from "@/lib/inference/result-csv"

// 분류 출력의 라벨 이름들. 이름 표가 있으면 그 이름(없는 값은 값 그대로), 없으면 라벨 목록. 확률 칸은 라벨을 나열하지 않는다.
export function labelList(o: OutputField): string[] {
  if (o.kind === "probability") return []
  if (o.labelNames) return Object.entries(o.labelNames).map(([value, names]) => pickName(names) ?? value)
  return o.labels ?? []
}

function OutputItem({ o, regression }: { o: OutputField; regression: boolean }) {
  const labels = labelList(o)
  return (
    <li className="rounded-lg border border-border bg-background px-3 py-2.5 text-sm" data-testid="output-aside-item">
      <div className="flex items-center gap-2">
        <span aria-hidden className="size-2 shrink-0 rounded-full bg-primary" />
        <span className="break-all font-mono font-medium">{o.name}</span>
        {o.unit ? <span className="shrink-0 text-xs text-muted-foreground">단위 {o.unit}</span> : null}
      </div>
      {o.description ? <p className="mt-1 break-words pl-4 font-mono text-xs text-muted-foreground">{o.description}</p> : null}
      {regression ? <p className="mt-1 pl-4 text-xs text-muted-foreground">숫자 하나</p> : null}
      {labels.length > 0 ? <p className="mt-1 break-words pl-4 font-mono text-xs text-muted-foreground">{labels.join(" · ")}</p> : null}
    </li>
  )
}

// 걸음 ① 오른쪽 곁칸. 모델이 돌려줄 결과 칸을 보여 주어, 입력할 칸과 헷갈리지 않게 한다.
export function OutputAside({ contract }: { contract: InferenceContract }) {
  const regression = contract.problemType === "regression"
  return (
    <aside className="h-fit rounded-xl border border-border bg-muted/25 p-5 lg:sticky lg:top-6" data-testid="output-aside">
      <div className="flex items-center gap-2">
        <span className="flex size-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <Target className="size-4" />
        </span>
        <div>
          <h3 className="text-sm font-semibold">모델이 반환하는 결과</h3>
          <p className="text-xs text-muted-foreground">출력 칸 {contract.outputs.length}개</p>
        </div>
      </div>
      <ul className="mt-4 flex flex-col gap-2">
        {contract.outputs.map((o) => (
          <OutputItem key={o.name} o={o} regression={regression} />
        ))}
      </ul>
      <p className="mt-4 text-xs leading-5 text-muted-foreground">위 항목은 입력값이 아니라 모델이 돌려주는 결과입니다.</p>
    </aside>
  )
}
