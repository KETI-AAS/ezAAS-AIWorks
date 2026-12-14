// 저장소 루트 .env(AI Works 설정 한 파일)를 읽어 환경 변수로 넣은 뒤 next 를 띄운다.
// 이미 셸에 있는 값이 이긴다(process.loadEnvFile 은 덮어쓰지 않는다). 루트 .env 가 없으면 그대로 띄운다.
// 쓰임: node scripts/with-root-env.mjs dev -p 3100
import { spawn } from "node:child_process"
import { existsSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const frontend = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const rootEnv = path.resolve(frontend, "..", ".env")
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv)

const nextBin = path.join(frontend, "node_modules", "next", "dist", "bin", "next")
const child = spawn(process.execPath, [nextBin, ...process.argv.slice(2)], { stdio: "inherit", env: process.env })
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => child.kill(sig))
child.on("exit", (code, signal) => process.exit(signal ? 1 : (code ?? 0)))
