// 시험 전용. 화면 문구 표 · 학습 결과 칸 목록과 맞대는 DE 계약 문서를 읽는다.
//
// 엔진 작업 사본(`docs/DE-API-계약.md`)이 아니라 `frontend/de-contract.ref` 에 적힌 엔진 커밋의 문서를 `git show` 로 읽는다.
// 그래야 같은 Registry 판은 언제 돌려도 같은 결과다(11-10 리뷰: 작업 사본을 읽어 엔진 체크아웃이 움직이면 고정 판의 시험이 바뀜).
// 엔진 계약이 나아가면 그 문구 · 칸을 더하는 같은 합침에서 ref 를 올린다.
//
// DE_CONTRACT_DOC 를 주면 그 파일을 읽는다(엔진 가지의 새 계약을 미리 맞대 볼 때만).
// DE_REPO 를 주면 그 엔진 리포에서 ref 를 찾는다(기본: git 공통 폴더 기준 D:\AAS-DeployEngine\repository).
//
// 읽기는 묶음 시작에 한 번이다(vitest.global-setup.ts 가 loadDeContract 를 불러 provide). 시험 파일은 readDeContract 로
// 그 값을 받는다. 예전에는 시험 파일 넷이 저마다 git 을 두 번 띄워, PC 가 바쁠 때 따로 0.2초인 시험이 5초 상한을
// 넘었다(train-contract 12.6초 · 19.2초 — 0127 증거 · 11-28 문 기록). 넘겨받은 값이 없으면(묶음 시작 읽기 실패 · 설정 밖) 그 자리에서 읽는다.
import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"
import path from "node:path"

import { inject } from "vitest"

export type DeContract = { text: string; source: string }

declare module "vitest" {
  export interface ProvidedContext {
    deContract: DeContract
  }
}

const FRONTEND = path.resolve(__dirname, "../..")

/** 이 Registry 판이 맞추는 엔진 커밋(40자). */
export function deContractRef(): string {
  const ref = readFileSync(path.join(FRONTEND, "de-contract.ref"), "utf-8").trim()
  if (!/^[0-9a-f]{40}$/.test(ref)) throw new Error(`de-contract.ref 가 40자 커밋 해시가 아니다: ${ref}`)
  return ref
}

function engineRepo(): string {
  if (process.env.DE_REPO) return process.env.DE_REPO
  const common = execFileSync("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], {
    cwd: FRONTEND,
    encoding: "utf-8",
  }).trim()
  return path.resolve(common, "../../AAS-DeployEngine/repository")
}

/** 계약 문서 본문. 어디서 읽었는지(`source`)도 돌려준다 — 실패 문구에 싣는다. 묶음 시작에 읽어 둔 것을 먼저 쓴다. */
export function readDeContract(): DeContract {
  return inject("deContract") ?? loadDeContract()
}

/** 계약 문서를 지금 읽는다(git 두 번). 묶음 시작(vitest.global-setup.ts)에서 부른다. */
export function loadDeContract(): DeContract {
  const doc = process.env.DE_CONTRACT_DOC
  if (doc) return { text: readFileSync(doc, "utf-8"), source: doc }
  const ref = deContractRef()
  const repo = engineRepo()
  const text = execFileSync("git", ["-C", repo, "show", `${ref}:docs/DE-API-계약.md`], {
    encoding: "utf-8",
    maxBuffer: 32 * 1024 * 1024,
  })
  return { text, source: `${repo}@${ref.slice(0, 12)}:docs/DE-API-계약.md` }
}
