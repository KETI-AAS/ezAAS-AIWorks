import type { Metadata } from "next"

import { PageContainer, PageHeader } from "@/components/layout/page"
import { MyTrainingHistory } from "@/components/my/my-training-history"

export const metadata: Metadata = {
  title: "마이페이지 · AI Works",
  description: "내 데이터로 시작한 AI 추가 학습 기록을 확인합니다.",
}

// 사용자마다 다른 화면이라 요청 때 그린다.
export const dynamic = "force-dynamic"

export default function Page() {
  return (
    <>
      <PageHeader width="medium" title="내 데이터로 학습한 AI" description="내가 시작한 학습을 새것부터 보여 줍니다. 누르면 학습 작업 화면이 열립니다." />
      <PageContainer width="medium">
        <MyTrainingHistory />
      </PageContainer>
    </>
  )
}
