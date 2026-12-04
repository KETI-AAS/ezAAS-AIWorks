import { Ban } from "lucide-react"

import { Card, CardContent } from "@/components/ui/card"
import type { ContractProblem } from "@/lib/inference/contract"
import { problemLabelView } from "@/lib/inference/problem-label"

export function ContractBlocked({ problems, source }: { problems: ContractProblem[]; source: "aas" | "engine" }) {
  return (
    <Card data-testid="contract-blocked">
      <CardContent className="flex flex-col gap-4 py-6">
        <div className="flex items-start gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-destructive/10 text-destructive">
            <Ban className="size-4" />
          </span>
          <div>
            <h2 className="text-lg font-semibold">{source === "engine" ? "이 판은 아직 추론할 수 없습니다" : "이 모델은 아직 추론할 수 없습니다"}</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {source === "engine"
                ? "추론 준비가 끝나지 않았거나 입력 정보를 읽지 못했습니다."
                : "AAS 의 InferenceInterface 서브모델에 아래 항목이 필요합니다."}
            </p>
          </div>
        </div>
        <ul className="flex flex-col gap-2">
          {problems.map((p, i) => {
            const label = problemLabelView(p.path)
            return (
              <li key={`${p.path}-${i}`} className="rounded-lg border border-border bg-muted/30 px-3 py-2">
                {label ? <p className={`break-all text-sm ${label.mono ? "font-mono" : "font-medium"}`}>{label.text}</p> : null}
                <p className="mt-0.5 text-sm text-muted-foreground">{p.message}</p>
              </li>
            )
          })}
        </ul>
      </CardContent>
    </Card>
  )
}
