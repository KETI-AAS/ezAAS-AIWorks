import type { Metadata } from "next"

import { PageContainer, PageHeader } from "@/components/layout/page"
import { RegisterWorkflow } from "@/components/registry-engine/register/register-workflow"
import { isRegistryEngineLive } from "@/lib/config"

export const metadata: Metadata = {
  title: "AI 자산 등록",
  description:
    "ezAAS 허브에서 모델을 가져오거나 파일을 올리면 데이터셋 · 모델 정보를 자동으로 읽어 등록합니다.",
}

// 연결 여부(REGISTRY_ENGINE_URL)를 요청 때 읽는다. 빌드 때 굳으면 주소를 바꿔도 화면이 따라오지 않는다.
export const dynamic = "force-dynamic"

export default function RegisterPage() {
  return (
    <>
      <PageHeader
        eyebrow="REGISTER"
        width="medium"
        title="AI 자산 등록"
        description="ezAAS 허브에서 모델을 가져오거나 파일을 올리면 데이터셋 · 모델 정보를 자동으로 읽어 등록합니다."
      />
      <PageContainer width="medium">
        <RegisterWorkflow live={isRegistryEngineLive()} />
      </PageContainer>
    </>
  )
}
