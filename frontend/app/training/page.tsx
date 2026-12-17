import Link from "next/link"
import { CatalogLoadError } from "@/components/registry-engine/registry/catalog-load-error"
import { isRegistryEngineLive } from "@/lib/config"
import type { Metadata } from "next"


export const metadata: Metadata = {
  title: "AI 학습",
  description:
    "제조 현장의 레거시 데이터를 AAS 기반 열 맞추기와 자동 전처리를 통해 AI 모델에 학습시키는 통합 워크플로입니다.",
}

export const dynamic = "force-dynamic"

export default function TrainingPage() {
  if (!isRegistryEngineLive()) {
    return <CatalogLoadError title="학습을 시작할 수 없습니다" message="RegistryEngine 연결 설정이 필요합니다." />
  }
  return (
    <main className="mx-auto flex w-full max-w-[1400px] flex-col items-start gap-5 px-4 py-10 md:px-8">
      <h1 className="text-4xl font-bold tracking-tight">우리 현장에 맞는 AI를 만들어요</h1>
      <p className="text-lg text-muted-foreground">기존 AI 모델에 내 데이터를 추가로 학습시켜 새로운 모델을 만들어 보세요.</p>
      <Link href="/training/start" className="rounded-lg bg-primary px-5 py-3 font-semibold text-primary-foreground">모델 선택</Link>
    </main>
  )
}
