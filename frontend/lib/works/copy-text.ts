// registry 0295: 화면에서 글을 클립보드에 넣기. 한 곳.
// navigator.clipboard 는 보안 문맥(https · localhost · 127.0.0.1)에서만 있다. 서버 화면은 http + 사설 IP 라
// 브라우저가 주지 않는다. 그때는 숨긴 textarea 를 골라 document.execCommand("copy") 로 넣는다.
// 화면 코드는 navigator.clipboard 를 직접 부르지 말고 이 함수를 쓴다.

export type CopyOutcome = "clipboard" | "fallback" | "failed"

// 숨긴 textarea 로 복사한다. 동기로 돈다 — 클릭의 사용자 활성이 살아 있어야 execCommand 가 통한다.
function copyViaTextarea(text: string): boolean {
  const d: Document | undefined = typeof document !== "undefined" ? document : undefined
  if (!d || typeof d.execCommand !== "function" || !d.body) return false
  const before = d.activeElement as HTMLElement | null
  const ta = d.createElement("textarea")
  ta.value = text
  ta.setAttribute("readonly", "")
  ta.setAttribute("aria-hidden", "true")
  ta.style.position = "fixed"
  ta.style.top = "0"
  ta.style.left = "-9999px"
  ta.style.opacity = "0"
  d.body.appendChild(ta)
  try {
    ta.focus()
    ta.select()
    // textarea 는 값의 \r\n · \r 을 \n 으로 바꾼다 — 길이는 넣은 글이 아니라 textarea 값으로 잰다.
    const len = ta.value.length
    ta.setSelectionRange(0, len)
    // 빈 선택에도 execCommand 가 true 를 줄 수 있다 — 글 전체가 골라졌을 때만 복사한다(거짓 성공 막기).
    if (len === 0 || ta.selectionStart !== 0 || ta.selectionEnd !== len) return false
    return d.execCommand("copy") === true
  } catch {
    return false
  } finally {
    ta.remove()
    if (before && typeof before.focus === "function") before.focus()
  }
}

// 권한 물음 따위로 writeText 의 약속이 끝나지 않으면 「복사했어요」 도 「못 했어요」 도 영영 안 뜬다. 이만큼 기다리고 대체 길로 간다.
const CLIPBOARD_WAIT_MS = 1500

export async function copyText(text: string): Promise<CopyOutcome> {
  const clip = typeof navigator !== "undefined" ? navigator.clipboard : undefined
  // 함수가 없으면 await 없이 곧바로 대체 길로 간다.
  if (!clip || typeof clip.writeText !== "function") return copyViaTextarea(text) ? "fallback" : "failed"
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    await Promise.race([clip.writeText(text), new Promise<never>((_, reject) => (timer = setTimeout(reject, CLIPBOARD_WAIT_MS)))])
    return "clipboard"
  } catch {
    // 권한 거절 · 끝나지 않음 등. 대체 길을 한 번 더 해 본다.
    return copyViaTextarea(text) ? "fallback" : "failed"
  } finally {
    clearTimeout(timer)
  }
}

// 복사가 끝내 안 되면 글 자리를 골라 두어 사람이 Ctrl+C 로 복사하게 한다.
export function selectTextOf(el: Node | null): boolean {
  if (!el || typeof window === "undefined" || typeof window.getSelection !== "function") return false
  const sel = window.getSelection()
  if (!sel) return false
  try {
    sel.selectAllChildren(el)
    return true
  } catch {
    return false
  }
}
