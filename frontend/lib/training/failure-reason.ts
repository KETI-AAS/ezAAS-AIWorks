// 실패한 학습의 프로그램 출력에서 사람이 읽을 까닭 한 줄(「입력 오류: …」)을 찾는다(카드 0371 · 검수 회차 2 의 2번).
import { getTrainRunLogs } from "@/lib/deploy-engine/client"

const MARK = "입력 오류:"
// ponytail: 한 번에 2000줄씩 열 번까지. 입력 거절은 앞쪽에 찍히므로 넉넉하다.
const MAX_PAGES = 10
// 실패 상태가 출력 줄보다 먼저 올 수 있다. 엔진이 아직 더 온다고 하면(finished=false) 잠깐 뒤 이어 읽는다.
const MAX_WAITS = 5

/** 기다림(시험에서 바꿔 끼운다) */
export const reasonClock = { sleep: () => new Promise<void>((done) => setTimeout(done, 3000)) }

/** 마지막 「입력 오류:」 줄. 없거나 출력을 못 읽으면 null. alive 가 거짓이 되면 그만 읽는다. */
export async function inputErrorLine(jobId: number, alive: () => boolean = () => true): Promise<string | null> {
  let after = 0
  let found: string | null = null
  for (let page = 0, waits = 0; page < MAX_PAGES && alive(); page++) {
    const r = await getTrainRunLogs(jobId, after).catch(() => null)
    if (r?.kind !== "ok") break
    for (const l of r.data.lines) {
      const text = l.text.trim()
      if (text.startsWith(MARK)) found = text
    }
    const next = r.data.lines.at(-1)?.seq ?? after
    const moved = next > after
    after = next
    if (r.data.more && moved) continue
    if (found !== null || r.data.finished !== false || waits++ >= MAX_WAITS) break
    await reasonClock.sleep()
  }
  return found
}
