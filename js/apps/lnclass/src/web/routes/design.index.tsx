import { createFileRoute } from "@tanstack/react-router"
import { devOnly } from "#web/components/design.tsx"
import { DesignIndex } from "#web/screens/shared/design/index.tsx"

export const Route = createFileRoute("/design/")({ beforeLoad: devOnly, component: DesignIndex })
