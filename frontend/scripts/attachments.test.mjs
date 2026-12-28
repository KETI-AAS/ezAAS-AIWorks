// 쓰기 6 AASX 첨부: 설정 읽기 · 등록 머리글 바꿈 · 첨부 목록 · 내려받기 길 · 트리 단추 · 상세 목록.
// 꾸러미(zip)는 시험 안에서 지어낸 글자로 만든다(저장형 · 압축형 둘 다). 값은 모두 지어낸 시험값이다. 의존 없음:  node --test scripts/attachments.test.mjs
import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { test } from "node:test"
import { crc32, deflateRawSync } from "node:zlib"

import { REGISTRY, load, setEnv } from "./real-support.mjs"

const { parseHubAasxUploads, hubAasxShaFor } = await load("lib/registry/hub-aasx-uploads.ts")
const { normalizeFilePath, fileRefs, isAttachmentPath, resolvePart } = await load("lib/aas/attachment-paths.ts")
const view = await load("lib/aas/attachment-view.ts")
const models = await load("app/api/model-registrations/route.ts")
const listRoute = await load("app/api/model-versions/[versionId]/attachments/route.ts")
const fileRoute = await load("app/api/model-versions/[versionId]/attachments/file/route.ts")

const SHA_A = "a".repeat(64)
const SHA_B = "b1".repeat(32)
const ENV_NAME = "AIWORKS_HUB_AASX_UPLOADS"

// ---- 지어낸 꾸러미 ----------------------------------------------------------------------------------------------------
function zip(entries) {
  const locals = []
  const centrals = []
  let offset = 0
  for (const e of entries) {
    const name = Buffer.from(e.name, "utf8")
    const data = Buffer.from(e.data)
    const packed = e.deflate ? deflateRawSync(data) : data
    const method = e.deflate ? 8 : 0
    const head = Buffer.alloc(30)
    head.writeUInt32LE(0x04034b50, 0)
    head.writeUInt16LE(20, 4)
    head.writeUInt16LE(0x0800, 6)
    head.writeUInt16LE(method, 8)
    head.writeUInt32LE(crc32(data), 14)
    head.writeUInt32LE(packed.length, 18)
    head.writeUInt32LE(data.length, 22)
    head.writeUInt16LE(name.length, 26)
    locals.push(head, name, packed)
    const c = Buffer.alloc(46)
    c.writeUInt32LE(0x02014b50, 0)
    c.writeUInt16LE(20, 4)
    c.writeUInt16LE(20, 6)
    c.writeUInt16LE(0x0800, 8)
    c.writeUInt16LE(method, 10)
    c.writeUInt32LE(crc32(data), 16)
    c.writeUInt32LE(packed.length, 20)
    c.writeUInt32LE(data.length, 24)
    c.writeUInt16LE(name.length, 28)
    c.writeUInt32LE(offset, 42)
    centrals.push(c, name)
    offset += 30 + name.length + packed.length
  }
  const central = Buffer.concat(centrals)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(entries.length, 8)
  end.writeUInt16LE(entries.length, 10)
  end.writeUInt32LE(central.length, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...locals, central, end])
}

const CONTENT_TYPES = `<?xml version="1.0"?><Types xmlns="x"><Default Extension="json" ContentType="application/json"/><Default Extension="bin" ContentType="not a type"/><Override PartName="/aasx/files/b.dat" ContentType="text/plain"/></Types>`
const JSON_BODY = JSON.stringify({ policy: "demo", rows: [1, 2, 3] })
const BIG_TEXT = "x".repeat(200_000)

const PACKAGE = zip([
  { name: "[Content_Types].xml", data: CONTENT_TYPES },
  { name: "aasx/data.json", data: "{}" },
  { name: "aasx/files/b.dat", data: BIG_TEXT, deflate: true }, // 압축형 + Override 형식
  { name: "aasx/files/a 한글.json", data: JSON_BODY }, // 저장형 + Default 형식 + 한글 이름
  { name: "aasx/files/c.bin", data: "0123" }, // 종류 글이 틀려서 확장자 표로 돌아감
  { name: "aasx/other/x.txt", data: "elsewhere" }, // 첨부 폴더 밖
])

