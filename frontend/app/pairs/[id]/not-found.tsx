import { EntryNotFound } from "@/components/registry/entry-not-found"

// AI 페어 상세(/pairs/[id])의 404 화면(0305). <title> 없음 — 탭 제목은 page.tsx 의 generateMetadata.
export default function PairNotFound() {
  return (
    <EntryNotFound
      testId="pair-not-found"
      message="이 주소의 AI 페어가 없습니다. 지워졌거나 번호가 잘못되었을 수 있습니다."
      href="/pairs"
      linkText="AI 페어 목록으로"
    />
  )
}
