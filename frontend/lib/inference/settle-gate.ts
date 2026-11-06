// 잡 상태 읽기를 한 번에 하나만 돌리되, 도는 중에 들어온 요청을 잊지 않는다. React 없음.
// 다시 붙는 첫 읽기 중에 SSE end 가 오면 그 요청은 끝난 뒤에 한 번 더 돈다.
// pass 는 한 바퀴를 돌고, 더 읽을 필요가 없으면(끝났거나 멈춰야 하면) true 를 돌려준다.
export function createSettleGate(pass: (jobId: number, poll: boolean) => Promise<boolean>) {
  let running = false
  let queued: { jobId: number; poll: boolean } | null = null

  return async function trigger(jobId: number, poll: boolean): Promise<void> {
    if (running) {
      queued = { jobId, poll: poll || (queued?.poll ?? false) }
      return
    }
    running = true
    try {
      let next: { jobId: number; poll: boolean } | null = { jobId, poll }
      while (next) {
        const finished = await pass(next.jobId, next.poll)
        const again: { jobId: number; poll: boolean } | null = queued
        queued = null
        next = again && !finished ? again : null
      }
    } finally {
      running = false
      queued = null
    }
  }
}
