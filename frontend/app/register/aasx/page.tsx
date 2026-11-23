import type { Metadata } from "next"

import { AasxRegistration } from "@/components/register/aasx-registration"

export const metadata: Metadata = {
  title: "AI 자산 등록 — AI Model Registry",
  description: "AASX 와 모델 묶음을 올려 레지스트리에 등록하고, 모델 올리기 검사의 판정을 봅니다.",
}

export default function RegisterPage() {
  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-8 md:px-8 md:py-10">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight md:text-[28px]">AI 자산 등록</h1>
        <p className="text-[15.5px] leading-relaxed text-muted-foreground">
          AASX 를 먼저 올려 미리 보고, 모델 묶음과 함께 등록합니다.
        </p>
      </header>
      <AasxRegistration />
    </div>
  )
}
