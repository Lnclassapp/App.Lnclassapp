# 🔌 INFRA · Queries::School::DirectionHomeQuery
# Rôle : accueil de la direction : adoption des enseignants, trois chiffres, lignes de niveau et alertes de classe, sur les 7 derniers jours
# ADR  : 0065 (amendement du 2026-10-04 : gardé 5 minutes), 0067 · UDR : accueil-direction-adoption-des-enseignants (§3.1 à §3.5) · compose StudentWorkQuery, SchoolTeachersQuery et DirectionWindowQuery
module Queries
  module School
    class DirectionHomeQuery
      Home = Data.define(:school_name, :school_type, :school_active, :school_year, :window, :adoption, :figures, :levels, :alerts)
      # done sur total ; total à 0 s'écrit « — », jamais « 0 sur 0 ».
      Ratio = Data.define(:done, :total)
      # worked_change : écart, en élèves, avec les 7 jours d'avant ; nil sans élève qui ait travaillé alors.
      Figures = Data.define(:classrooms, :students_worked, :worked_change, :submitted)
      # submitted, expected : devoirs rendus et attendus (élèves présents × devoirs) des devoirs donnés dans la fenêtre ; weakest : le
      # seul niveau qui reçoit un détail (LevelComparison).
      LevelRow = Data.define(:slug, :name, :classrooms_count, :submitted, :expected, :weakest)

      # ADR-0065, amendement du 2026-10-04 : comme l'année du pilotage (ADR-0062), l'accueil garde 5 minutes ses chiffres et ses
      # alertes, sans invalidation fine. CACHE_VERSION change avec une définition ou la forme de Home.
      CACHE_TTL = 5.minutes
      CACHE_VERSION = 3

      # cache : Rails.cache (Solid Cache en production) ; un test passe un NullStore pour lire en direct.
      def initialize(cache: Rails.cache)
        @cache = cache
      end

      # school_id vient toujours du compte de la direction (ADR-0065), jamais de l'adresse. Une entrée par établissement et par
      # année scolaire : rien ne dépend de l'acteur, toutes les directions d'un établissement lisent la même. today : le jour
      # d'Abidjan qui clôt la fenêtre ; il entre dans la clé, l'entrée de la veille ne sert pas. → Home
      def call(school_id:, school_year: Entities::Classroom::SchoolYear.current(Date.current), today: Time.zone.today)
        key = [ "direction_home", "v#{CACHE_VERSION}", school_id, school_year, today.iso8601 ].join("/")
        @cache.fetch(key, expires_in: CACHE_TTL) { read(school_id, school_year, today) }
      end

      private

      def read(school_id, school_year, today)
        window = Entities::School::AdoptionWindow.ending(today)
        overview = StudentWorkQuery.new.classrooms(school_id:, school_year:, medals: false)
        reads = DirectionWindowQuery.new
        given = reads.assignments_given(school_id:, school_year:, span: window.current)
        handed = reads.handed_in(school_id:, school_year:, span: window.current)
        school_type, status = Orm::School.where(id: school_id).pick(:school_type, :status)
        active = status == "active"
        rows = overview.classrooms

        Home.new(school_name: overview.school_name, school_type:, school_active: active, school_year:, window:,
                 adoption: adoption(reads, school_id, school_year, window),
                 figures: figures(rows, given, handed, overview.students_count, reads.students_worked(school_id:, school_year:, window:)),
                 levels: levels(rows, given, handed),
                 alerts: Entities::School::DirectionAlerts.call(school_active: active, classrooms: facts(rows, teachers_by_classroom(rows.map(&:public_id)), given)))
      end

      def adoption(reads, school_id, school_year, window)
        rows = SchoolTeachersQuery.new.call(school_id:, school_year:).teachers
        Entities::School::TeacherAdoption.call(teachers: reads.teachers(school_id:, rows:), window:)
      end

      # { public_id => enseignants déclarés } ; un compte anonymisé n'enseigne plus (il n'est pas sur la page « Enseignants »).
      def teachers_by_classroom(public_ids)
        Orm::TeacherClassroom.joins(:classroom, :teacher).where(classrooms: { public_id: public_ids }, users: { anonymized_at: nil })
                             .group("classrooms.public_id").count
      end

      def facts(rows, teachers, given)
        rows.map do |row|
          Entities::School::DirectionAlerts::ClassroomFacts.new(public_id: row.public_id, name: row.name, level_slug: row.level_slug,
                                                                students_count: row.students_count, teachers_count: teachers.fetch(row.public_id, 0),
                                                                assignments_in_window: given.fetch(row.public_id, 0))
        end
      end

      def figures(rows, given, handed, students, worked)
        current, previous = worked
        Figures.new(classrooms: rows.size, students_worked: Ratio.new(done: current, total: students),
                    worked_change: (current - previous unless previous.zero?),
                    submitted: Ratio.new(done: handed.values.sum, total: rows.sum { it.students_count * given.fetch(it.public_id, 0) }))
      end

      # Σ rendus sur Σ attendus des classes du niveau, jamais la moyenne de leurs taux.
      def levels(rows, given, handed)
        built = rows.group_by(&:level_slug).values.map do |level_rows|
          LevelRow.new(slug: level_rows.first.level_slug, name: level_rows.first.level_name, classrooms_count: level_rows.size,
                       submitted: level_rows.sum { handed.fetch(it.public_id, 0) },
                       expected: level_rows.sum { it.students_count * given.fetch(it.public_id, 0) }, weakest: false)
        end
        weakest = Entities::School::LevelComparison.weakest_slug(built)
        built.map { it.with(weakest: it.slug == weakest) }
      end
    end
  end
end
