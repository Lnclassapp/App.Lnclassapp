# 🧠 DOMAINE · Entities::Analytics::CockpitSummary
# Rôle : la semaine du Cockpit prête à afficher : North Star, objectif, croissance, quatre leviers, « ce qui a bougé », acquisition, revenu
# ADR  : XXXX (événements d'usage v2) §4.3.5 · UDR : XXXX (cockpit de l'équipe) § Cockpit
module Entities
  module Analytics
    # learners : nil pour une semaine sans exercice terminé (jamais 0) ; series : { lundi => élèves apprenants } ; goal : WeeklyGoal ;
    # levers : { activated:, retention:, teachers:, classes: } → { value:, previous: } (+ share: pour activated) ;
    # movements : LeverMovement.top ; sources : [{ source:, count: }].
    CockpitSummary = Data.define(:week, :learners, :previous_learners, :series, :goal, :growth, :levers, :movements, :sources, :cards_activated)
  end
end
