# 🧠 DOMAINE · Ports::School::SchoolHolidayRepository
# Rôle : contrat des vacances scolaires du référentiel, saisies par l'équipe et lues par le Cockpit (gelé par le Lot 0 du pilotage produit)
# ADR  : XXXX (événements d'usage v2) §4.3.5 · UDR : XXXX (cockpit de l'équipe)
module Ports
  module School
    module SchoolHolidayRepository
      # → [Entities::School::SchoolHoliday], de la plus récente à la plus ancienne
      def all
        raise NotImplementedError, "#{self.class} doit implémenter #all"
      end

      # Périodes qui touchent l'intervalle [from, to] (bornes comprises). → [Entities::School::SchoolHoliday], dans l'ordre du début
      def between(from:, to:)
        raise NotImplementedError, "#{self.class} doit implémenter #between"
      end

      # → Result(Entities::School::SchoolHoliday avec son id)
      def add(holiday:)
        raise NotImplementedError, "#{self.class} doit implémenter #add"
      end

      # `public_id` : l'identifiant opaque de la période (celui des adresses). → Result(Entities::School::SchoolHoliday retirée) | failure(:not_found)
      def remove(public_id:)
        raise NotImplementedError, "#{self.class} doit implémenter #remove"
      end
    end
  end
end