const file = (idShort, value) => ({ modelType: "File", idShort, value, contentType: "application/json" })
const col = (idShort, value) => ({ modelType: "SubmodelElementCollection", idShort, value })
const ENVIRONMENT = {
  submodels: [
    {
      idShort: "Plate",
      submodelElements: [
        col("Inputs", [file("Preprocessing", "/aasx/files/a%20%ED%95%9C%EA%B8%80.json"), file("Empty", ""), file("Dash", "-"), file("Web", "https://example.test/a.json")]),
        file("Twice", "aasx\\files\\a 한글.json"),
        file("Later", "/aasx/files/B.DAT"), // 대소문자만 다른 짝
        file("Outside", "/aasx/other/x.txt"), // 꾸러미에는 있지만 첨부 폴더 밖
      ],
    },
    { idShort: "Data", submodelElements: [{ modelType: "SubmodelElementList", idShort: "Rows", value: [file(undefined, "/aasx/files/gone.xlsx"), file("Again", "aasx/files/gone.xlsx")] }] },
  ],
}

// ---- 가짜 서버 -------------------------------------------------------------------------------------------------------
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })
const REG_ROW = (sha) => ({
  ai_model_version_id: 12, ai_model_id: 12, name: "m", task_type: "Regression", created_at: "2026-01-01T00:00:00+00:00", aas_composition_id: 12,
  aas_identifier: null, aas_version_label: "1.0", aasx_sha256: sha,
  dataset: { ai_dataset_id: 1, name: "d", product_aas_identifier: null, undecided: false, current_aid_version_id: 1, current_version: "1.0" },
})
const CATALOG = (environment) => ({ ai_model_id: 12, first_version_id: 12, version_count: 1, name: "m", versions: [], pairs: [], model_file: { bucket: "bkt-x", key: "sha256/z", file_name: null, size_bytes: 1 }, environment })
const OBJECT_PATH = (sha) => `/storage/buckets/bkt-x/object?key=sha256%2F${sha}`

function fakeServer(routes) {
  const calls = []
  const original = globalThis.fetch
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url)
    calls.push({ url: u, headers: Object.fromEntries(new Headers(init.headers ?? {}).entries()) })
    const hit = routes[u.replace(REGISTRY, "")]
    return hit === undefined ? json({ error: { code: "not_found", message: "x" } }, 404) : hit()
  }
  return { calls, restore: () => void (globalThis.fetch = original) }
}

const healthy = (environment = ENVIRONMENT, bytes = PACKAGE, sha = SHA_A) => ({
  "/model-registrations/12": () => json(REG_ROW(sha)),
  "/catalog/models/12": () => json(CATALOG(environment)),
  [OBJECT_PATH(sha)]: () => new Response(bytes, { status: 200, headers: { "content-length": String(bytes.length) } }),
})

const ctx = (versionId) => ({ params: Promise.resolve({ versionId }) })
const listGet = (versionId = "12") => listRoute.GET(new Request(`http://screen.test/api/model-versions/${versionId}/attachments`), ctx(versionId))
const fileGet = (path, versionId = "12") => fileRoute.GET(new Request(`http://screen.test/api/model-versions/${versionId}/attachments/file?path=${encodeURIComponent(path)}`), ctx(versionId))
const sha256 = (data) => createHash("sha256").update(Buffer.from(data)).digest("hex")

async function withServer(routes, fn, extra = {}) {
  setEnv(extra)
  const f = fakeServer(routes)
  try {
    await fn(f)
  } finally {
    f.restore()
    setEnv({ [ENV_NAME]: undefined })
  }
}

// ---- 설정 읽기 -------------------------------------------------------------------------------------------------------
test("설정 글: 번호:지문 여럿을 읽고 빈 조각은 세지 않는다", () => {
  const { map, bad } = parseHubAasxUploads(` 900001:${SHA_A} , 7:${SHA_B},`)
  assert.deepEqual([...map], [["900001", SHA_A], ["7", SHA_B]])
  assert.equal(bad, 0)
  assert.deepEqual(parseHubAasxUploads(undefined), { map: new Map(), bad: 0 })
})

