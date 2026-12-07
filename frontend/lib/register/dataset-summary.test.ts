import { afterEach, describe, expect, it, vi } from "vitest"

import { inspectDataset } from "@/lib/register/client"
import { columnLine, parseSummary, statusNote, summaryLines } from "@/lib/register/dataset-summary"

const CSV = { format: "csv", size_bytes: 20, status: "read", rows: 1200, columns: 3, column_names: ["id", "온도"], column_types: ["integer", "number"], files: null }

describe("데이터셋 파일 요약(0234)", () => {
  afterEach(() => vi.unstubAllGlobals())

  it("행 · 열 · 형식 · 크기를 줄로, 열 이름은 한글 꼴 낱말과 남은 수로 옮긴다", () => {
    const s = parseSummary(CSV)!
    expect(summaryLines(s).map((l) => `${l.label}=${l.value}`).slice(0, 3)).toEqual(["행 수=1,200", "열 수=3", "파일 형식=CSV"])
    expect(columnLine(s)).toBe("id(정수) · 온도(실수) · 그 밖 1개")
    expect(statusNote(s)).toBeNull()
  })

  it("zip 은 파일 수 · 확장자별 · 라벨 파일을 보이고, 읽지 못한 꼴은 까닭 한 줄과 크기만 남는다", () => {
    const zip = parseSummary({ format: "zip", size_bytes: 9, status: "read", rows: null, files: { count: 3, by_extension: { jpg: 2, txt: 1 }, other: 0, has_label_file: false } })!
    expect(summaryLines(zip).map((l) => l.value).slice(0, 3)).toEqual(["3", "jpg 2 · txt 1", "이름으로는 찾지 못함"])
    const other = parseSummary({ format: "other", size_bytes: 9, status: "unsupported" })!
    expect(summaryLines(other).map((l) => l.label)).toEqual(["파일 형식", "크기"])
    expect(statusNote(other)).toContain("읽지 못합니다")
    expect(parseSummary({ format: "csv", status: "새 낱말" })).toBeNull()
  })

  it("고를 때는 요약만 받기 머리글을 붙여 올리기 길을 부른다", async () => {
    const fetched = vi.fn().mockResolvedValue(new Response(JSON.stringify({ summary: CSV }), { status: 200 }))
    vi.stubGlobal("fetch", fetched)
    const r = await inspectDataset(new File(["a"], "한.csv"))
    expect(fetched.mock.calls[0][0]).toBe("/api/dataset-uploads")
    expect(fetched.mock.calls[0][1].headers).toMatchObject({ "X-Dataset-Inspect-Only": "1", "X-File-Name": "%ED%95%9C.csv" })
    expect(r.ok && r.data?.rows).toBe(1200)
  })
})
