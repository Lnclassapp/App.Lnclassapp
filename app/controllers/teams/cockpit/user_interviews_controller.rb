# 🌐 DELIVERY · Teams::Cockpit::UserInterviewsController
# Rôle : écrit une étape du suivi d'entretien d'une personne (contactée, entretien fait, notes) ; succès : 303 vers la fiche, refus de saisie : la fiche en 422 (500 si la fiche ne se relit pas)
# ADR  : XXXX (temps passé et suivi des entretiens) §4 · UDR : XXXX (onglet « Utilisateurs » du Cockpit) §3 fiche · menace : équipe seule (404 sinon), étape et notes lues comme textes
module Teams
  module Cockpit
    class UserInterviewsController < BaseController
      include LoadsUserSheet

      def update
        result = record.call(actor: current_actor, public_id: text(:public_id), step: text(:step), notes: text(:notes))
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

        @notes = text(:notes)
        @errors = result.errors
        render "teams/cockpit/users/show", status: (@failed ? :internal_server_error : :unprocessable_entity)
      end

      # Un paramètre qui n'est pas un texte (tableau, hash) vaut absent.
      def text(key)
        value = params[key]
        value if value.is_a?(String)
      end
    end
  end
end