test("설정 글: 틀린 꼴(번호 0 · 앞 0 · 글자 · 대문자 · 짧은 지문 · 콜론 없음 · 같은 번호 둘째)은 버리고 센다", () => {
  const raw = [`0:${SHA_A}`, `07:${SHA_A}`, `ab:${SHA_A}`, `5:${SHA_A.toUpperCase()}`, "5:abc", "5", `6:${SHA_A}`, `6:${SHA_B}`].join(",")
  const { map, bad } = parseHubAasxUploads(raw)
  assert.deepEqual([...map], [["6", SHA_A]])
  assert.equal(bad, 7)
})

test("틀린 줄은 설정이 바뀔 때마다 한 번만 알리고 값은 로그에 싣지 않는다", () => {
  const lines = []
  const write = process.stdout.write
  process.stdout.write = (chunk, ...rest) => (String(chunk).includes("hub_aasx_uploads_ignored") ? (lines.push(String(chunk)), true) : write.call(process.stdout, chunk, ...rest))
  try {
    setEnv({ [ENV_NAME]: `3:${SHA_A},bad-entry` })
    assert.equal(hubAasxShaFor("3"), SHA_A)
    assert.equal(hubAasxShaFor("3"), SHA_A)
    assert.equal(lines.length, 1)
    assert.match(lines[0], /entries=1/)
    assert.ok(!lines[0].includes(SHA_A) && !lines[0].includes("bad-entry"))
    setEnv({ [ENV_NAME]: `3:${SHA_A},other-bad` })
    hubAasxShaFor("3")
    assert.equal(lines.length, 2)
  } finally {
    process.stdout.write = write
    setEnv({ [ENV_NAME]: undefined })
  }
})

// ---- 등록 머리글 바꿈 ------------------------------------------------------------------------------------------------
async function registerThrough(hubKey, env, extraHeaders = {}) {
  let sent = null
  await withServer({ "/model-registrations": () => json({}, 201) }, async (f) => {
    const res = await models.POST(new Request("http://screen.test/api/model-registrations", { method: "POST", headers: { "x-hub-instance-key": hubKey, "x-model-name": "m", ...extraHeaders }, body: "zip" }))
    assert.equal(res.status, 201)
    sent = f.calls[0].headers
  }, env)
  return sent
}

test("등록 머리글: 설정에 있는 Hub 번호는 지문 머리글 하나만 보낸다(번호 머리글은 지운다)", async () => {
  const sent = await registerThrough("900001", { [ENV_NAME]: `900001:${SHA_A}` })
  assert.equal(sent["x-aasx-sha256"], SHA_A)
  assert.ok(!("x-hub-instance-key" in sent))
  assert.equal(sent["x-model-name"], "m") // 다른 머리글은 그대로
})

test("등록 머리글: 브라우저가 보낸 지문 머리글은 설정 값으로 덮인다", async () => {
  const sent = await registerThrough("900001", { [ENV_NAME]: `900001:${SHA_A}` }, { "x-aasx-sha256": SHA_B })
  assert.equal(sent["x-aasx-sha256"], SHA_A)
})

test("등록 머리글: 설정에 없는 번호 · 설정이 없을 때는 바뀌지 않는다", async () => {
  const other = await registerThrough("42", { [ENV_NAME]: `900001:${SHA_A}` })
  assert.equal(other["x-hub-instance-key"], "42")
  assert.ok(!("x-aasx-sha256" in other))
  const unset = await registerThrough("900001", { [ENV_NAME]: undefined })
  assert.equal(unset["x-hub-instance-key"], "900001")
  assert.ok(!("x-aasx-sha256" in unset))
})

// ---- 경로 규칙 -------------------------------------------------------------------------------------------------------
test("File 값 → 꾸러미 경로: 퍼센트 · 역슬래시 · file: 를 풀고, 파일이 아닌 값 · .. · 드라이브 · 주소는 버린다", () => {
  assert.equal(normalizeFilePath("/aasx/files/a%20b.json"), "aasx/files/a b.json")
  assert.equal(normalizeFilePath("aasx\\files\\a.json"), "aasx/files/a.json")
  assert.equal(normalizeFilePath("file:///aasx/files/./a.json"), "aasx/files/a.json")
  for (const bad of ["", "  ", "-", "None", "NULL", "https://x.test/a.json", "C:/a.json", "aasx/../a.json", "/_rels/.rels", "aasx/data.json", 5, null, undefined]) assert.equal(normalizeFilePath(bad), null, String(bad))
  assert.equal(resolvePart("aasx/files/B.DAT", ["aasx/files/b.dat"]), "aasx/files/b.dat")
  assert.equal(resolvePart("aasx/files/B.DAT", ["aasx/files/b.dat", "aasx/files/B.dat"]), null) // 대소문자만 다른 짝이 둘이면 모른다
})

