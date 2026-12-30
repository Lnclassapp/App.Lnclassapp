import { createFileRoute } from "@tanstack/react-router"
import { devOnly } from "#web/components/design.tsx"
import { DesignModal } from "#web/screens/shared/design/interactions.tsx"

export const Route = createFileRoute("/design/modal")({ beforeLoad: devOnly, component: DesignModal })
