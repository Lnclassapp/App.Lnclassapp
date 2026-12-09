# 🌐 DELIVERY · Teams::SchoolHolidaysController
# Rôle : l'équipe ajoute et retire les vacances scolaires dans le référentiel ; tout autre rôle reçoit une page introuvable, rien n'est écrit
# ADR  : 0028, XXXX (événements d'usage v2) §4.3.5 · UDR : XXXX (cockpit de l'équipe)
module Teams
  class SchoolHolidaysController < BaseController
    include ReferentialPage

    # Succès : retour au référentiel, sur la section. Refus de saisie (fin avant début…) : la page en 422, rien n'est écrit.
    def create
      @holiday_form = @form = form_input
      load_referential
      render_result add_holiday.call(actor: current_actor, dto: @holiday_form), form: "teams/referentials/show",
                                                                                   success: lambda { |holiday|
        redirect_to teams_referential_path(anchor: "vacances"), notice: t(".added", label: holiday.label), status: :see_other
      }
    end

    def destroy
      render_result remove_holiday.call(actor: current_actor, public_id: params[:public_id].to_s), success: lambda { |holiday|
        redirect_to teams_referential_path(anchor: "vacances"), notice: t(".removed", label: holiday.label), status: :see_other
      }
    end

    private

    # Un compte hors équipe ne reçoit pas de preuve que l'écran existe : 404, pas 403.
    def render_forbidden = render_not_found

    def form_input = Dtos::School::SchoolHolidayInput.new(params.expect(school_holiday: %i[starts_on ends_on label]))

    def add_holiday = UseCases::School::AddSchoolHoliday.new(**dependencies)
    def remove_holiday = UseCases::School::RemoveSchoolHoliday.new(**dependencies)

    def dependencies
      { holidays: Repositories::School::SchoolHolidayRepository.new, audit_log: Repositories::Identity::AuditLogRepository.new,
        transaction: Repositories::Shared::Transaction.new, policy: Policies::School::ManageSchoolHolidaysPolicy.new, clock: Time.zone }
    end
  end
end
