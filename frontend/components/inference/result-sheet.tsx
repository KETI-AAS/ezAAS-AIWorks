import { sheetOf, type SheetItem } from "@/lib/inference/result-sheet"
import type { OutputField } from "@/lib/inference/contract"

// 9월 「결과 한 장」 꼴(제목 · 최종 판정 · 입력한 값)로 첫 결과 줄을 보인다. 값은 모두 DE 가 준 결과와 보낸 입력이다.
// 9월 화면에 있던 견본 점수 · 잔여 수명 · 고정 시간은 두지 않는다. 결과 번호 · 줄 수 · 시간은 아래 요약 줄이 그대로 보인다.
export function ResultSheet({
  predictions,
  outputs,
  inputRow,
  inputUnits,
}: {
  predictions: unknown[]
  outputs: OutputField[]
  inputRow: unknown
  inputUnits: Record<string, string | undefined>
}) {
  const sheet = sheetOf(predictions, outputs, inputRow, inputUnits)
  if (!sheet.verdict) return null
  return (
    <section className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-5" data-testid="result-sheet">
      <div>
        <h3 className="text-xl font-semibold">추론 결과</h3>
        <p className="mt-1 text-sm text-muted-foreground">입력한 값을 분석한 모델의 예측 결과입니다.</p>
      </div>
      <div className="rounded-xl border border-border bg-muted/30 p-4" data-testid="result-sheet-verdict">
        <p className="text-xs font-semibold tracking-wider text-muted-foreground">최종 결과</p>
        <dl className="mt-2 flex flex-col gap-2">
          {sheet.verdict.map((item) => (
            <div key={item.name} className="flex flex-wrap items-baseline justify-between gap-x-4">
              <dt className="font-mono text-xs text-muted-foreground">{item.name}</dt>
              <dd className="break-all font-mono text-lg font-semibold">{item.text}</dd>
            </div>
          ))}
        </dl>
        {sheet.more > 0 ? (
          <p className="mt-2 text-xs text-muted-foreground" data-testid="result-sheet-more">
            첫 번째 줄 기준입니다. 나머지 {sheet.more}줄은 아래에서 봅니다.
          </p>
        ) : null}
      </div>
      <InputValuesBox items={sheet.inputs} firstOnly={sheet.more > 0} />
    </section>
  )
}

// 보낸 입력값 목록. 결과 한 장 · 회귀 · 분류 결과가 같이 쓴다. 비면 그리지 않는다.
export function InputValuesBox({ items, firstOnly = false }: { items: SheetItem[]; firstOnly?: boolean }) {
  if (items.length === 0) return null
  return (
    <div className="rounded-xl border border-border p-4" data-testid="result-sheet-inputs">
      <p className="mb-2 text-sm font-semibold">입력한 값{firstOnly ? " (첫 번째 줄)" : ""}</p>
      <dl className="flex flex-col divide-y divide-border">
        {items.map((item) => (
          <div key={item.name} className="flex items-center justify-between gap-4 py-2 text-sm">
            <dt className="font-mono text-xs text-muted-foreground">{item.name}</dt>
            <dd className="whitespace-nowrap font-mono font-semibold">
              {item.text}
              {item.unit ? <span className="ml-1.5 text-xs font-normal text-muted-foreground">{item.unit}</span> : null}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
