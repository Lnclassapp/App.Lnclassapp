# 🌐 UI · Classroom::StudyRoomHelper — petits formats de la liste des salles et de la salle
# Rôle : l'heure d'une ligne de la liste (l'heure du jour, sinon « hier », sinon la date) ; l'extrait « Auteur : message » ; la ligne d'une séance ; un nombre de points à la française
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
        "#{preview.post.author_name.split.first} : #{truncate(preview.post.body.squish, length: EXCERPT_LENGTH, escape: false)}"
      elsif preview.session
        "#{preview.session.title} · #{l(preview.session.starts_at, format: :short)}"
      end
    end

    def study_room_preview_time(preview) = (preview.post&.created_at || preview.session&.starts_at)

    # Lot D : « 12 min 05 s » depuis des secondes, avec les mêmes libellés que le décompte du navigateur.
    def study_room_duration(seconds)
      seconds = [ seconds.ceil, 0 ].max
      hours, rest = seconds.divmod(3600)
      minutes, secs = rest.divmod(60)
      return "#{t("classroom.study_room_copies.show.hours", count: hours)} #{t("classroom.study_room_copies.show.minutes", count: format("%02d", minutes))}" if hours.positive?
      return "#{t("classroom.study_room_copies.show.minutes", count: minutes)} #{t("classroom.study_room_copies.show.seconds", count: format("%02d", secs))}" if minutes.positive?

      t("classroom.study_room_copies.show.seconds", count: secs)
    end

    # Les libellés que le navigateur reprend tels quels pour ses décomptes.
    def study_room_duration_labels
      { hours_value: t("classroom.study_room_copies.show.hours", count: "%{count}"), minutes_value: t("classroom.study_room_copies.show.minutes", count: "%{count}"),
        seconds_label_value: t("classroom.study_room_copies.show.seconds", count: "%{count}") }
    end

    # Lot F : « 6,5 », « 14,5 », « 8 » (virgule, sans zéros inutiles).
    def study_room_number(value) = number_with_precision(value, precision: 2, strip_insignificant_zeros: true, separator: ",")

    # La réponse d'un élève à une question figée, en texte lisible (jamais la correction) : ids de propositions traduits en leur texte.
    def study_room_answer_text(question, value)
      return if value.blank?

      texts = (question["options"].to_a + question["choices"].to_a + question["blank_options"].to_a.flatten).to_h { [ it["id"], it["text"] ] }
      case value
      when Hash then value.map { |id, answer| "#{texts.fetch(id, id)} → #{texts.fetch(answer, answer)}" }.join(" · ")
      when Array then value.map { texts.fetch(it, it) }.reject(&:blank?).join(" · ").presence
      else texts.fetch(value, value)
      end
    end
  end
end
