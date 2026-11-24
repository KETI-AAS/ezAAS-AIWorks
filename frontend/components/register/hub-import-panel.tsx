"use client"

// 등록 1 단계 「ezAAS 허브에서 모델 가져오기」 목록. 등록 서비스가 Hub 동기화 표를 읽기만 해서 준 진짜 목록이다(견본 아님).
// 가져오기를 누르면 그 인스턴스의 AAS 구조(environment)를 받아 부모가 옛 트리 · 옛 추출로 넘긴다. 오류는 지어내지 않고 서비스가 준 글을 보인다.
import { AlertCircle, ArrowRight, Boxes, LoaderCircle, Search, Server } from "lucide-react"
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import type { AasEnvironment } from "@/lib/aas/aas-types"
import type { RegError } from "@/lib/register/client"
import { getHubEnvironment, listHubInstances, type HubItem, type HubList } from "@/lib/register/hub-client"
import { filterLine, itemMeta, syncLine } from "@/lib/register/hub-view"

const PAGE = 20

type ListState = { status: "loading" } | { status: "error"; error: RegError } | { status: "ok"; data: HubList }

export function HubImportPanel({ onImport }: { onImport: (item: HubItem, env: AasEnvironment) => void }) {
  const [text, setText] = useState("")
  const [q, setQ] = useState("")
  const [withDeleted, setWithDeleted] = useState(false)
  const [offset, setOffset] = useState(0)
  const [list, setList] = useState<ListState>({ status: "loading" })
  const [busyKey, setBusyKey] = useState<number | null>(null)
  const [importError, setImportError] = useState<{ key: number; message: string } | null>(null)
  const seq = useRef(0)

  const load = useCallback(async () => {
    const mine = ++seq.current
    setList({ status: "loading" })
    const r = await listHubInstances({ q, includeDeleted: withDeleted, limit: PAGE, offset })
    if (mine !== seq.current) return
    setList(r.ok ? { status: "ok", data: r.data } : { status: "error", error: r.error })
  }, [q, withDeleted, offset])

  useEffect(() => {
    void load()
  }, [load])

  function search(e: FormEvent) {
    e.preventDefault()
    setOffset(0)
    setQ(text)
  }

  async function pick(item: HubItem) {
    setBusyKey(item.instance_key)
    setImportError(null)
    const r = await getHubEnvironment(item.instance_key, withDeleted)
    setBusyKey(null)
    if (!r.ok) return setImportError({ key: item.instance_key, message: `${r.error.message} (${r.error.code})` })
    if (!r.data.environment) {
      return setImportError({ key: item.instance_key, message: "AAS 구조가 너무 커서 가져오지 않았습니다(too_large). AASX 를 올려 주세요." })
    }
    onImport(item, r.data.environment)
  }

  const data = list.status === "ok" ? list.data : null
  const sync = data ? syncLine(data.sync) : null

  return (
    <div className="flex flex-col gap-3" data-testid="hub-import-panel">
      <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
        <Server className="size-3.5 text-primary" />
        ezAAS 허브에서 내 Instance를 선택해 가져옵니다.
      </div>

      {sync && (
        <p
          data-testid="hub-sync"
          data-stalled={sync.stalled}
          className={
            sync.stalled
              ? "rounded-lg border border-amber-400/60 bg-amber-50 px-3 py-2 text-xs text-amber-950 dark:bg-amber-950/30 dark:text-amber-100"
              : "px-1 text-xs text-muted-foreground"
          }
        >
          {sync.text}
        </p>
      )}

      {data && (
        <p data-testid="hub-filter-line" className="px-1 text-xs text-muted-foreground">
          {filterLine(data, { withDeleted, searching: q !== "" })}
        </p>
      )}

      <form onSubmit={search} className="flex flex-wrap items-center gap-2">
        <Input
          aria-label="허브 인스턴스 찾기"
          placeholder="이름 · AAS id · idShort · 키로 찾기"
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="max-w-xs"
        />
        <Button type="submit" variant="outline" size="sm" data-testid="hub-search">
          <Search data-icon="inline-start" />
          찾기
        </Button>
        <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <input
            type="checkbox"
            checked={withDeleted}
            onChange={(e) => {
              setOffset(0)
              setWithDeleted(e.target.checked)
            }}
          />
          Hub 에서 지워진 것도 보기
        </label>
      </form>

      {list.status === "loading" && (
        <p className="flex items-center gap-2 text-sm text-muted-foreground" data-testid="hub-loading">
          <LoaderCircle className="size-4 animate-spin" />
          허브 목록을 읽는 중…
        </p>
      )}

      {list.status === "error" && (
        <Alert variant="destructive" data-testid="hub-list-error">
          <AlertCircle />
          <AlertTitle>허브 목록을 읽지 못했습니다</AlertTitle>
          <AlertDescription>
            {list.error.message} ({list.error.code})
          </AlertDescription>
        </Alert>
      )}

      {data && data.items.length === 0 && (
        <p className="text-sm text-muted-foreground" data-testid="hub-empty">
          {q ? "찾은 허브 인스턴스가 없습니다." : "허브 인스턴스가 없습니다."}
        </p>
      )}

      {data?.items.map((item) => (
        <HubRow
          key={item.instance_key}
          item={item}
          busy={busyKey === item.instance_key}
          disabled={busyKey !== null}
          error={importError?.key === item.instance_key ? importError.message : null}
          onPick={() => void pick(item)}
        />
      ))}

      {data && data.total > 0 && (
        <div className="flex items-center justify-between text-xs text-muted-foreground" data-testid="hub-pager">
          <span>
            {data.offset + 1}–{data.offset + data.items.length} / {data.total}
          </span>
          <span className="flex gap-2">
            <Button variant="outline" size="sm" disabled={data.offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE))}>
              이전
            </Button>
            <Button variant="outline" size="sm" disabled={data.offset + data.items.length >= data.total} onClick={() => setOffset(offset + PAGE)}>
              다음
            </Button>
          </span>
        </div>
      )}
    </div>
  )
}

