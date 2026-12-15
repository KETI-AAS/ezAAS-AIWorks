export function JsonResult({ value }: { value: unknown }) {
  return (
    <pre className="max-h-[32rem] overflow-auto rounded-xl border border-border bg-muted/30 p-3 font-mono text-xs leading-5">
      {JSON.stringify(value, null, 2)}
    </pre>
  )
}
