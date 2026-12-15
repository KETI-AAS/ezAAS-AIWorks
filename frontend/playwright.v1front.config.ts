import { defineConfig } from "@playwright/test"

// 팀 v1 화면(3200, start-v1front.ps1 이 띄움)을 우리 뒷단 위에서 헤드리스로 걷는 시험(registry 0267).
// v1 화면 코드는 고치지 않는다 — 시험은 이 가지(feat/v1front-0267)에만 있다.
// 주소는 V1_BASE 로만 받는다. 3100(사람 스택) · 3000 은 받지 않는다.
const base = process.env.V1_BASE?.trim() ?? ""
if (!base) throw new Error("V1_BASE 가 없다 — v1 화면 주소(예: http://127.0.0.1:3200)를 준다")
const port = new URL(base).port
if (port === "3100" || port === "3000") throw new Error(`${base} 는 사람 화면이다 — v1 시험 스택(3200)을 준다`)

export default defineConfig({
  testDir: "./e2e-v1front",
  workers: 1,
  timeout: 20 * 60_000,
  reporter: [["list"]],
  use: {
    baseURL: base,
    channel: "chrome",
    headless: true,
  },
})
