import { EntryNotFound } from "@/components/works/entry-not-found"

export default function NotFound() {
  return <EntryNotFound message="그 번호의 AI Asset Pair가 없어요." href="/pairs" linkText="AI Asset Pair 목록으로" />
}
