import { Icon } from "#web/components/icon.tsx"

/** `school_admin/shared/_rank_note` : la phrase du serveur, une fois par page ; null si aucun geste n'est caché à cette fonction. */
export const RankNote = ({ note }: { note: string | null }) =>
  note && (
    <p id="rank_note" className="-mt-2 mb-6 flex items-start gap-1.5 text-xs text-mute">
      <Icon name="information-circle" variant="mini" size="sm" className="mt-px" />
      <span>{note}</span>
    </p>
  )
