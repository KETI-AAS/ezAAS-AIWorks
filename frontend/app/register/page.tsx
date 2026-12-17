import { CatalogLoadError } from "@/components/registry-engine/registry/catalog-load-error"
import type { Metadata } from "next"

import { RegisterWorkflow } from "@/components/registry-engine/register/register-workflow"
import { isRegistryEngineLive } from "@/lib/config"

export const metadata: Metadata = {
  title: "AI 자산 등록",
  description:
    "ezAAS Model Hub에서 작성한 Instance를 가져와 모델 · 데이터 파일을 붙여 AI 자산으로 등록합니다.",
}

// 연결 여부(REGISTRY_ENGINE_URL)를 요청 때 읽는다. 빌드 때 굳으면 주소를 바꿔도 화면이 따라오지 않는다.
export const dynamic = "force-dynamic"

export default function RegisterPage() {
  if (!isRegistryEngineLive()) return <CatalogLoadError title="AI 자산 등록을 시작할 수 없습니다" message="RegistryEngine 연결 설정이 필요합니다." />
  return (
    <main className="mx-auto flex w-full max-w-[1600px] flex-col gap-7 px-4 py-8 md:px-8">
      <RegisterWorkflow />
    </main>
  )
}
