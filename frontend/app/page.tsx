import { Home } from "@/components/works/home"
import { NotYet } from "@/components/works/not-yet"
import { dataSource } from "@/lib/data-source"

export default async function HomePage() {
  const catalog = await (await dataSource()).catalog()
  if (catalog.state !== "ok") return <NotYet />
  return <Home {...catalog.data} />
}
