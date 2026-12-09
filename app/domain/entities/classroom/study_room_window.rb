# 🧠 DOMAINE · Entities::Classroom::StudyRoomWindow
# Rôle : la fenêtre d'une séance, `starts_at <= heure < ends_at` ; une seule définition pour l'écriture, la lecture et la clôture
# ADR  : 0153
module Entities
  module Classroom
    StudyRoomWindow = Data.define(:starts_at, :ends_at) do
      def state(at)
        return :waiting if at < starts_at

        at < ends_at ? :running : :closed
      end

      def open?(at) = state(at) == :running

      def remaining(at) = [ (ends_at - at).ceil, 0 ].max

      def until_start(at) = [ (starts_at - at).ceil, 0 ].max
    end
  end
end
