import { EntryNotFound } from "@/components/registry/entry-not-found"

// 데이터셋 AAS 수정(/datasets/[id]/aas/edit)의 404 화면(0305). 등록 서버에 연결되어 있으면 이 페이지는 늘 404 다 —
// 기록이 없어서가 아니라 등록된 AAS 를 고쳐 저장하는 길이 없어서. 그래서 상세의 「없음」 글(../not-found.tsx)을 쓰지 않는다.
export default function DatasetAasEditNotFound() {
  return (
    <EntryNotFound
      testId="dataset-aas-edit-not-found"
      message="이 주소에서 고칠 수 있는 AAS 가 없습니다. 등록된 데이터셋의 AAS 를 고쳐 저장하는 길은 아직 없습니다."
      href="/datasets"
      linkText="데이터셋 목록으로"
    />
  )
}
