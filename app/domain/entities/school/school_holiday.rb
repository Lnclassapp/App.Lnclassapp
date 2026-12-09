# 🧠 DOMAINE · Entities::School::SchoolHoliday
# Rôle : une période de vacances scolaires saisie par l'équipe dans le référentiel (début, fin comprise, libellé) ; lue par le Cockpit
# ADR  : XXXX (événements d'usage v2) §4.3.5 · UDR : XXXX (cockpit de l'équipe)
module Entities
  module School
    class SchoolHoliday
      include ActiveModel::Model

      LABEL_MAX = 60

      attr_accessor :id, :public_id, :starts_on, :ends_on, :label

      validates :starts_on, :ends_on, :label, presence: true
      validates :label, length: { maximum: LABEL_MAX }
    end
  end
end