// ---- 첨부 목록 -------------------------------------------------------------------------------------------------------
test("첨부 목록: 저장형 · 압축형 부분의 크기 · 형식 · 지문 · 가리키는 요소, 꾸러미에 없는 가리킴, 첨부 폴더 밖은 싣지 않는다", async () => {
  await withServer(healthy(), async (f) => {
    const res = await listGet()
    assert.equal(res.status, 200)
    const body = await res.json()
    assert.deepEqual([body.state, body.refs], ["ok", "known"])
    const stored = body.items.filter((i) => !i.missing)
    assert.deepEqual(stored.map((i) => i.path), ["aasx/files/a 한글.json", "aasx/files/b.dat", "aasx/files/c.bin"])
    const [json1, dat, bin] = stored
    assert.deepEqual(json1, { path: "aasx/files/a 한글.json", size: Buffer.byteLength(JSON_BODY), contentType: "application/json", sha256: sha256(JSON_BODY), referencedBy: ["Plate/Inputs/Preprocessing", "Plate/Twice"] })
    assert.deepEqual([dat.size, dat.contentType, dat.sha256, dat.referencedBy], [BIG_TEXT.length, "text/plain", sha256(BIG_TEXT), ["Plate/Later"]])
    assert.deepEqual([bin.contentType, bin.referencedBy], ["application/octet-stream", []])
    assert.deepEqual(body.items.filter((i) => i.missing), [{ path: "aasx/files/gone.xlsx", missing: true, referencedBy: ["Data/Rows/[0]", "Data/Rows/Again"] }])
    assert.ok(f.calls.every((c) => c.headers["x-request-id"] || c.url.includes("/catalog/") || c.url.includes("/model-registrations/")))
    assert.equal(f.calls.at(-1).url, `${REGISTRY}${OBJECT_PATH(SHA_A)}`) // 모델 묶음의 버킷 · 지문 열쇠로 받는다
  })
})

test("첨부 0개인 꾸러미는 빈 목록이고, 전체 AAS 를 못 받으면 가리킴을 모른다고 알린다", async () => {
  const plain = zip([{ name: "aasx/data.json", data: "{}" }])
  await withServer(healthy(ENVIRONMENT, plain), async () => {
    assert.deepEqual((await (await listGet()).json()).items.filter((i) => !i.missing), [])
  })
  // 카탈로그를 못 읽으면 버킷도 모른다 — 서비스 기본 버킷 이름으로 받는다
  const fallback = { ...healthy(), "/catalog/models/12": () => json({ error: { code: "x", message: "x" } }, 500), [`/storage/buckets/aas-models/object?key=sha256%2F${SHA_A}`]: () => new Response(PACKAGE) }
  await withServer(fallback, async () => {
    const body = await (await listGet()).json()
    assert.equal(body.refs, "unknown")
    assert.equal(body.items.length, 3)
    assert.ok(body.items.every((i) => i.referencedBy.length === 0))
  })
})

test("못 읽는 경우는 0개로 속이지 않는다: 지문 없는 판 · 객체를 못 받음 · zip 이 아님 · 판 없음", async () => {
  await withServer({ "/model-registrations/12": () => json(REG_ROW(null)) }, async (f) => {
    assert.deepEqual(await (await listGet()).json(), { state: "no_package", items: [] })
    assert.equal(f.calls.length, 1)
  })
  await withServer({ ...healthy(), [OBJECT_PATH(SHA_A)]: () => json({ error: { code: "storage.not_found", message: "x" } }, 404) }, async () => {
    const res = await listGet()
    assert.equal(res.status, 404)
    assert.equal((await res.json()).error.code, "attachments.package_unreadable")
  })
  await withServer(healthy(ENVIRONMENT, Buffer.from("not a zip at all, just words")), async () => {
    const res = await listGet()
    assert.equal(res.status, 422)
    assert.equal((await res.json()).error.code, "attachments.bad_package")
  })
  await withServer({}, async () => assert.equal((await listGet()).status, 404))
})

