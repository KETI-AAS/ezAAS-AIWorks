import type { Metadata } from "next"

import { NotYet } from "@/components/works/not-yet"
import { Register } from "@/components/works/register"
import { dataSource } from "@/lib/data-source"
import { sourceKind } from "@/lib/data-source/fields"
import type { RegisterAsk, RegistrationView, RegResult } from "@/lib/data-source/contract"

export const metadata: Metadata = {
  title: "자산 등록 · AI Works",
  description: "Model Hub에 올린 항목에 실제 모델·데이터 파일을 연결해 등록하고, 자동 검증 후 바로 사용하세요.",
}

// 요청 때 Hub 목록을 읽는다. next build 판에서 빌드 때 목록이 굳지 않게 한다.
export const dynamic = "force-dynamic"

// 페이지 밖에 둔다 — 안에 두면 서버 함수가 이 함수를 붙잡아 브라우저로 보내려 한다.
const list = (q: string) => ({ q, includeDeleted: false, limit: 50, offset: 0 })
const NOT_WIRED: RegResult<RegistrationView> = { ok: false, error: { status: 0, code: "registration.not_wired", message: "" } }

export default async function RegisterPage() {
  const source = await dataSource()
  const hub = await source.hub()
  if (hub.state !== "ok") return <NotYet />

  // 화면이 브라우저에서 부르는 물음 셋. 누구나 부를 수 있는 끝점이라, 실제 자료를 채울 때 로그인 확인이 이 안에 있어야 한다.
  async function search(q: string) {
    "use server"
    return (await dataSource()).hubItems(list(String(q)))
  }
  async function tree(instanceKey: number) {
    "use server"
    return (await dataSource()).hubEnvironment(Number(instanceKey))
  }

  async function register(ask: RegisterAsk) {
    "use server"
    const source = await dataSource()
    return source.register ? source.register(ask) : NOT_WIRED
  }

  // register 서버 함수는 견본 출처에서만 쓴다. 실제 출처는 브라우저가 중계로 보낸다(파일이 서버 함수 몸통 1 MB 를 넘으므로).
  return <Register initial={await source.hubItems(list(""))} search={search} tree={tree} register={register} mode={sourceKind()} />
}
