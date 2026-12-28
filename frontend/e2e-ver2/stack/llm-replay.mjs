// 언어 모델 앞의 작은 서버. record: 실제 주소로 넘기고 답을 저장. replay: 저장한 답만 낸다.
// 요청의 해시(방법 · 경로 · 본문)가 없으면 501 로 실패한다. 다른 답을 지어내지 않는다.
import { createHash } from "node:crypto"
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import http from "node:http"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { parseArgs } from "node:util"

const { values } = parseArgs({
  options: { port: { type: "string" }, mode: { type: "string" }, upstream: { type: "string" }, dir: { type: "string" } },
})
if (!["record", "replay"].includes(values.mode)) throw new Error("--mode record|replay")
const dir = values.dir || join(dirname(fileURLToPath(import.meta.url)), "llm-recordings")
mkdirSync(dir, { recursive: true })

const send = (res, status, type, body) => {
  res.writeHead(status, { "content-type": type })
  res.end(body)
}

function forward(req, body, file, res) {
  const url = new URL(req.url, values.upstream)
  const out = http.request(url, { method: req.method, headers: { "content-type": "application/json", "content-length": body.length } }, (up) => {
    const parts = []
    up.on("data", (d) => parts.push(d))
    up.on("end", () => {
      const answer = Buffer.concat(parts)
      const type = up.headers["content-type"] || "application/json"
      if (up.statusCode === 200) writeFileSync(file, JSON.stringify({ path: req.url, type, body: answer.toString("utf8") }))
      console.log(`record ${up.statusCode} ${req.method} ${req.url} ${file.slice(-69, -5).slice(0, 12)}`)
      send(res, up.statusCode, type, answer)
    })
  })
  out.on("error", (e) => send(res, 502, "text/plain", `upstream: ${e.message}`))
  out.end(body)
}

http
  .createServer((req, res) => {
    if (req.url === "/health") return send(res, 200, "application/json", JSON.stringify({ mode: values.mode }))
    const parts = []
    req.on("data", (d) => parts.push(d))
    req.on("end", () => {
      const body = Buffer.concat(parts)
      const hash = createHash("sha256").update(`${req.method} ${req.url}\n`).update(body).digest("hex")
      const file = join(dir, `${hash}.json`)
      if (values.mode === "record") return forward(req, body, file, res)
      if (!existsSync(file)) {
        console.log(`miss ${req.method} ${req.url} ${hash.slice(0, 12)}`)
        return send(res, 501, "text/plain", `no recording for ${hash}`)
      }
      const saved = JSON.parse(readFileSync(file, "utf8"))
      console.log(`replay ${req.method} ${req.url} ${hash.slice(0, 12)}`)
      send(res, 200, saved.type, saved.body)
    })
  })
  .listen(Number(values.port), "127.0.0.1")
