# 🔌 INFRA · Queries::Classroom::TeacherTodayQuery
# Rôle : les faits de « À faire aujourd'hui » : par classe de l'enseignant, effectif présent, devoirs échus non rendus, remédiation possible, dernier devoir ; lecture en direct, aucun cache
# ADR  : 0041, 0067, 0072 (§4.4), 0101, ADR-XXXX-evenements-d-usage-v2 (reminder_sent, followup_viewed) · UDR : accueil-enseignant-a-faire-aujourd-hui (§3.2) · nombre fixe de requêtes (11), quel que soit le nombre de classes
module Queries
  module Classroom
    class TeacherTodayQuery
      Today = Entities::Classroom::TeacherToday
      # Un exercice publié de la même fiche, tel que ClassRemediation.pick le lit.
      Candidate = Data.define(:id, :exercise_type)
      COLUMNS = %w[classrooms.id classrooms.public_id classrooms.name levels.name levels.position levels.slug series.name series.slug].freeze
      OVERDUE_COLUMNS = %w[classroom_assignments.id classroom_assignments.public_id classroom_assignments.classroom_id classroom_assignments.due_on
                           exercises.id exercises.title exercises.essential_id].freeze
      ASSIGNMENT_ID = "properties->>'assignment_id'".freeze

      # school_id : l'établissement courant (ADR-0094 §4.6) ; today : le jour d'Abidjan, qui fixe aussi l'année scolaire (ADR-0041).
      # → [Entities::Classroom::TeacherToday::Facts], une par classe active de l'année, dans l'ordre (niveau, nom).
      def call(teacher_id:, school_id:, today: Date.current)
        rows = classrooms(teacher_id, school_id, today)
        return [] if rows.empty?

        ids = rows.map(&:first)
        students = present_students(ids)
        totals = assignment_totals(ids)
        overdue = overdue_assignments(teacher_id, school_id, ids, today).group_by { it[2] }
        gaps = classroom_gaps(overdue, students)
        chases = overdue.transform_values { |list| list.sort_by { [ it[3], it[0] ] }.find { |assignment| gaps.fetch(assignment[0]) } }.compact
        latest = overdue.transform_values { |list| list.max_by { [ it[3], it[0] ] } }
        reminded = reminded_today(chases.values.map(&:first), today)
        viewed = viewed_by(teacher_id, latest.values.map(&:first))
        remediations = remediation_data(latest, students)
        rows.map { |row| facts(row, students:, totals:, chases:, latest:, gaps:, reminded:, viewed:, remediations:) }
      end

      private

      def classrooms(teacher_id, school_id, today)
        Orm::Classroom.joins(:level, :teacher_classrooms).left_joins(:series)
                      .where(teacher_classrooms: { teacher_id: }, school_id:, status: "active", school_year: Entities::Classroom::SchoolYear.current(today))
                      .pluck(*COLUMNS).sort_by { |_, _, name, _, position| [ position, name ] }
      end

      # { classroom_id => [student_id] } : présents = adhésion non quittée, compte non anonymisé (ADR-0072 §4.4).
      def present_students(classroom_ids)
        Orm::ClassroomStudent.joins(:student).where(classroom_id: classroom_ids, left_at: nil, users: { anonymized_at: nil })
                             .pluck(:classroom_id, :student_id).group_by(&:first).transform_values { |pairs| pairs.map(&:last) }
      end

      # { classroom_id => [devoirs actifs, date du dernier devoir donné (tout statut)] }
      def assignment_totals(classroom_ids)
        Orm::ClassroomAssignment.where(classroom_id: classroom_ids).group(:classroom_id)
                                .pluck(:classroom_id, Arel.sql("COUNT(*) FILTER (WHERE status = 'active')"), Arel.sql("MAX(assigned_at)"))
                                .to_h { |id, active, last| [ id, [ active, last.in_time_zone.to_date ] ] }
      end

      # Les devoirs actifs échus dans la fenêtre, d'un exercice de ses matières de cet établissement (ADR-0103) : l'accès du suivi.
      def overdue_assignments(teacher_id, school_id, classroom_ids, today)
        materials = Orm::TeacherSchoolMaterial.where(teacher_id:, school_id:).select(:material_id)
        Orm::ClassroomAssignment.joins(AssignmentFollowUpQuery::EXERCISE)
                                .where(status: "active", classroom_id: classroom_ids, due_on: (today - Today::WINDOW_DAYS)..(today - 1),
                                       courses: { material_id: materials })
                                .pluck(*OVERDUE_COLUMNS)
      end

      # { assignment_id => élèves présents qui ne l'ont pas rendu }
      def classroom_gaps(overdue, students)
        assignments = overdue.values.flatten(1)
        return {} if assignments.empty?

        done = Orm::ExerciseSession.where(status: "completed", classroom_assignment_id: assignments.map(&:first))
                                   .distinct.pluck(:classroom_assignment_id, :student_id).to_set
        assignments.to_h { |id, _, classroom_id| [ id, students.fetch(classroom_id, []).count { !done.include?([ id, it ]) }.then { |count| count if count.positive? } ] }
      end

      def reminded_today(assignment_ids, today)
        return Set.new if assignment_ids.empty?

        Orm::AnalyticsEvent.where(name: "reminder_sent", occurred_on: today).where("#{ASSIGNMENT_ID} IN (?)", assignment_ids.map(&:to_s))
                           .pluck(Arel.sql(ASSIGNMENT_ID)).to_set(&:to_i)
      end

      # { assignment_id => [jours où l'enseignant a ouvert son suivi] }
      def viewed_by(teacher_id, assignment_ids)
        return {} if assignment_ids.empty?

        Orm::AnalyticsEvent.where(name: "followup_viewed", user_id: teacher_id).where("#{ASSIGNMENT_ID} IN (?)", assignment_ids.map(&:to_s))
                           .pluck(Arel.sql(ASSIGNMENT_ID), :occurred_on).group_by { it.first.to_i }.transform_values { |pairs| pairs.map(&:last) }
      end

      # { classroom_id => [questions, exercice de remédiation prêt ?] } pour le devoir échu le plus récent de chaque classe.
      def remediation_data(latest, students)
        assignments = latest.values
        return {} if assignments.empty?

        rates = question_counts(assignments, students)
        exercises = Orm::Question.where(exercise_id: assignments.map { it[4] }).order(:exercise_id, :position).pluck(:exercise_id, :id).group_by(&:first)
        candidates = candidates(assignments.filter_map { it[6] })
        assignments.to_h do |id, _, classroom_id, _, exercise_id, _, essential_id|
          questions = exercises.fetch(exercise_id, []).each_with_index.map do |(_, question_id), index|
            answers = rates.fetch([ id, question_id ], [])
            Today::Question.new(number: index + 1, correct: answers.count(true), answered: answers.size)
          end
          pick = Entities::Assessment::ClassRemediation.pick(exercises: candidates.fetch(essential_id, []), assigned_exercise_id: exercise_id)
          [ classroom_id, [ questions, !pick.nil? ] ]
        end
      end

      # { [assignment_id, question_id] => [juste ?] } : une tentative par élève présent, celle de sa meilleure session (la plus récente à égalité).
      def question_counts(assignments, students)
        present = assignments.to_h { |id, _, classroom_id| [ id, students.fetch(classroom_id, []) ] }
        sessions = Orm::ExerciseSession.where(classroom_assignment_id: present.keys, status: "completed")
                                       .order(:classroom_assignment_id, :student_id, :completed_at, :id)
                                       .pluck(:classroom_assignment_id, :student_id, :id, :score_percent)
                                       .select { |assignment_id, student_id| present.fetch(assignment_id).include?(student_id) }
        best = sessions.group_by { it.first(2) }.transform_values { |list| list.reverse.max_by(&:last) }.values
        by_session = best.to_h { |assignment_id, _, session_id| [ session_id, assignment_id ] }
        Orm::QuestionAttempt.where(exercise_session_id: by_session.keys).pluck(:exercise_session_id, :question_id, :correct)
                            .group_by { |session_id, question_id| [ by_session.fetch(session_id), question_id ] }
                            .transform_values { |attempts| attempts.map(&:last) }
      end

      # { essential_id => [Candidate] } : les exercices publiés de la fiche, rangés par (position, id) comme RemediationPick l'attend.
      def candidates(essential_ids)
        Orm::Exercise.where(essential_id: essential_ids, status: "published").order(:position, :id).pluck(:essential_id, :id, :exercise_type)
                     .group_by(&:first).transform_values { |rows| rows.map { Candidate.new(id: it[1], exercise_type: it[2]) } }
      end

      def facts(row, students:, totals:, chases:, latest:, gaps:, reminded:, viewed:, remediations:)
        id, public_id, name, level_name, _, level_slug, series_name, series_slug = row
        active, last = totals.fetch(id, [ 0, nil ])
        Today::Facts.new(public_id:, name:, level_short: Entities::Classroom::LevelShortName.for(level: level_name, series: series_name), level_slug:,
                         series_slug:, present: students.fetch(id, []).size, active_assignments: active, last_assigned_on: last,
                         overdue: overdue_of(chases[id], gaps, reminded), remediation: remediation_of(latest[id], remediations[id], viewed))
      end

      def overdue_of(assignment, gaps, reminded)
        return unless assignment

        Today::Overdue.new(assignment_public_id: assignment[1], title: assignment[5], due_on: assignment[3], missing: gaps.fetch(assignment[0]),
                           reminded_today: reminded.include?(assignment[0]))
      end

      def remediation_of(assignment, data, viewed)
        return unless assignment

        questions, exercise = data
        due_on = assignment[3]
        Today::Remediation.new(assignment_public_id: assignment[1], due_on:, questions:, exercise:,
                               viewed_after_due: viewed.fetch(assignment[0], []).any? { it > due_on })
      end
    end
  end
end
