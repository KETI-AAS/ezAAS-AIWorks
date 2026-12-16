/**
 * 실제 자료 어댑터. 아직 비어 있다 — 모든 물음에 「아직 없음」 을 답한다.
 *
 * 채울 때: 견본 모듈과 sample.ts 를 import 하지 않는다(그 안에 지어내는 함수가 있다).
 * 출처가 없는 칸은 지어내지 말고 null 로 둔다. 요청 때 읽는 물음은 먼저 `await connection()`.
 */
import type { DataSource, Loaded } from "./contract"

const unavailable = async <T>(): Promise<Loaded<T>> => ({ state: "unavailable" })

export const real: DataSource = {
  staticIds: async () => [],
  catalog: unavailable,
  model: unavailable,
  dataset: unavailable,
  pair: unavailable,
  aasEdit: unavailable,
  inference: unavailable,
  myPage: unavailable,
  admin: unavailable,
  hub: unavailable,
  hubItems: unavailable,
  hubEnvironment: unavailable,
  training: unavailable,
  trainRun: unavailable,
  trainRegister: unavailable,
  concepts: unavailable,
}
