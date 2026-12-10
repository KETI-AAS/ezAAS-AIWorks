import { EntryNotFound } from "@/components/registry/entry-not-found"

// 모델 AAS 수정(/models/[id]/aas/edit)의 404 화면(0305). 등록 서버에 연결되어 있으면 이 페이지는 늘 404 다 —
// 기록이 없어서가 아니라 등록된 AAS 를 고쳐 저장하는 길이 없어서. 그래서 상세의 「모델 판이 없습니다」 글(../../not-found.tsx)을 쓰지 않는다.
// 주의: 저장소 .gitignore 의 `models/` 가 이 폴더도 덮는다 — 이 파일은 `git add -f` 로 추적한다.
export default function ModelAasEditNotFound() {
  return (
    <EntryNotFound
      testId="model-aas-edit-not-found"
      message="이 주소에서 고칠 수 있는 AAS 가 없습니다. 등록된 모델의 AAS 를 고쳐 저장하는 길은 아직 없습니다."
      href="/models"
      linkText="모델 목록으로"
    />
  )
}
