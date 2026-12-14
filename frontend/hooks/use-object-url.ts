"use client"

import { useEffect, useState } from "react"

// 파일을 화면에 보이기 위한 주소. 파일이 바뀌거나 화면이 닫히면 거둔다.
export function useObjectUrl(file: File | null): string | null {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!file) {
      setUrl(null)
      return
    }
    const u = URL.createObjectURL(file)
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [file])
  return file ? url : null
}
