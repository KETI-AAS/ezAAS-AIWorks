"use client"

import { useEffect, useId, useRef, useState } from "react"

import { DROP_HINT, DROP_NOW, guardStrayDrops, hasFiles, takeFiles } from "@/lib/works/file-drop"
import { cn } from "@/lib/utils"

/**
 * 파일을 올리는 칸 하나. 칸 어디를 눌러도 파일 고르는 창이 열리고, 파일을 끌어다 놓아도 같은 길로 들어온다.
 * - 통째로 누르기: 칸 전체가 label 이고 안의 input 은 화면에서만 숨긴다. 안의 버튼 · 링크는 자기 일만 한다(label 이 대신 누르지 않는다).
 * - 키보드: 숨긴 input 이 Tab 한 자리이고 Enter · Space 로 열린다. 초점이 오면 칸 둘레에 고리가 보인다.
 * - 끌어다 놓기: 끌고 들어오면 칸이 밝아지고 「여기에 놓으세요」. 안쪽 요소를 지날 때 깜박이지 않도록 들어옴 · 나감을 센다.
 * - 놓은 파일도 고른 파일과 같은 검사(accept · multiple)를 지난다. 받지 못하면 onReject(화면의 오류 길) 또는 칸 안 안내로 알린다.
 * - 올리는 중(disabled)에는 고르기도 놓기도 막고 흐리게 보인다.
 */
export function FileDrop({
  accept,
  multiple = false,
  disabled = false,
  onFiles,
  onReject,
  inputId,
  inputRef,
  inputProps,
  hint = DROP_HINT,
  hintClassName,
  className,
  children,
}: {
  accept?: string
  multiple?: boolean
  disabled?: boolean
  onFiles: (files: File[]) => void
  /** 화면이 이미 보이는 오류 길. 없으면 칸 안에 짧은 안내를 보인다. */
  onReject?: (rejected: File[], message: string) => void
  /** 숨긴 input 의 id. 없으면 스스로 만든다. */
  inputId?: string
  /** 안의 버튼이 같은 창을 열 수 있게 input 을 바깥에서 쥘 때. */
  inputRef?: React.RefObject<HTMLInputElement | null>
  /** aria-label · aria-describedby 같은 input 속성. */
  inputProps?: Omit<React.InputHTMLAttributes<HTMLInputElement>, "type" | "accept" | "multiple" | "disabled" | "onChange" | "id" | "className">
  /** 한 줄 안내. null 이면 그리지 않는다(칸 글에 이미 있을 때). */
  hint?: string | null
  hintClassName?: string
  className?: string
  children: React.ReactNode
}) {
  const auto = useId()
  const id = inputId ?? auto
  const own = useRef<HTMLInputElement>(null)
  const ref = inputRef ?? own
  const depth = useRef(0)
  const [dragging, setDragging] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  // 칸이 떠 있는 동안, 칸 밖에 떨어뜨린 파일이 화면을 바꾸지 못하게 한다. 끌기가 칸 밖에서 끝나도 밝힘이 남지 않게 함께 푼다.
  useEffect(() => {
    const off = guardStrayDrops(window)
    const clear = () => {
      depth.current = 0
      setDragging(false)
    }
    window.addEventListener("drop", clear)
    window.addEventListener("dragend", clear)
    return () => {
      off()
      window.removeEventListener("drop", clear)
      window.removeEventListener("dragend", clear)
    }
  }, [])

  useEffect(() => {
    if (disabled) {
      depth.current = 0
      setDragging(false)
    }
  }, [disabled])

  const take = (files: ArrayLike<File> | null | undefined) => takeFiles(files, { accept, multiple, disabled, onFiles, onReject, onMessage: setMessage })

  return (
    <label
      htmlFor={id}
      data-file-drop
      data-dragging={dragging || undefined}
      data-disabled={disabled || undefined}
      aria-disabled={disabled || undefined}
      onDragEnter={(e) => {
        if (disabled || !hasFiles(e.dataTransfer)) return
        e.preventDefault()
        depth.current += 1
        setDragging(true)
      }}
      onDragOver={(e) => {
        if (!hasFiles(e.dataTransfer)) return
        e.preventDefault()
        e.dataTransfer.dropEffect = disabled ? "none" : "copy"
      }}
      onDragLeave={(e) => {
        if (disabled || !hasFiles(e.dataTransfer)) return
        depth.current = Math.max(0, depth.current - 1)
        if (depth.current === 0) setDragging(false)
      }}
      onDrop={(e) => {
        if (!hasFiles(e.dataTransfer)) return
        e.preventDefault()
        depth.current = 0
        setDragging(false)
        take(e.dataTransfer.files)
      }}
      className={cn(
        "relative cursor-pointer transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-offset-2",
        className,
        dragging && "border-dashed border-primary bg-primary/10",
        disabled && "cursor-not-allowed opacity-60",
      )}
    >
      {children}
      {hint ? <span className={cn("text-sm text-muted-foreground", hintClassName)}>{hint}</span> : null}
      {message ? (
        <span role="alert" data-file-drop-message className="text-sm font-medium text-destructive">
          {message}
        </span>
      ) : null}
      <input
        {...inputProps}
        ref={ref}
        id={id}
        type="file"
        accept={accept}
        multiple={multiple}
        disabled={disabled}
        className="sr-only"
        onChange={(e) => {
          take(e.target.files)
          e.target.value = ""
        }}
      />
      {dragging ? (
        <span aria-live="polite" className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-[inherit] bg-primary/10 text-lg font-semibold text-primary">
          {DROP_NOW}
        </span>
      ) : null}
    </label>
  )
}
