import type { Metadata } from "next"


export const metadata: Metadata = {
  title: "마이페이지 · AI Works",
  description: "내 데이터로 완료한 AI 추가 학습 기록을 확인합니다.",
}

export default function Page() {
  return (
    <main className="mx-auto w-full max-w-[1200px] px-4 py-10 md:px-8">
      <h1 className="text-3xl font-bold tracking-tight">내 데이터로 학습한 AI</h1>
      <p className="mt-3 text-muted-foreground">학습 이력 목록을 조회할 수 없습니다.</p>
    </main>
  )
}
