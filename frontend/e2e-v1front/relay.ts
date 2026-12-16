// 서버 사이 비밀(registry 0279)이 켜진 스택에서 대본이 등록 서비스를 직접 읽을 때 쓰는 머리글(registry 0282).
// 값은 환경 V1_RELAY_TOKEN 으로만 받는다 — 파일 · 출력 · V1_OUT 어디에도 쓰지 않는다. 비어 있으면 붙이지 않는다(검사가 꺼진 스택).
// 등록 서비스(V1_REG)로 가는 요청에만 붙인다. 엔진(V1_DEPLOY_ENGINE)은 다른 신뢰 영역이라 행위자 머리글만 간다.
export function directHeaders(url: string, actor: string): Record<string, string> {
  const headers: Record<string, string> = { "X-Actor-User-Id": actor }
  const token = process.env.V1_RELAY_TOKEN?.trim()
  const reg = process.env.V1_REG?.trim().replace(/\/+$/, "")
  if (token && reg && (url === reg || url.startsWith(`${reg}/`))) headers["X-Aiworks-Relay-Token"] = token
  return headers
}
