// 계약 문서 ↔ contract.ts ↔ 견본 어댑터. 의존 없음:  node --test scripts/contract.test.mjs
import assert from "node:assert/strict"
import { existsSync, readFileSync, statSync } from "node:fs"
import { registerHooks } from "node:module"
import { dirname, join, resolve } from "node:path"
import { test } from "node:test"
import { fileURLToPath, pathToFileURL } from "node:url"

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const read = (path) => readFileSync(path, "utf8").replaceAll("\r\n", "\n")

// node 24 는 .ts 를 그대로 읽는다. 모자란 것은 「@/」 와 확장자 없는 경로 풀이뿐이다.
registerHooks({
  resolve(spec, context, next) {
    let base = null
    if (spec.startsWith("@/")) base = join(root, spec.slice(2))
    else if (spec.startsWith(".") && context.parentURL?.startsWith("file:")) base = resolve(dirname(fileURLToPath(context.parentURL)), spec)
    if (base)
      for (const c of [`${base}.ts`, join(base, "index.ts")])
        if (existsSync(c) && statSync(c).isFile()) return { url: pathToFileURL(c).href, shortCircuit: true }
    return next(spec, context)
  },
})

test("contract.ts 는 계약-타입.md 의 ts 블록을 글자 그대로 담는다", () => {
  const blocks = [...read(join(root, "../contracts/screen-data/계약-타입.md")).matchAll(/^```ts\n([\s\S]*?)^```$/gm)]
  assert.equal(blocks.length, 1)
  const contract = read(join(root, "lib/data-source/contract.ts"))
  const head = contract.slice(0, blocks[0][1].length)
  assert.equal(head, blocks[0][1])
})

test("견본 어댑터가 내는 모델 · 데이터셋 · 짝은 계약 꼴이다", async () => {
  const { sample } = await import(pathToFileURL(join(root, "lib/data-source/sample.ts")).href)
  const { models, datasets, pairs } = (await sample.catalog()).data
  assert.deepEqual([models.length, datasets.length, pairs.length], [5, 4, 5])

  const tasks = ["Object Detection", "Segmentation", "Classification", "OCR", "Anomaly Detection", "Regression", "기타"]
  for (const row of [...models, ...datasets, ...pairs]) assert.ok(tasks.includes(row.task), row.task)

  for (const m of models) {
    for (const key of ["application", "mainFunction", "expectedEffect"]) assert.equal(m[key], "—", `${m.id}.${key}`)
    assert.equal(typeof m.framework, "string")
  }
  for (const d of datasets) {
    assert.ok(!("sizeInformation" in d), d.id)
    assert.equal(d.splitSizes.length, 3, d.id)
    assert.equal(d.splitSizes.reduce((a, b) => a + b, 0), Number(d.totalSamples.replaceAll(",", "")), d.id)
  }
  for (const p of pairs) {
    assert.ok(models.includes(p.model), p.id)
    assert.ok(datasets.includes(p.dataset), p.id)
  }

  const page = (await sample.model(models[0].id)).data
  assert.deepEqual(page.inference, { state: "ready" })
  assert.equal(page.model, models[0])
  const datasetPage = (await sample.dataset(datasets[0].id)).data
  assert.ok(datasetPage.linkedModels.length > 0)
  assert.ok(datasetPage.linkedModels.every((m) => models.includes(m)))

  const hub = (await sample.hub()).data.instances
  const list = (await sample.hubItems({ q: "", includeDeleted: false, limit: 20, offset: 0 })).data
  assert.equal(list.total, 7) // ver2 견본 줄 6 + 표 모델 견본 1
  assert.deepEqual(list.items.slice(0, hub.length).map((item) => item.name), hub.map((inst) => inst.name))
  for (const [index, item] of list.items.slice(0, hub.length).entries()) {
    assert.equal(item.uploader_login, hub[index].imported.author)
    const { environment } = (await sample.hubEnvironment(item.instance_key)).data
    const values = environment.submodels.flatMap((sm) => sm.submodelElements.map((el) => el.value))
    assert.deepEqual(values, [...Object.values(hub[index].imported), ...hub[index].meta.map((m) => m.value)])
  }
  // 7번째는 ver2 견본 줄에서 만든 것이 아니라 위 대조에 안 든다. 같은 깊이(계약 꼴 · 올린 사람 · AAS 값)로 따로 맞댄다.
  const tabular = list.items[hub.length]
  assert.deepEqual(tabular, {
    instance_key: 7,
    name: "사출 치수 예측 패키지",
    aas_identifier: "urn:aas:sample-tabular-molding:v1",
    aas_id_short: "sample-tabular-molding",
    asset_id: null,
    platform: "sample",
    updated_at: "2026-11-01",
    contains: ["AI ModelNameplate", "AI Dataset"],
    submodel_count: 2,
    status: null,
    deleted: false,
    uploader_login: "sample.user",
  })
  assert.deepEqual(Object.keys(tabular).sort(), [...Object.keys(list.items[0])].sort())
  assert.equal(tabular.uploader_login, "sample.user")
  const tabularDetail = (await sample.hubEnvironment(7)).data
  assert.deepEqual([tabularDetail.instance_key, tabularDetail.deleted], [7, false])
  const p = (idShort, value) => ({ modelType: "Property", idShort, valueType: "xs:string", value })
  const c = (idShort, value) => ({ modelType: "SubmodelElementCollection", idShort, value })
  assert.deepEqual(tabularDetail.environment.submodels.flatMap((sm) => sm.submodelElements.map((el) => el.value)), [
    [p("KindOfInput", "tabular")],
    [c("Dimension1", [p("Result", "predicted")])],
    "Python 3.11",
    "CatBoost",
    [p("TargetVariable", "target"), p("Filetype", "csv")],
    [c("Regression", [p("Kind", "continuous")])],
  ])
  assert.equal((await sample.hubEnvironment(999)).data, null)
})
