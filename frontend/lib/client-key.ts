// registry 0288: 브라우저에서 도는 코드가 쓰는 중복 막이 열쇠(Idempotency-Key) 만들기. 한 곳.
// crypto.randomUUID 는 보안 문맥(https · localhost · 127.0.0.1)에서만 있다. 서버 화면은 http + 사설 IP 라
// 브라우저가 이 함수를 주지 않는다. crypto.getRandomValues 는 보안 문맥이 아니어도 있다.
// 엔진은 이 열쇠를 1~200 자 문자열이면 받는다(UUID 꼴이 아니어도 된다). 화면 코드(use client · 훅)는
// crypto.randomUUID 를 직접 부르지 말고 이 함수를 쓴다. 서버(Node) 쪽 lib/request-id.ts 는 해당 없다.

const HEX = Array.from({ length: 256 }, (_, i) => (i + 0x100).toString(16).slice(1))

// RFC 4122 v4 꼴(8-4-4-4-12). 16 바이트 중 6번째 윗 4 비트 = 4(버전), 8번째 윗 2 비트 = 10(변형).
function uuidV4From(bytes: Uint8Array): string {
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const h = Array.from(bytes, (b) => HEX[b])
  return `${h.slice(0, 4).join("")}-${h.slice(4, 6).join("")}-${h.slice(6, 8).join("")}-${h.slice(8, 10).join("")}-${h.slice(10, 16).join("")}`
}

export function newClientKey(): string {
  const c: Crypto | undefined = typeof crypto !== "undefined" ? crypto : undefined
  if (c && typeof c.randomUUID === "function") return c.randomUUID()
  if (c && typeof c.getRandomValues === "function") return uuidV4From(c.getRandomValues(new Uint8Array(16)))
  // 마지막 길: 암호용 난수가 아니다. 중복 막이 열쇠로는 충분하다(길이 ≤ 200).
  return `k-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
}
