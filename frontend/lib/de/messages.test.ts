import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"
import path from "node:path"

import { describe, expect, it } from "vitest"

import { KNOWN_CODES, messageForError, servingFailureMessage } from "./messages"

// 같은 PC 의 DE 리포 계약을 읽는다. 브라우저 시험도 같은 DE 를 쓴다. 파일이 없으면 실패한다(건너뛰지 않는다).
// 기본 자리는 git 공통 폴더(본 체크아웃의 .git) 기준이라 워크트리 안에서 돌려도 같은 파일을 가리킨다.
function defaultContractPath(): string {
  const common = execFileSync("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], {
    cwd: __dirname,
    encoding: "utf-8",
  }).trim()
  return path.resolve(common, "../../AAS-DeployEngine/repository/docs/DE-API-계약.md")
}
const CONTRACT = process.env.DE_CONTRACT_DOC ?? defaultContractPath()
const CODE = /`((?:agent|engine|inference|job|model_version|request|serving|training)\.[a-z_]+)`/g

// 계약에 있지만 문구가 필요 없다. agent.local_only 는 화면 경로에서 나지 않고, serving.error_code 는 응답 칸 이름이다
const NOT_ON_SCREEN = new Set(["agent.local_only", "serving.error_code"])
// 화면에서만 쓰는 코드(중계가 낸다)
const SCREEN_ONLY = new Set(["relay.not_allowed", "relay.de_unreachable"])

function codesInContract(): Set<string> {
  return new Set([...readFileSync(CONTRACT, "utf-8").matchAll(CODE)].map((m) => m[1]))
}

describe("DE 계약과 문구 표", () => {
  it("계약의 오류 코드는 전부 문구가 있다", () => {
    const inContract = codesInContract()
    expect(inContract.size).toBeGreaterThan(0)
    expect([...inContract].filter((c) => !KNOWN_CODES.has(c) && !NOT_ON_SCREEN.has(c)).sort()).toEqual([])
  })

  it("문구 표에 계약에서 사라진 코드가 없다", () => {
    const inContract = codesInContract()
    expect([...KNOWN_CODES].filter((c) => !inContract.has(c) && !SCREEN_ONLY.has(c)).sort()).toEqual([])
  })
})

describe("모델이 실패한 까닭", () => {
  it.each([
    ["agent.image_not_allowed", "허용 목록"],
    ["agent.start_failed", "띄우지 못했다"],
    ["agent.container_exited", "컨테이너가 끝났다"],
    ["agent.container_unhealthy", "상태 검사"],
    ["agent.container_gone", "사라졌다"],
    ["serving.wake_timeout", "제한 시간"],
  ])("%s 는 그 까닭을 말한다", (code, word) => {
    expect(servingFailureMessage(code)).toContain(word)
  })

  it("모르는 코드는 일반 문구로 숨기지 않고 코드를 그대로 보인다", () => {
    expect(servingFailureMessage("agent.made_up")).toContain("agent.made_up")
  })

  it("코드가 없으면 서버 오류로 지어내지 않고 까닭을 못 받았다고 말한다", () => {
    expect(servingFailureMessage(null)).toBe("실패 까닭을 받지 못했다.")
    expect(servingFailureMessage(undefined)).toBe("실패 까닭을 받지 못했다.")
  })

  it("식힘은 쉬는 것이 아니라 실패 뒤의 일이라고 말한다", () => {
    expect(messageForError("inference.model_cooling_down", 503)).toContain("실패")
  })
})
