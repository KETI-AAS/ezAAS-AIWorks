"use client"

import Link from "next/link"
import { useEffect, useMemo, useRef, useState } from "react"
import { Download, Minus, Network, Plus, ScanSearch, X } from "lucide-react"

import { ChoiceSelect } from "@/components/choice-select"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import {
  buildAasGraph,
  EDGE_KIND,
  graphToJson,
  layoutGraph,
  NODE_H,
  NODE_KIND,
  NODE_W,
  type GraphEdge,
  type GraphNode,
  type NodeKind,
} from "@/lib/aas-catalog/graph"
import { UNLINKED_HUB } from "@/lib/aas-catalog/group"
import type { AasCatalog } from "@/lib/aas-catalog/types"

const ZOOMS = [0.5, 0.6, 0.75, 0.9, 1, 1.15, 1.3, 1.5]

const charW = (ch: string) => (/[ㄱ-힝]/.test(ch) ? 1 : 0.6)

/**
 * 화면 폭 단위로 글자를 자른다(한글 1, 나머지 0.6).
 * middle 이면 가운데를 줄인다 — reg_1_ai_ready_202612150344 처럼 끝(만든 때)이 서로를 가르는 이름에 쓴다.
 */
function clip(text: string, units: number, middle = false): string {
  const chars = [...text]
  if (chars.reduce((s, ch) => s + charW(ch), 0) <= units) return text
  if (!middle) {
    let w = 0
    let out = ""
    for (const ch of chars) {
      if (w + charW(ch) > units - 0.6) return `${out}…`
      w += charW(ch)
      out += ch
    }
    return out
  }
  const half = (units - 0.6) / 2
  let head = ""
  let w = 0
  for (const ch of chars) {
    if (w + charW(ch) > half) break
    w += charW(ch)
    head += ch
  }
  let tail = ""
  w = 0
  for (const ch of [...chars].reverse()) {
    if (w + charW(ch) > half) break
    w += charW(ch)
    tail = ch + tail
  }
  return `${head}…${tail}`
}

const MIDDLE_CLIP = new Set<NodeKind>(["source", "standard", "datasetAas"])

function edgePath(e: GraphEdge, pos: Record<string, { x: number; y: number }>): { d: string; mx: number; my: number } {
  const s = pos[e.source]
  const t = pos[e.target]
  const sy = s.y + NODE_H / 2
  const ty = t.y + NODE_H / 2
  if (Math.abs(s.x - t.x) < 1) {
    // 같은 열(버전 → 버전): 오른쪽으로 둥글게
    const bulge = 36 + Math.min(60, Math.abs(ty - sy) / 4)
    const x = s.x + NODE_W
    return {
      d: `M ${x} ${sy} C ${x + bulge} ${sy}, ${x + bulge} ${ty}, ${x} ${ty}`,
      mx: x + bulge * 0.75,
      my: (sy + ty) / 2,
    }
  }
  const forward = t.x > s.x
  const sx = forward ? s.x + NODE_W : s.x
  const tx = forward ? t.x : t.x + NODE_W
  const c = Math.max(40, Math.abs(tx - sx) / 2)
  const dir = forward ? 1 : -1
  return {
    d: `M ${sx} ${sy} C ${sx + c * dir} ${sy}, ${tx - c * dir} ${ty}, ${tx} ${ty}`,
    mx: (sx + tx) / 2,
    my: (sy + ty) / 2,
  }
}

