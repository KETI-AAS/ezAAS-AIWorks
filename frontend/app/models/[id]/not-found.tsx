import { SearchX } from "lucide-react"
import Link from "next/link"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"

// 모델 상세(/models/[id])에서 notFound() 를 던졌을 때 보이는 화면(0294 · walk).
// Next 기본 404 화면은 자기 <title>(「404: This page could not be found.」)을 문서 앞에 넣어, generateMetadata 가 만든
// 탭 제목(「reg-999 · 찾을 수 없음 (Not Found) · Model」)이 가려졌다. 이 화면은 <title> 을 넣지 않는다 — 탭 제목은
// lib/registry/model-title.ts 한 곳에서 정한다.
// 주의: 저장소 .gitignore 의 `models/` 가 이 폴더도 덮는다 — 이 파일은 `git add -f` 로 추적한다.
export default function ModelNotFound() {
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-10 md:px-8" data-testid="model-not-found">
      <Alert role="note" className="border-border text-foreground">
        <SearchX />
        <AlertTitle>찾을 수 없음 (Not Found)</AlertTitle>
        <AlertDescription>
          <p>이 주소의 모델 판이 없습니다. 지워졌거나 번호가 잘못되었을 수 있습니다.</p>
          <Link href="/models" className="underline">
            모델 목록으로
          </Link>
        </AlertDescription>
      </Alert>
    </div>
  )
}
