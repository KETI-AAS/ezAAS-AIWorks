// 구조 시험(0279): 행위자 · 서버 사이 비밀 머리글 이름은 actor-header.ts 한 곳에만 있다.
// 새 중계가 이름을 직접 써서(또는 forward 목록에 넣어서) 이 길을 우회하면 여기서 실패한다.
import { readdirSync, readFileSync } from "node:fs"
import path from "node:path"

import { expect, test } from "vitest"

const ROOT = path.resolve(__dirname, "..", "..")
const NAMES = /["'`]x-(actor-user-id|aiworks-relay-token)["'`]/i

function sources(dir: string): string[] {
  const out: string[] = []
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) {
      if (e.name === "node_modules" || e.name === ".next") continue
      out.push(...sources(p))
    } else if (/\.(ts|tsx)$/.test(e.name) && !/\.test\.tsx?$/.test(e.name)) {
      out.push(p)
    }
  }
  return out
}

test("행위자 · 서버 사이 비밀 머리글 이름 글자는 lib/registry/actor-header.ts 밖의 서버 코드에 없다", () => {
  const files = [...sources(path.join(ROOT, "app")), ...sources(path.join(ROOT, "lib")), ...sources(path.join(ROOT, "components")), ...sources(path.join(ROOT, "hooks"))]
  expect(files.length).toBeGreaterThan(30) // 파일을 실제로 읽는다
  const helper = path.join(ROOT, "lib", "registry", "actor-header.ts")
  const offenders = files.filter((f) => f !== helper && NAMES.test(readFileSync(f, "utf8"))).map((f) => path.relative(ROOT, f))
  expect(offenders).toEqual([])
})

test("이 시험이 잡는 글자꼴을 확인한다(헬퍼에는 있다)", () => {
  expect(NAMES.test(readFileSync(path.join(ROOT, "lib", "registry", "actor-header.ts"), "utf8"))).toBe(true)
})
