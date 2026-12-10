import { SearchX } from "lucide-react"
import Link from "next/link"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { NOT_FOUND } from "@/lib/registry/entry-title"

// 상세 · AAS 수정 페이지에서 notFound() 를 던졌을 때의 화면(0305 · 0294 의 models not-found 꼴).
// Next 기본 404 화면은 자기 <title>(「404: This page could not be found.」)을 문서 앞에 넣어 generateMetadata 의 탭 제목을 가린다 —
// 이 화면은 <title> 을 넣지 않는다. 탭 제목은 lib/registry/entry-title.ts 에서 정한다.
// 글은 그 자리에서 참인 까닭만 쓴다: 상세는 「없음」, AAS 수정은 「고쳐 저장하는 길이 없음」(기록이 없어서가 아니다).
export function EntryNotFound({ testId, message, href, linkText }: { testId: string; message: string; href: string; linkText: string }) {
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-10 md:px-8" data-testid={testId}>
      <Alert role="note" className="border-border text-foreground">
        <SearchX />
        <AlertTitle>{NOT_FOUND}</AlertTitle>
        <AlertDescription>
          <p>{message}</p>
          <Link href={href} className="underline">
            {linkText}
          </Link>
        </AlertDescription>
      </Alert>
    </div>
  )
}
