// 올린 zip 의 파일마다 역할을 정하고, 표준 이름이 아니면 표준 이름으로 다시 묶는다(카드 0237 4-2 · 발견 48). React 없음.
// 표준 이름(entry.py · model/ · reference/ · requirements.txt)만 알아본다 — 다른 이름은 짐작하지 않고 사람이 고른다.
// 바꿀 것이 없으면 고른 파일을 그대로 보낸다. 다시 묶을 때도 압축은 풀지 않고 이름만 바꾼다.
import { writeZip } from "@/lib/register/bundle/store-zip"
import { dropped, itemData, offendingTop, TOP_DIRS, type ZipItem } from "@/lib/register/bundle/zip-top"

export type Role = "entry" | "model" | "refInput" | "refAnswer" | "requirements" | "none"

export const ROLE_NAME: Record<Role, string> = {
  entry: "실행 코드",
  model: "모델",
  refInput: "기준 입력",
  refAnswer: "기준 답",
  requirements: "라이브러리 목록",
  none: "모름",
}

/** 파일 하나가 맡는 역할의 자리. 모델은 여럿이라 없다. */
const SLOT: Partial<Record<Role, string>> = {
  entry: "entry.py",
  refInput: "reference/input.json",
  refAnswer: "reference/output.json",
  requirements: "requirements.txt",
}
const SLOT_EXTENSION: Partial<Record<Role, string>> = { entry: ".py", refInput: ".json", refAnswer: ".json", requirements: ".txt" }

export const NO_ANSWER_IN_ZIP = "reference/output.json 없음(선택) — 답은 맞대지 않습니다"
export const NOT_A_ZIP = "zip 묶음이 아니거나 깨졌습니다 — 다른 파일을 골라 주세요"
export const ENCRYPTED = "암호가 걸린 zip 은 받지 못합니다 — 암호 없이 다시 묶어 주세요"
export const missingGap = (names: readonly string[]) => `묶음에 ${names.join(" · ")} 이(가) 없습니다 — 아래 목록에서 그 파일의 역할을 골라 주세요`
export const collisionGap = (a: string, b: string, to: string) => `${a} 와 ${b} 가 같은 자리(${to})에 담깁니다 — 하나의 역할을 바꿔 주세요`
export const unwrapNote = (folder: string) => `${folder} 폴더 한 겹은 벗기고 보냅니다`
export const unsentNote = (count: number) => `파일 ${count}개는 보내지 않습니다 — 목록의 「보내지 않음」`

export type ZipRow = {
  /** zip 안의 원래 이름 */
  path: string
  role: Role
  /** 고를 수 있는 역할(확장자가 맞는 것만) */
  choices: Role[]
  /** 표준 이름으로 알아본 파일(체크 표시) */
  standard: boolean
  /** 다른 파일과 같은 이름으로 담기게 된 파일 */
  clash: boolean
  /** 보낼 이름. null 이면 보내지 않는다. */
  to: string | null
}

export type ZipPlan = {
  rows: ZipRow[]
  notes: string[]
  /** 등록을 막는 까닭 */
  gap: string | null
  /** 고른 zip 과 다르게 보내야 하나(다시 묶는다) */
  changed: boolean
}

/** 파일이 전부 한 폴더 안에 있으면 그 폴더(「이름/」). model/ 처럼 둘 수 있는 폴더는 그대로 둔다. */
function wrapperOf(paths: readonly string[]): string {
  const top = paths[0]?.split("/")[0] ?? ""
  const wrapped = paths.length > 0 && !TOP_DIRS.includes(top) && paths.every((p) => p.startsWith(`${top}/`))
  return wrapped ? `${top}/` : ""
}

function standardRole(path: string): Role {
  const slot = (Object.keys(SLOT) as Role[]).find((role) => SLOT[role] === path)
  return slot ?? (path.startsWith("model/") ? "model" : "none")
}

const choicesOf = (path: string): Role[] => {
  const lower = path.toLowerCase()
  return (Object.keys(ROLE_NAME) as Role[]).filter((role) => !SLOT_EXTENSION[role] || lower.endsWith(SLOT_EXTENSION[role]))
}

/** 역할 → 보낼 이름. 「모름」은 둘 수 있는 자리에 있으면 그대로, 아니면 보내지 않는다. 표준 이름 파일을 「모름」으로 하면 뺀다. */
function target(path: string, role: Role): string | null {
  if (role === "model") return path.startsWith("model/") ? path : `model/${path.split("/").pop()}`
  if (role !== "none") return SLOT[role] ?? null
  if (standardRole(path) !== "none") return null // 자리를 다른 파일에 내줬거나 사람이 뺀 것
  return offendingTop([path]) === null ? path : null
}

const filesOf = (items: readonly ZipItem[]) => items.filter((i) => !i.name.endsWith("/") && !dropped(i.name))

/** 보낼 때 맨 위 meta.json 이 되는 항목(폴더 한 겹으로 싼 것 포함). */
export function metaItem(items: readonly ZipItem[]): ZipItem | undefined {
  const files = filesOf(items)
  const name = `${wrapperOf(files.map((i) => i.name))}meta.json`
  return files.find((i) => i.name === name)
}

