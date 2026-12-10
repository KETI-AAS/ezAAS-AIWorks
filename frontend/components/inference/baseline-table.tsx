// 추론 화면의 「등록 때 담은 기준 입력」 작은 표(registry 0299). 읽기만 한다 — 고치는 곳은 아래 입력 표다.
// 칸이 많은 모델(가로로 긴 한 줄)도 카드 밖으로 밀지 않게 min-w-0 · overflow-x-auto(오류 패턴 3).
import type { InputField } from "@/lib/inference/contract"
import type { TextRow } from "@/lib/inference/row-text"

export function BaselineTable({ inputs, row, caption }: { inputs: InputField[]; row: TextRow; caption: string }) {
  return (
    <div className="flex min-w-0 basis-full flex-col gap-1" data-testid="baseline-table">
      <p className="text-xs text-muted-foreground" data-testid="baseline-caption">
        {caption}
      </p>
      <div className="min-w-0 max-w-full overflow-x-auto rounded-lg border border-border">
        <table className="border-collapse text-xs">
          <thead className="bg-muted">
            <tr>
              {inputs.map((f) => (
                <th key={f.name} scope="col" className="whitespace-nowrap border-r border-border px-2 py-1 text-left font-medium last:border-r-0">
                  {f.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              {inputs.map((f) => (
                <td key={f.name} className="whitespace-nowrap border-r border-t border-border px-2 py-1 font-mono last:border-r-0">
                  {row[f.name] ?? ""}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  )
}
