import { defineConfig } from "@playwright/test"

// 설치된 크롬을 머리 없이 쓴다. 브라우저를 내려받지 않는다.
export default defineConfig({
  testDir: "./e2e",
  workers: 1,
  timeout: 60_000,
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000",
    channel: "chrome",
    headless: true,
  },
})
