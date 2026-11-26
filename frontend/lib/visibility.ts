// 화면에 보일 것의 표시값 — 한 곳에서만 켜고 끈다(사람 11-25: 「진짜만 보이고 죽은 단추는 숨김」).
//
// SHOW_SAMPLE_DATA: 예시(견본 시드) 카드 · 숫자 · 표. 끄면 목록 · 홈 · 관리에는 진짜 등록 줄만 보이고, 진짜가 없으면 빈 상태 안내 글이 나온다.
// SHOW_INACTIVE_ACTIONS: 눌러도 아무 일 없는 단추(즐겨찾기 · 내려받기 · 관리의 등록 · 승인 · 삭제 …). 끄면 그 자리에서 사라진다.
// 두 값 모두 기능이 생기면 true 로 되돌린다. 9월 판 부품 · 견본 자료 파일은 지우지 않고 보이는 것만 거른다.
// 환경 변수는 시험용이다(예시 줄을 짚는 e2e 가 켠다). 빌드 때 값이 박히므로 켜려면 다시 지어야 한다.
export const SHOW_SAMPLE_DATA = process.env.NEXT_PUBLIC_REGISTRY_SHOW_SAMPLES === "1"
export const SHOW_INACTIVE_ACTIONS = process.env.NEXT_PUBLIC_REGISTRY_SHOW_INACTIVE_ACTIONS === "1"
