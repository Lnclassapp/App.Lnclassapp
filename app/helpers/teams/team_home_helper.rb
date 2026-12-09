# 🌐 UI · Teams::TeamHomeHelper — mise en forme de l'accueil de l'équipe (maquette equipe-accueil.html)
# Rôle : lien, icône, ancienneté et échéance d'une ligne de « À traiter » ; jours et variation du pouls ; date du jour. Aucune lecture : tout vient du contrôleur
# ADR  : XXXX (événements d'usage v2) · UDR : XXXX (cockpit de l'équipe), 0007
module Teams
  module TeamHomeHelper
    # Icône et teinte de la pastille de chaque sorte de ligne (jetons du design system, jamais une couleur en dur).
    INBOX_ICONS = { study_room_report: [ "flag", "bg-warning-soft text-warning" ],
                    pending_teacher: [ "user-plus", "bg-tint-indigo text-ink" ],
                    deletion_request: [ "trash", "bg-tint-pink text-ink" ] }.freeze

    # L'écran qui traite la ligne : la liste des signalements, la fiche de l'établissement (la demande d'un enseignant s'y valide),
    # la liste des demandes de suppression.
    def team_inbox_path(item)
      case item.kind
      when :study_room_report then teams_study_room_reports_path
      when :pending_teacher then school_path(item.reference)
      else teams_deletion_requests_path
      end
    end

    # « reçu aujourd'hui », « en attente depuis 5 jours ».
    def team_inbox_age(item, now)
      days = item.age_days(now)
      days.zero? ? t("teams.homes.show.inbox.age_today") : t("teams.homes.show.inbox.age", count: days)
    end

    # Une demande de suppression dit son échéance (réception + 30 jours), ambre à 5 jours ou moins : { due_on:, stage: }.
    def team_inbox_due(item, today)
      requested_on = item.since.to_date
      { due_on: Entities::Identity::DeletionRequest.due_on(requested_on),
        stage: Entities::Identity::DeletionRequest.stage(requested_on:, today:) }
    end

    # « lun.–mar. » : du lundi à aujourd'hui, un seul jour le lundi.
    def team_pulse_days(pulse)
      first = l(pulse.current.begin, format: "%a.")
      return t("teams.homes.show.pulse.day", first:) if pulse.days == 1

      t("teams.homes.show.pulse.days", first:, last: l(pulse.today, format: "%a."))
    end

    # « ↑ +4 % », « ↓ −50 % », « 0 % » ; « — » sans point de comparaison. Le sens se dit par le signe et la flèche, jamais par la couleur.
    def team_pulse_change(change)
      return Teams::CockpitHelper::DASH if change.nil?

      sign = (change.positive? && "+") || (change.negative? && Teams::CockpitHelper::MINUS) || ""
      arrow = (change.positive? && "↑ ") || (change.negative? && "↓ ") || ""
      "#{arrow}#{t('teams.homes.show.pulse.change', sign:, value: change.abs, nbsp: Teams::CockpitHelper::NBSP)}"
    end

    # « Mardi 8 décembre ».
    def team_home_date(date) = l(date, format: "%A %-d %B").upcase_first
  end
end
