import { EntryNotFound } from "@/components/works/entry-not-found"

export default function NotFound() {
  return <EntryNotFound message="그 번호의 AI 모델이 없어요." href="/models" linkText="AI 모델 목록으로" />
}
