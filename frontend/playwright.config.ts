import { defineConfig } from "@playwright/test"

// 설치된 크롬을 머리 없이 쓴다. 브라우저를 내려받지 않는다.
//
// 서버 자리는 E2E_BASE_URL 로만 받는다. 없으면 실패한다 — 기본값으로 사람 PoC 화면(127.0.0.1:3000)에 가지 않게.
// 3000 은 E2E_ALLOW_3000=1 일 때만 쓴다.
//
// 예시(견본) 줄 · 표시를 짚는 시험(목록 · 홈 · 관리 · 예시 띠)은 예시 자료를 보이는 판에서만 맞는다 — 그 판은 NEXT_PUBLIC_REGISTRY_SHOW_SAMPLES=1 로 지어야 한다(lib/visibility.ts).
// 기본 판은 진짜 줄만 보이고 죽은 단추를 숨긴다.
//
// E2E_SERVE=start 면 playwright 가 미리 지어 둔 판(`pnpm build`)을 그 주소의 포트로 `next start` 해서 시험하고,
// 시험이 끝나면 끈다. 개발 서버(next dev)는 첫 요청마다 번역해 느리고(첫 화면 4.9초 · 첫 이동 끊김) 한 벌에 1 GB 를 쓴다.
// 서버 쪽 환경 변수(DE_API_URL · DE_BINDINGS · REGISTRY_* …)는 이 명령을 부른 환경에서 그대로 넘어간다.
// E2E_SERVE 가 없으면 이미 떠 있는 서버를 쓴다.
const base = process.env.E2E_BASE_URL?.trim() ?? ""
if (!base) throw new Error("E2E_BASE_URL 이 없다 — 시험할 서버 주소를 준다(기본 3000 은 사람 PoC 화면이라 쓰지 않는다)")
const url = new URL(base)
if (url.port === "3000" && process.env.E2E_ALLOW_3000 !== "1") {
  throw new Error("127.0.0.1:3000 은 사람 PoC 화면이다 — 다른 포트를 쓴다(꼭 써야 하면 E2E_ALLOW_3000=1)")
}
const serve = process.env.E2E_SERVE?.trim()
if (serve && serve !== "start") throw new Error(`E2E_SERVE 는 start 만 받는다(받은 값: ${serve})`)

export default defineConfig({
  testDir: "./e2e",
  workers: 1,
  timeout: 60_000,
  use: {
    baseURL: base,
    channel: "chrome",
    headless: true,
  },
  webServer:
    serve === "start"
      ? {
          command: `pnpm exec next start -H ${url.hostname} -p ${url.port || "80"}`,
          url: base,
          reuseExistingServer: false,
          timeout: 60_000,
          stdout: "pipe",
          stderr: "pipe",
        }
      : undefined,
})
