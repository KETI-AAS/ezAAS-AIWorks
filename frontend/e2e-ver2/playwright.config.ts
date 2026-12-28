import { defineConfig } from "@playwright/test"

// 합본 화면 자동 시험(aiworks 0372). 시험 전용 스택의 화면 주소는 E2E_BASE 로만 받는다.
// 사람 · 다른 작업이 쓰는 화면에는 등록 · 추론이 들어가면 안 되므로 그 포트는 거절한다.
const base = process.env.E2E_BASE?.trim() ?? ""
if (!base) throw new Error("E2E_BASE 가 없다 — 시험 전용 화면 주소(예: http://127.0.0.1:3616)를 준다")
const FORBIDDEN = ["3604", "3605", "3606", "3100", "3000"]
if (FORBIDDEN.includes(new URL(base).port)) throw new Error(`${base} 는 시험에 쓸 수 없는 화면이다`)

export default defineConfig({
  testDir: "./specs",
  outputDir: "./test-results/out",
  workers: 1,
  retries: 0,
  timeout: 4 * 60_000,
  expect: { timeout: 10_000 },
  reporter: [["list"]],
  use: {
    baseURL: base,
    channel: "chrome",
    headless: true,
    viewport: { width: 1440, height: 900 },
    actionTimeout: 20_000,
    navigationTimeout: 60_000,
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
})
