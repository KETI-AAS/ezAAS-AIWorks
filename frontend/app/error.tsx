"use client"

import { AlertTriangle, RotateCcw } from "lucide-react"
import Link from "next/link"
import { useEffect } from "react"

import { PageContainer } from "@/components/layout/page"
import { Button } from "@/components/ui/button"
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"

/** 페이지를 그리다 난 오류. Next 기본 오류 화면 대신 다시 시도 · 처음으로 버튼을 보인다. */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error)
  }, [error])

  return (
    <PageContainer width="narrow" className="py-16 md:py-24">
      <Empty className="rounded-2xl border border-dashed border-border py-16">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <AlertTriangle className="size-5 text-destructive" />
          </EmptyMedia>
          <EmptyTitle>화면을 불러오지 못했습니다</EmptyTitle>
          <EmptyDescription>
            {error.message || "잠시 뒤 다시 시도해 주세요. 계속되면 통합 담당에게 알려 주세요."}
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent className="flex-row justify-center gap-2">
          <Button onClick={reset}>
            <RotateCcw data-icon="inline-start" />
            다시 시도
          </Button>
          <Button variant="outline" nativeButton={false} render={<Link href="/" />}>
            처음으로
          </Button>
        </EmptyContent>
      </Empty>
    </PageContainer>
  )
}
