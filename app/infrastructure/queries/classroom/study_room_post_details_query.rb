# 🔌 INFRA · Charge les références réellement présentes dans les messages
# ADR : 0153
module Queries
  module Classroom
    class StudyRoomPostDetailsQuery
      def call(posts, moderation: false)
        posts = posts.to_a
        if moderation
          preload(posts, :classroom)
          preload(posts, :private_study_room)
        else
          preload(posts, :study_room_session)
          preload(posts, :reply_to)
        end
        parents = moderation ? [] : posts.filter_map { |post| post.reply_to if post.reply_to_id && !post.reply_to.hidden_at }
        preload(posts + parents, :author)
        preload(posts + parents, :author_invitation)
        posts
      end

      private

      def preload(posts, association)
        records = posts.select { |post| post["#{association}_id"] }
        ActiveRecord::Associations::Preloader.new(records:, associations: association).call if records.any?
      end
    end
  end
end
