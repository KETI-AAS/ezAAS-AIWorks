import type { Framework } from "@/lib/data-source/contract"

/**
 * 프레임워크의 화면 이름. 화면 이름을 바꾸는 곳은 여기 하나다.
 * 계약의 Framework 는 글이고, 모르는 값은 서비스가 준 글 그대로 보인다.
 */
export function frameworkWord(value: Framework): string {
  return value
}
