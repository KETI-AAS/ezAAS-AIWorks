/**
 * 올린 원본 파일의 지문 — 브라우저에서 sha256 을 구해 앞 12 글자만 만든 학습 데이터의 이름 끝에 붙인다(` · f1a2b3c4d5e6`).
 * DatasetEngine 의 만들기 요청에는 이름 말고 자유로 쓸 칸이 없어서 이름에 싣는다. 나중에 AI 엔진 목록에서 이름 끝을 읽어 같은 파일로 만든 것을 찾는다.
 * 지문을 구하지 못하면(보안 연결이 아니라 crypto.subtle 이 없는 경우 등) null — 이름은 그대로 두고 다시 쓰기는 하지 않는다.
 */
const TAIL = / · f([0-9a-f]{12})$/
export const FINGERPRINT_LENGTH = 12

/** 파일 내용의 sha256(16진 64글자). 못 구하면 null. */
export async function fingerprintOf(file: Pick<Blob, "arrayBuffer">): Promise<string | null> {
  try {
    const subtle = globalThis.crypto?.subtle
    if (!subtle) return null
    const digest = await subtle.digest("SHA-256", await file.arrayBuffer())
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("")
  } catch {
    return null
  }
}

/** 이름 끝에 붙이는 짧은 지문(앞 12 글자). */
export const shortFingerprint = (hex: string): string => hex.slice(0, FINGERPRINT_LENGTH)

/** 학습 데이터 이름에 지문을 붙인다. 지문이 없으면 이름 그대로. */
export const nameWithFingerprint = (name: string, hex: string | null): string => (hex ? `${name} · f${shortFingerprint(hex)}` : name)

/** 이름 끝에서 지문을 읽는다. 없으면 null. */
export const fingerprintFromName = (name: string | null | undefined): string | null => TAIL.exec(name ?? "")?.[1] ?? null
