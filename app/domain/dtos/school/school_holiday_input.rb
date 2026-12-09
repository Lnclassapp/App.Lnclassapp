# 🧠 DOMAINE · Dtos::School::SchoolHolidayInput
# Rôle : forme d'une période de vacances saisie à l'écran : début, fin (jamais avant le début) et libellé de 60 caractères au plus
# ADR  : XXXX (événements d'usage v2) §4.3.5 · UDR : XXXX (cockpit de l'équipe)
module Dtos
  module School
    class SchoolHolidayInput
      include ActiveModel::Model
      include ActiveModel::Attributes

      attribute :starts_on, :date
      attribute :ends_on, :date
      attribute :label, :string

      validates :starts_on, :ends_on, :label, presence: true
      validates :label, length: { maximum: Entities::School::SchoolHoliday::LABEL_MAX }
      validate :ends_on_not_before_starts_on

      # Un libellé fait d'espaces n'est pas un libellé : il devient nil.
      def label = super.to_s.squish.presence

      private

      def ends_on_not_before_starts_on
        errors.add(:ends_on, :before_start) if starts_on && ends_on && ends_on < starts_on
      end
    end
  end
end
