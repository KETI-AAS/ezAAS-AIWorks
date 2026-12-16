// 대신된 판 안내(0289) — 옛 판 주소(/models/reg-N)를 열면 「새 판으로 대신되었다」 와 새 판 링크를 보인다. 순수 함수.
import { modelEntryId } from "./catalog-ids"
import { modelHref } from "./model-links"

export type SupersededNotice = { title: string; linkText: string; href: string; newEntryId: string }

/** 옛 판 번호 · 새 판 번호 → 안내 글과 새 판 주소. */
export function supersededNotice(oldVersionId: number, newVersionId: number): SupersededNotice {
  const newEntryId = modelEntryId(newVersionId)
  return {
    title: `이 버전(${modelEntryId(oldVersionId)})은 새 버전으로 바뀌었습니다.`, // 번호 뒤 조사(으로/로)는 숫자마다 달라 붙이지 않는다
    linkText: `새 버전 ${newEntryId} 보기`,
    href: modelHref(newVersionId),
    newEntryId,
  }
}
