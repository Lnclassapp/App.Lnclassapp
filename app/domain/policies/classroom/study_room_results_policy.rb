# 🧠 DOMAINE · Policies::Classroom::StudyRoomResultsPolicy
# Rôle : après clôture, les participants non retirés et les correcteurs lisent les copies ; tous les membres non retirés, absents compris, lisent le sujet, le corrigé et le classement ; un participant retiré ne lit rien
# ADR  : 0153
module Policies
  module Classroom
    module StudyRoomResultsPolicy
      # copies : lire les réponses des autres ; ranking : lire le classement des notes sur 20 ; grading : noter ; publishing : publier le corrigé manuel (jamais sur un sujet corrigé automatiquement).
      Grant = Data.define(:copies, :ranking, :grading, :publishing)

      # state : la séance vue par le dépôt ; → Grant, ou nil quand le lecteur n'a aucun droit sur cette séance.
      def self.read(viewer, state)
        manual = !state.automatic
        return Grant.new(copies: true, ranking: true, grading: true, publishing: manual) if viewer.grader
        return unless viewer.student && state.participation != :removed

        Grant.new(copies: state.participation == :enrolled, ranking: true, grading: false, publishing: manual && organizer?(viewer, state))
      end

      def self.organizer?(viewer, state)
        (viewer.user_id.present? && viewer.user_id == state.organizer_id) || (viewer.invitation_id.present? && viewer.invitation_id == state.organizer_invitation_id)
      end
      private_class_method :organizer?
    end
  end
end
