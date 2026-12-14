# 🧠 DOMAINE · Ports::Analytics::PresencePort
# Rôle : contrat d'écriture du temps passé : un battement ajoute 60 s à la ligne du jour de l'utilisateur
# ADR  : XXXX (temps passé et suivi des entretiens)
module Ports
  module Analytics
    module PresencePort
      # → true si 60 s ont été ajoutées, false sinon (écart avec le battement précédent < 50 s, ou plafond de 86 400 s atteint)
      def add_beat(user_id:, day:, at:)
        raise NotImplementedError, "#{self.class} doit implémenter #add_beat"
      end
    end
  end
end
