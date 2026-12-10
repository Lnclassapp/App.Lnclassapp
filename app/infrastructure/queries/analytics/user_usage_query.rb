# 🔌 INFRA · Queries::Analytics::UserUsageQuery
# Rôle : lecture de l'onglet « Utilisateurs » du Cockpit : une ligne par personne (lieu, jour actif, chiffres, segment, suivi), 10 à appeler, filtres
# ADR  : XXXX (temps passé et suivi des entretiens) · UDR : XXXX (onglet « Utilisateurs » du Cockpit) §3
module Queries
  module Analytics
    # Une seule requête lit une page : le total, les lignes et le temps passé sortent ensemble (CTE), les filtres de lieu par EXISTS.
    # `fetch` est la brique commune : une page, les candidats à appeler, et la fiche d'une personne (Lot C) la réutilisent.
    class UserUsageQuery
      SEG = Entities::Analytics::UserSegments
      ROLE_OF = { students: "student", teachers: "teacher", school_admins: "school_admin" }.freeze
      WINDOW = 90
      THIRTY = 30
      MAX_PUBLIC_ID = 40
      MAX_EVENTS = 100
      SEVEN = 7
      APP_CLAUSES = {
        installed: "AND (u.app_opened_at IS NOT NULL OR u.android_opened_at IS NOT NULL)",
        not_installed: "AND u.app_opened_at IS NULL AND u.android_opened_at IS NULL"
      }.freeze
      # Conditions sur la ligne calculée (`scored`).
      SEGMENT_CLAUSES = {
        new_7d: "signed_up_on >= :new_from",
        active: "last_day >= :active_from",
        inactive_14d: "last_day <= :inactive_to",
        never_active: "last_day IS NULL AND signed_up_on >= :never_from",
        heavy: "days_30 >= :heavy_days"
      }.freeze
      # Une personne du rôle (corrélée à `u`) dans l'établissement `:school` (et la classe `:classroom`) : un lieu en cours seulement.
      MEMBERSHIP = {
        students: "SELECT 1 FROM classroom_students cs JOIN classrooms c ON c.id = cs.classroom_id JOIN schools s ON s.id = c.school_id " \
                  "WHERE cs.student_id = u.id AND cs.left_at IS NULL AND s.public_id = :school",
        teachers: "SELECT 1 FROM teacher_schools ts JOIN schools s ON s.id = ts.school_id WHERE ts.teacher_id = u.id AND s.public_id = :school",
        school_admins: "SELECT 1 FROM school_staffs st JOIN schools s ON s.id = st.school_id " \
                       "WHERE st.user_id = u.id AND st.archived_at IS NULL AND s.public_id = :school"
      }.freeze

      # → { rows: [UserUsage], total: Integer }
      def page(role:, filters:, page:, today:, per: 50)
        base, scored, binds = clauses(role, filters, today)
        fetch(roles: [ role ], base:, scored:, binds:, today:, limit: per, offset: (page - 1) * per)
      end

      # → { heavy:, new:, dropped: } : avec numéro, non interviewés, les plus récemment actifs d'abord
      def call_candidates(role:, today:, per_reason: 50)
        { heavy: :heavy, new: :new_7d, dropped: :inactive_14d }.transform_values do |segment|
          base, scored, binds = clauses(role, { segment: }, today)
          base << "AND u.contact IS NOT NULL"
          scored << "interviewed_at IS NULL"
          fetch(roles: [ role ], base:, scored:, binds:, today:, limit: per_reason, offset: 0).fetch(:rows)
        end
      end

      # → UserUsage | nil : la fiche d'une personne (tous rôles hors équipe) ; inconnue, anonymisée, équipe ou identifiant qui n'est pas un texte → nil
      def find(public_id:, today:)
        return nil unless public_id.is_a?(String) && public_id.length <= MAX_PUBLIC_ID

        fetch(roles: ROLE_OF.keys, base: [ "AND u.public_id = :public_id" ], scored: [], binds: { public_id: }, today:, limit: 1, offset: 0).fetch(:rows).first
      end

      # → [{ name:, occurred_at: }] : les faits les plus récents d'une personne, le plus récent d'abord ; `active_day` (un marqueur) et les propriétés ne sortent pas
      def recent_events(user_id:, limit: 30)
        Orm::AnalyticsEvent.where(user_id:).where.not(name: "active_day").order(occurred_at: :desc, id: :desc).limit(limit.to_i.clamp(1, MAX_EVENTS))
                           .pluck(:name, :occurred_at).map { |name, occurred_at| { name:, occurred_at: } }
      end

      # → [{ public_id:, name: }] : les établissements où le rôle a au moins une personne
      def schools(role:)
        sql = case role
        when :students then "SELECT s.public_id, s.name FROM schools s WHERE EXISTS (SELECT 1 FROM classrooms c JOIN classroom_students cs ON cs.classroom_id = c.id AND cs.left_at IS NULL JOIN users u ON u.id = cs.student_id AND u.anonymized_at IS NULL WHERE c.school_id = s.id)"
        when :teachers then "SELECT s.public_id, s.name FROM schools s WHERE EXISTS (SELECT 1 FROM teacher_schools ts JOIN users u ON u.id = ts.teacher_id AND u.anonymized_at IS NULL WHERE ts.school_id = s.id)"
        else "SELECT s.public_id, s.name FROM schools s WHERE EXISTS (SELECT 1 FROM school_staffs st JOIN users u ON u.id = st.user_id AND u.anonymized_at IS NULL WHERE st.school_id = s.id AND st.archived_at IS NULL)"
        end
        Sql.rows("#{sql} ORDER BY s.name, s.id", {}).map { { public_id: it["public_id"], name: it["name"] } }
      end

      # → [{ public_id:, name: }] : les classes actives (non archivées) de l'établissement
      def classrooms(school_public_id:)
        rows = Sql.rows("SELECT c.public_id, c.name FROM classrooms c JOIN schools s ON s.id = c.school_id " \
                        "WHERE s.public_id = :school AND c.status = 'active' AND c.archived_at IS NULL ORDER BY c.name, c.id", { school: school_public_id })
        rows.map { { public_id: it["public_id"], name: it["name"] } }
      end

      # → Date | nil : le premier jour de temps passé mesuré
      def measured_since
        Sql.rows("SELECT MIN(day) AS day FROM analytics_daily_presences", {}).first.fetch("day")&.to_date
      end

      private

      # → [base, scored, binds] : conditions sur l'utilisateur, conditions sur la ligne calculée, valeurs liées
      def clauses(role, filters, today)
        base = []
        scored = []
        binds = { new_from: today - SEG::NEW_WINDOW, active_from: today - SEG::ACTIVE_WINDOW, inactive_to: today - SEG::INACTIVE_AFTER,
                  never_from: today - SEG::NEVER_ACTIVE_MAX_AGE, heavy_days: SEG::HEAVY_DAYS }
        if filters[:school]
          membership = MEMBERSHIP.fetch(role)
          membership += " AND c.public_id = :classroom" if filters[:classroom] && role == :students
          base << "AND EXISTS (#{membership})"
          binds[:school] = filters[:school]
          binds[:classroom] = filters[:classroom] if filters[:classroom] && role == :students
        end
        base << APP_CLAUSES.fetch(filters[:app]) if filters[:app]
        scored << SEGMENT_CLAUSES.fetch(filters[:segment]) if filters[:segment]
        [ base, scored, binds ]
      end

      # La brique commune : `roles` (rôles lus), `base` (conditions sur `u`, avec leur AND), `scored` (conditions sur la ligne calculée).
      # → { rows: [UserUsage], total: Integer } ; `total` est le nombre de personnes qui passent les conditions, même au-delà de la page.
      def fetch(roles:, base:, scored:, binds:, today:, limit:, offset:)
        sql = PAGE_SQL.sub("__BASE__", base.join(" ")).sub("__SCORED__", scored.empty? ? "" : "WHERE #{scored.join(' AND ')}")
        rows = Sql.rows(sql, binds.merge(roles: roles.map { ROLE_OF.fetch(it) }, today:, window_from: today - (WINDOW - 1), passive_events: Entities::Analytics::UserSegments::PASSIVE_EVENTS,
                                         from_30: today - (THIRTY - 1), from_7: today - (SEVEN - 1), limit:, offset:))
        { rows: rows.reject { it["id"].nil? }.map { usage_from(it, today) }, total: rows.first.fetch("total") }
      end

      def usage_from(row, today)
        measured = row["measured"]
        last_day = to_date(row["last_day"])
        Entities::Analytics::UserUsage.new(
          public_id: row["public_id"], user_id: row["id"], first_name: row["first_name"], last_name: row["last_name"], role: row["role"],
          contact: row["contact"], school_name: row["school_name"], classroom_name: row["classroom_name"],
          other_schools_count: row["other_schools_count"] || 0, signed_up_on: to_date(row["signed_up_on"]), last_active_on: last_day,
          last_active_beyond_window: !last_day.nil? && row["own_last_day"].nil? && last_day < today - (WINDOW - 1),
          active_days_30: row["days_30"], exercises_completed: (row["exercises"] || 0 if row["role"] == "student"),
          seconds_7: (row["seconds_7"] || 0 if measured), seconds_30: (row["seconds_30"] || 0 if measured),
          app: app_of(row), origin_source: row["origin_source"], origin_campaign: row["origin_campaign"], interview_state: state_of(row)
        )
      end

      def app_of(row)
        return :android if row["android_opened_at"]

        :pwa if row["app_opened_at"]
      end

      def state_of(row)
        return :interviewed if row["interviewed_at"]

        row["contacted_at"] ? :contacted : :none
      end

      def to_date(value) = value&.to_date

      PAGE_SQL = <<~SQL.freeze
        WITH base AS (
          SELECT u.id, u.public_id, u.first_name, u.last_name, u.role, u.contact, u.created_at::date AS signed_up_on,
                 u.app_opened_at, u.android_opened_at, u.origin_source, u.origin_campaign
          FROM users u
          WHERE u.role IN (:roles) AND u.anonymized_at IS NULL __BASE__
        ),
        days AS (
          SELECT e.user_id, e.occurred_on AS day FROM analytics_events e
          WHERE e.occurred_on >= :window_from AND e.user_id IN (SELECT id FROM base) AND e.name NOT IN (:passive_events)
          UNION
          SELECT p.user_id, p.day FROM analytics_daily_presences p
          WHERE p.seconds > 0 AND p.day >= :window_from AND p.user_id IN (SELECT id FROM base)
        ),
        act AS (
          SELECT user_id, MAX(day) AS last_day, COUNT(*) FILTER (WHERE day >= :from_30) AS days_30 FROM days GROUP BY user_id
        ),
        scored AS (
          SELECT b.*, a.last_day AS own_last_day, COALESCE(a.last_day, f.last_active_on) AS last_day, COALESCE(a.days_30, 0) AS days_30,
                 i.contacted_at, i.interviewed_at
          FROM base b
          LEFT JOIN act a ON a.user_id = b.id
          LEFT JOIN analytics_student_facts f ON f.user_id = b.id
          LEFT JOIN analytics_user_interviews i ON i.user_id = b.id
        ),
        filtered AS (SELECT * FROM scored __SCORED__),
        paged AS (SELECT * FROM filtered ORDER BY last_day DESC NULLS LAST, id DESC LIMIT :limit OFFSET :offset),
        place AS (
          (SELECT DISTINCT ON (cs.student_id) cs.student_id AS user_id, s.name AS school_name, c.name AS classroom_name, 0 AS other_schools_count
           FROM classroom_students cs JOIN classrooms c ON c.id = cs.classroom_id JOIN schools s ON s.id = c.school_id
           WHERE cs.student_id IN (SELECT id FROM paged)
           ORDER BY cs.student_id, (cs.left_at IS NULL) DESC, cs."primary" DESC, cs.left_at DESC NULLS FIRST, cs.id DESC)
          UNION ALL
          (SELECT DISTINCT ON (ts.teacher_id) ts.teacher_id, s.name, NULL::varchar, (COUNT(*) OVER (PARTITION BY ts.teacher_id) - 1)::int
           FROM teacher_schools ts JOIN schools s ON s.id = ts.school_id
           WHERE ts.teacher_id IN (SELECT id FROM paged)
           ORDER BY ts.teacher_id, ts."primary" DESC, ts.id)
          UNION ALL
          (SELECT st.user_id, s.name, NULL::varchar, 0
           FROM school_staffs st JOIN schools s ON s.id = st.school_id
           WHERE st.archived_at IS NULL AND st.user_id IN (SELECT id FROM paged))
        ),
        exercises AS (
          SELECT student_id, COUNT(*) AS n FROM exercise_sessions
          WHERE status = 'completed' AND student_id IN (SELECT id FROM paged WHERE role = 'student') GROUP BY student_id
        ),
        seconds AS (
          SELECT user_id, SUM(seconds) FILTER (WHERE day >= :from_7) AS seconds_7, SUM(seconds) AS seconds_30
          FROM analytics_daily_presences WHERE day >= :from_30 AND user_id IN (SELECT id FROM paged) GROUP BY user_id
        )
        SELECT (SELECT COUNT(*) FROM filtered)::int AS total, EXISTS (SELECT 1 FROM analytics_daily_presences) AS measured,
               p.id, p.public_id, p.first_name, p.last_name, p.role, p.contact, p.signed_up_on, p.app_opened_at, p.android_opened_at,
               p.origin_source, p.origin_campaign, p.own_last_day, p.last_day, p.days_30, p.contacted_at, p.interviewed_at,
               pl.school_name, pl.classroom_name, pl.other_schools_count, ex.n::int AS exercises,
               sec.seconds_7::int AS seconds_7, sec.seconds_30::int AS seconds_30
        FROM (SELECT 1) one
        LEFT JOIN paged p ON TRUE
        LEFT JOIN place pl ON pl.user_id = p.id
        LEFT JOIN exercises ex ON ex.student_id = p.id
        LEFT JOIN seconds sec ON sec.user_id = p.id
        ORDER BY p.last_day DESC NULLS LAST, p.id DESC
      SQL
    end
  end
end
