# 🌐 DELIVERY · Teams::ReferentialsController
# Rôle : page « Référentiel » de l'équipe (RE-03) : tuiles des DRENA, niveaux, séries, matières, barème et illustrations d'annonce, structure scolaire, vacances scolaires
# ADR  : 0026, 0028, 0034, 0058, 0081, XXXX (événements d'usage v2) · UDR : 0018, 0068 (§3.4), 0075 (§3.6), XXXX (cockpit de l'équipe) · garde : celle de BaseController (équipe seule, 403 sinon)
module Teams
  class ReferentialsController < BaseController
    include ReferentialPage

    def show
      load_referential
      @holiday_form = Dtos::School::SchoolHolidayInput.new
    end
  end
end
