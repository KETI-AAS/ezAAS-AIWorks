// 등록한 판을 뒤 시험에 넘기는 상태 파일. 일꾼이 새로 떠도 남는다. Playwright 가 비우는 outputDir 밖에 둔다.
import fs from "node:fs"
import path from "node:path"

export const STATE_FILE = path.resolve(__dirname, "..", "test-results", "state.json")

export type Saved = { version: number; title: string; url: string; problem?: string }
// trainRun 은 학습 작업이라 version 자리에 작업 번호를 둔다. trained 는 그 결과를 등록한 판.
export type Key = "normal" | "probability" | "noPackage" | "fixed" | "crash" | "trainRun" | "trained"

const read = (): Partial<Record<Key, Saved>> => (fs.existsSync(STATE_FILE) ? JSON.parse(fs.readFileSync(STATE_FILE, "utf8")) : {})

export function save(key: Key, value: Saved) {
  fs.mkdirSync(path.dirname(STATE_FILE), { recursive: true })
  fs.writeFileSync(STATE_FILE, JSON.stringify({ ...read(), [key]: value }, null, 2))
}

export function forget(key: Key) {
  const all = read()
  delete all[key]
  if (fs.existsSync(STATE_FILE)) fs.writeFileSync(STATE_FILE, JSON.stringify(all, null, 2))
}

/** 앞 시험이 남긴 것. 없으면 준비 실패로 드러낸다. */
export function need(key: Key): Saved {
  const got = read()[key]
  if (!got) throw new Error(`준비 실패: 앞 등록 시험의 결과(${key})가 ${STATE_FILE} 에 없다`)
  return got
}