test("항목 이름이 퍼센트 부호로 적힌 꾸러미도 File 값과 한 짝으로 읽는다", async () => {
  const dotnet = zip([{ name: "aasx/files/a%20%ED%95%9C%EA%B8%80.json", data: JSON_BODY }])
  await withServer(healthy(ENVIRONMENT, dotnet), async () => {
    const items = (await (await listGet()).json()).items
    const stored = items.filter((i) => !i.missing)
    assert.deepEqual([stored.length, stored[0].path, stored[0].referencedBy], [1, "aasx/files/a 한글.json", ["Plate/Inputs/Preprocessing", "Plate/Twice"]])
    assert.ok(!items.some((i) => i.missing && i.path.includes("a 한글"))) // 없다고 따로 나오지 않는다
    assert.equal((await fileGet("aasx/files/a 한글.json")).status, 200)
  })
})

// ---- 내려받기 길 -----------------------------------------------------------------------------------------------------
test("내려받기: 폴더 밖 · .. · 역슬래시 · 제어 글자 · 낯선 판 번호는 서비스를 부르지 않고 거절한다", async () => {
  await withServer(healthy(), async (f) => {
    for (const path of ["aasx/files/../data.json", "aasx/data.json", "aasx/other/x.txt", "/aasx/files/a.json", "aasx/files/", "aasx/files//a.json", "aasx/files/a\\b.json", "aasx/files/a\u0000.json", ""]) {
      const res = await fileGet(path)
      assert.equal(res.status, 400, JSON.stringify(path))
      assert.equal((await res.json()).error.code, "attachments.bad_path")
    }
    assert.equal((await fileRoute.GET(new Request("http://screen.test/x"), ctx("12"))).status, 400) // path 없음
    assert.equal((await fileGet("aasx/files/b.dat", "0")).status, 400)
    assert.equal((await fileGet("aasx/files/b.dat", "1abc")).status, 400)
    assert.equal(f.calls.length, 0)
  })
  assert.equal(isAttachmentPath("aasx/files/sub/a.json"), true)
  assert.equal(isAttachmentPath("aasx/filesx/a.json"), false)
})

test("내려받기: 내려받기 머리글 · nosniff · 길이 · 압축형 원문 그대로, 한글 이름은 UTF-8 이름으로", async () => {
  await withServer(healthy(), async () => {
    const dat = await fileGet("aasx/files/b.dat")
    assert.equal(dat.status, 200)
    assert.equal(dat.headers.get("content-type"), "text/plain")
    assert.equal(dat.headers.get("x-content-type-options"), "nosniff")
    assert.equal(dat.headers.get("content-length"), String(BIG_TEXT.length))
    assert.equal(dat.headers.get("content-disposition"), `attachment; filename="b.dat"; filename*=UTF-8''b.dat`)
    assert.equal(Buffer.from(await dat.arrayBuffer()).toString(), BIG_TEXT)
    const han = await fileGet("aasx/files/a 한글.json")
    assert.equal(han.headers.get("content-disposition"), `attachment; filename="a __.json"; filename*=UTF-8''a%20${encodeURIComponent("한글")}.json`)
    assert.equal(Buffer.from(await han.arrayBuffer()).toString(), JSON_BODY)
  })
})

test("내려받기: 꾸러미에 없는 파일은 404, 압축 크기가 거짓인 부분은 열지 못했다고 답한다", async () => {
  await withServer(healthy(), async () => {
    const res = await fileGet("aasx/files/gone.xlsx")
    assert.equal(res.status, 404)
    assert.equal((await res.json()).error.code, "attachments.file_not_found")
  })
  const lying = Buffer.from(zip([{ name: "aasx/files/a.json", data: "12345" }]))
  lying.writeUInt32LE(99, lying.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02])) + 24) // 중앙 목록의 크기를 거짓으로
  await withServer(healthy(ENVIRONMENT, lying), async () => assert.equal((await fileGet("aasx/files/a.json")).status, 422))
})

