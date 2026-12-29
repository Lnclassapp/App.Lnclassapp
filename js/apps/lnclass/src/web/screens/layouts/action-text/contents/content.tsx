import { RichHtml } from "#web/components/rich-html.tsx"

/** `layouts/action_text/contents/_content` : le cadre d'un texte mis en forme, déjà nettoyé par le serveur. */
export const ActionTextContent = ({ html }: { html: string }) => <RichHtml className="trix-content" html={html} />
