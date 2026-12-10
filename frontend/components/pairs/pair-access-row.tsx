import { Lock } from "lucide-react"

import { InfoRow } from "@/components/registry/stat-tile"
import type { PairAccess } from "@/lib/registry-data"

// 짝 상세 「기본 정보」 의 공개 범위 한 줄(dd · 0304 마무리). 값은 짝 모델의 공개 범위(catalog-adapter pairAccessOf) —
// 기록이 없으면 「기록 없음」(비공개로 짐작하지 않는다). 자물쇠는 비공개일 때만(짝 목록 카드와 같은 규칙).
const ACCESS_WORD: Record<PairAccess, string> = {
  Public: "공개",
  Restricted: "제한",
  Private: "비공개",
  Unknown: "기록 없음",
}

export function pairAccessWord(access: PairAccess): string {
  return ACCESS_WORD[access]
}

export function PairAccessRow({ access }: { access: PairAccess }) {
  return (
    <InfoRow
      label="공개 범위"
      value={
        <span className="inline-flex items-center gap-1.5" data-testid="pair-visibility">
          {access === "Private" && <Lock className="size-3.5 text-muted-foreground" aria-hidden />}
          {pairAccessWord(access)}
        </span>
      }
    />
  )
}
