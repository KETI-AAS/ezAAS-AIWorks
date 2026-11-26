import type { Metadata } from "next"

import { RegisterWorkflow } from "@/components/register/register-workflow"

export const metadata: Metadata = {
  title: "AI 자산 등록 — AAS AIWorks",
  description:
    "AAS 허브에서 모델을 가져오면 데이터셋과 모델 정보를 자동으로 나누어 읽고 등록합니다.",
}

export default function RegisterPage() {
  return (
    <div className="flex flex-col">
      {/* Page header */}
      <section className="border-b border-border bg-muted/30 px-4 py-8 md:px-8 md:py-10">
        <div className="mx-auto flex max-w-5xl xl:max-w-6xl flex-col gap-2">
          <h1 className="text-2xl font-semibold tracking-tight md:text-3xl xl:whitespace-nowrap">
            AI 자산 등록
          </h1>
          <p className="text-sm leading-relaxed text-muted-foreground md:text-base xl:whitespace-nowrap">
            AAS 허브에서 모델을 가져오면 데이터셋과 모델 정보를 자동으로 읽습니다.
          </p>
        </div>
      </section>

      {/* Workflow */}
      <div className="mx-auto w-full max-w-5xl xl:max-w-6xl px-4 py-8 md:px-8 md:py-10">
        <RegisterWorkflow />
      </div>
    </div>
  )
}
