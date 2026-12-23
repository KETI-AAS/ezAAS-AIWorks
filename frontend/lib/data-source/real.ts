/**
 * 실제 자료 어댑터. 읽는 물음은 RegistryEngine · DeployEngine 에서 읽고, 아직 붙이지 않은 물음은 「아직 없음」 을 답한다.
 *
 * 견본 모듈과 sample.ts 를 import 하지 않는다(그 안에 지어내는 함수가 있다).
 * 출처가 없는 칸은 지어내지 말고 null 로 둔다. 요청 때 읽는 물음은 먼저 `await connection()`(next build 때 뒷단을 부르지 않게).
 * 읽는 일 자체는 lib/data-source/real/ 아래에 있다 — 그 모듈은 next/server 를 부르지 않아 시험이 바로 불러 본다.
 * next/server 는 물음이 불릴 때 불러온다(이 파일만 불러 보는 시험이 Next 없이도 돌도록).
 */
import type { DataSource, Loaded } from "./contract"
import { realCatalog, realModel } from "./real/catalog"
import { realAasEdit, realDataset, realPair } from "./real/detail"
import { realInference } from "./real/inference-page"
import { realRegistration } from "./real/registration"
import { realTraining, realTrainRun } from "./real/training"

const unavailable = async <T>(): Promise<Loaded<T>> => ({ state: "unavailable" })

/** 뒷단을 읽는 물음 앞에 `await connection()` 을 둔다. */
const reading =
  <A extends unknown[], R>(read: (...args: A) => Promise<R>) =>
  async (...args: A): Promise<R> => {
    const { connection } = await import("next/server")
    await connection()
    return read(...args)
  }

export const real: DataSource = {
  staticIds: async () => [],
  catalog: reading(realCatalog),
  model: reading(realModel),
  dataset: reading(realDataset),
  pair: reading(realPair),
  aasEdit: reading(realAasEdit),
  inference: reading(realInference),
  // 등록하는 길(register)은 브라우저가 중계로 보내므로 없다. 등록 결과 주소가 읽는 길만 있다.
  registration: reading(realRegistration),
  myPage: unavailable,
  admin: unavailable,
  // Hub 셋은 real-hub.ts(그 파일이 next/server 를 직접 부르므로 물음이 불릴 때 불러온다)
  hub: async () => (await import("./real-hub")).hub(),
  hubItems: async (query) => (await import("./real-hub")).hubItems(query),
  hubEnvironment: async (key) => (await import("./real-hub")).hubEnvironment(key),
  training: reading(realTraining),
  trainRun: reading(realTrainRun),
  trainRegister: unavailable,
  concepts: unavailable,
}
