import type { Metadata } from "next"

import { PageContainer, PageHeader } from "@/components/layout/page"
import { TrainRunStatus } from "@/components/deploy-engine/training/train-run-status"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"

export const metadata: Metadata = {
  title: "학습 작업",
  description: "시작한 학습의 상태와 결과를 다시 봅니다.",
}

export default async function TrainRunPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const jobId = /^\d+$/.test(id) ? Number(id) : null
  return (
    <>
      <PageHeader
        eyebrow="TRAINING JOB"
        width="medium"
        breadcrumb={[{ label: "AI 학습", href: "/training" }, { label: `학습 작업 ${id}` }]}
        title={`학습 작업 ${id}`}
        description="시작한 학습의 진행 상태와 결과를 봅니다. 화면을 닫아도 학습은 계속됩니다."
      />
      <PageContainer width="medium">
        {jobId === null ? (
          <Alert variant="destructive">
            <AlertTitle>올바른 작업 번호가 아닙니다</AlertTitle>
            <AlertDescription>주소의 작업 번호는 숫자여야 합니다. 알림 종이나 관리 화면에서 작업을 다시 열어 주세요.</AlertDescription>
          </Alert>
        ) : (
          <TrainRunStatus jobId={jobId} />
        )}
      </PageContainer>
    </>
  )
}
