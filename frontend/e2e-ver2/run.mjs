// 명령 하나: 켜기 → 비우기 → 시험 → 끄기 → 결과 표.
//   node run.mjs [--grep 글] [--keep] [--no-train]   (e2e-ver2 에서. 다른 폴더에서는 경로를 붙여 부른다)
// 끝 코드: 0 모두 통과 · 1 실패 있음(또는 스택 실패) · 2 안전 장치가 거절 · 3 메모리 부족
import { spawn } from "node:child_process"
import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { parseArgs } from "node:util"

const here = dirname(fileURLToPath(import.meta.url))
const { values } = parseArgs({
  options: { grep: { type: "string" }, keep: { type: "boolean" }, "no-train": { type: "boolean" } },
})

function setting(name) {
  if (process.env[name]) return process.env[name]
  const local = join(here, "stack", "local.json")
  const own = existsSync(local) ? JSON.parse(readFileSync(local, "utf8"))[name] : undefined
  if (own) return own
  const line = readFileSync(join(here, "stack", ".env.example"), "utf8").split(/\r?\n/).find((l) => l.startsWith(`${name}=`))
  return line ? line.slice(name.length + 1).trim() : ""
}

let interrupted = false
// 학습 시험과, 끝난 학습이 있어야 하는 시험
const TRAINING = /학\d\d |\[학습 뒤\]/
const exec = (command, args, options = {}) =>
  new Promise((resolve) => {
    const child = spawn(command, args, { stdio: "inherit", cwd: here, ...options })
    child.on("close", (code) => resolve(code ?? 1))
    child.on("error", (e) => (console.error(e.message), resolve(1)))
  })
const stack = (...action) =>
  exec("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", join(here, "stack", "stack.ps1"), ...action])
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => (interrupted = true))

async function test() {
  const config = join(here, "playwright.config.ts")
  const cli = join(here, "node_modules", "@playwright", "test", "cli.js")
  for (const file of [config, cli]) {
    if (!existsSync(file)) return (console.error(`시험을 돌릴 수 없다: 없음 ${file}`), { code: 1 })
  }
  const out = join(setting("E2E_WORK_DIR"), "playwright.json")
  mkdirSync(dirname(out), { recursive: true })
  rmSync(out, { force: true })
  const args = [cli, "test", "-c", config, "--reporter=list,json"]
  if (values.grep) args.push("--grep", values.grep)
  if (values["no-train"]) args.push("--grep-invert", TRAINING.source)
  const url = (port) => `http://127.0.0.1:${setting(port)}`
  const code = await exec(process.execPath, args, {
    env: {
      ...process.env,
      E2E_BASE: url("E2E_SCREEN_PORT"),
      E2E_REGISTRY_URL: url("E2E_REGISTRY_PORT"),
      E2E_ENGINE_URL: url("E2E_ENGINE_PORT"),
      E2E_DATASET_URL: url("E2E_DATASET_PORT"),
      PLAYWRIGHT_JSON_OUTPUT_NAME: out,
    },
  })
  return { code, report: existsSync(out) ? JSON.parse(readFileSync(out, "utf8")) : undefined }
}

function summarize(report) {
  const count = { passed: 0, failed: 0, pending: 0, skipped: 0, trainMs: 0 }
  const walk = (suite) => {
    for (const spec of suite.specs ?? []) {
      for (const t of spec.tests) {
        if (TRAINING.test(spec.title)) count.trainMs += t.results.reduce((sum, r) => sum + r.duration, 0)
        if (t.status === "skipped") count.skipped++
        else if (t.status === "unexpected") count.failed++
        else if (t.expectedStatus === "failed") count.pending++
        else count.passed++
      }
    }
    for (const child of suite.suites ?? []) walk(child)
  }
  for (const suite of report.suites) walk(suite)
  // 시험 밖 오류(설정 · 파일 읽기)도 실패로 센다
  count.failed += report.errors?.length ?? 0
  return count
}

const started = Date.now()
const seconds = () => Math.round((Date.now() - started) / 1000)
let result = { code: 1 }
// 비우기가 서비스를 새로 띄우므로 켜기는 바탕(컨테이너 · 틀 · 프록시)까지만
let code = await stack("up", "-NoApps")
if (code === 0) {
  try {
    code = await stack("reset")
    if (code === 0 && !interrupted) result = await test()
  } finally {
    if (!values.keep) await stack("down")
  }
}
if (code !== 0) process.exit(code)

const count = result.report ? summarize(result.report) : undefined
const modeFile = join(setting("E2E_WORK_DIR"), "llm-mode.txt")
const mode = existsSync(modeFile) ? readFileSync(modeFile, "utf8").trim() : "?"
console.log("\n--- 결과 ---")
if (count) {
  console.log(`통과 ${count.passed} · 실패 ${count.failed} · 고침 대기 ${count.pending} · 동료 확인(건너뜀) ${count.skipped}`)
  console.log(`걸린 초: 전체 ${seconds()} · 학습 제외 ${seconds() - Math.round(count.trainMs / 1000)}`)
} else {
  console.log(`시험 결과가 없다 · 걸린 초: 전체 ${seconds()}`)
}
console.log(`전처리 언어 모델: ${mode === "record" ? "실제(응답 녹음)" : mode === "replay" ? "녹음 재생" : "알 수 없음"}`)
process.exit(interrupted || !count || count.failed > 0 || result.code !== 0 ? 1 : 0)
