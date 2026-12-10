// registry 0299 — 기준 입력 자동 채움(첫 줄 · 계약 칸만 · 등록 묶음 출처만). 칸 이름 · 값은 지어낸 것만 쓴다.
import { describe, expect, it } from "vitest"

import { baselineCaption, baselineFill, isUntouched, whenSampleRows } from "./baseline-fill"
import type { InputField } from "./contract"
import type { SampleRows } from "./sample-notes"

const inputs: InputField[] = [
  { name: "alpha", dtype: "float", required: true },
  { name: "beta", dtype: "float", required: true },
]
const ref = (over: Partial<SampleRows> = {}): SampleRows => ({
  rows: [
    { alpha: "1.5", beta: "2" },
    { alpha: "9", beta: "9" },
  ],
  note: "등록 때 담은 기준 입력 2줄 중 첫 줄",
  origin: "reference",
  ...over,
})

describe("baselineFill", () => {
  it("등록 묶음의 기준 입력은 첫 줄 하나만, 계약 입력 칸만으로 채운다", () => {
    const filled = baselineFill(inputs, ref({ rows: [{ alpha: "1.5", beta: "2", label: "x" }, { alpha: "9", beta: "9" }] }))
    expect(filled).toEqual([{ alpha: "1.5", beta: "2" }])
  })

  it("개발 견본 CSV(origin sample)는 채우지 않는다 — 예전처럼 단추로만", () => {
    expect(baselineFill(inputs, ref({ origin: "sample" }))).toBeNull()
  })

  it("기준 입력이 없거나 읽지 못하면(unavailable) 채우지 않는다 — 거짓 값 0", () => {
    expect(baselineFill(inputs, ref({ rows: [], unavailable: "등록 때 기준 입력이 담기지 않았습니다" }))).toBeNull()
  })

  it("칸이 계약과 어긋나면(missing · wrongType) 채우지 않는다", () => {
    expect(baselineFill(inputs, ref({ rows: [], missing: ["beta"] }))).toBeNull()
    expect(baselineFill(inputs, ref({ rows: [], wrongType: ["alpha"] }))).toBeNull()
  })

  it("줄이 하나도 없으면 채우지 않는다", () => {
    expect(baselineFill(inputs, ref({ rows: [] }))).toBeNull()
  })
})

describe("isUntouched", () => {
  it("처음의 빈 줄 하나만 손대지 않은 것으로 본다 — 사람이 친 값 · 여러 줄은 덮지 않는다", () => {
    expect(isUntouched([{ alpha: "", beta: "" }])).toBe(true)
    expect(isUntouched([{ alpha: "3", beta: "" }])).toBe(false)
    expect(isUntouched([{ alpha: "", beta: "" }, { alpha: "", beta: "" }])).toBe(false)
  })
})

describe("baselineCaption", () => {
  it("학습으로 생긴 뒤 판이 출발 판의 것을 받았으면 그 판을 밝힌다 · 「데이터셋 첫 줄」 이라 단정하지 않는다", () => {
    expect(baselineCaption(ref({ note: "등록 때 담은 기준 입력" }))).toBe("등록 때 담은 기준 입력 — 입력 표에 채웠습니다")
    const later = baselineCaption(ref({ note: "등록 때 담은 기준 입력", readFrom: 3 }))
    expect(later).toBe("등록 때 담은 기준 입력 · 출발 버전 3 의 것 — 입력 표에 채웠습니다")
    expect(later).not.toContain("데이터셋 첫 줄")
  })
})

describe("서버가 넘긴 thenable 기다리기(3400 12-10 · then 이 undefined)", () => {
  // React 가 서버 컴포넌트의 프로미스를 클라이언트에 줄 때의 꼴: then(ok, err) 는 부르지만 새 프로미스를 돌려주지 않는다.
  const flight = <T,>(settle: { value?: T; error?: unknown }): PromiseLike<T> =>
    ({
      then(ok?: (v: T) => unknown, err?: (e: unknown) => unknown) {
        queueMicrotask(() => ("error" in settle ? err?.(settle.error) : ok?.(settle.value as T)))
        return undefined
      },
    }) as unknown as PromiseLike<T>

  it("옛 꼴(then().catch())은 이 thenable 에서 던진다 — 고친 까닭", () => {
    const t = flight({ value: 1 }) as unknown as { then(f: () => void): { catch(g: () => void): void } }
    expect(() => t.then(() => {}).catch(() => {})).toThrow(TypeError)
  })
  it("whenSampleRows 는 던지지 않고 값을 넘긴다", async () => {
    const got: number[] = []
    await expect(whenSampleRows(flight({ value: 7 }), (v) => got.push(v))).resolves.toBeUndefined()
    expect(got).toEqual([7])
  })
  it("거절 · onRows 가 던짐도 삼킨다", async () => {
    const seen: unknown[] = []
    await expect(whenSampleRows(flight<number>({ error: new Error("읽기 실패") }), (v) => seen.push(v))).resolves.toBeUndefined()
    expect(seen).toEqual([])
    await expect(
      whenSampleRows(flight({ value: 1 }), () => {
        throw new Error("채우기 실패")
      }),
    ).resolves.toBeUndefined()
  })
  it("진짜 프로미스도 그대로", async () => {
    const got: string[] = []
    await whenSampleRows(Promise.resolve("a"), (v) => got.push(v))
    expect(got).toEqual(["a"])
  })
})
