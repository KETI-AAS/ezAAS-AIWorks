// 등록이 앞서 업로드 검사에 실패한 같은 AAS 의 모델 버전을 대신했을 때의 한 줄(registry 0262, 순수).
// 사람이 무엇이 목록에서 빠졌는지 알게 한다. 대신하지 않았거나 옛 응답(칸 없음)이면 null.
export function supersededText(superseded: number | null | undefined): string | null {
  if (typeof superseded !== "number" || !Number.isInteger(superseded) || superseded <= 0) return null
  return `앞서 업로드 검사가 실패한 모델 버전 ${superseded} 을(를) 이 등록이 대신했습니다. 그 버전은 목록에 나오지 않고, 기록은 지우지 않았습니다.`
}
