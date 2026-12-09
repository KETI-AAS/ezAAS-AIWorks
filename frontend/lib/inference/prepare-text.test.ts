import { expect, test } from "vitest"

import { expectedTotalSeconds, prepareView, SLOW_NOTE } from "./prepare-text"

test("깨우는 중: 엔진 예상 초가 있으면 글에 넣고, 없으면 그 토막만 뺀다", () => {
  const wake = { code: "inference.model_waking", message: "엔진 글" }
  expect(prepareView({ ...wake, retryAfterSeconds: 8 }, 3).body).toBe("모델을 켜는 중입니다. 엔진 예상 약 8초 · 지난 시간 3초. 켜지면 저절로 다시 보냅니다.")
  expect(prepareView(wake, 3).body).toBe("모델을 켜는 중입니다. 지난 시간 3초. 켜지면 저절로 다시 보냅니다.")
  // 0 이나 숫자가 아닌 값은 예상 초로 보이지 않는다.
  expect(prepareView({ ...wake, retryAfterSeconds: 0 }, 3).body).not.toContain("예상")
})

test("끄는 중 글 · 60초 넘으면 오래 걸린다는 안내가 붙는다 · 엔진 글만 있는 다른 대기는 그대로", () => {
  const sleep = prepareView({ code: "inference.model_sleeping", message: "" }, 12)
  expect(sleep.body).toBe("모델을 끄는 중이라 끝난 뒤 다시 켭니다. 지난 시간 12초.")
  expect(sleep.slow).toBeNull()
  expect(prepareView({ code: "inference.model_waking", message: "" }, 61).slow).toBe(SLOW_NOTE)
  const other = prepareView({ code: "inference.model_cooling_down", message: "쉬는 중" }, 5)
  expect(other.body).toBe("쉬는 중")
  expect(other.elapsed).toBe("경과 5초")
})

test("전체 예상 초는 처음 받은 남은 시간에 지난 시간을 더해 고정하고, 뒤의 줄어든 값 대신 쓴다", () => {
  const wake = { code: "inference.model_waking", message: "", retryAfterSeconds: 20 }
  expect(expectedTotalSeconds(wake, 1.4)).toBe(21)
  expect(expectedTotalSeconds({ ...wake, retryAfterSeconds: undefined }, 1)).toBeNull()
  expect(expectedTotalSeconds({ ...wake, code: "inference.model_sleeping" }, 1)).toBeNull()
  expect(prepareView({ ...wake, retryAfterSeconds: 5 }, 18, false, 21).body).toContain("엔진 예상 약 21초 · 지난 시간 18초")
})
