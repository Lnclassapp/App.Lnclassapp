# 🌐 UI · Classroom::StudyRoomHelper — petits formats de la liste des salles et de la salle
# Rôle : l'heure d'une ligne de la liste (l'heure du jour, sinon « hier », sinon la date) ; l'extrait « Auteur : message » ; la ligne d'une séance
# UDR  : 0197 (chantier ux-salle-de-revision, lot V)
module Classroom
  module StudyRoomHelper
    EXCERPT_LENGTH = 60

    def study_room_time(at)
      today = Time.zone.today
      day = at.to_date
      return l(at, format: "%H:%M") if day == today
      return t("study_rooms.yesterday") if day == today - 1

      l(at, format: "%d/%m")
    end

    # « Bintou : on révise… » (le dernier message), sinon « Fractions · jeu. 10 déc. » (la prochaine séance) ; nil si la salle est vide.
    def study_room_preview(preview)
      if preview.post
        "#{preview.post.author_name.split.first} : #{truncate(preview.post.body.squish, length: EXCERPT_LENGTH)}"
      elsif preview.session
        "#{preview.session.title} · #{l(preview.session.starts_at, format: :short)}"
      end
    end

    def study_room_preview_time(preview) = (preview.post&.created_at || preview.session&.starts_at)
  end
end
