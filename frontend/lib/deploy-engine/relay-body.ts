// 출처: develop 535096b frontend/lib/deploy-engine/relay-body.ts
// 중계가 브라우저 본문을 읽는 법. React 없음.
// DeployEngine 자신의 상한은 25 MB 다. 중계의 상한은 그보다 조금 높은 26 MB 로 두어, 정상 요청은 DeployEngine 이 판정하고
// 그보다 훨씬 큰 것만 중계가 메모리에 올리기 전에 막는다.
export const RELAY_MAX_BODY_BYTES = 26 * 1024 * 1024

export type BodyRead = { ok: true; body: Uint8Array<ArrayBuffer> } | { ok: false }

// Content-Length 가 상한을 넘으면 읽지 않고 거절한다. 머리글이 없거나 거짓이어도 읽는 동안 세어 넘으면 멈춘다.
export async function readBodyLimited(request: Request, max = RELAY_MAX_BODY_BYTES): Promise<BodyRead> {
  const declared = Number(request.headers.get("content-length"))
  if (Number.isFinite(declared) && declared > max) return { ok: false }
  if (!request.body) return { ok: true, body: new Uint8Array(0) }

  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.byteLength
    if (total > max) {
      await reader.cancel().catch(() => undefined)
      return { ok: false }
    }
    chunks.push(value)
  }
  const body = new Uint8Array(total)
  let at = 0
  for (const c of chunks) {
    body.set(c, at)
    at += c.byteLength
  }
  return { ok: true, body }
}
