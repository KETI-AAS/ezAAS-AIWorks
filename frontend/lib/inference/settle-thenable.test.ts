import { describe, expect, it } from "vitest"
import { settleThenable } from "./settle-thenable"

const flush = () => new Promise((r) => setTimeout(r, 0))

describe("settleThenable(검수 73)", () => {
  it("then() 이 아무것도 돌려주지 않는 React thenable 도 터지지 않고 값을 넘긴다", async () => {
    const got: number[] = []
    const thenable = {
      then(ok: (v: number) => void) {
        ok(7)
        return undefined
      },
    } as unknown as PromiseLike<number>
    expect(() => settleThenable(thenable, (v) => got.push(v))).not.toThrow()
    await flush()
    expect(got).toEqual([7])
  })

  it("거부된 약속은 값을 넘기지 않고 조용히 끝난다", async () => {
    const got: number[] = []
    settleThenable(Promise.reject(new Error("x")), (v: number) => got.push(v))
    await flush()
    expect(got).toEqual([])
  })

  it("null · undefined 는 아무것도 하지 않는다", () => {
    expect(() => settleThenable(null, () => undefined)).not.toThrow()
    expect(() => settleThenable(undefined, () => undefined)).not.toThrow()
  })
})
