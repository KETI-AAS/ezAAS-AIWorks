import { EntryNotFound } from "@/components/works/entry-not-found"

export default function NotFound() {
  return <EntryNotFound message="그 번호의 학습 데이터셋이 없어서 AAS를 고칠 수 없어요." href="/datasets" linkText="학습 데이터셋 목록으로" />
}
