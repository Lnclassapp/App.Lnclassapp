import { createFileRoute } from "@tanstack/react-router"
import { devOnly } from "#web/components/design.tsx"
import { More } from "#web/screens/shared/design/more.tsx"

export const Route = createFileRoute("/design/plus")({ beforeLoad: devOnly, component: More })
