# 🔌 INFRA · Queries::School::DirectionWindowQuery
# Rôle : lectures de l'accueil de la direction sur la fenêtre des 7 derniers jours : devoirs donnés et rendus, élèves qui ont travaillé, dernier devoir de chaque enseignant
# ADR  : 0065, 0067 · UDR : accueil-direction-adoption-des-enseignants (§3.2, §3.3, §3.5) · une requête par lecture, quel que soit le volume ; jamais d'événement d'un autre établissement
module Queries
  module School
    class DirectionWindowQuery
      # Un élève présent : adhésion non quittée, compte non anonymisé (ADR-0065 §4).
      PRESENT_STUDENT = "JOIN users ON users.id = exercise_sessions.student_id AND users.anonymized_at IS NULL " \
                        "JOIN classroom_students ON classroom_students.student_id = exercise_sessions.student_id AND classroom_students.left_at IS NULL"

      # { public_id de classe => devoirs donnés dans la fenêtre } ; span : AdoptionWindow::Span.
      def assignments_given(school_id:, school_year:, span:)
        Orm::ClassroomAssignment.joins(:classroom).where(classrooms: active(school_id, school_year), assigned_at: range(span))
                                .group("classrooms.public_id").count
      end

      # { public_id de classe => (devoir, élève présent) rendus } parmi les devoirs donnés dans la fenêtre : une copie rendue est
      # une session terminée, comptée une fois par (devoir, élève) même si l'élève a fait l'exercice deux fois (ADR-0072 §4.4).
      def handed_in(school_id:, school_year:, span:)
        Orm::ClassroomAssignment.joins(:classroom).where(classrooms: active(school_id, school_year), assigned_at: range(span))
                                .joins("JOIN exercise_sessions ON exercise_sessions.classroom_assignment_id = classroom_assignments.id " \
                                       "AND exercise_sessions.status = 'completed'")
                                .joins("JOIN classroom_students ON classroom_students.classroom_id = classroom_assignments.classroom_id " \
                                       "AND classroom_students.student_id = exercise_sessions.student_id AND classroom_students.left_at IS NULL")
                                .joins("JOIN users ON users.id = exercise_sessions.student_id AND users.anonymized_at IS NULL")
                                .group("classrooms.public_id")
                                .pluck(Arel.sql("classrooms.public_id"), Arel.sql("COUNT(DISTINCT (classroom_assignments.id, exercise_sessions.student_id))"))
                                .to_h
      end

      # Élèves présents distincts qui ont terminé un exercice dans la fenêtre, et dans les 7 jours d'avant. → [courante, précédente]
      # Une session donnée par un devoir compte dans l'établissement de ce devoir seulement (un élève inscrit dans deux établissements
      # ne travaille pas pour l'autre) ; une session sans devoir (entraînement libre) n'appartient à aucun et suit l'élève présent.
      def students_worked(school_id:, school_year:, window:)
        current_from = window.current.from.in_time_zone
        wide = window.previous.from.in_time_zone...(window.current.to + 1).in_time_zone
        count = "COUNT(DISTINCT exercise_sessions.student_id)"
        Orm::ExerciseSession.where(status: "completed", completed_at: wide)
                            .joins(PRESENT_STUDENT)
                            .joins("JOIN classrooms ON classrooms.id = classroom_students.classroom_id")
                            .where(classrooms: active(school_id, school_year))
                            .joins("LEFT JOIN classroom_assignments ON classroom_assignments.id = exercise_sessions.classroom_assignment_id " \
                                   "LEFT JOIN classrooms AS assignment_classrooms ON assignment_classrooms.id = classroom_assignments.classroom_id")
                            .where("exercise_sessions.classroom_assignment_id IS NULL OR assignment_classrooms.school_id = ?", school_id)
                            .pick(Arel.sql(filtered(count, "exercise_sessions.completed_at >= ?", current_from)),
                                  Arel.sql(filtered(count, "exercise_sessions.completed_at < ?", current_from)))
      end

      # rows : SchoolTeachersQuery::TeacherRow de la page « Enseignants » (sa définition, retirés exclus). → [TeacherAdoption::Teacher],
      # dans l'ordre reçu. last_assignment_on : le dernier `assignment_created` de l'enseignant sur une classe de cet établissement.
      def teachers(school_id:, rows:)
        links = Orm::TeacherSchool.joins(:teacher).where(school_id:, users: { public_id: rows.map(&:public_id) })
                                  .pluck("users.public_id", :teacher_id, :created_at).to_h { |public_id, id, joined| [ public_id, [ id, joined ] ] }
        last = Orm::AnalyticsEvent.where(name: "assignment_created", school_id:, user_id: links.values.map(&:first))
                                  .group(:user_id).maximum(:occurred_on)
        rows.map do |row|
          id, joined = links.fetch(row.public_id)
          Entities::School::TeacherAdoption::Teacher.new(
            public_id: row.public_id, first_name: row.first_name, name: row.name, material: Queries::Identity::TeacherMaterialsQuery.label(row.materials),
            classrooms_count: row.classroom_names.size, last_assignment_on: last[id], joined_on: joined.to_date
          )
        end
      end

      private

      def active(school_id, school_year) = { school_id:, school_year:, status: "active" }

      # Du premier jour inclus au lendemain du dernier exclu, à l'heure d'Abidjan.
      def range(span) = span.from.in_time_zone...(span.to + 1).in_time_zone

      def filtered(aggregate, condition, value)
        Orm::ExerciseSession.sanitize_sql_array([ "#{aggregate} FILTER (WHERE #{condition})", value ])
      end
    end
  end
end
