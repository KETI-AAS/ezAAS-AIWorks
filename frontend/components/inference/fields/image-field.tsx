"use client"

import { useState } from "react"

import { Button } from "@/components/ui/button"
import { useObjectUrl } from "@/hooks/use-object-url"
import { fitImage, modelSize } from "@/lib/inference/image-fit"

import { FilePicker } from "./file-picker"
import type { FilePartProps } from "./types"

export function ImageField(props: FilePartProps) {
  const { field, file } = props
  const url = useObjectUrl(file)
  const [size, setSize] = useState<{ url: string; w: number; h: number } | null>(null)
  const natural = size && size.url === url ? size : null
  const want = modelSize(field.inputSize)
  const differs = natural && want && (natural.w !== want.width || natural.h !== want.height)
  // 맞춰 보내기를 고르면 원본을 여기 두고 위에는 맞춘 파일을 올린다. 파일이 밖에서 바뀌면 이 기억은 버려진다
  const [swap, setSwap] = useState<{ original: File; fitted: File } | null>(null)
  const [failed, setFailed] = useState(false)
  const fitted = swap !== null && swap.fitted === file

  const fit = async () => {
    if (!file || !want) return
    setFailed(false)
    try {
      const next = await fitImage(file, want)
      setSwap({ original: file, fitted: next })
      props.onChange(next)
    } catch {
      setFailed(true)
    }
  }

  return (
    <FilePicker {...props} look="card">
      <p className="text-xs text-muted-foreground" data-testid="image-spec">
        {want ? `모델 입력 크기 ${want.height}×${want.width} (높이×너비)` : "모델이 크기를 알리지 않음"}
        {field.colorMode ? ` · 색 ${field.colorMode}` : ""}
      </p>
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
              {fitted ? "보낼 이미지" : "고른 이미지"} {natural.w}×{natural.h} (너비×높이)
            </p>
          ) : null}
          {differs ? (
            <p className="text-xs text-amber-700 dark:text-amber-400" data-testid="image-size-notice">
              모델 입력 크기({want!.height}×{want!.width}, 높이×너비)와 다릅니다.
            </p>
          ) : null}
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="보낼 크기">
            <Button type="button" size="sm" variant={fitted ? "outline" : "secondary"} aria-pressed={!fitted} disabled={props.disabled} onClick={() => fitted && props.onChange(swap!.original)}>
              원본 그대로 보내기
            </Button>
            <Button type="button" size="sm" variant={fitted ? "secondary" : "outline"} aria-pressed={fitted} disabled={props.disabled || !want || (!fitted && !differs)} onClick={() => !fitted && void fit()}>
              모델 크기로 맞춤
            </Button>
          </div>
          {want ? (
            <p className="text-xs text-muted-foreground" data-testid="image-fit-note">
              맞춤은 브라우저에서 비율을 지키지 않고 늘이거나 줄여(자르지 않음) PNG 로 보냅니다.
            </p>
          ) : null}
          {failed ? (
            <p role="alert" className="text-xs text-destructive">
              이 브라우저에서 크기를 바꾸지 못했습니다. 원본 그대로 보낼 수 있습니다.
            </p>
          ) : null}
        </div>
      ) : null}
    </FilePicker>
  )
}
