# 🧠 DOMAINE · Policies::School::ManageSchoolHolidaysPolicy
# Rôle : l'équipe seule saisit et retire les vacances scolaires du référentiel ; tout autre acteur reçoit un refus (404 à l'écran)
# ADR  : 0028, XXXX (événements d'usage v2) §4.3.5
module Policies
  module School
    class ManageSchoolHolidaysPolicy
      def call(actor:)
        return Shared::Result.success if actor&.team?

        Shared::Result.failure(:forbidden)
      end
    end
  end
end
