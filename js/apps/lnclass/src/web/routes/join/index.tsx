import { createFileRoute, redirect } from "@tanstack/react-router"

/** L'ancienne adresse de l'inscription, encore imprimée : redirection permanente, sans sa recherche. */
export const Route = createFileRoute("/join/")({
  beforeLoad: () => {
    throw redirect({ href: "/student-signup", statusCode: 301 })
  },
})
