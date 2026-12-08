// 「치는 대로 찾기」 의 순수 몸통(0241). React 없음 — 검색 칸 부품(components/ui/search-input.tsx)이 쓴다.
// 멈춤(LIVE_SEARCH_DELAY_MS) 뒤에 한 번만 보내고, 지우면 바로 보내고, 같은 글은 다시 보내지 않는다.

export const LIVE_SEARCH_DELAY_MS = 250

/** 아직 조합 중인 끝의 낱자(ㄱ · ㅏ …). 이것까지 넣어 찾으면 잠깐 0 건이 된다. */
const TRAILING_JAMO = /[ㄱ-ㅣ]+$/

/** 0 건일 때 보이는 한 줄. */
export const noMatchText = (query: string): string => `「${query.trim()}」 와 맞는 항목이 없습니다`

export function createLiveSearch({
  initial,
  send,
  normalize,
  delayMs = LIVE_SEARCH_DELAY_MS,
}: {
  initial: string
  send: (query: string) => void
  normalize: (text: string) => string
  delayMs?: number
}) {
  let last = initial
  let echoes: string[] = [] // 보냈지만 바깥 값으로 아직 돌아오지 않은 글
  let timer: ReturnType<typeof setTimeout> | undefined

  const cancel = () => {
    if (timer !== undefined) clearTimeout(timer)
    timer = undefined
  }
  const fire = (query: string) => {
    cancel()
    if (query === last) return
    last = query
    echoes.push(query)
    send(query)
  }

  return {
    cancel,
    /** 칸의 글이 바뀜. composing: 한글 조합 중. */
    change(text: string, composing: boolean) {
      cancel()
      const stable = composing ? text.replace(TRAILING_JAMO, "") : text
      const query = normalize(stable)
      if (query === "") {
        if (stable === text) fire(query) // 진짜로 지운 것 — 첫 낱자만 친 것은 기다린다
        return
      }
      if (query !== last) timer = setTimeout(() => fire(query), delayMs)
    },
    /** Enter: 기다리지 않고 지금 글로. */
    submit(text: string) {
      fire(normalize(text))
    },
    /**
     * 바깥 값(주소 · 초기화 단추)이 바뀜. 칸에 넣을 글을 돌려준다.
     * 내가 보낸 글이 늦게 돌아온 것이면 null — 그 사이 더 친 글을 덮지 않는다.
     */
    receive(value: string): string | null {
      const at = echoes.indexOf(value)
      if (at >= 0) {
        echoes = echoes.slice(at + 1)
        return null
      }
      cancel()
      echoes = []
      last = value
      return value
    },
  }
}
