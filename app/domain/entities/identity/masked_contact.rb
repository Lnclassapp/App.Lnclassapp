# 🧠 DOMAINE · Entities::Identity::MaskedContact
# Rôle : numéro masqué de l'écran « appareil reconnu » : `05 84 2• •• 85` (chiffres 6 à 8 cachés), jamais le numéro entier
# ADR  : XXXX appareil reconnu (§4.4)
module Entities
  module Identity
    module MaskedContact
      TEN_DIGITS = /\A\d{10}\z/

      # → String | nil ; nil si ce n'est pas exactement 10 chiffres : jamais un masque partiel.
      def self.of(contact)
        digits = contact.to_s
        return unless digits.match?(TEN_DIGITS)

        "#{digits[0, 2]} #{digits[2, 2]} #{digits[4]}• •• #{digits[8, 2]}"
      end

      # Les deux derniers chiffres, pour l'étiquette d'accessibilité « Numéro se terminant par … ».
      def self.last_two(contact)
        digits = contact.to_s
        digits[-2, 2] if digits.match?(TEN_DIGITS)
      end
    end
  end
end
