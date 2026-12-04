// 학습 잡의 프로그램 출력 줄 가짜(fake-engine.mjs 가 부른다). 모두 지어낸 견본이다(실제 엔진 값이 아니다).
// 계약 꼴만 흉내 낸다: GET /train-runs/{id}/logs?after&limit · GET /train-runs/{id}/events?log=true&log_after (SSE log · end).
// 못 보는 것: 실제 엔진의 상한 계산(머리 · 꼬리 · 바이트) · 상태 흐름(log=false).
//   61 도는 잡   CatBoost 손실 줄 + 진행 줄. 줄 흐름의 첫 연결을 중간에 끊는다. 다 내면 끝난다.
//   62 생략 잡   앞 줄 · 엔진 생략 줄 · 뒤 줄(truncated · dropped_lines). 끝난 잡
//   63 지워진 잡 expired · 줄 0

const AT = "2026-12-04T01:00:00Z"
const row = (seq, text, origin = "container") => ({ seq, at: AT, attempt: 1, origin, text })

// 학습 이미지가 찍는 두 꼴(CatBoost 반복 · 손실 줄 · 진행 줄). 몇 줄은 영어 · 긴 줄이다.
function catboostLine(seq) {
  const i = seq * 20
  if (seq % 10 === 0) return row(seq, `단계 ${i}/2400 · 체크포인트 ${i}`)
  if (seq % 33 === 0) return row(seq, `Warning: ${"very_long_token_without_spaces_".repeat(8)}end`)
  const loss = (0.09 / Math.sqrt(seq)).toFixed(7)
  return row(seq, `${i}:\tlearn: ${loss}\ttest: ${loss}\tbest: ${loss} (${i})\ttotal: ${seq * 52}ms\tremaining: ${Math.max(0, 120 - seq)}s`)
}

export const LIVE_TOTAL = 120
const LIVE_BACKLOG = 40
const BATCH = 10
const TICK_MS = 250

const OMITTED = [row(1, "── 시도 1 시작 ──", "engine"), row(2, "0:\tlearn: 0.0900000"), row(3, "── 출력이 상한을 넘어 가운데를 생략한다 ──", "engine"), row(900, "2380:\tlearn: 0.0040000"), row(901, "단계 2400/2400 · 체크포인트 2400")]

const fresh = () => ({ made: LIVE_BACKLOG, dropped: false, logReads: [], streams: [] })
let live = fresh()
const liveLines = () => Array.from({ length: live.made }, (_, i) => catboostLine(i + 1))
const liveDone = () => live.made >= LIVE_TOTAL

function book(id) {
  if (id === 61) return { lines: liveLines(), finished: liveDone(), truncated: false, dropped_lines: 0, expired: false }
  if (id === 62) return { lines: OMITTED, finished: true, truncated: true, dropped_lines: 896, expired: false }
  if (id === 63) return { lines: [], finished: true, truncated: false, dropped_lines: 0, expired: true }
  return null
}

function stream(res, id, after) {
  res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" })
  const first = id === 61 && !live.dropped
  let cursor = after
  let sent = 0
  const timer = setInterval(() => {
    if (id === 61 && !liveDone()) live.made = Math.min(LIVE_TOTAL, live.made + BATCH)
    const b = book(id)
    const next = b.lines.filter((l) => l.seq > cursor)
    if (next.length > 0) {
      cursor = next[next.length - 1].seq
      res.write(`event: log\nid: 1.${cursor}\ndata: ${JSON.stringify({ lines: next, scope: "all", truncated: b.truncated, dropped_lines: b.dropped_lines })}\n\n`)
      sent += 1
    }
    // 첫 연결은 두 번 보낸 뒤 끊는다 — 화면이 마지막 순번부터 다시 잇는지 본다. 끊긴 사이에도 줄은 는다.
    if (first && sent >= 2) {
      live.dropped = true
      live.made = Math.min(LIVE_TOTAL, live.made + BATCH * 2)
      clearInterval(timer)
      res.destroy()
      return
    }
    if (b.finished && !b.lines.some((l) => l.seq > cursor)) {
      clearInterval(timer)
      res.end("event: end\ndata: {}\n\n")
    }
  }, TICK_MS)
  res.on("close", () => clearInterval(timer))
}

// 맡은 길이면 답하고 true.
export function trainOutput(req, res, send) {
  const url = new URL(req.url ?? "/", "http://fake")
  // 시험이 직접 부르는 길: 처음 상태로 되돌리기 · 화면이 부른 순번 보기.
  if (url.pathname === "/__train-output/reset") {
    live = fresh()
    send(200, {})
    return true
  }
  if (url.pathname === "/__train-output/calls") {
    send(200, { logReads: live.logReads, streams: live.streams, dropped: live.dropped })
    return true
  }
  const m = /^\/train-runs\/(\d+)(\/logs|\/events|\/report)?$/.exec(url.pathname)
  if (!m) return false
  const id = Number(m[1])
  const b = book(id)
  if (!b) return false
  if (m[2] === "/logs") {
    const after = Number(url.searchParams.get("after") ?? 0)
    const limit = Number(url.searchParams.get("limit") ?? 500)
    if (id === 61) live.logReads.push(after)
    const rest = b.lines.filter((l) => l.seq > after)
    const lines = rest.slice(0, limit)
    send(200, { job_id: id, kind: "train", scope: "all", lines, next_after: lines.length ? lines[lines.length - 1].seq : after, more: rest.length > lines.length, finished: b.finished, truncated: b.truncated, dropped_lines: b.dropped_lines, expired: b.expired })
    return true
  }
  if (m[2] === "/events") {
    if (url.searchParams.get("log") !== "true") {
      // 상태 흐름은 흉내 내지 않는다 — 화면은 3초 간격 다시 읽기로 간다.
      send(404, { error: { code: "http.404", message: "Not Found" } })
      return true
    }
    const after = Number(url.searchParams.get("log_after") ?? 0)
    if (id === 61) live.streams.push(after)
    stream(res, id, after)
    return true
  }
  if (m[2] === "/report") {
    const events = [
      { train_run_event_id: 1, from_status: null, to_status: "queued", reason: "submitted", detail: null, created_at: AT, train_run_id: id },
      { train_run_event_id: 2, from_status: "queued", to_status: "running", reason: "claimed", detail: { attempt: 1, worker_id: "train-w1" }, created_at: AT, train_run_id: id },
    ]
    if (b.finished) events.push({ train_run_event_id: 3, from_status: "running", to_status: "succeeded", reason: "succeeded", detail: null, created_at: AT, train_run_id: id })
    send(200, {
      run: { train_run_id: id, status: b.finished ? "succeeded" : "running" },
      recipe: { algorithm: "catboost", problem_type: "regression" },
      result: null,
      model_file: b.finished ? { file_state: "present", file_name: "학습한 모델", size_bytes: 1234, content_hash: "0123456789abcdef", found_by: "key_rule", purged_at: null } : null,
      events,
      container: null,
      log: null,
    })
    return true
  }
  send(200, { job_id: id, kind: "train", status: b.finished ? "succeeded" : "running", processed: b.finished ? 2400 : live.made * 20, total: 2400, attempt: 1, max_attempts: 3, restarted: false, silent_seconds: 0, error: null, provenance: b.finished ? "real" : null })
  return true
}
