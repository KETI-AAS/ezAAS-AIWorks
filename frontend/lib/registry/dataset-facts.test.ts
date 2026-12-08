import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import { RegisteredOverview } from "@/components/dataset/registered-dataset"
import { datasetItem, pairLine } from "@/lib/registry/catalog-fixtures"
import { toDataset } from "@/lib/registry/catalog-adapter"
import { parseDataset, parseDatasetDetail } from "@/lib/registry/catalog-parse"
import { datasetTiles, pairDatasetValues, sourceGroups, versionEntries } from "@/lib/registry/dataset-facts"

// 등록된 데이터셋 상세의 줄(0234): 파일 값이 먼저 · 다르면 AAS 값을 곁에 · 값 없는 줄은 만들지 않는다.
const detail = (over: Record<string, unknown> = {}) =>
  parseDatasetDetail({
    ...datasetItem(), visibility: null, pairs: [pairLine()], environment: null, environment_omitted: "missing",
    versions: [{ aid_version_id: 3, version: "1.0", created_at: "2026-12-07T01:00:00+00:00", records: null, columns: null, file_name: "a.csv", file_size_bytes: 2000, file_rows: 12 }],
    stored_file: { name: "a.csv", size_bytes: 2000, format: "csv", uri: "s3://aas-datasets/sha256/abc", uploaded_at: "2026-12-07T01:00:00+00:00" },
    dataset_file: { format: "csv", size_bytes: 2000, status: "read", rows: 12, columns: 7, column_names: ["a"], column_types: ["text"], files: null },
    boundary: { Temperature: "20C", Count: 3 },
    ...over,
  })!
const tile = (over: Record<string, unknown> = {}) => Object.fromEntries(datasetTiles(detail(over)).map((t) => [t.label, [t.value, t.hint]]))

describe("등록된 데이터셋 상세", () => {
  it("파일에서 온 값이 먼저이고, AAS 값이 다르면 곁에 적는다", () => {
    const t = tile()
    expect(t["전체 건수 (Records)"]).toEqual(["12", "AAS 에는 10,000"])
    expect(t["파일 형식 (Format)"]).toEqual(["CSV", "데이터셋 파일에서"])
    expect(t["저장 위치 (Storage)"][0]).toBe("Registry 저장소")
    expect(versionEntries(detail())[0].changes).toBe("a.csv · 2.0 KB · 12행")
  })

  it("타깃 열의 라벨 수를 파일에서 세어 보이고 AAS 와 다르면 곁에 적는다", () => {
    const dataset_file = { format: "csv", status: "read", rows: 12, labels: { column: "result", counts: { NG: 2, OK: 9, "": 1 } } }
    expect(detail({ dataset_file }).file_summary?.labels?.counts.map((c) => c.label)).toEqual(["OK", "NG", ""])
    expect(tile({ dataset_file })["라벨 수 (Classes)"]).toEqual(["3", "AAS 에는 2"])
  })

  it("목록 줄과 짝 상세의 건수 · 열 수 · 형식도 파일 값으로 채우고 출처를 붙인다", () => {
    const line = parseDataset({ ...datasetItem({ records: null, columns: null, file_format: null }), file_rows: 8265, file_columns: 6, file_type: "csv" })!
    expect([toDataset(line).totalSamples, toDataset(line).countFromFile, toDataset(line).storage.fileType]).toEqual(["8,265", true, "CSV"])
    expect(pairDatasetValues(detail({ records: null, columns: 9, file_format: null }))).toEqual({
      records: "12건 (데이터셋 파일에서)", columns: "7 (데이터셋 파일에서) · AAS 에는 9", format: "CSV (데이터셋 파일에서)",
    })
    expect(pairDatasetValues(null)).toEqual({ records: "—", columns: "—", format: "—" })
  })

  it("파일이 없으면 AAS 값만, 값이 없는 칸은 만들지 않는다", () => {
    const t = tile({ stored_file: undefined, dataset_file: undefined, records: null, label_classes: [], task_type: null, file_size_bytes: null })
    expect(Object.keys(t)).toEqual(["파일 형식 (Format)", "저장 위치 (Storage)"])
    expect(t["파일 형식 (Format)"]).toEqual(["CSV", "AAS 에서"])
    expect(t["저장 위치 (Storage)"][0]).toBe("저장된 파일 없음")
  })

  it("담당자 정보는 부서 · 담당자 · 이메일 · 역할이고 옛 열쇠 RoleOfContact 도 역할로 받는다", () => {
    const facts = (contact: Record<string, string>) => sourceGroups(detail({ contact })).find((g) => g.title === "담당자 정보")?.facts.map((f) => [f.label, f.value])
    expect(facts({ Department: "품질팀", NameOfContact: "김담당", Email: "a@example.com", RoleOfContactPerson: "role-code" })).toEqual(
      [["부서", "품질팀"], ["담당자", "김담당"], ["이메일", "a@example.com"], ["역할 (Role)", "role-code"]])
    expect(facts({ RoleOfContact: "old-role" })).toEqual([["역할 (Role)", "old-role"]])
  })

  it("데이터 종류는 올린 파일의 형식으로도 안다 — 둘 다 모르면 모름", () => {
    const line = (over: Record<string, unknown>) => toDataset(parseDataset({ ...datasetItem({ file_format: null }), ...over })!)
    expect([line({ file_type: "csv" }).dataType, line({ file_type: "csv" }).dataTypeUnknown]).toEqual(["정형 데이터", undefined])
    expect(line({ file_type: "png", file_format: "csv" }).dataType).toBe("이미지")
    expect(line({ file_type: "zip", file_format: "png" }).dataType).toBe("이미지")
    expect(line({}).dataTypeUnknown).toBe(true)
  })

  it("출처는 올린 기록 · AAS 출처 · 담당자 · 수집 조건(글 값만)이고, 개요에 나눔 · 내려받기 칸이 없다", () => {
    const groups = sourceGroups(detail())
    expect(groups.map((g) => g.title)).toEqual(["올린 기록", "AAS 에 적힌 출처", "담당자 정보", "수집 조건"])
    expect(groups[3].facts).toEqual([{ label: "Temperature", value: "20C" }])
    const html = renderToStaticMarkup(createElement(RegisteredOverview, { record: detail(), name: "AI4I 2020", visibility: null }))
    expect(html).toContain("s3://aas-datasets/sha256/abc")
    // 같은 값은 한 번만: 크기 · 형식 이름은 타일에만, 아래 요약은 열 이름만
    expect(html.split(">2.0 KB<")).toHaveLength(2) // 타일의 title 속성은 세지 않는다
    expect(html).not.toContain("행 수")
    expect(html).toContain("열 이름")
    for (const gone of ["학습/검증/시험", "나눈 비율", "내려받기", "즐겨찾기"]) expect(html).not.toContain(gone)
  })
})

