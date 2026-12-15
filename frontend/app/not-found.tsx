import { SearchX } from "lucide-react"
import Link from "next/link"

import { PageContainer } from "@/components/layout/page"
import { Button } from "@/components/ui/button"
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"

export const metadata = { title: "페이지를 찾을 수 없습니다" }

export default function NotFound() {
  return (
    <PageContainer width="narrow" className="py-16 md:py-24">
      <Empty className="rounded-2xl border border-dashed border-border py-16">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <SearchX className="size-5" />
          </EmptyMedia>
          <EmptyTitle>페이지를 찾을 수 없습니다</EmptyTitle>
          <EmptyDescription>주소가 바뀌었거나 지워진 자산일 수 있습니다. 목록에서 다시 찾아 주세요.</EmptyDescription>
        </EmptyHeader>
        <EmptyContent className="flex-row flex-wrap justify-center gap-2">
          <Button nativeButton={false} render={<Link href="/" />}>
            처음으로
          </Button>
          <Button variant="outline" nativeButton={false} render={<Link href="/models" />}>
            모델 목록
          </Button>
          <Button variant="outline" nativeButton={false} render={<Link href="/pairs" />}>
            학습 조합 목록
          </Button>
        </EmptyContent>
      </Empty>
    </PageContainer>
  )
}
