import { EntryNotFound } from "@/components/registry/entry-not-found"

// 데이터셋 상세(/datasets/[id])의 404 화면(0305). <title> 없음 — 탭 제목은 page.tsx 의 generateMetadata.
export default function DatasetNotFound() {
  return (
    <EntryNotFound
      testId="dataset-not-found"
      message="이 주소의 데이터셋이 없습니다. 지워졌거나 번호가 잘못되었을 수 있습니다."
      href="/datasets"
      linkText="데이터셋 목록으로"
    />
  )
}
