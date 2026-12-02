# 🧠 DOMAINE · Entities::Analytics::Definitions
# Rôle : définitions AARRR en Ruby pur (actif, activé, actifs de J8 à J14, k, part avec carte, revenu) ; les requêtes SQL en reprennent les constantes
# ADR  : XXXX (journal d'événements) · UDR : XXXX (tableau de bord AARRR)
module Entities
  module Analytics
    module Definitions
      # Élève activé : 1er exercice terminé au plus 7 jours après l'inscription (horodatage, pas jour calendaire).
      STUDENT_ACTIVATION_DAYS = 7
      # Enseignant activé : 5 élèves distincts terminent un exercice sous 14 jours de sa première assignation.
      TEACHER_ACTIVATION_DAYS = 14
      TEACHER_ACTIVATION_STUDENTS = 5
      # « Actifs de J8 à J14 » : actif (active_day) au moins un jour entre J8 et J14 après l'inscription.
      WEEK_2_DAYS = (8..14)
      # Rétention Jn : actif exactement le jour Jn ; semaine Sk : actif au moins un jour entre J(7(k-1)+1) et J(7k).
      DAYS_PER_WEEK = 7

      module_function

      def student_activated?(signed_up_at:, completed_at:)
        completed_at >= signed_up_at && completed_at <= signed_up_at + (STUDENT_ACTIVATION_DAYS * 86_400)
      end

      def teacher_activated?(distinct_students:) = distinct_students >= TEACHER_ACTIVATION_STUDENTS

      def active_week_2?(signed_up_on:, active_on:) = WEEK_2_DAYS.cover?((active_on - signed_up_on).to_i)

      # Parrainage : inscriptions par parrainage rapportées aux inscrits de la période ; nil sans inscrit.
      def k(referral_signups:, signups:)
        return nil unless signups.positive?

        (referral_signups.to_f / signups).round(2)
      end

      def card_share(carded:, active:) = rate(carded, active)

      # Pourcentage de 0 à 100, une décimale ; nil sur un ensemble vide (jamais 0 %).
      def rate(part, whole)
        return nil unless whole.to_i.positive?

        (part.to_f * 100 / whole).round(1)
      end

      # Revenu compté au mois d'activation : une annulation retire son montant du mois où elle a lieu.
      def net_revenue(activated_xof:, cancelled_xof:) = activated_xof - cancelled_xof
    end
  end
end
