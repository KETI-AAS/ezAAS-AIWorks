// 콘솔 오류 모으기와 브라우저 확인 창.
import type { ConsoleMessage, Dialog, Page } from "@playwright/test"

// 알려진 예외는 방문 통계와 탭 아이콘의 404 둘이다(시험 목록 「공통 규칙」). 늘릴 때는 목록부터 고친다.
const KNOWN_404: readonly string[] = ["/_vercel/insights/", "/favicon.ico"]

export type DialogChoice = "accept" | "dismiss"

export type Watch = {
  errors: () => string[]
  clear: () => void
  /** 다음 확인 창부터 받을지 거절할지. 기본은 받기. */
  answer: (choice: DialogChoice) => void
  dialogs: () => string[]
  /** 이 시험이 일부러 받는 거절 응답 하나. 같은 것이 두 번 오면 오류로 센다. */
  allowOnce: (status: number, path: string) => void
}

/** 서버가 보낸 조각이 제자리로 옮겨지기 전에는 같은 글이 숨은 사본까지 둘이다. 사본이 없어질 때까지 기다린다.
 * 「페이지를 찾을 수 없음」 화면은 사본이 끝까지 남는다. 그래서 상한을 넘으면 그냥 간다 — 둘로 잡히면 그 단언이 빨개진다. */
const settled = (page: Page) =>
  page.waitForFunction(() => !document.querySelector('div[hidden][id^="S:"]'), undefined, { timeout: 3_000 }).catch(() => undefined)

function settleAfterLoad(page: Page) {
  const goto = page.goto.bind(page)
  const reload = page.reload.bind(page)
  page.goto = async (...args) => {
    const response = await goto(...args)
    await settled(page)
    return response
  }
  page.reload = async (...args) => {
    const response = await reload(...args)
    await settled(page)
    return response
  }
}

export function watchPage(page: Page): Watch {
  settleAfterLoad(page)
  const errors: string[] = []
  const dialogs: string[] = []
  const allowed: { status: number; path: string }[] = []
  let choice: DialogChoice = "accept"
  page.on("console", (msg: ConsoleMessage) => {
    if (msg.type() !== "error") return
    const url = msg.location().url
    if (msg.text().includes("404") && KNOWN_404.some((k) => url.includes(k))) return
    const at = allowed.findIndex((a) => msg.text().includes(`status of ${a.status}`) && new URL(url).pathname === a.path)
    if (at >= 0) return void allowed.splice(at, 1)
    errors.push(`${msg.text()} @ ${url}`)
  })
  page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`))
  page.on("dialog", (d: Dialog) => {
    dialogs.push(`${d.type()}: ${d.message()}`)
    void (choice === "accept" ? d.accept() : d.dismiss()).catch(() => undefined)
  })
  return {
    errors: () => [...errors],
    clear: () => {
      errors.length = 0
      dialogs.length = 0
      allowed.length = 0
      choice = "accept"
    },
    answer: (next) => {
      choice = next
    },
    dialogs: () => [...dialogs],
    allowOnce: (status, path) => void allowed.push({ status, path }),
  }
}