// 0258: 데이터셋 상세 「저장 정보」 의 「주석 파일 (Annotation)」 줄 — 담긴 파일이면 받기 링크, 아니면 까닭
describe("주석 파일 줄", () => {
  const html = (annotation_file: unknown) =>
    renderToStaticMarkup(createElement(RegisteredOverview, { record: detail({ annotation_file }), name: "데이터셋", visibility: null }))

  it("담긴 파일이면 이름 · 꼴 · 크기와 그 판의 files/annotation 받기 링크", () => {
    const d = detail({ annotation_file: { name: "tmp-ann.xlsx", format: "xlsx", size_bytes: 2048, issue: null, download_version_id: 80 } })
    expect(d.annotation_file).toEqual({ name: "tmp-ann.xlsx", format: "xlsx", size_bytes: 2048, issue: null, download_version_id: 80 })
    const out = html({ name: "tmp-ann.xlsx", format: "xlsx", size_bytes: 2048, issue: null, download_version_id: 80 })
    expect(out).toContain("주석 파일 (Annotation)")
    expect(out).toContain('href="/api/model-registrations/80/files/annotation"')
    expect(out).toContain("tmp-ann.xlsx")
    expect(out).toContain("엑셀(xlsx) · 2.0 KB")
    expect(out).not.toContain("annotation-file-reason")
  })

  it("경로만 있고 담기지 않았으면 링크 없이 까닭 한 줄 · 알림 낱말은 한글로", () => {
    const out = html({ name: null, format: null, size_bytes: null, issue: "annotation_file_missing", download_version_id: null })
    expect(out).toContain("주석 파일 (Annotation)")
    expect(out).toContain("AAS 에 경로만 있고 파일은 담기지 않았습니다")
    expect(out).not.toContain("files/annotation")
    expect(out).not.toContain("annotation_file_missing")
  })

  it("담겼지만 읽지 못했으면 받기는 두고 읽기 알림을 한글로 · 묶인 등록이 없으면 받기 없음", () => {
    const out = html({ name: "a.bin", format: null, size_bytes: 10, issue: "annotation_format_unsupported", download_version_id: 7 })
    expect(out).toContain('href="/api/model-registrations/7/files/annotation"')
    expect(out).toContain("첨부 표의 형식(CSV · 엑셀이 아님)을 읽을 수 없습니다")
    expect(out).not.toContain("annotation_format_unsupported")
    const none = html({ name: "a.xlsx", format: "xlsx", size_bytes: 10, issue: null, download_version_id: null })
    expect(none).toContain("이 데이터셋에 묶인 등록이 없어 받을 수 없습니다")
    expect(none).not.toContain("files/annotation")
  })

  it("AAS 에 주석 파일 자리가 없으면 줄이 없다 · 모르는 꼴은 null", () => {
    expect(html(undefined)).not.toContain("주석 파일 (Annotation)")
    expect(detail({ annotation_file: { name: "x", format: "exe", size_bytes: 1, issue: null, download_version_id: 1 } }).annotation_file?.format).toBeNull()
  })
})
