# 🔌 INFRA · Queries::Classroom::ClassroomOverviewQuery
# Rôle : corps de la page d'une classe (CL-10) : jours de séance de l'enseignant, exercices assignés et leurs comptes, cours de ses matières, élèves filtrés par badge de classe puis par dix, ceux en retard d'abord, au numéro masqué (nouveaux, voie)
# ADR  : 0026, 0028, 0048, 0060, 0062, 0072, 0079, 0083 (§4.4 bis), 0085, 0089 (§4.2), 0097 (§4.5, §4.7), 0103, médailles lues à la clôture · UDR : enseignant §3.2 et §3.5, 0027, 0047, 0054, 0062 (§3.4), 0072 (§3.4), 0079 (§3.8 ter), 0081 (§3.7), 0084 (§3.7), 0108, 0127 (§3.1)
module Queries
  module Classroom
    class ClassroomOverviewQuery
      # students : nil sans show_roster (ReadClassroomPolicy) — la liste nominative n'est alors même pas lue.
      # badge_filter : le filtre `badge=` demandé (une clé de BADGE_FILTERS), nil pour « Tous » ou un filtre inconnu.
      # state_filter : le filtre `state=` demandé (STATE_FILTERS : « late », « up_to_date »), nil sinon ; il remplace le filtre de badge.
      # students_total : les élèves du filtre qui répondent à la recherche, tous rendus dans students (UDR classe-enseignant-wave §3.5 :
      # « Voir plus (n) » les révèle sans requête). Tous nil sans show_roster.
      # not_yet_total : les élèves de toute la classe sans médaille (« Pas encore »), nil sans show_roster.
      # late_total, up_to_date_total : les élèves en retard et à jour de toute la classe, quels que soient recherche et filtre
      # (UDR accueil-enseignant-actions §3.6) ; nil sans show_roster et sans exercice assigné.
      # new_students_count : les nouveaux de toute la classe, quelle que soit la recherche ; nil sans show_roster.
      # session_days : jours (1 = lundi … 6 = samedi) de l'enseignant pour la classe, [] s'il ne les a pas renseignés ;
      # nil sans teacher_id (l'équipe n'a pas de jours, ADR-0072 §4.2).
      # school_sigle : « CSMT », sous le titre de la page (UDR enseignant §3.5) ; nil si l'établissement n'en a pas.
      Overview = Data.define(:students, :students_total, :badge_filter, :state_filter, :late_total, :up_to_date_total,
                             :not_yet_total, :new_students_count, :session_days, :assignments, :courses, :school_sigle, :no_material)
      # no_material : l'enseignant n'a déclaré aucune matière dans l'établissement de la classe (faux pour l'équipe).
      # last_session_public_id : la dernière session terminée, dont l'enseignant ouvre le résultat ; nil sans session.
      # photo_version : nil sans photo (ADR-0060).
      # contact : toujours masqué (« 07 •• •• •• 04 »), pour tout lecteur ; le numéro complet ne quitte pas cette requête
      # (ADR-0083 §4.4 bis : protéger les élèves).
      # joined_via : Entities::Classroom::StudentArrivalChannel.
      # newcomer : arrivé depuis moins de NEW_FOR (ADR-0085 §4.4).
      # self_practice_count : sessions « fait seul » des SELF_PRACTICE_DAYS derniers jours (ADR-0089 §4.2), 0 sans aucune.
      # grade : la note sur 20 dans la classe (Entities::Classroom::RosterGrade), nil sans exercice assigné fait.
      # badge : le badge de classe (Grading.class_badge_for : :bronze, :silver, :gold, :diamond), nil pour « Pas encore » ;
      # done_count, late_count, assigned_count : « 9 faits sur 18 · 1 en retard » ; en retard = pas fait et échu (due_on avant today),
      # comme « 7 en retard » du rapport et de l'accueil (PRD CA-G6, CA-I4) ; exercices assignés actifs de la classe.
      StudentRow = Data.define(:public_id, :display_name, :contact, :last_score_percent, :last_session_public_id, :photo_version,
                               :joined_via, :newcomer, :self_practice_count, :grade, :badge, :done_count, :late_count,
                               :assigned_count)
      # La place d'un élève dans la classe, lue une fois pour toute la liste.
      Standing = Data.define(:grade, :badge, :done, :late)
      Totals = Data.define(:assigned, :overdue)
      # counts : AssignmentFollowUpQuery::Counts, nil sans show_follow_up (FollowAssignmentPolicy, ADR-0072 §4.5).
      # comprehension : Assessment::ComprehensionSummaryQuery::Summary (ADR-0079), nil sans show_follow_up, comme counts.
      AssignmentRow = Data.define(:public_id, :exercise_title, :material_name, :material_category, :due_on, :counts,
                                  :comprehension, :exercise_type, :material_slug)
      # material_slug : une bande par matière pour l'enseignant de plusieurs matières (UDR-0127 §3.1).
      CourseRow = Data.define(:slug, :name, :subtitle, :level_name, :series_name, :material_name, :material_category,
                              :essentials_count, :material_slug)

      STUDENT_COLUMNS = %w[users.id users.public_id users.first_name users.last_name users.contact classroom_students.joined_via
                           classroom_students.joined_at].freeze
      # ADR-0085 §4.4 : un élève est « nouveau » pendant 7 jours après son arrivée ; calcul de lecture, sans colonne.
      NEW_FOR = 7.days
      RosterGrade = Entities::Classroom::RosterGrade
      Grading = Entities::Assessment::Grading
      # Le paramètre `badge=` de la liste (UDR enseignant §3.5) ; « none » : les élèves « Pas encore ».
      NO_BADGE = "none"
      BADGE_FILTERS = [ *Grading::BADGE_ORDER.map(&:to_s), NO_BADGE ].freeze
      # Le paramètre `state=` de la liste : les élèves en retard, ceux à jour (UDR classe-enseignant-wave §3.5) ; un seul filtre à la fois.
      STATE_FILTERS = %w[late up_to_date].freeze
      NO_ROSTER = { students: nil, students_total: nil, badge_filter: nil, state_filter: nil, late_total: nil, up_to_date_total: nil,
                    not_yet_total: nil }.freeze
      # ADR-0089 §4.2 : la fenêtre de « fait seul », aujourd'hui compris.
      SELF_PRACTICE_DAYS = 7
      # UDR-0081 §3.7 : les nouveaux d'abord, du plus récent au plus ancien ; les autres (NULL) gardent l'ordre par nom.
      NEWCOMERS_FIRST = "CASE WHEN classroom_students.joined_at > ? THEN classroom_students.joined_at END DESC NULLS LAST".freeze
      # UDR accueil-enseignant-actions §3.6 : un élève sans retard passe après ceux qui en ont.
      LATE_FIRST = "CASE WHEN users.id IN (?) THEN 1 ELSE 0 END".freeze
      # « Awa Bamba » se trouve par « awa », « bamba » ou « awa bamba » (UDR-0054 §3.9).
      STUDENT_NAME = "concat_ws(' ', users.first_name, users.last_name)".freeze
      ASSIGNMENT_COLUMNS = %w[classroom_assignments.id classroom_assignments.public_id exercises.title materials.name
                              materials.category classroom_assignments.due_on exercises.exercise_type materials.slug].freeze
      COURSE_COLUMNS = %w[courses.id courses.slug courses.name courses.subtitle levels.name series.name materials.name
                          materials.category materials.slug materials.id].freeze

      # search : « Chercher un élève » ; vide ou nil → toute la liste. Il ne filtre que les élèves de cette classe.
      # teacher_id : l'enseignant qui regarde (ses jours, ses matières dans l'établissement de la classe, ADR-0103) ; nil
      # pour l'équipe, qui voit toutes les matières.
      # today : la date d'Abidjan (Time.zone) qui clôt la fenêtre de « fait seul » ; jamais Date.today (fuseau du serveur).
      # badge : le filtre demandé (« bronze », « silver », « gold », « diamond », « none ») ; inconnu ou absent, toute la classe.
      # state : « late » ou « up_to_date » ; sans effet si un badge est demandé (un seul filtre à la fois).
      # Un enseignant ne lit que les devoirs de ses matières (UDR classe-enseignant-wave §3.1) : liste, retards, notes et badges.
      # → Overview | nil
      def call(public_id:, show_roster:, search: nil, teacher_id: nil, show_follow_up: false, today: Time.zone.today, badge: nil,
               state: nil)
        id, level_id, series_id, school_id, school_sigle =
          Orm::Classroom.joins(:school).where(classrooms: { public_id: }).pick("classrooms.id", "classrooms.level_id",
                                                                              "classrooms.series_id", "classrooms.school_id",
                                                                              "schools.sigle")
        return if id.nil?

        since = Time.current - NEW_FOR
        material_ids = self.class.teacher_material_ids(teacher_id, school_id)
        roster = show_roster ? roster(id, search, since, today, badge, state, material_ids) : NO_ROSTER
        Overview.new(**roster, new_students_count: (new_students_count(id, since) if show_roster),
                     session_days: (session_days(teacher_id, id) if teacher_id),
                     assignments: assignments(id, show_follow_up, material_ids),
                     courses: courses(level_id, series_id, material_ids), school_sigle:,
                     no_material: !material_ids.nil? && material_ids.empty?)
      end

      # ADR-0089 §4.2 : une session « fait seul » est terminée, standard (les remédiations restent hors du compte) et sans
      # assignation ; son jour est celui de started_at à Abidjan, dans les `days` derniers jours, today compris.
      # DirectionHomeQuery et la fiche d'un élève (StudentFileQuery, 30 jours) reprennent cette définition.
      # → relation d'Orm::ExerciseSession
      def self.self_practice(today, days: SELF_PRACTICE_DAYS)
        window = (today - (days - 1)).in_time_zone...(today + 1).in_time_zone
        Orm::ExerciseSession.where(status: "completed", kind: "standard", classroom_assignment_id: nil, started_at: window)
      end

      # Ses matières dans l'établissement de la classe, dans l'ordre d'ajout (ADR-0103 §4.5) ; nil pour l'équipe.
      def self.teacher_material_ids(teacher_id, school_id)
        Orm::TeacherSchoolMaterial.where(teacher_id:, school_id:).in_order.pluck(:material_id) if teacher_id
      end

      private

      # UDR enseignant §3.5 : le filtre de badge et la recherche se combinent. Le rang de chaque élève (note, badge, faits) se lit
      # pour toute la classe en deux requêtes ; les lectures par élève (dernière session, photo, « fait seul ») ne portent que
      # sur les lignes rendues. → { students:, students_total:, badge_filter: }
      def roster(classroom_id, search, since, today, badge, state, material_ids)
        members = Orm::ClassroomStudent.joins(:student).where(classroom_id:, left_at: nil)
        standings, totals = standings(classroom_id, today, material_ids)
        badge_filter = badge if BADGE_FILTERS.include?(badge)
        state_filter = state if badge_filter.nil? && STATE_FILTERS.include?(state) && totals.assigned.positive?
        scope = Queries::Shared::TextSearch.apply(members, search, columns: [ STUDENT_NAME ])
        scope = badge_scope(scope, standings, badge_filter) if badge_filter
        member_ids = members.pluck(:student_id)
        up_to_date = up_to_date_ids(member_ids, standings, totals)
        scope = state_scope(scope, up_to_date, state_filter) if state_filter
        { students: students(scope, standings, totals, since, today, up_to_date, material_ids), badge_filter:, state_filter:,
          students_total: scope.count, not_yet_total: member_ids.count { !standings[it]&.badge },
          **lateness_totals(member_ids.size, up_to_date, totals) }
      end

      def state_scope(scope, up_to_date, state_filter)
        state_filter == "late" ? scope.where.not(student_id: up_to_date) : scope.where(student_id: up_to_date)
      end

      # Les élèves de la classe sans retard : tous s'il n'y a aucun exercice échu, sinon ceux qui ont fait chaque exercice échu.
      def up_to_date_ids(member_ids, standings, totals)
        return member_ids if totals.overdue.zero?

        member_ids & standings.select { |_, standing| standing.late.zero? }.keys
      end

      # UDR accueil-enseignant-actions §3.6 : « 38 en retard · 2 à jour », sans exercice assigné rien.
      def lateness_totals(members_count, up_to_date, totals)
        return { late_total: nil, up_to_date_total: nil } if totals.assigned.zero?

        { late_total: members_count - up_to_date.size, up_to_date_total: up_to_date.size }
      end

      # Un élève sans exercice fait n'a pas de rang : il est « Pas encore », comme celui sous la moyenne de Bronze.
      def badge_scope(scope, standings, badge_filter)
        return scope.where.not(student_id: standings.select { |_, standing| standing.badge }.keys) if badge_filter == NO_BADGE

        scope.where(student_id: standings.select { |_, standing| standing.badge == badge_filter.to_sym }.keys)
      end

      # [{ student_id => Standing }, Totals] : la moyenne des meilleurs scores de chaque élève présent aux exercices assignés
      # actifs de la classe (remédiation comprise, ADR-0079 §4.1), le badge de classe qu'elle donne (Grading.class_badge_for),
      # ses exercices faits et ceux échus qu'il n'a pas faits. Un élève sans exercice fait n'a pas de Standing (Totals.overdue
      # lui tient lieu de retard). Deux requêtes, quel que soit l'effectif.
      def standings(classroom_id, today, material_ids)
        due_dates = visible_assignments(classroom_id, material_ids).pluck("classroom_assignments.id", "classroom_assignments.due_on").to_h
        overdue = due_dates.select { |_, due_on| due_on && due_on < today }.keys
        scores = Queries::Assessment::AssignmentScores.for(classroom_id:, assignment_ids: due_dates.keys)
        bests = Hash.new { |hash, key| hash[key] = {} }
        scores.each { |assignment_id, rows| rows.each { bests[it.student_id][assignment_id] = it.scores.max } }
        medals = medal_holders(due_dates.keys)
        [ bests.to_h { |student_id, scores| [ student_id, standing(scores, overdue, medals.include?(student_id)) ] },
          Totals.new(assigned: due_dates.size, overdue: overdue.size) ]
      end

      # Les assignations actives de la classe ; pour un enseignant (material_ids), celles de ses seules matières.
      def visible_assignments(classroom_id, material_ids)
        scope = Orm::ClassroomAssignment.joins(AssignmentFollowUpQuery::EXERCISE).where(classroom_id:, status: "active")
        material_ids ? scope.where(materials: { id: material_ids }) : scope
      end

      # Les élèves qui détiennent une médaille gagnée par une session de ces assignations (ADR-0097 §4.5, Assessment::Medals).
      def medal_holders(assignment_ids)
        Queries::Assessment::Medals.by_assignment(assignment_ids:).values.flat_map(&:keys).to_set
      end

      def standing(bests, overdue, has_medal)
        scores = bests.values
        Standing.new(grade: RosterGrade.grade_for(scores.sum.fdiv(scores.size)), done: scores.size, late: (overdue - bests.keys).size,
                     badge: Grading.class_badge_for(scores:, all_perfect: scores.all? { Grading.perfect?(it) }, has_medal:))
      end

      # En retard d'abord (UDR accueil-enseignant-actions §3.6), puis les nouveaux (UDR-0081 §3.7), puis le nom.
      def students(scope, standings, totals, since, today, up_to_date, material_ids)
        scope = scope.order(Arel.sql(Orm::ClassroomStudent.sanitize_sql_array([ LATE_FIRST, up_to_date ]))) unless totals.overdue.zero?
        rows = scope.order(Arel.sql(Orm::ClassroomStudent.sanitize_sql_array([ NEWCOMERS_FIRST, since ])), "users.last_name", "users.first_name")
                    .pluck(*STUDENT_COLUMNS)
        sessions = last_sessions(rows.map(&:first), material_ids)
        photos = Queries::Identity::PhotoVersions.for(user_ids: rows.map(&:first))
        practice = self.class.self_practice(today).where(student_id: rows.map(&:first)).group(:student_id).count

        rows.map do |id, public_id, first_name, last_name, contact, joined_via, joined_at|
          score, session_public_id = sessions[id]
          standing = standings[id]
          StudentRow.new(public_id:, display_name: "#{first_name} #{last_name}", contact: Entities::Identity::Contact.mask(contact),
                         last_score_percent: score, last_session_public_id: session_public_id, photo_version: photos[id],
                         joined_via:, newcomer: joined_at > since, self_practice_count: practice.fetch(id, 0), grade: standing&.grade,
                         badge: standing&.badge, done_count: standing&.done.to_i, late_count: standing ? standing.late : totals.overdue,
                         assigned_count: totals.assigned)
        end
      end

      def new_students_count(classroom_id, since)
        Orm::ClassroomStudent.where(classroom_id:, left_at: nil).where("classroom_students.joined_at > ?", since).count
      end

      # { student_id => [score, public_id] } de la dernière session terminée de chaque élève, en une requête ; pour un
      # enseignant (material_ids), parmi les exercices de ses seules matières (UDR classe-enseignant-wave §3.1).
      def last_sessions(student_ids, material_ids)
        scope = Orm::ExerciseSession.where(student_id: student_ids, status: "completed")
        scope = scope.joins(exercise: :course).where(courses: { material_id: material_ids }) if material_ids
        scope.order(:student_id, completed_at: :desc)
                            .pluck(Arel.sql("DISTINCT ON (student_id) student_id"), :score_percent, :public_id)
                            .to_h { |id, score, public_id| [ id, [ score, public_id ] ] }
      end

      def session_days(teacher_id, classroom_id)
        Orm::ClassroomSessionDay.where(teacher_id:, classroom_id:).order(:weekday).pluck(:weekday)
      end

      # UDR-0062 §3.4 : par échéance croissante, sans échéance à la fin, puis du plus récent au plus ancien.
      def assignments(classroom_id, show_follow_up, material_ids)
        rows = visible_assignments(classroom_id, material_ids)
               .order(Arel.sql("classroom_assignments.due_on ASC NULLS LAST"), assigned_at: :desc, id: :desc)
               .pluck(*ASSIGNMENT_COLUMNS)
        counts, comprehension = show_follow_up ? follow_up(classroom_id, rows.map(&:first)) : [ {}, {} ]
        rows.map do |id, public_id, exercise_title, material_name, material_category, due_on, exercise_type, material_slug|
          AssignmentRow.new(public_id:, exercise_title:, material_name:, material_category:, due_on:, counts: counts[id],
                            comprehension: comprehension[id], exercise_type:, material_slug:)
        end
      end

      # Comptes et résumé de compréhension de toutes les assignations, en un nombre de requêtes constant (ADR-0079).
      def follow_up(classroom_id, assignment_ids)
        [ AssignmentFollowUpQuery.counts(classroom_id:, assignment_ids:),
          Queries::Assessment::ComprehensionSummaryQuery.for(classroom_id:, assignment_ids:) ]
      end

      # Bloc « Cours » (UDR-0062 §3.4, memo Q18) : le chemin de l'enseignant vers les exercices. La règle d'AudienceFilter
      # (niveau de la classe, série vide ou la sienne), réduite aux matières de l'enseignant dans l'établissement de la classe
      # (material_ids, ADR-0103 §4.5), rangées dans son ordre ; nil : toutes, par nom (l'équipe).
      def courses(level_id, series_id, material_ids)
        rows = course_scope(level_id, series_id, material_ids).order("materials.name", "courses.name", "courses.id").pluck(*COURSE_COLUMNS)
        rows = rows.sort_by.with_index { |row, index| [ material_ids.index(row.last), index ] } if material_ids
        essentials = Orm::Essential.where(course_id: rows.map(&:first), status: "published").group(:course_id).count
        rows.map do |id, slug, name, subtitle, level_name, series_name, material_name, material_category, material_slug|
          CourseRow.new(slug:, name:, subtitle:, level_name:, series_name:, material_name:, material_category:,
                        essentials_count: essentials.fetch(id, 0), material_slug:)
        end
      end

      def course_scope(level_id, series_id, material_ids)
        scope = Orm::Course.joins(:level, :material).left_joins(:series)
                           .where(status: "published", level_id:, series_id: [ nil, series_id ].uniq)
        material_ids ? scope.where(material_id: material_ids) : scope
      end
    end
  end
end
