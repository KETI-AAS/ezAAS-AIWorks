import { beforeEach, expect, test, vi } from "vitest"

// 등록 서비스 읽기는 가짜로 막는다 — 이 PC 의 사람 스택(8102)으로 새지 않게.
const getCatalogModel = vi.fn()
vi.mock("@/lib/registry/catalog", () => ({ getCatalogModel: (v: number) => getCatalogModel(v) }))

import { GET } from "./route"

const call = (id: string) => GET(new Request(`http://x/api/aas-hyperparameters/${id}`), { params: Promise.resolve({ versionId: id }) })

const ENV = {
  submodels: [
    {
      modelType: "Submodel",
      idShort: "AIModelNameplate",
      submodelElements: [
        {
          modelType: "SubmodelElementCollection",
          idShort: "AITypeSpecificInformation",
          value: [{ modelType: "SubmodelElementCollection", idShort: "Hyperparameter", value: [{ modelType: "Property", idShort: "Hyperparameter", value: "depth=4, iterations=300" }] }],
        },
      ],
    },
  ],
}

beforeEach(() => {
  getCatalogModel.mockReset()
})

test("그 판 AAS 의 학습 설정 줄만 돌려주고 AAS 전체는 보내지 않는다", async () => {
  getCatalogModel.mockResolvedValue({ kind: "ok", data: { environment: ENV } })
  const res = await call("80")
  expect(getCatalogModel).toHaveBeenCalledWith(80)
  expect(res.headers.get("cache-control")).toBe("no-store")
  const body = await res.json()
  expect(body).toEqual({
    ai_model_version_id: 80,
    kind: "found",
    values: { depth: "4", iterations: "300" },
    from: "AIModelNameplate / AITypeSpecificInformation / Hyperparameter / Hyperparameter",
    skipped: 0,
  })
})

test("등록 서비스에 없거나 닿지 못하면 200 으로 까닭을 준다 · 번호 꼴이 틀리면 부르지 않고 400", async () => {
  getCatalogModel.mockResolvedValue({ kind: "unreachable" })
  expect(await (await call("5")).json()).toEqual({ ai_model_version_id: 5, kind: "none", reason: "등록 서비스에 닿지 못해 엔진 기본값으로 채웠습니다." })
  getCatalogModel.mockResolvedValue({ kind: "not_found" })
  expect((await (await call("6")).json()).reason).toBe("등록 서비스에 이 모델 버전이 없어 엔진 기본값으로 채웠습니다.")
  getCatalogModel.mockClear()
  const bad = await call("0")
  expect(bad.status).toBe(400)
  expect(getCatalogModel).not.toHaveBeenCalled()
})
