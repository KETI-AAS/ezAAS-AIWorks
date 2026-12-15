import Link from "next/link"

import { laterResultHref, laterResultText } from "@/lib/registry/later-version"

// 학습으로 생긴 뒤 판의 등록 결과 주소: 등록 행은 그 모델의 첫 판에 있어, 빈 화면 대신 등록한 판의 결과로 보낸다.
export function LaterVersionResult({ registeredVersionId }: { registeredVersionId: number }) {
  return (
    <div className="flex flex-col gap-3" data-testid="later-version-result">
      <p className="text-sm leading-relaxed">{laterResultText(registeredVersionId)}</p>
      <Link
        href={laterResultHref(registeredVersionId)}
        className="w-fit text-sm font-medium text-primary underline-offset-4 hover:underline"
        data-testid="later-version-result-link"
      >
        버전 {registeredVersionId} 등록 결과 보기
      </Link>
    </div>
  )
}
