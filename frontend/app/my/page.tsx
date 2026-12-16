import type { Metadata } from "next"

import { MyPage } from "@/components/works/my-page"
import { NotYet } from "@/components/works/not-yet"
import { dataSource } from "@/lib/data-source"

export const metadata: Metadata = {
  title: "마이페이지 · AI Works",
  description: "내 데이터로 완료한 AI 추가 학습 기록을 확인합니다.",
}

export default async function Page() {
  const my = await (await dataSource()).myPage()
  if (my.state !== "ok") return <NotYet />
  return <MyPage {...my.data} />
}
