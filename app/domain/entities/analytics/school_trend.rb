# 🧠 DOMAINE · Entities::Analytics::SchoolTrend
# Rôle : tendance d'un établissement sur 4 semaines (à risque, stable, en croissance) et « prochain geste » qui en découle ; Ruby pur
# ADR  : XXXX (événements d'usage v2) §4.3.5 · UDR : XXXX (cockpit de l'équipe)
module Entities
  module Analytics
    # `learners_start` : élèves apprenants à S-4 ; `learners_now` : à S ; `recent_assignment` : au moins un devoir donné dans les 14 jours qui finissent la semaine S.
    class SchoolTrend < Data.define(:learners_start, :learners_now, :recent_assignment)
      # Baisse de 20 % ou plus : à risque.
      RISK_DROP = -20.0
      # Hausse de 10 % ou plus : en croissance.
      GROWTH = 10.0
      # Jours sans devoir qui font un établissement à risque.
      QUIET_DAYS = 14
      NEXT_STEPS = { at_risk: :call_director, growing: :ask_testimonial, stable: :view_file }.freeze

      # Variation en pour cent de S-4 à S ; nil sans point de départ (jamais de 0 % inventé).
      def change
        return nil unless learners_start.positive?

        (learners_now - learners_start) * 100.0 / learners_start
      end

      def status
        return :at_risk if !recent_assignment || (change && change <= RISK_DROP)

        change && change >= GROWTH ? :growing : :stable
      end

      def next_step = NEXT_STEPS.fetch(status)
    end
  end
end
