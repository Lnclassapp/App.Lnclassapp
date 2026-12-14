# 🌐 DELIVERY · Teams::Cockpit::UserInterviewsController
# Rôle : écrit une étape du suivi d'entretien d'une personne (contactée, entretien fait, notes) ; succès : 303 vers la fiche, refus de saisie : la fiche en 422 (500 si la fiche ne se relit pas)
# ADR  : XXXX (temps passé et suivi des entretiens) §4 · UDR : XXXX (onglet « Utilisateurs » du Cockpit) §3 fiche · menace : équipe seule (404 sinon), étape et notes lues comme textes
module Teams
  module Cockpit
    class UserInterviewsController < BaseController
      include LoadsUserSheet

      def update
        result = record.call(actor: current_actor, public_id: text(:public_id), step: text(:step), notes: text(:notes),
                             expected_updated_at: read_version)
        return redirect_to(team_dashboard_user_path(params[:public_id], anchor: "interview"), notice: t(".saved"), status: :see_other) if result.success?
        return render_not_found if result.code.in?(%i[forbidden not_found])

        render_refused(result)
      end

      private

      def record
        UseCases::Analytics::RecordInterviewStep.new(users: Repositories::Analytics::UserUsageReadRepository.new, interviews: Repositories::Analytics::UserInterviewRepository.new,
                                                     policy: Policies::Analytics::ReadCockpitPolicy.new, clock: Time)
      end

      # La fiche est rendue avec la saisie intacte et l'erreur sous le champ.
      def render_refused(result)
        return render_not_found if load_sheet(text(:public_id))&.failure?

        # Refus de saisie : le texte et la version lue à l'ouverture sont gardés. Conflit : la fiche est celle de l'autre équipier, rien n'est écrasé.
        conflict = result.code == :conflict
        @notes = text(:notes) unless conflict
        @version = text(:version) unless conflict
        @errors = result.errors
        render "teams/cockpit/users/show", status: (@failed ? :internal_server_error : (conflict ? :conflict : :unprocessable_entity))
      end

      # La version (updated_at lu à l'ouverture, microsecondes) revient du champ caché ; absente ou illisible, elle ne correspond à aucune ligne.
      def read_version
        raw = text(:version)
        return nil if raw.blank?

        Time.iso8601(raw)
      rescue ArgumentError
        Time.at(0).utc
      end

      # Un paramètre qui n'est pas un texte (tableau, hash) vaut absent.
      def text(key)
        value = params[key]
        value if value.is_a?(String)
      end
    end
  end
end
