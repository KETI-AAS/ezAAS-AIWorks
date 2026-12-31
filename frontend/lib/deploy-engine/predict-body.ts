// 추론 요청 몸통을 만드는 한 곳. 보내는 쪽(client.ts predict)과 보내기 전에 크기를 재는 쪽(표 입력)이 같이 써서 어긋나지 않게 한다.
export const predictBody = (compositionId: number, rows: Record<string, unknown>[]) => JSON.stringify({ aas_composition_id: compositionId, rows })

/**
 * predictBody 의 UTF-8 바이트 수. 몸통을 통째로 만들지 않고 줄마다 더한다 —
 * 큰 표는 통째 글이 브라우저의 글 길이 상한을 넘어 화면이 멈출 수 있다.
 */
export function predictBodyBytes(compositionId: number, rows: Record<string, unknown>[]): number {
  const encoder = new TextEncoder()
  const size = (text: string) => encoder.encode(text).length
  return rows.reduce((sum, row) => sum + size(JSON.stringify(row)), size(predictBody(compositionId, [])) + Math.max(rows.length - 1, 0))
}