function HubRow({
  item,
  busy,
  disabled,
  error,
  onPick,
}: {
  item: HubItem
  busy: boolean
  disabled: boolean
  error: string | null
  onPick: () => void
}) {
  const lacking = !(item.contains.includes("AID") && item.contains.includes("AIMN"))
  return (
    <div className="flex items-center gap-3 rounded-xl border border-border bg-card p-4" data-testid="hub-row">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
        <Boxes className="size-5" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm font-medium">{item.name}</span>
        <span className="truncate text-xs text-muted-foreground">{itemMeta(item)}</span>
        <span className="truncate text-xs text-muted-foreground" title={item.asset_id ?? undefined}>
          {item.aas_identifier ?? "AAS id 없음"}
        </span>
        {(item.status === "fail" || item.deleted) && (
          <span className="text-xs text-amber-700 dark:text-amber-300">
            {[item.status === "fail" ? "Hub 상태: fail" : null, item.deleted ? "Hub 에서 지워짐" : null].filter(Boolean).join(" · ")}
          </span>
        )}
        {lacking && (
          <span className="text-xs text-muted-foreground">AID · AIMN 표시가 없음 — 가져온 뒤 자동 분류를 확인하세요.</span>
        )}
        {error && (
          <span className="text-xs text-destructive" data-testid="hub-import-error">
            {error}
          </span>
        )}
      </div>
      <Button variant="outline" size="sm" disabled={disabled} onClick={onPick} aria-label={`${item.name} 가져오기`}>
        {busy ? <LoaderCircle className="animate-spin" data-icon="inline-start" /> : null}
        가져오기
        <ArrowRight data-icon="inline-end" />
      </Button>
    </div>
  )
}
