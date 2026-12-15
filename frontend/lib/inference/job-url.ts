// 주소의 ?job=12&done=9 를 읽고 쓴다. React 없음.
// done 은 도중에 넘기기 전에 이미 끝난 앞 조각의 결과 번호다. 새로 고쳐도 앞 조각을 다시 읽으려고 함께 둔다.
const positiveInt = (v: string | null): number | null => {
  const n = Number(v)
  return v !== null && Number.isInteger(n) && n > 0 ? n : null
}

export function readJobParams(search: string): { jobId: number | null; doneResultId: number | null } {
  const q = new URLSearchParams(search)
  const jobId = positiveInt(q.get("job"))
  // job 이 없으면 done 만으로는 뜻이 없다.
  return { jobId, doneResultId: jobId === null ? null : positiveInt(q.get("done")) }
}

// jobId 가 null 이면 둘 다 지운다. doneResultId 가 null 이면 done 만 지운다.
export function writeJobParams(url: URL, jobId: number | null, doneResultId: number | null): void {
  if (jobId === null) {
    url.searchParams.delete("job")
    url.searchParams.delete("done")
    return
  }
  url.searchParams.set("job", String(jobId))
  if (doneResultId === null) url.searchParams.delete("done")
  else url.searchParams.set("done", String(doneResultId))
}