// ---- 트리 단추 · 상세 목록 -------------------------------------------------------------------------------------------
const ITEMS = [
  { path: "aasx/files/a.json", size: 30, contentType: "application/json", sha256: SHA_A, referencedBy: ["P/A"] },
  { path: "aasx/files/b.xlsx", size: 90, contentType: "application/vnd.ms-excel", sha256: SHA_B, referencedBy: [] },
  { path: "aasx/files/gone.png", missing: true, referencedBy: ["P/G"] },
]
const node = (value, type = "File") => ({ type, originalValue: value, value: typeof value === "string" ? value : undefined })

test("트리 노드: 꾸러미에 있는 File 은 보기(열 수 있는 형식만) · 내려받기, 없는 File 은 안내, 빈 File · 다른 노드는 그대로", () => {
  assert.deepEqual(view.fileNodeAction(node("/aasx/files/a.json"), ITEMS), { kind: "stored", path: "aasx/files/a.json", contentType: "application/json", size: 30, preview: "json" })
  assert.equal(view.fileNodeAction(node("aasx/files/b.xlsx"), ITEMS).preview, null) // 내려받기만
  assert.equal(view.fileNodeAction(node("AASX/FILES/A.JSON"), ITEMS).kind, "stored") // 대소문자만 다름
  assert.deepEqual(view.fileNodeAction(node("/aasx/files/gone.png"), ITEMS), { kind: "missing", path: "aasx/files/gone.png" })
  for (const empty of ["", "-", undefined, "https://x.test/a.json"]) assert.deepEqual(view.fileNodeAction(node(empty), ITEMS), { kind: "none" })
  assert.deepEqual(view.fileNodeAction(node("/aasx/files/a.json", "Property"), ITEMS), { kind: "none" })
  assert.deepEqual(view.fileNodeAction(node("/aasx/files/a.json"), null), { kind: "none" }) // 목록을 아직 못 읽음
  assert.deepEqual(view.fileNodeAction(node("/aasx/other/x.txt"), ITEMS), { kind: "none" }) // 첨부 폴더 밖 · 목록에 없음
})

test("상세 목록: 제목의 개수는 꾸러미에 든 것만 센다", () => {
  const rows = view.attachmentRows(ITEMS)
  assert.equal(rows.title, "첨부파일 (Attachments) 2개")
  assert.deepEqual([rows.stored.length, rows.missing.length], [2, 1])
  assert.equal(view.attachmentRows([]).title, "첨부파일 (Attachments) 0개")
  assert.deepEqual(fileRefs(ENVIRONMENT).map((r) => r.idShortPath).slice(0, 2), ["Plate/Inputs/Preprocessing", "Plate/Twice"])
})

test("보기: JSON 은 들여써 정리하고, 64 KB 를 넘으면 앞부분만 읽고 멈춘다", async () => {
  assert.equal(view.previewText('{"a":[1,2]}', "json", false), '{\n  "a": [\n    1,\n    2\n  ]\n}')
  assert.equal(view.previewText("not json", "json", false), "not json")
  assert.equal(view.previewText('{"a":', "json", true), '{"a":') // 잘렸으면 원문
  assert.equal(view.previewKind("text/plain", "x.dat"), "text")
  assert.equal(view.previewKind("application/octet-stream", "x.png"), null)
  assert.equal(view.previewKind("image/svg+xml", "x.svg"), "image")
  let pulled = 0
  let cancelled = false
  const stream = new ReadableStream({
    pull(c) {
      pulled += 1
      c.enqueue(new Uint8Array(40_000))
    },
    cancel() {
      cancelled = true
    },
  })
  const { bytes, truncated } = await view.readCapped(stream, view.PREVIEW_CAP_BYTES)
  assert.deepEqual([bytes.length, truncated, cancelled], [65536, true, true])
  assert.ok(pulled <= 4)
  const exact = await view.readCapped(new Blob([new Uint8Array(100)]).stream(), 100)
  assert.deepEqual([exact.bytes.length, exact.truncated], [100, false])
})