export function AasGraphView({ catalog, initialHub }: { catalog: AasCatalog; initialHub: string | null }) {
  const hubChoices = useMemo(
    () => [
      { value: "", label: "모든 모델 AAS" },
      ...catalog.hubs
        .filter((h) => h.aasId !== UNLINKED_HUB)
        .map((h) => ({
          value: h.aasId,
          label: h.versionLabel ? `${h.label} (버전 ${h.versionLabel})` : h.label,
        })),
    ],
    [catalog.hubs],
  )
  const [hub, setHub] = useState(initialHub && hubChoices.some((c) => c.value === initialHub) ? initialHub : "")
  const [lineage, setLineage] = useState(true)
  const [concepts, setConcepts] = useState(false)
  // null = 폭에 맞춤
  const [zoomPick, setZoomPick] = useState<number | null>(null)
  const boxRef = useRef<HTMLDivElement>(null)
  const [boxWidth, setBoxWidth] = useState(0)
  const [selected, setSelected] = useState<string | null>(null)
  const [hover, setHover] = useState<string | null>(null)

  const graph = useMemo(
    () => buildAasGraph(catalog, { lineage, concepts, hub: hub || null }),
    [catalog, lineage, concepts, hub],
  )
  const layout = useMemo(() => layoutGraph(graph), [graph])
  const byId = useMemo(() => new Map(graph.nodes.map((n) => [n.id, n])), [graph])
  const selectedNode = selected ? byId.get(selected) ?? null : null

  const hasNodes = graph.nodes.length > 0
  useEffect(() => {
    const el = boxRef.current
    if (!el) return
    setBoxWidth(el.clientWidth)
    const ro = new ResizeObserver(([entry]) => setBoxWidth(entry.contentRect.width))
    ro.observe(el)
    return () => ro.disconnect()
  }, [hasNodes])

  const focus = hover ?? (selectedNode ? selected : null)
  const near = useMemo(() => {
    if (!focus) return null
    const ids = new Set([focus])
    const edges = new Set<string>()
    for (const e of graph.edges) {
      if (e.source === focus || e.target === focus) {
        ids.add(e.source)
        ids.add(e.target)
        edges.add(e.id)
      }
    }
    return { ids, edges }
  }, [focus, graph.edges])

  const kindsPresent = useMemo(() => {
    const s = new Set(graph.nodes.map((n) => n.kind))
    return (Object.keys(NODE_KIND) as NodeKind[]).filter((k) => s.has(k))
  }, [graph.nodes])

  const fit = boxWidth > 0 ? Math.min(1, boxWidth / layout.width) : 1
  const zoom = zoomPick ?? fit
  const zoomIn = () => setZoomPick(ZOOMS.find((z) => z > zoom + 0.01) ?? ZOOMS[ZOOMS.length - 1])
  const zoomOut = () => setZoomPick([...ZOOMS].reverse().find((z) => z < zoom - 0.01) ?? ZOOMS[0])
  const conceptsAvailable = catalog.conceptsByDataset && Object.keys(catalog.conceptsByDataset).length > 0

  function download() {
    const blob = new Blob([JSON.stringify(graphToJson(graph), null, 2)], {
      type: "application/json",
    })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = "aiworks-aas-graph.json"
    a.click()
    URL.revokeObjectURL(url)
  }

  const related = selectedNode
    ? graph.edges
        .filter((e) => e.source === selectedNode.id || e.target === selectedNode.id)
        .map((e) => {
          const otherId = e.source === selectedNode.id ? e.target : e.source
          return {
            edge: e,
            other: byId.get(otherId)!,
            outgoing: e.source === selectedNode.id,
          }
        })
        .filter((r) => r.other)
    : []

  return (
    <div className="flex flex-col gap-4">
      {/* 도구 줄 */}
      <div className="signal-panel flex flex-col gap-3 rounded-2xl p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
          <ChoiceSelect
            value={hub}
            onChange={(v) => {
              setHub(v)
              setSelected(null)
            }}
            choices={hubChoices}
            className="sm:w-72"
            ariaLabel="보여 줄 모델 AAS"
          />
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={lineage} onCheckedChange={(on) => setLineage(on === true)} />
            데이터 이력 (원천 · 표준 데이터)
          </label>
          <label
            className="flex items-center gap-2 text-sm"
            title={conceptsAvailable ? undefined : "열 의미를 읽은 데이터셋 AAS 가 없습니다"}
          >
            <Checkbox
              checked={concepts}
              disabled={!conceptsAvailable}
              onCheckedChange={(on) => setConcepts(on === true)}
            />
            열 의미 (semanticId)
          </label>
        </div>
        <div className="flex items-center gap-1.5">
          <Button
            variant="outline"
            size="icon-sm"
            aria-label="축소"
            disabled={zoom <= ZOOMS[0] + 0.001}
            onClick={zoomOut}
          >
            <Minus />
          </Button>
          <span className="w-12 text-center text-xs tabular-nums text-muted-foreground" aria-live="polite">
            {zoomPick === null ? "맞춤" : `${Math.round(zoom * 100)}%`}
          </span>
          <Button
            variant="outline"
            size="icon-sm"
            aria-label="확대"
            disabled={zoom >= ZOOMS[ZOOMS.length - 1] - 0.001}
            onClick={zoomIn}
          >
            <Plus />
          </Button>
          <Button variant={zoomPick === null ? "secondary" : "outline"} size="sm" onClick={() => setZoomPick(null)}>
            <ScanSearch data-icon="inline-start" />
            폭에 맞춤
          </Button>
          <Button variant="outline" size="sm" onClick={download} disabled={graph.nodes.length === 0} className="ml-2">
            <Download data-icon="inline-start" />
            그래프 JSON
          </Button>
        </div>
      </div>

      {/* 범례 · 안내 */}
      {kindsPresent.length > 0 && (
        <div className="flex flex-col gap-1.5 md:flex-row md:items-center md:justify-between">
          <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted-foreground" aria-label="점 종류">
            {kindsPresent.map((k) => (
              <li key={k} className="flex items-center gap-1.5">
                <span aria-hidden className="size-2.5 rounded-full" style={{ background: NODE_KIND[k].color }} />
                {NODE_KIND[k].label}
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">
            점을 누르면 자세한 정보가, 마우스를 올리면 이어진 관계가 보입니다.
          </p>
        </div>
      )}

      <div className="relative">
        <Card className="overflow-hidden py-0">
          {graph.nodes.length === 0 ? (
            <Empty className="min-h-80">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <Network />
                </EmptyMedia>
                <EmptyTitle>그릴 관계가 없습니다</EmptyTitle>
                <EmptyDescription>
                  모델 AAS 를 등록하거나 AI 학습에서 데이터셋 AAS 를 만들면 여기에 나타납니다.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <div ref={boxRef} className="signal-grid-bg max-h-[75vh] overflow-auto" onClick={() => setSelected(null)}>
              <svg
                // 폭에 맞춤: CSS 로 칸 폭까지 줄인다(원래 크기보다 키우지는 않는다). 고른 배율: 그 크기 그대로.
                width={zoomPick === null ? "100%" : layout.width * zoomPick}
                height={zoomPick === null ? undefined : layout.height * zoomPick}
                style={zoomPick === null ? { maxWidth: layout.width, height: "auto" } : undefined}
                viewBox={`0 0 ${layout.width} ${layout.height}`}
                role="group"
                aria-label="모델 AAS 를 기준으로 한 데이터셋 · 학습 조합 · 모델 버전 관계"
                className="block"
              >
                <defs>
                  <marker
                    id="aas-arrow"
                    viewBox="0 0 10 10"
                    refX="9"
                    refY="5"
                    markerWidth="7"
                    markerHeight="7"
                    orient="auto-start-reverse"
                  >
                    <path d="M 0 0 L 10 5 L 0 10 z" fill="var(--muted-foreground)" opacity="0.6" />
                  </marker>
                  <marker
                    id="aas-arrow-on"
                    viewBox="0 0 10 10"
                    refX="9"
                    refY="5"
                    markerWidth="7"
                    markerHeight="7"
                    orient="auto-start-reverse"
                  >
                    <path d="M 0 0 L 10 5 L 0 10 z" fill="var(--primary)" />
                  </marker>
                </defs>

                {layout.columns.map((c) => (
                  <text
                    key={c.label}
                    x={c.x + NODE_W / 2}
                    y={24}
                    textAnchor="middle"
                    className="fill-muted-foreground"
                    style={{ fontSize: 11, fontWeight: 600 }}
                  >
                    {c.label}
                  </text>
                ))}

                <g>
                  {graph.edges.map((e) => {
                    const on = near?.edges.has(e.id) ?? false
                    const dim = near !== null && !on
                    const { d } = edgePath(e, layout.pos)
                    return (
                      <path
                        key={e.id}
                        d={d}
                        fill="none"
                        stroke={on ? "var(--primary)" : "var(--muted-foreground)"}
                        strokeOpacity={on ? 0.9 : dim ? 0.08 : 0.3}
                        strokeWidth={on ? 1.8 : 1.2}
                        markerEnd={on ? "url(#aas-arrow-on)" : "url(#aas-arrow)"}
                      />
                    )
                  })}
                </g>

                <g>
                  {graph.nodes.map((n) => (
                    <NodeBox
                      key={n.id}
                      node={n}
                      x={layout.pos[n.id].x}
                      y={layout.pos[n.id].y}
                      selected={selected === n.id}
                      dim={near !== null && !near.ids.has(n.id)}
                      onHover={setHover}
                      onSelect={(id) => setSelected((cur) => (cur === id ? null : id))}
                    />
                  ))}
                </g>

                {/* 선 이름: 고르거나 올려 둔 점에 닿은 선만 */}
                {near && (
                  <g pointerEvents="none">
                    {graph.edges
                      .filter((e) => near.edges.has(e.id))
                      .map((e) => {
                        const { mx, my } = edgePath(e, layout.pos)
                        const label = EDGE_KIND[e.kind].label
                        const w = label.length * 10 + 12
                        return (
                          <g key={e.id} transform={`translate(${mx - w / 2}, ${my - 9})`}>
                            <rect
                              width={w}
                              height={18}
                              rx={9}
                              fill="var(--card)"
                              stroke="var(--primary)"
                              strokeOpacity={0.4}
                            />
                            <text
                              x={w / 2}
                              y={12.5}
                              textAnchor="middle"
                              className="fill-primary"
                              style={{ fontSize: 10, fontWeight: 600 }}
                            >
                              {label}
                            </text>
                          </g>
                        )
                      })}
                  </g>
                )}
              </svg>
            </div>
          )}
        </Card>

        {selectedNode && (
          <Card
            role="dialog"
            aria-label={`${selectedNode.label} 정보`}
            className="absolute top-3 right-3 z-10 max-h-[calc(100%-1.5rem)] w-[min(20rem,calc(100%-1.5rem))] overflow-y-auto shadow-lg"
          >
            <CardHeader>
              <div className="flex items-center gap-2 pr-8">
                <span
                  aria-hidden
                  className="size-2.5 rounded-full"
                  style={{ background: NODE_KIND[selectedNode.kind].color }}
                />
                <span className="text-xs font-medium text-muted-foreground">{NODE_KIND[selectedNode.kind].label}</span>
              </div>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="닫기"
                className="absolute top-3 right-3"
                onClick={() => setSelected(null)}
              >
                <X />
              </Button>
              <CardTitle className="break-all text-base">{selectedNode.label}</CardTitle>
              {selectedNode.sub && <CardDescription>{selectedNode.sub}</CardDescription>}
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              {selectedNode.details.length > 0 && (
                <dl className="flex flex-col gap-2 text-sm">
                  {selectedNode.details.map((d) => (
                    <div key={d.label}>
                      <dt className="text-xs text-muted-foreground">{d.label}</dt>
                      <dd className="break-all">{d.value}</dd>
                    </div>
                  ))}
                </dl>
              )}
              {related.length > 0 && (
                <section className="flex flex-col gap-1.5">
                  <h3 className="text-xs font-semibold text-muted-foreground">이어진 것 {related.length}</h3>
                  <ul className="flex flex-col gap-1">
                    {related.map((r) => (
                      <li key={r.edge.id}>
                        <button
                          type="button"
                          onClick={() => setSelected(r.other.id)}
                          className="flex w-full flex-col items-start rounded-lg border border-[color:var(--signal-line)] px-2.5 py-1.5 text-left hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                        >
                          <span className="text-[11px] text-muted-foreground">
                            {r.outgoing ? "→" : "←"} {EDGE_KIND[r.edge.kind].label}
                          </span>
                          <span className="flex w-full items-center gap-1.5 text-sm">
                            <span
                              aria-hidden
                              className="size-2 shrink-0 rounded-full"
                              style={{
                                background: NODE_KIND[r.other.kind].color,
                              }}
                            />
                            <span className="truncate">{r.other.label}</span>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {selectedNode.href && (
                <Button nativeButton={false} render={<Link href={selectedNode.href} />}>
                  자세히 보기
                </Button>
              )}
            </CardContent>
          </Card>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        가운데의 모델 AAS 가 기준입니다. 왼쪽은 그 모델을 위해 만든 데이터, 오른쪽은 그 모델로 한 학습과 결과입니다.
        점과 선의 종류는 앞으로 지식그래프(온톨로지)의 클래스와 관계로 그대로 옮길 수 있게 정해 두었고, 「그래프 JSON」
        으로 지금 모양을 받아 볼 수 있습니다.
      </p>
    </div>
  )
}

function NodeBox({
  node,
  x,
  y,
  selected,
  dim,
  onHover,
  onSelect,
}: {
  node: GraphNode
  x: number
  y: number
  selected: boolean
  dim: boolean
  onHover: (id: string | null) => void
  onSelect: (id: string) => void
}) {
  const color = NODE_KIND[node.kind].color
  const hub = node.kind === "modelAas"
  return (
    <g
      transform={`translate(${x}, ${y})`}
      role="button"
      tabIndex={0}
      aria-label={`${NODE_KIND[node.kind].label}: ${node.label}`}
      aria-pressed={selected}
      opacity={dim ? 0.28 : 1}
      className="cursor-pointer outline-none [&:focus-visible>rect:first-child]:stroke-[var(--ring)]"
      onMouseEnter={() => onHover(node.id)}
      onMouseLeave={() => onHover(null)}
      onFocus={() => onHover(node.id)}
      onBlur={() => onHover(null)}
      onClick={(e) => {
        e.stopPropagation()
        onSelect(node.id)
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault()
          onSelect(node.id)
        }
      }}
    >
      <title>{node.sub ? `${node.label}\n${node.sub}` : node.label}</title>
      <rect
        width={NODE_W}
        height={NODE_H}
        rx={10}
        style={{
          fill: hub ? `color-mix(in oklch, ${color} 12%, var(--card))` : "var(--card)",
        }}
        stroke={selected || hub ? color : "var(--border)"}
        strokeWidth={selected ? 2.2 : hub ? 1.5 : 1}
      />
      <rect x={8} y={9} width={4} height={NODE_H - 18} rx={2} style={{ fill: color }} />
      <text x={20} y={node.sub ? 19 : 28} className="fill-foreground" style={{ fontSize: 12, fontWeight: 600 }}>
        {clip(node.label, 13.5, MIDDLE_CLIP.has(node.kind))}
      </text>
      {node.sub && (
        <text x={20} y={35} className="fill-muted-foreground" style={{ fontSize: 10.5 }}>
          {clip(node.sub, 15)}
        </text>
      )}
    </g>
  )
}