/** picks: 사람이 고른 역할(zip 안의 이름 → 역할). 한 자리 역할은 새로 고른 파일이 가진다. */
export function planZip(items: readonly ZipItem[], picks: Readonly<Record<string, Role>>, needReference: boolean): ZipPlan {
  const files = filesOf(items)
  const wrapper = wrapperOf(files.map((i) => i.name))
  const taken = new Set(Object.values(picks).filter((role) => SLOT[role]))
  const rows: ZipRow[] = files.map((item) => {
    const inner = item.name.slice(wrapper.length)
    const found = standardRole(inner)
    const picked = picks[item.raw]
    const role = picked ?? (taken.has(found) ? "none" : found)
    return { path: item.raw, role, choices: choicesOf(inner), standard: !picked && found !== "none" && role === found, clash: false, to: target(inner, role) }
  })

  const encrypted = files.some((i) => i.flags & 1)
  const sent = new Map<string, ZipRow>()
  let collision: string | null = null
  for (const row of rows) {
    if (!row.to) continue
    const other = sent.get(row.to.toLowerCase())
    if (other) {
      collision ??= collisionGap(other.path, row.path, row.to)
      other.clash = row.clash = true
    }
    sent.set(row.to.toLowerCase(), row)
  }

  const has = (role: Role) => rows.some((r) => r.role === role)
  const missing: string[] = []
  if (!has("entry")) missing.push("실행 코드(entry.py)")
  if (!rows.some((r) => r.to?.startsWith("model/"))) missing.push("모델 파일(model/)")
  if (needReference && !has("refInput")) missing.push("기준 입력(reference/input.json)")

  const unsent = rows.filter((r) => !r.to).length
  const notes = [
    ...(wrapper ? [unwrapNote(wrapper)] : []),
    ...(unsent > 0 ? [unsentNote(unsent)] : []),
    ...(needReference && !has("refAnswer") ? [NO_ANSWER_IN_ZIP] : []),
  ]
  // 폴더 항목은 파일 이름이 폴더를 만들므로 빼도 같다 — 둘 수 없는 폴더 항목이 있으면 다시 묶어 뺀다
  const badFolder = offendingTop(items.filter((i) => i.name.endsWith("/")).map((i) => i.name)) !== null
  const changed = badFolder || rows.some((r) => r.to !== r.path)
  const gap = encrypted ? ENCRYPTED : missing.length > 0 ? missingGap(missing) : collision
  return { rows, notes, gap, changed }
}

/** 계획대로 이름을 바꿔 다시 묶는다. 압축된 바이트는 그대로 옮긴다. */
export async function repackZip(file: File, items: readonly ZipItem[], plan: ZipPlan): Promise<File> {
  const byRaw = new Map(items.map((i) => [i.raw, i]))
  const entries = await Promise.all(
    plan.rows.flatMap((row) => {
      const item = byRaw.get(row.path)
      if (!row.to || !item) return []
      const name = row.to
      return [itemData(file, item).then((data) => ({ name, data, method: item.method, flags: item.flags, crc: item.crc, size: item.size }))]
    }),
  )
  return new File([writeZip(entries)], file.name, { type: "application/zip" })
}

export type ZipSeen = ZipPlan & { items: ZipItem[] | null }

/**
 * zip 을 그대로 보내는 등록 화면의 점검: 엔진이 거절하는 꼴이면 까닭, 아니면 null.
 * 겉폴더를 벗기거나 역할을 고르는 길이 없어, 고른 그대로 엔진 prep/bundle/rules.py 와 입구 파일(entry.py) 규칙을 지나야 한다.
 */
export function bundleGap(items: readonly ZipItem[]): string | null {
  const files = filesOf(items)
  if (files.some((i) => i.flags & 1)) return "암호가 걸린 zip 이에요. 암호 없이 다시 묶어 주세요."
  const wrapper = wrapperOf(files.map((i) => i.name))
  const inner = files.map((i) => i.name.slice(wrapper.length))
  const entry = inner.includes("entry.py")
  const model = inner.some((n) => n.startsWith("model/"))
  if (!entry && !model) return "모델 묶음이 아니에요. 실행 파일 entry.py 와 모델 파일을 담은 model 폴더를 함께 묶어 올려 주세요."
  if (wrapper) return `zip 안에 「${wrapper.slice(0, -1)}」 폴더가 한 겹 더 있어요. 그 폴더 안의 것만 골라 다시 묶어 주세요.`
  if (!entry) return "모델 묶음에 실행 파일(entry.py)이 없어요. 넣어서 다시 묶어 주세요."
  if (!model) return "모델 묶음의 model 폴더에 모델 파일이 없어요. 넣어서 다시 묶어 주세요."
  const extra = offendingTop(items.map((i) => i.name))
  return extra ? `모델 묶음 맨 위에 둘 수 없는 「${extra}」 이(가) 있어요. 빼고 다시 묶어 주세요.` : null
}

/** 읽은 목록(readZip) → 화면의 점검. zip64(undefined)는 엔진에 맡긴다 — 까닭 · 목록 없이 그대로 보낸다. */
export function seenZip(items: ZipItem[] | null | undefined, picks: Readonly<Record<string, Role>>, needReference: boolean): ZipSeen {
  if (!items) return { rows: [], notes: [], gap: items === null ? NOT_A_ZIP : null, changed: false, items: null }
  return { ...planZip(items, picks, needReference), items }
}
