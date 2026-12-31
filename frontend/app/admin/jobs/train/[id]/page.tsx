import type { Metadata } from "next"

import { TrainJobDetail } from "@/components/admin/train-job-detail"
import { PageContainer, PageHeader } from "@/components/layout/page"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"

export const metadata: Metadata = {
  title: "학습 작업 상세",
  description: "학습 하나에 기록된 설정 · 결과 · 실행 정보를 봅니다.",
}

export default async function AdminTrainJobPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const jobId = /^\d+$/.test(id) ? Number(id) : null
  return (
    <>
      <PageHeader
        eyebrow="ADMIN"
        breadcrumb={[{ label: "관리", href: "/admin" }, { label: `학습 작업 ${id}` }]}
        title={`학습 작업 ${id} 상세`}
        description="이 학습에 기록된 요청 설정 · 결과 · 모델 파일 · 실행 정보입니다."
      />
      <PageContainer>
        {jobId === null ? (
          <Alert variant="destructive">
            <AlertTitle>올바른 작업 번호가 아닙니다</AlertTitle>
            <AlertDescription>주소의 작업 번호는 숫자여야 합니다. 관리 화면의 작업 대기열에서 다시 열어 주세요.</AlertDescription>
          </Alert>
        ) : (
          <TrainJobDetail jobId={jobId} />
        )}
      </PageContainer>
    </>
  )
}
