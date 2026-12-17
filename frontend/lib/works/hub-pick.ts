/**
 * 등록 첫 단계(Hub 목록 → AAS 트리 → 고르기)의 규칙. 순수하다 — React 도 견본 자료도 모른다.
 */
import type { AasEnvironment } from "@/lib/aas/aas-types"
import type { HubAnswer, HubEnvironment, HubItem, HubList, RegError } from "@/lib/data-source/contract"
import { ERROR_WORDS } from "@/lib/register/error-words"
import { koreanOr } from "@/lib/text/plain-issue"

/** 오류 답의 사람용 글. 아는 코드는 우리말 표의 문장, 아니면 우리말 글일 때만 그 글, 영어뿐이면 null(코드 · 영어 글은 화면에 내지 않는다). */
function hubMessage(error: RegError): string | null {
  if (Object.hasOwn(ERROR_WORDS, error.code)) return ERROR_WORDS[error.code].text
  return koreanOr(error.message, null)
}

/** 첫 단계가 뒤 단계로 넘기는 값. 등록 요청의 Hub 번호는 `item.instance_key`. */
export type PickedHub = { item: HubItem; environment: AasEnvironment }

/** message 는 답에 실려 온 사람용 글. 없으면 null. */
export type ListView =
  | { kind: "loading" }
  | { kind: "empty" }
  | { kind: "error"; message: string | null }
  | { kind: "ok"; items: HubItem[] }

export type TreeView =
  | { kind: "loading" }
  | { kind: "empty" }
  | { kind: "too_large" }
  | { kind: "error"; message: string | null }
  | { kind: "ok"; environment: AasEnvironment }

export function listViewOf(answer: HubAnswer<HubList>): ListView {
  if (answer.state === "error") return { kind: "error", message: hubMessage(answer.error) }
  if (answer.state !== "ok") return { kind: "error", message: null }
  return answer.data.items.length ? { kind: "ok", items: answer.data.items } : { kind: "empty" }
}

export function treeViewOf(answer: HubAnswer<HubEnvironment | null>): TreeView {
  if (answer.state === "error") return { kind: "error", message: hubMessage(answer.error) }
  if (answer.state !== "ok" || !answer.data) return { kind: "error", message: null }
  const { environment, environment_omitted } = answer.data
  if (environment_omitted === "too_large") return { kind: "too_large" }
  if (!environment?.submodels?.length) return { kind: "empty" }
  return { kind: "ok", environment: environment as AasEnvironment }
}

// 서브모델 종류는 두 가지 표기로 온다: 서비스의 줄임말과 계약 예시의 이름.
const DATASET_KINDS = ["AID", "AI Dataset"]
const MODEL_KINDS = ["AIMN", "AI ModelNameplate"]

/** 이 항목으로 등록을 이어 갈 수 없는 까닭. 이어 갈 수 있으면 null. */
export function blockReason(item: HubItem): string | null {
  const has = (kinds: string[]) => kinds.some((kind) => item.contains.includes(kind))
  if (!has(DATASET_KINDS) || !has(MODEL_KINDS)) return "모델과 데이터셋이 둘 다 있는 항목만 등록할 수 있어요."
  if (item.product_uri_missing === true) return "모델 명판에 URIOfTheProduct 값이 없어 등록할 수 없어요."
  return null
}

/** AAS 를 다 읽었고 막는 까닭이 없을 때만 고를 수 있다. */
export function pickedOf(item: HubItem, view: TreeView): PickedHub | null {
  if (view.kind !== "ok" || blockReason(item)) return null
  return { item, environment: view.environment }
}

/** 찾기 칸에 마지막으로 친 뒤 부르기까지 기다리는 시간. */
export const SEARCH_DELAY_MS = 300

/**
 * 잇따른 물음에서 마지막 것의 답만 전한다. 기다리는 동안 다시 부르면 앞 것은 나가지 않고,
 * 이미 나간 것의 답은 늦게 와도 버린다. 물음이 던지면(연결 끊김) 오류 답이 된다.
 */
export function latestOnly<A, T>(ask: (arg: A) => Promise<HubAnswer<T>>) {
  let turn = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  return {
    run(arg: A, delayMs: number, on: { start?: () => void; done: (answer: HubAnswer<T>) => void }) {
      const mine = ++turn
      clearTimeout(timer)
      timer = setTimeout(async () => {
        on.start?.()
        let answer: HubAnswer<T>
        try {
          answer = await ask(arg)
        } catch {
          answer = { state: "error", error: { status: 0, code: "hub.unreachable", message: "" } }
        }
        if (mine === turn) on.done(answer)
      }, delayMs)
    },
    cancel() {
      turn += 1
      clearTimeout(timer)
    },
  }
}
