# 🔌 INFRA · Queries::Classroom::StudentHomeQuery
# Rôle : accueil élève (CL-23, TR-04, AS-36) : classe, matières, exercices assignés triés par échéance, lacunes, l'état de la carte du prochain exercice, la série de la semaine ; l'historique, à part (cadre différé) ; sans classe, la dernière, un retrait récent et les matières du dernier niveau
# ADR  : attribution-des-inscriptions-eleves (has_teacher, active_classroom), 0026, 0033, 0035, 0043, 0048, 0072, 0085, 0089, 0090, médailles lues à la clôture · UDR : 0010, 0062 (§3.2 ordre, §3.3 `late_material_slugs`), 0076 (§3.1, §3.2), 0081 (§3.5), 0084 (§3.8), accueil-eleve-ton-prochain-exercice (§3.2 la carte, §3.3 la série, §3.6 l'erreur)
module Queries
  module Classroom
    class StudentHomeQuery
      # late_material_slugs : les matières où un exercice est en retard pour l'élève, pastille de « Mes matières » (UDR-0062
      # §3.3, UDR-0076 §3.1) ; subjects : les matières qui ont un cours publié de son niveau. L'activité récente n'y est plus :
      # seul le cadre différé la lit, par recent_sessions (chantier accueil-eleve, PRD §7).
      # school_sigle : le sigle de l'établissement pour l'en-tête de la carte, nil s'il n'en a pas ; next_step : NextStep.
      # school_public_id : l'identifiant public de l'établissement, que le QR de la carte de classe encode (/ecole/<id>).
      # activated : l'élève a réussi un exercice (10/20) : la carte dit « Ton premier exercice » tant qu'il ne l'a pas fait ;
      # streak : Entities::Classroom::WeeklyStreak, les jours de la semaine où il a terminé un exercice.
      Row = Data.define(:school_name, :school_sigle, :school_public_id, :level_name, :classroom_name, :classmates_count,
                        :assigned_exercises, :pending_gaps, :late_material_slugs, :subjects, :next_step, :has_teacher,
                        :activated, :streak)
      # has_teacher : la classe a au moins un enseignant (teacher_classrooms) ; sinon l'accueil garde « Invite ton enseignant ».
      # ActiveClassroom : la classe principale active de l'élève, pour « Invite tes camarades » (partage-classe-k-factor, Lot B).
      ActiveClassroom = Data.define(:name, :school_name, :link_token)
      # UDR accueil-eleve-ton-prochain-exercice §3.2, la carte de l'accueil. state : :late, :due, :review, :all_done ou :unassigned
      # (« sans classe » est l'absence de Row ; :failed, la lecture de la carte a échoué) ; exercise : l'ExerciseRow à faire (:late,
      # :due) ; other_late_count : les autres en retard ; review : la fiche à revoir (:review) ; done_count et total_count : l'assigné
      # fait, sur l'assigné ; assigner : qui l'a donné (:late, :due) ; recommended : l'ExerciseRow conseillé pour son niveau
      # (:all_done, :unassigned), nil s'il n'en reste aucun à son niveau.
      NextStep = Data.define(:state, :exercise, :other_late_count, :review, :done_count, :total_count, :assigner, :recommended) do
        # La copie que la carte reprend : l'historique ne la montre pas une seconde fois (une porte par action).
        def session_public_id = (exercise || recommended)&.started_session_public_id
      end
      # La civilité vient du genre (communication.signature) ; un enseignant anonymisé ne signe plus (ADR-0036).
      Assigner = Data.define(:gender, :last_name)
      ReviewRow = Data.define(:essential_name, :essential_slug, :course_slug, :material_name, :material_slug, :score_percent)
      # badge_level : bronze, silver, gold, diamond ou nil ; started_session_public_id : la session à reprendre, ou nil ;
      # question_count : ses questions ; answered_count : celles déjà répondues dans la session commencée (0 sans session), pour « 1/5 » (UDR-0173) ;
      # due_on : l'échéance de l'assignation (ADR-0072), nil sans jours de séance ; material_slug : la pastille illustrée ; exercise_type : « fixation » ou « evaluation » (carte d'exercice).
      ExerciseRow = Data.define(:public_id, :title, :material_name, :material_category, :material_slug, :badge_level,
                                :best_score_percent, :completed_count, :started_session_public_id, :due_on, :exercise_type, :question_count, :answered_count)
      # medal : la médaille de la session (Grading.session_medal), nil pour une copie vide, presque vide ou en cours. Activation-eleve : status
      # « started » ou « completed » ; last_at : la dernière activité (la fin, ou le début d'une copie en cours) ; answered_count
      # sur question_count : « 2/5 » d'une copie en cours.
      SessionRow = Data.define(:public_id, :exercise_id, :exercise_public_id, :exercise_title, :material_name, :material_slug, :score_percent,
                               :last_at, :medal, :status, :answered_count, :question_count)
      GapRow = Data.define(:essential_name, :essential_slug, :course_slug)
      SubjectRow = Data.define(:slug, :name)
      # L'élève sans classe active (UDR-0081 §3.5) : la DRENA et l'établissement de sa dernière classe principale, qui
      # préremplissent « Choisis ta classe » ; recent_removal_at : l'heure du retrait qui l'en a fait sortir, s'il est récent.
      LastClassroom = Data.define(:drena_public_id, :school_public_id, :recent_removal_at)

      RECENT_SESSIONS = 10
      # La dernière activité d'une copie : sa fin, ou son début si elle est en cours.
      LAST_ACTIVITY = Arel.sql("COALESCE(exercise_sessions.completed_at, exercise_sessions.started_at)")
      # Une copie terminée reste dans l'historique ; une copie en cours n'y est que si son exercice se reprend (exercice publié,
      # non archivé, dans une leçon publiée : la règle d'ActivationQuery#resume).
      RESUMABLE = Arel.sql("exercise_sessions.status = 'completed' OR (exercises.status = 'published' AND exercises.archived_at IS NULL " \
                           "AND courses.status = 'published')")
      # Un retrait est récent pendant 7 jours, la durée de la marque « Nouveau » (ADR-0085 §4.4) : un calcul de lecture,
      # sans colonne. Au-delà, l'accueil propose de choisir une classe sans revenir sur le départ.
      RECENT_REMOVAL = 7.days
      # La dernière adhésion principale : celle encore ouverte (classe archivée) d'abord, puis la plus récemment quittée.
      LAST_FIRST = Arel.sql("classroom_students.left_at DESC NULLS FIRST, classroom_students.joined_at DESC, classroom_students.id DESC")
      # L'ordre du programme (ADR-0090 §4.2) : le rang de la matière, puis son nom ; une matière sans rang suit, par nom.
      PROGRAM_ORDER = [ Arel.sql("materials.position ASC NULLS LAST"), "materials.name" ].freeze
      HEADER_COLUMNS = [ "classrooms.id", "schools.name", "schools.sigle", "schools.public_id", "levels.name", "classrooms.name" ].freeze
      # Un exercice de toute la leçon n'a pas de notion : il suit celles de sa leçon, et le tri Ruby ne compare jamais nil.
      COALESCE_NOTION_POSITION = Arel.sql("COALESCE(essentials.position, 2147483647)")
      EXERCISE_COLUMNS = [ "exercises.id", "exercises.public_id", "exercises.title", "materials.name", "materials.category",
                           "materials.slug", "exercises.exercise_type", "courses.id", COALESCE_NOTION_POSITION, "exercises.position" ].freeze

      # today : la date d'Abidjan (Time.zone), qui dit si une échéance est passée.
      # → Row | nil (aucune classe principale active : l'élève n'a pas d'accueil)
      def call(student_id:, today: Time.zone.today)
        classroom_id, school_name, school_sigle, school_public_id, level_name, classroom_name =
          Orm::ClassroomStudent.joins(classroom: %i[school level])
                               .where(student_id:, primary: true, left_at: nil, classrooms: { status: "active" })
                               .pick(*HEADER_COLUMNS)
        return if classroom_id.nil?

        exercises = assigned_with_slugs(classroom_id, student_id)
        Row.new(school_name:, school_sigle: school_sigle.presence, school_public_id:, level_name:, classroom_name:,
                classmates_count: Orm::ClassroomStudent.where(classroom_id:, left_at: nil).count,
                assigned_exercises: exercises.map(&:last), pending_gaps: pending_gaps(student_id:),
                late_material_slugs: late_material_slugs(exercises, today), subjects: subjects(student_id),
                next_step: next_step(exercises.map(&:last), classroom_id, student_id, today),
                has_teacher: Orm::TeacherClassroom.exists?(classroom_id:),
                activated: Queries::Classroom::ActivationQuery.new.activated?(student_id:), streak: streak(student_id, today))
      end

      # → ActiveClassroom | nil (aucune classe principale active)
      def active_classroom(student_id:)
        name, school_name, link_token =
          Orm::ClassroomStudent.joins(classroom: :school)
                               .where(student_id:, primary: true, left_at: nil, classrooms: { status: "active" })
                               .pick("classrooms.name", "schools.name", "classrooms.link_token")
        ActiveClassroom.new(name:, school_name:, link_token:) if link_token
      end

      # Une lacune dont la fiche n'est plus publiée n'a plus de page à ouvrir : elle n'est pas proposée.
      def pending_gaps(student_id:)
        Orm::KnowledgeGap.joins(essential: :course)
                         .where(student_id:, status: "pending", essentials: { status: "published" }, courses: { status: "published" })
                         .merge(own_level(student_id))
                         .order(created_at: :desc, id: :desc).pluck("essentials.name", "essentials.slug", "courses.slug")
                         .map { |essential_name, essential_slug, course_slug| GapRow.new(essential_name:, essential_slug:, course_slug:) }
      end

      # → LastClassroom ; tout à nil pour un élève qui n'a jamais eu de classe.
      def last_classroom(student_id:, now: Time.current)
        drena_public_id, school_public_id, removed_at =
          Orm::ClassroomStudent.joins(classroom: { school: :drena }).where(student_id:, primary: true).order(LAST_FIRST)
                               .pick("drenas.public_id", "schools.public_id", :removed_at)
        LastClassroom.new(drena_public_id:, school_public_id:,
                          recent_removal_at: (removed_at if removed_at && removed_at >= now - RECENT_REMOVAL))
      end

      # Les matières de son niveau, pour l'élève sans classe active (chantier eleve-sans-prof) : son dernier niveau connu
      # (StudentAudienceQuery). → [SubjectRow], vide s'il n'en a aucun.
      def level_subjects(student_id:) = subjects(student_id)

      # Lue seule par le frame différé de l'activité récente : ce que l'élève a touché, copies terminées et copies en cours
      # (UDR-0174 §3) ; une copie en cours d'un exercice qui n'est plus publié ne se reprend plus. → [SessionRow]
      def recent_sessions(student_id:)
        Orm::ExerciseSession.joins(exercise: { course: :material }).where(student_id:, status: %w[completed started])
                            .where(RESUMABLE).merge(own_level(student_id))
                            .order(LAST_ACTIVITY.desc, id: :desc).limit(RECENT_SESSIONS)
                            .pluck(:public_id, :exercise_id, "exercises.public_id", "exercises.title", "materials.name", "materials.slug", :score_percent,
                                   LAST_ACTIVITY, Arel.sql(Queries::Assessment::Medals::EARNED_SQL), :status, :answered_count, :question_count)
                            .map { |*values, earned, status, answered_count, question_count| session_row(values, earned, status, answered_count, question_count) }
      end

      private

      def session_row(values, earned, status, answered_count, question_count)
        medal = (Entities::Assessment::Grading.session_medal(values[6], earned:) if status == "completed")
        SessionRow.new(*values, medal, status, answered_count, question_count)
      end

      # UDR-0013, amendement du 2026-10-01 : l'accueil ne liste que des contenus que l'élève peut ouvrir, de son niveau.
      # Une assignation, une session ou une lacune antérieure à la règle et hors niveau n'y apparaît plus.
      def own_level(student_id)
        @own_level ||= Queries::Catalog::AudienceFilter.courses(audience(student_id))
      end

      def audience(student_id) = @audience ||= Queries::Catalog::StudentAudienceQuery.new.call(student_id:)

      # ADR-0072 §4.1 : seul un exercice s'assigne ; il ne se lit plus par sa fiche ni par son cours. L'index actif unique
      # garantit une seule ligne par exercice. → [[slug de la matière, ExerciseRow]], dans l'ordre de « À faire ».
      def assigned_with_slugs(classroom_id, student_id)
        assignments = Orm::ClassroomAssignment.where(classroom_id:, status: "active", assignable_type: "Exercise")
                                              .pluck(:assignable_id, :assigned_at, :due_on).to_h { |id, *dates| [ id, dates ] }
        rows = published_exercises(assignments.keys).merge(own_level(student_id)).pluck(*EXERCISE_COLUMNS)
        exercise_rows(rows, assignments, student_id).sort_by(&:first).map { |_, slug, row| [ slug, row ] }
      end

      # UDR-0062 §3.2, dans cet ordre : les non terminés avant les terminés ; par échéance croissante, sans échéance après ;
      # le plus récemment assigné d'abord ; assignés au même instant, l'ordre du cours et de la fiche. Un exercice commencé
      # ne passe pas devant un exercice dû plus tôt (charte §8).
      def urgency(row, assigned_at, *program_order)
        [ row.completed_count.positive? ? 1 : 0, row.due_on ? 0 : 1, row.due_on&.jd.to_i, -assigned_at.to_f, *program_order ]
      end

      # UDR accueil-eleve-ton-prochain-exercice §3.2, premier état vrai : en retard, puis à faire, puis (rien d'ouvert) une fiche à
      # revoir, puis les exercices assignés sont tous faits, sinon rien n'est assigné ; ces deux derniers proposent l'exercice conseillé.
      # Une lecture en échec ne casse pas l'accueil : elle est rapportée, la carte devient « failed » (§3.6).
      def next_step(exercises, classroom_id, student_id, today)
        open = exercises.select { it.completed_count.zero? }
        late = open.select { it.due_on && it.due_on < today }
        counts = { done_count: exercises.size - open.size, total_count: exercises.size }
        step = ->(state, exercise: nil, review: nil, other_late_count: 0, recommended: nil) do
          NextStep.new(state:, exercise:, other_late_count:, review:, assigner: (assigner(classroom_id, exercise) if exercise), recommended:, **counts)
        end
        return step.(:late, exercise: soonest(late), other_late_count: late.size - 1) if late.any?
        return step.(:due, exercise: soonest(open)) if open.any?

        review = oldest_review(student_id)
        return step.(:review, review:) if review

        step.(exercises.empty? ? :unassigned : :all_done, recommended: recommended(student_id))
      rescue ActiveRecord::ActiveRecordError => error
        Rails.error.report(error, handled: true, context: { screen: "student_home", part: "next_step" })
        NextStep.new(state: :failed, exercise: nil, other_late_count: 0, review: nil, done_count: 0, total_count: 0, assigner: nil, recommended: nil)
      end

      # L'échéance la plus proche (sans échéance en dernier) ; une copie en cours l'emporte entre deux exercices à égalité, puis
      # l'ordre de « À faire » (les `rows` le suivent).
      def soonest(rows)
        rows.each_with_index.min_by { |row, index| [ row.due_on&.jd || Float::INFINITY, row.started_session_public_id ? 0 : 1, index ] }.first
      end

      # L'exercice conseillé du niveau (NextExerciseQuery : la copie en cours, sinon le suivant du dernier terminé), avec ce que la
      # carte en dit : sa matière et sa taille. nil s'il n'en reste aucun à son niveau.
      def recommended(student_id)
        found = Queries::Catalog::NextExerciseQuery.new.call(student_id:, audience: audience(student_id))
        return unless found

        id, material_name, material_category, material_slug, exercise_type =
          Orm::Exercise.joins(course: :material).where(public_id: found.exercise_public_id)
                       .pick("exercises.id", "materials.name", "materials.category", "materials.slug", "exercises.exercise_type")
        ExerciseRow.new(public_id: found.exercise_public_id, title: found.title, material_name:, material_category:, material_slug:,
                        badge_level: nil, best_score_percent: nil, completed_count: 0, started_session_public_id: found.session_public_id,
                        due_on: nil, exercise_type:, question_count: Orm::Question.where(exercise_id: id).count,
                        answered_count: found.kind == :resume ? found.resume_number - 1 : 0)
      end

      # UDR §3.3 : les jours d'Abidjan de la semaine en cours où une copie a été terminée ; aucune écriture, aucun événement.
      def streak(student_id, today)
        monday = today.beginning_of_week(:monday)
        times = Orm::ExerciseSession.where(student_id:, status: "completed", completed_at: monday.in_time_zone...(monday + 7).in_time_zone)
                                    .pluck(:completed_at)
        Entities::Classroom::WeeklyStreak.from_days(times.map { it.in_time_zone.to_date }, today:)
      end

      # Qui a donné l'exercice à la classe, pour « Maths · M. Kouassi » ; nil si l'enseignant est anonymisé.
      def assigner(classroom_id, exercise)
        gender, last_name, anonymized_at =
          Orm::ClassroomAssignment.joins(:assigned_by)
                                  .where(classroom_id:, status: "active", assignable_type: "Exercise",
                                         assignable_id: Orm::Exercise.where(public_id: exercise.public_id).select(:id))
                                  .pick("users.gender", "users.last_name", "users.anonymized_at")
        Assigner.new(gender:, last_name:) if last_name && anonymized_at.nil?
      end

      # La fiche à revoir depuis le plus longtemps, avec la note de la session qui l'a ouverte (UDR-0119).
      def oldest_review(student_id)
        row = Orm::KnowledgeGap.joins(:source_session, essential: { course: :material })
                               .where(student_id:, status: "pending", essentials: { status: "published" }, courses: { status: "published" })
                               .merge(own_level(student_id))
                               .order(:created_at, :id)
                               .pick("essentials.name", "essentials.slug", "courses.slug", "materials.name", "materials.slug",
                                     "exercise_sessions.score_percent")
        ReviewRow.new(*row) if row
      end

      # ADR-0072 §4.4 : en retard pour l'élève = non terminé, et l'échéance est passée ; sans échéance, jamais.
      def late_material_slugs(exercises, today)
        exercises.filter_map { |slug, row| slug if row.completed_count.zero? && row.due_on && row.due_on < today }.uniq
      end

      # Un exercice publié dont la fiche et le cours le sont aussi (ADR-0035).
      def published_exercises(ids)
        Orm::Exercise.joins(course: :material).left_joins(:essential)
                     .where(id: ids, status: "published", courses: { status: "published" })
                     .where("essentials.id IS NULL OR essentials.status = 'published'")
      end

      def exercise_rows(rows, assignments, student_id)
        ids = rows.map(&:first)
        completed = Orm::ExerciseSession.where(student_id:, exercise_id: ids, status: "completed").group(:exercise_id)
                                        .pluck(:exercise_id, Arel.sql("MAX(score_percent)"), Arel.sql("COUNT(*)"))
                                        .to_h { |id, best, count| [ id, [ best, count ] ] }
        started_rows = Orm::ExerciseSession.where(student_id:, exercise_id: ids, status: "started").pluck(:exercise_id, :public_id, :id)
        started = started_rows.to_h { |exercise_id, public_id, _id| [ exercise_id, public_id ] }
        question_counts = Orm::Question.where(exercise_id: ids).group(:exercise_id).count
        answered = Orm::QuestionAttempt.where(exercise_session_id: started_rows.map(&:last), unanswered: false).group(:exercise_session_id).count
        session_of = started_rows.to_h { |exercise_id, _public_id, id| [ exercise_id, id ] }
        badges = Orm::ExerciseBadge.where(student_id:, exercise_id: ids).pluck(:exercise_id, :level).to_h
        rows.map do |id, public_id, title, material_name, material_category, material_slug, exercise_type, *program_order|
          best_score_percent, completed_count = completed.fetch(id, [ nil, 0 ])
          assigned_at, due_on = assignments.fetch(id)
          row = ExerciseRow.new(public_id:, title:, material_name:, material_category:, material_slug:, badge_level: badges[id],
                                best_score_percent:, completed_count:, started_session_public_id: started[id], due_on:, exercise_type:,
                                question_count: question_counts.fetch(id, 0), answered_count: answered.fetch(session_of[id], 0))
          [ urgency(row, assigned_at, *program_order), material_slug, row ]
        end
      end

      # UDR-0076 §3.1 : une matière par cours publié du niveau de l'élève, une seule fois, dans l'ordre du programme
      # (materials.position, ADR-0090 §4.2). DISTINCT impose de lire les colonnes du tri.
      def subjects(student_id)
        Orm::Material.joins(:courses).merge(own_level(student_id)).where(courses: { status: "published" }).distinct
                     .order(*PROGRAM_ORDER).pluck(:slug, :name, :position)
                     .map { |slug, name, _position| SubjectRow.new(slug:, name:) }
      end
    end
  end
end
