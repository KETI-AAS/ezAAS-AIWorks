"use client"

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"

/**
 * 눌리지 않는 버튼에 까닭을 붙인다. reason 이 비어 있으면 버튼만 그린다.
 * 비활성 버튼은 마우스 이벤트를 받지 않으므로 span 으로 감싸서 그 위에 툴팁을 단다.
 */
export function DisabledReason({ reason, children }: { reason?: string | null; children: React.ReactNode }) {
  if (!reason) return <>{children}</>
  return (
    <Tooltip>
      <TooltipTrigger render={<span tabIndex={0} className="inline-flex cursor-not-allowed"/>}>
        {children}
      </TooltipTrigger>
      <TooltipContent className="max-w-xs">{reason}</TooltipContent>
    </Tooltip>
  )
}
