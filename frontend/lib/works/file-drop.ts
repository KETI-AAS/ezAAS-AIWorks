// 파일 올리는 칸 공통 규칙(끌어다 놓기 · 눌러서 고르기). 화면 없이 도는 부분만 둔다 — 그리는 쪽은 components/works/file-drop.tsx.
// 고르기와 끌어다 놓기가 같은 길(takeFiles)을 지나야 두 방법의 검사가 어긋나지 않는다.

export const DROP_HINT = "끌어다 놓거나 눌러서 고르기"
export const DROP_NOW = "여기에 놓으세요"

type Named = { name: string; type: string }

/** accept 문자열(".csv,text/csv,image/*")을 조각으로 나눈다. 비어 있으면 모든 파일. */
export const acceptTokens = (accept?: string | null): string[] =>
  (accept ?? "")
    .split(",")
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean)

/**
 * 확장자 · 정확한 mime · 와일드카드(image/*) 중 하나라도 맞으면 받는다.
 * Windows 는 .csv 를 application/vnd.ms-excel 로, .cbm 은 빈 type 으로 주므로 확장자만 맞아도 받는다.
 */
export function acceptsFile(file: Named, accept?: string | null): boolean {
  const tokens = acceptTokens(accept)
  if (!tokens.length) return true
  const name = file.name.toLowerCase()
  const type = (file.type ?? "").toLowerCase()
  return tokens.some((t) => {
    if (t.startsWith(".")) return name.endsWith(t)
    if (t.endsWith("/*")) return type.startsWith(t.slice(0, -1))
    return type === t
  })
}

/**
 * 사람이 읽는 형식 이름(「CSV」 · 「그림」). 확장자는 점을 떼고 대문자로, image/* 는 「그림」.
 * 정확한 mime(text/csv)은 확장자와 같은 뜻이라 보이지 않는다 — 화면에 영어 코드를 내지 않는다.
 */
export const allowedText = (accept?: string | null): string => {
  const names = acceptTokens(accept).flatMap((t) => (t.startsWith(".") ? [t.slice(1).toUpperCase()] : t === "image/*" ? ["그림"] : []))
  return [...new Set(names)].join(" · ")
}

export const rejectMessage = (accept?: string | null): string => {
  const names = allowedText(accept)
  return `이 형식은 올릴 수 없어요${names ? ` — ${names} 파일만 올릴 수 있어요` : ""}`
}

export type Picked<F> = { accepted: F[]; rejected: F[] }

/** 받은 파일들을 accept 로 가르고, multiple 이 아니면 받은 것 중 첫 하나만 남긴다. */
export function pickFiles<F extends Named>(files: ArrayLike<F> | null | undefined, opts: { accept?: string | null; multiple?: boolean } = {}): Picked<F> {
  const all = Array.from(files ?? [])
  const accepted = all.filter((f) => acceptsFile(f, opts.accept))
  const rejected = all.filter((f) => !acceptsFile(f, opts.accept))
  return { accepted: opts.multiple ? accepted : accepted.slice(0, 1), rejected }
}

export type TakeOptions<F> = {
  accept?: string | null
  multiple?: boolean
  disabled?: boolean
  onFiles: (files: F[]) => void
  /** 화면이 이미 쓰는 오류 길이 있으면 그리로(받지 못한 파일 · 기본 안내 글). 없으면 칸이 안내를 직접 보인다. */
  onReject?: (rejected: F[], message: string) => void
  /** 칸이 직접 보이는 안내를 바꾼다(없애려면 null). */
  onMessage?: (message: string | null) => void
}

/**
 * 고르기 · 끌어다 놓기가 함께 지나는 길. 받은 파일이 있으면 onFiles, 하나도 못 받으면 오류 길로 알린다 — 조용히 버리지 않는다.
 * 돌려주는 값은 onFiles 에 넘긴 파일 수.
 */
export function takeFiles<F extends Named>(files: ArrayLike<F> | null | undefined, o: TakeOptions<F>): number {
  if (o.disabled) return 0
  const { accepted, rejected } = pickFiles(files, o)
  if (!accepted.length) {
    if (rejected.length) {
      const message = rejectMessage(o.accept)
      if (o.onReject) o.onReject(rejected, message)
      else o.onMessage?.(message)
    }
    return 0
  }
  o.onMessage?.(null)
  o.onFiles(accepted)
  return accepted.length
}

/** 끌고 오는 것이 파일인가(글자 선택을 끌 때는 칸을 밝히지 않는다). */
export const hasFiles = (dt: { types?: ArrayLike<string> | null } | null | undefined): boolean => Array.from(dt?.types ?? []).includes("Files")

// ---- 칸 밖에 떨어뜨린 파일이 브라우저를 다른 쪽으로 보내지 않게 하는 창 단위 보호

type Target = { addEventListener: (type: string, fn: (e: any) => void) => void; removeEventListener: (type: string, fn: (e: any) => void) => void }

const DROP_BOX = "[data-file-drop]"
let guards = 0
let release: (() => void) | null = null

/**
 * 칸이 하나라도 떠 있는 동안 창에서 dragover · drop 의 기본 동작(파일 열기)을 막는다. 칸이 여러 개여도 한 번만 걸고, 마지막 칸이 사라질 때 푼다.
 * 칸 밖에서는 놓을 수 없다는 커서(dropEffect none)를 보인다. 돌려주는 함수는 이 칸 몫을 거둔다.
 */
export function guardStrayDrops(target: Target): () => void {
  if (guards === 0) {
    const stop = (e: any) => {
      if (!hasFiles(e.dataTransfer)) return
      e.preventDefault()
      if (e.type === "dragover" && e.dataTransfer && !(e.target as any)?.closest?.(DROP_BOX)) e.dataTransfer.dropEffect = "none"
    }
    target.addEventListener("dragover", stop)
    target.addEventListener("drop", stop)
    release = () => {
      target.removeEventListener("dragover", stop)
      target.removeEventListener("drop", stop)
    }
  }
  guards += 1
  let done = false
  return () => {
    if (done) return
    done = true
    guards -= 1
    if (guards === 0) {
      release?.()
      release = null
    }
  }
}

/** 시험용: 지금 걸린 보호 수. */
export const strayGuardCount = () => guards
