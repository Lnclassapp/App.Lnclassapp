# 🔌 INFRA · Queries::Classroom::StudyRoomPreviewsQuery
# Rôle : en lecture groupée (une requête par nature, jamais une par salle), le dernier message visible et la prochaine séance de chaque salle de la liste, et le nombre de membres d'une salle
# ADR  : 0153 · UDR : 0197 (chantier ux-salle-de-revision, lot V)
module Queries
  module Classroom
    class StudyRoomPreviewsQuery
      Preview = Data.define(:post, :session)

      NONE = Preview.new(post: nil, session: nil)

      # Clauses figées par colonne : aucune valeur interpolée dans le SQL.
      POST_DISTINCT = {
        classroom_id: "DISTINCT ON (study_room_posts.classroom_id) study_room_posts.*",
        private_study_room_id: "DISTINCT ON (study_room_posts.private_study_room_id) study_room_posts.*"
      }.freeze
      SESSION_DISTINCT = {
        classroom_id: "DISTINCT ON (study_room_sessions.classroom_id) study_room_sessions.*",
        private_study_room_id: "DISTINCT ON (study_room_sessions.private_study_room_id) study_room_sessions.*"
      }.freeze

      # → { [kind, room.id] => Preview } pour « classe » (Orm::Classroom) et « privees » (Orm::PrivateStudyRoom).
      def call(classrooms:, private_rooms:, at: Time.current)
        {}.tap do |previews|
          fill(previews, "classe", :classroom_id, classrooms.map(&:id), at)
          fill(previews, "privees", :private_study_room_id, private_rooms.map(&:id), at)
        end
      end

      def member_count(access)
        return Orm::ClassroomStudent.where(classroom_id: access.room.id, left_at: nil).count if access.official?

        access.room.memberships.active.count + 1
      end

      private

      def fill(previews, kind, column, ids, at)
        return if ids.empty?

        posts = latest_posts(column, ids).index_by { it[column] }
        sessions = next_sessions(column, ids, at).index_by { it[column] }
        ids.each { |id| previews[[ kind, id ]] = Preview.new(post: posts[id], session: sessions[id]) }
      end

      def latest_posts(column, ids)
        posts = Orm::StudyRoomPost.visible.where(column => ids)
                                  .select(POST_DISTINCT.fetch(column))
                                  .order(column => :asc, id: :desc).to_a
        StudyRoomPostDetailsQuery.new.call(posts)
      end

      def next_sessions(column, ids, at)
        Orm::StudyRoomSession.where(column => ids).where("ends_at > ?", at)
                             .select(SESSION_DISTINCT.fetch(column))
                             .order(column => :asc, starts_at: :asc).to_a
      end
    end
  end
end
