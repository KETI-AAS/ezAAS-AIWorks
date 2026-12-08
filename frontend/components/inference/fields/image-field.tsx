"use client"

import { useState } from "react"

import { useObjectUrl } from "@/hooks/use-object-url"

import { FilePicker } from "./file-picker"
import type { FilePartProps } from "./types"

export function ImageField(props: FilePartProps) {
  const { field, file } = props
  const url = useObjectUrl(file)
  const [size, setSize] = useState<{ url: string; w: number; h: number } | null>(null)
  const natural = size && size.url === url ? size : null
  const want = field.inputSize
  const differs = natural && want && (natural.w !== want[0] || natural.h !== want[1])

  return (
    <FilePicker {...props} look="card">
      {want || field.colorMode ? (
        <p className="text-xs text-muted-foreground" data-testid="image-spec">
          이 모델은 {want ? `${want[0]}×${want[1]}` : ""} {field.colorMode ?? ""} 이미지를 받습니다.
        </p>
      ) : null}
      {url ? (
        <div className="flex flex-col gap-1.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={url}
            alt="고른 이미지 미리보기"
            data-testid="image-preview"
            className="max-h-64 w-fit max-w-full rounded-lg border border-border object-contain"
            onLoad={(e) => setSize({ url, w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
          />
          {natural ? (
            <p className="text-xs text-muted-foreground" data-testid="image-size">
              고른 이미지 {natural.w}×{natural.h}
            </p>
          ) : null}
          {differs ? (
            <p className="text-xs text-amber-700 dark:text-amber-400" data-testid="image-size-notice">
              모델이 받는 크기({want![0]}×{want![1]})와 다릅니다.
            </p>
          ) : null}
        </div>
      ) : null}
    </FilePicker>
  )
}
