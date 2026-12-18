// 학습 모델 내려받기. 화면 서버 길(app/api/training/runs/[id]/download/[kind]/route.ts)과 학습 결과 화면이 같이 쓴다.
// 이 파일은 환경 값 · 서버 전용 코드를 읽지 않는다(브라우저로 가는 코드에서도 불러온다).
// 모델 AASX 받기는 두지 않는다(사람 12-17 「일단은 이 기능은 필요없어」) — AASX 는 엔진 저장소에만 있다.
export type DownloadKind = "bundle"

export const DOWNLOAD_KINDS: readonly DownloadKind[] = ["bundle"]

const EXTENSION: Record<DownloadKind, string> = { bundle: "zip" }

export const MISSING_FILE = "엔진에 이 파일이 없어요"
export const DOWNLOAD_FAILED = "파일을 받지 못했어요. 잠시 뒤 다시 눌러 주세요."

/** 번호는 양의 정수 글(앞자리 0 없음 · 열 자리까지), 종류는 허용 목록 안만. 아니면 null. */
export function parseDownload(id: string, kind: string): { id: number; kind: DownloadKind } | null {
  if (!/^[1-9]\d{0,9}$/.test(id)) return null
  if (!DOWNLOAD_KINDS.includes(kind as DownloadKind)) return null
  return { id: Number(id), kind: kind as DownloadKind }
}

/** 화면 서버 길의 주소. 브라우저는 엔진이 아니라 이 주소만 부른다. */
export const downloadUrl = (id: number, kind: DownloadKind) => `/api/training/runs/${id}/download/${kind}`

/** 내려받는 이름(우리말). */
export const downloadName = (id: number, kind: DownloadKind) => `학습-${id}-모델.${EXTENSION[kind]}`

/** 우리말 이름을 못 읽는 곳을 위한 아스키 이름. */
export const asciiName = (id: number, kind: DownloadKind) => `train-${id}-model.${EXTENSION[kind]}`

// RFC 5987 의 attr-char 밖은 모두 %XX 로 쓴다(encodeURIComponent 가 남기는 ' ( ) * 도 쓴다).
const encode5987 = (s: string) => encodeURIComponent(s).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)

/** Content-Disposition 값: 아스키 이름 + RFC 5987 우리말 이름. */
export function contentDisposition(id: number, kind: DownloadKind): string {
  return `attachment; filename="${asciiName(id, kind)}"; filename*=UTF-8''${encode5987(downloadName(id, kind))}`
}

export type DownloadAnswer = { ok: true; blob: Blob; name: string } | { ok: false; message: string }

/** 화면 서버 길에서 파일을 받는다. 없으면(404) 「엔진에 이 파일이 없어요」, 그 밖의 실패는 한 문장. 영어 글은 보이지 않는다. */
export async function requestDownload(ask: typeof fetch, id: number, kind: DownloadKind): Promise<DownloadAnswer> {
  try {
    const res = await ask(downloadUrl(id, kind), { cache: "no-store" })
    if (res.status === 404) return { ok: false, message: MISSING_FILE }
    if (!res.ok) return { ok: false, message: DOWNLOAD_FAILED }
    return { ok: true, blob: await res.blob(), name: downloadName(id, kind) }
  } catch {
    return { ok: false, message: DOWNLOAD_FAILED }
  }
}

/** 받은 파일을 브라우저의 내려받기로 넘긴다. 주소 해제는 다음 그림 틀로 미룬다(바로 풀면 일부 브라우저가 받기를 놓친다). */
export function saveBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = name
  a.rel = "noopener"
  document.body.appendChild(a)
  a.click()
  a.remove()
  requestAnimationFrame(() => URL.revokeObjectURL(url))
}
