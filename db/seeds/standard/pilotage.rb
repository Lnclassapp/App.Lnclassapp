# Pilotage produit (chantier pilotage-produit, Lot 0) sur le jeu standard : deux périodes de vacances fictives (une passée, Noël 2026) et,
# pour chaque enseignant du jeu, des consultations de suivi, des relances et des partages de lien fictifs sur 12 semaines, afin que chaque
# onglet du Cockpit ait des chiffres. Vague 2, Lot 0 : s'y ajoutent des faits P2 fictifs d'élèves et d'enseignants (Fonctionnalités, Contenus). Joue après db/seeds/standard/activite.rb ; bin/jeu-standard enchaîne ensuite la reprise du journal,
# le cumul quotidien et l'agrégat hebdomadaire.
# Inscriptions : le jeu de base inscrit tout le monde le jour du chargement ; ici élèves et enseignants du jeu sont étalés sur les 10 dernières
# semaines closes (rang × pas, `users.created_at`), pour que la Rétention et l'Entonnoir aient des cohortes. Les faits d'enseignant écrits ici ne
# précèdent jamais l'inscription ; l'activité des tables (séances, devoirs) garde ses dates réelles et ne compte, côté journal, qu'après l'inscription.
# Déterministe : aucun tirage, un motif par rang d'enseignant et par semaine ; une clé de déduplication par fait : rejouable, rien ne double.
develop = Entities::Catalog::AutomaticLoadStage.for(name: ENV["RAILWAY_ENVIRONMENT_NAME"], pr_environment: PrEnvironment.active?).whole_lessons? &&
          !DemoEnvironment.active?
unless Rails.env.local? || PrEnvironment.active? || DemoEnvironment.active? || develop
  raise "db/seeds/standard/pilotage.rb est réservé au développement, au test, aux environnements de PR, à Demo et à Develop"
end

log = ->(message) { puts "[standard/pilotage] #{message}" }

HOLIDAYS = [
  { label: "Toussaint 2026 (fictives)", starts_on: Date.new(2026, 10, 19), ends_on: Date.new(2026, 11, 1) },
  { label: "Noël 2026 (fictives)", starts_on: Date.new(2026, 12, 21), ends_on: Date.new(2027, 1, 3) }
].freeze
WEEKS = 12
SPREAD_WEEKS = 10
# Jours de la semaine (0 = lundi) : suivi consulté, relance envoyée.
FOLLOWUP_DAYS = [ 1, 3 ].freeze
REMINDER_DAY = 2

HOLIDAYS.each { |holiday| Orm::SchoolHoliday.find_or_create_by!(label: holiday.fetch(:label)) { it.assign_attributes(holiday) } }

yesterday = Date.current - 1
last_monday = Entities::Analytics::SchoolWeek.last_closed(Date.current).monday
teachers = Orm::TeacherProfile.where(joined_via: "standard").joins(:user).order("users.contact").pluck(:user_id)

# Étalement : le rang r tombe la semaine r % 10 avant la dernière semaine close, le jour (r / 10) % 7 (élèves) ou (3 r) % 7 (enseignants), 8 h à 17 h.
spread_at = ->(rank, day) { (last_monday - (7 * (rank % SPREAD_WEEKS)) + day).in_time_zone.change(hour: 8 + ((rank / SPREAD_WEEKS) % 10)) }
student_ids = Orm::User.where(role: "student", id: Orm::ClassroomStudent.where(joined_via: "standard").select(:student_id)).order(:id).pluck(:id)
signed_up = student_ids.each_with_index.to_h { |id, rank| [ id, spread_at.(rank, (rank / SPREAD_WEEKS) % 7) ] }
signed_up.merge!(teachers.each_with_index.to_h { |id, rank| [ id, spread_at.(rank, (3 * rank) % 7) ] })
signed_up.each_slice(500) do |slice|
  Orm::User.where(id: slice.map(&:first)).update_all(
    [ "created_at = CASE id #{slice.map { 'WHEN ? THEN ?::timestamp' }.join(' ')} END", *slice.flat_map { |id, time| [ id, time.utc.strftime("%F %T") ] } ]
  )
end
# Une première reprise a pu journaliser ces inscriptions au jour du chargement : le fait suit la date étalée (rejouable).
Orm::AnalyticsEvent.where(name: "signup_completed", user_id: signed_up.keys).update_all(
  "occurred_at = (SELECT u.created_at FROM users u WHERE u.id = analytics_events.user_id), " \
  "occurred_on = (SELECT (u.created_at AT TIME ZONE 'UTC')::date FROM users u WHERE u.id = analytics_events.user_id)"
)
log.call("#{student_ids.size} élèves et #{teachers.size} enseignants étalés sur #{SPREAD_WEEKS} semaines")
log.call("#{HOLIDAYS.size} périodes de vacances, #{teachers.size} enseignants du jeu")

events = []
teachers.each_with_index do |teacher_id, rank|
  classroom = Orm::TeacherClassroom.where(teacher_id:).joins(:classroom).order(:classroom_id).first&.classroom
  next if classroom.nil?

  context = { user_id: teacher_id, role: "teacher", school_id: classroom.school_id, classroom_id: classroom.id }
  at = ->(day) { day.in_time_zone.change(hour: 9 + (rank % 6)) }
  joined_on = signed_up.fetch(teacher_id).to_date
  level = Orm::Level.find(classroom.level_id).slug
  # L'établissement est rejoint le jour de l'inscription, la classe créée le lendemain (au plus hier) : les marches de l'entonnoir.
  events << Entities::Analytics::Event.new(name: "school_joined", occurred_at: signed_up.fetch(teacher_id) + 1.hour, properties: { via: "code" },
                                           dedup_key: "seed:school_joined:#{teacher_id}", **context.except(:classroom_id))
  events << Entities::Analytics::Event.new(name: "class_created", occurred_at: at.([ joined_on + 1, yesterday ].min).change(hour: 17),
                                           properties: { level: }, dedup_key: "seed:class_created:#{teacher_id}:#{classroom.id}", **context)
  WEEKS.times do |back|
    next if (rank + back) % 4 == 3 # un enseignant sur quatre se repose, une semaine sur quatre

    monday = last_monday - (7 * back)
    FOLLOWUP_DAYS.each do |offset|
      day = monday + offset
      next if day > yesterday || day < joined_on || (rank + back + offset).odd?

      events << Entities::Analytics::Event.new(name: "followup_viewed", occurred_at: at.(day), properties: { object: "assignment" },
                                               dedup_key: "seed:followup:#{teacher_id}:#{day.iso8601}", **context)
    end
    day = monday + REMINDER_DAY
    if day <= yesterday && day >= joined_on && ((rank + back) % 3).zero?
      events << Entities::Analytics::Event.new(name: "reminder_sent", occurred_at: at.(day), properties: { count: 3, channel: "whatsapp" },
                                               dedup_key: "seed:reminder:#{teacher_id}:#{day.iso8601}", **context)
    end
  end
  next unless rank.even?

  events << Entities::Analytics::Event.link_shared(user_id: teacher_id, role: "teacher", school_id: classroom.school_id, classroom_id: classroom.id,
                                                   kind: "classroom", channel: "whatsapp", at: at.([ last_monday + 3, joined_on ].max))
end

# Vague 2, Lot 0 : faits P2 fictifs, élèves et enseignants, pour que Fonctionnalités et Contenus aient des chiffres. Un motif par rang et par semaine,
# aucun tirage ; jamais avant le lendemain de l'inscription ni après hier ; une clé par fait. Les valeurs de `screen` sont des fictions : les énumérations réelles
# sont celles des lots E5 et E6.
exercise_ids = Orm::Exercise.where(status: "published").order(:id).limit(50).pluck(:id)
medals = %w[bronze silver gold diamond].freeze
motives = %w[quiz_prep assignment_due assignment_new announcement unfinished result inactive].freeze
screens = %w[classroom_home student_home study_rooms].freeze
doors = Entities::Analytics::Door::ALL
student_context = Orm::ClassroomStudent.where(student_id: student_ids).joins(:classroom).order(:student_id, "classroom_students.primary DESC", :classroom_id)
                                       .pluck(:student_id, :classroom_id, "classrooms.school_id")
                                       .uniq(&:first).to_h { |id, classroom_id, school_id| [ id, { classroom_id:, school_id: } ] }
add = lambda do |name, user_id, role, day, hour, properties = {}, key: nil, **context|
  at = day.in_time_zone.change(hour:)
  events << Entities::Analytics::Event.new(name:, user_id:, role:, occurred_at: at, properties:, dedup_key: "seed:#{key || name}:#{user_id}:#{day.iso8601}", **context)
end
# Une semaine d'usage d'une fonctionnalité : le rang donne le jour (0 = lundi) ; `skip` retire des semaines pour que la rétention S+4 soit lisible.
student_ids.each_with_index do |user_id, rank|
  context = student_context.fetch(user_id, {})
  joined_on = signed_up.fetch(user_id).to_date
  WEEKS.times do |back|
    monday = last_monday - (7 * back)
    use = lambda do |every, offset = 0, skip: 3|
      (rank % every).zero? && ((back + (rank / every) + offset) % skip) != 0 && (monday + ((rank + back + offset) % 7)).between?(joined_on + 1, yesterday)
    end
    day = ->(offset = 0) { monday + ((rank + back + offset) % 7) }
    exercise = exercise_ids.fetch((rank + back) % exercise_ids.size) if exercise_ids.any?
    if exercise && use.call(3, 1)
      add.call("correction_opened", user_id, "student", day.call(1), 16, { exercise_id: exercise, medal: medals.fetch((rank + back) % medals.size) }, **context)
    end
    if exercise && use.call(5, 2, skip: 2)
      add.call("offline_copy_downloaded", user_id, "student", day.call(2), 18, { exercise_id: exercise }, **context)
      add.call("offline_copy_synced", user_id, "student", day.call(2) + 1, 8, { exercise_id: exercise }, **context) if day.call(2) + 1 <= yesterday
    end
    if use.call(7, 3)
      add.call("study_room_joined", user_id, "student", day.call(3), 17, { kind: "class", size: 4 + (rank % 5) }, **context)
      add.call("study_room_session_completed", user_id, "student", day.call(3), 18, { kind: "class", size: 4 + (rank % 5) }, **context) if rank.even?
    end
    add.call("announcement_viewed", user_id, "student", day.call(4), 12, { audience: "students", has_audio: rank.odd? }, **context) if use.call(4, 4, skip: 4)
    add.call("push_opened", user_id, "student", day.call(5), 7, { motive: motives.fetch((rank + back) % motives.size) }, **context) if use.call(6, 5, skip: 4)
    add.call("notion_practice_started", user_id, "student", day.call(6), 15, {}, **context) if use.call(9, 6, skip: 5)
    add.call("empty_state_seen", user_id, "student", day.call, 10, { screen: screens.fetch(rank % screens.size) }, **context) if back.zero? && use.call(10, skip: 99)
  end
  # Faits uniques par élève : une aide demandée, un intérêt pour une porte (les quatre portes ont des clics).
  if (rank % 40).zero? && joined_on < yesterday
    add.call("help_requested", user_id, "student", [ joined_on + 1, yesterday ].min, 11, { screen: screens.fetch(rank % screens.size) }, **context)
  end
  next unless (rank % 6).zero? && joined_on < yesterday

  door = doors.fetch((rank / 6) % doors.size)
  add.call("feature_interest", user_id, "student", [ joined_on + 1, yesterday ].min, 14, { feature: door }, key: "interest:#{door}", **context)
end

teachers.each_with_index do |user_id, rank|
  classroom = Orm::TeacherClassroom.where(teacher_id: user_id).joins(:classroom).order(:classroom_id).first&.classroom
  next if classroom.nil?

  context = { classroom_id: classroom.id, school_id: classroom.school_id }
  joined_on = signed_up.fetch(user_id).to_date
  WEEKS.times do |back|
    monday = last_monday - (7 * back)
    day = ->(offset = 0) { monday + ((rank + back + offset) % 7) }
    ok = ->(date) { date.between?(joined_on + 1, yesterday) }
    exercise = exercise_ids.fetch((rank + back) % exercise_ids.size) if exercise_ids.any?
    if exercise && (rank + back) % 3 != 2 && ok.call(day.call(1))
      add.call("remediation_assigned", user_id, "teacher", day.call(1), 15, { exercise_id: exercise, classroom_id: classroom.id }, **context)
    end
    add.call("study_room_created", user_id, "teacher", day.call(2), 16, { kind: "class", size: 6 }, **context) if (rank + back).even? && back < 6 && ok.call(day.call(2))
    add.call("announcement_viewed", user_id, "teacher", day.call(3), 9, { audience: "teachers", has_audio: false }, **context) if back < 6 && ok.call(day.call(3))
    add.call("announcement_published", user_id, "teacher", day.call(3), 10, { audience: "students", has_audio: rank.odd? }, **context) if (rank + back) % 5 == 0 && ok.call(day.call(3))
  end
  # Faits uniques par enseignant : un motif de notification coupé, un code secret oublié puis refait, une aide, un intérêt.
  once = [ joined_on + 2, yesterday ].min
  add.call("push_opted_out", user_id, "teacher", once, 9, { motive: motives.fetch(rank % motives.size) }, **context) if (rank % 3).zero?
  if (rank % 4).zero?
    add.call("pin_reset_requested", user_id, "teacher", once, 8, { channel: "whatsapp" }, **context)
    add.call("pin_reset_completed", user_id, "teacher", once, 9, { channel: "whatsapp" }, **context)
  end
  add.call("help_requested", user_id, "teacher", once, 11, { screen: screens.fetch(rank % screens.size) }, **context) if rank.odd?
  door = doors.fetch(rank % doors.size)
  add.call("feature_interest", user_id, "teacher", once, 14, { feature: door }, key: "interest:#{door}", **context) if (rank % 2).zero?
end

written = Repositories::Analytics::EventLogRepository.new.record_many(events:)
log.call("#{events.size} événements fictifs préparés, #{written} nouveaux")

# Santé technique (chantier pilotage-produit, vague 4, Lot L2, ADR-0155) : des mesures fictives de huit jours, heure par heure, pour que l'écran « Support et
# santé » ait des chiffres sur le jeu standard (jamais en production : le script refuse d'y jouer). Déterministe, sans tirage : un profil de durées par route
# (part des requêtes dans chacune des onze classes de Entities::Health::LatencyHistogram), un volume par heure, les nuits au vingtième. Rejouable :
# une heure déjà mesurée (par la vraie collecte sur Develop, ou par un jeu précédent) n'est ni remplacée ni additionnée.
HEALTH_HOURS = 8 * 24
HEALTH_COLUMNS = Health::SampleStore::HISTOGRAM_COLUMNS
# [part des requêtes par classe en %, requêtes par heure de jour, réponses 5xx par heure de jour (aucune la nuit)] ; routes nommées, aucune URL ni identifiant.
HEALTH_ROUTES = {
  "classroom/student_homes#show" => [ [ 5, 10, 10, 15, 15, 15, 10, 10, 6, 4, 0 ], 300, 1 ],
  "catalog/courses#show" => [ [ 60, 25, 10, 4, 1, 0, 0, 0, 0, 0, 0 ], 200, 0 ],
  "catalog/courses#fiche" => [ [ 0, 5, 5, 10, 10, 10, 10, 15, 20, 10, 5 ], 120, 1 ],
  "assessment/exercise_sessions#show" => [ [ 20, 30, 20, 15, 8, 4, 2, 1, 0, 0, 0 ], 150, 0 ],
  "classroom/teacher_homes#show" => [ [ 20, 30, 20, 15, 8, 4, 2, 1, 0, 0, 0 ], 60, 0 ],
  "classroom/assignment_follow_ups#show" => [ [ 0, 5, 10, 20, 20, 15, 10, 10, 8, 2, 0 ], 25, 0 ],
  "teams/dashboards#show" => [ [ 0, 5, 10, 20, 20, 15, 10, 10, 8, 2, 0 ], 3, 0 ],
  "identity/sessions#new" => [ [ 70, 20, 8, 2, 0, 0, 0, 0, 0, 0, 0 ], 80, 0 ],
  "identity/sessions#create" => [ [ 10, 30, 30, 20, 7, 3, 0, 0, 0, 0, 0 ], 80, 1 ]
}.freeze

health_now = Time.current.utc.beginning_of_hour
health_rows = (1..HEALTH_HOURS).flat_map do |back|
  hour = health_now - back.hours
  day = (6..20).cover?(hour.hour)
  routes = HEALTH_ROUTES.filter_map do |key, (profile, volume, errors)|
    total = day ? volume : volume / 20
    next if total.zero?

    counts = profile.map { (total * it / 100.0).round }
    { hour:, kind: "request", key:, count: counts.sum, failures: day ? errors : 0, duration_ms_sum: counts.sum * 400, duration_ms_max: 4000 }
      .merge(HEALTH_COLUMNS.zip(counts).to_h)
  end
  jobs = [ { key: "Communication::SendPushJob", count: 4, duration: 300, histogram: 2 } ]
  jobs << { key: "Analytics::RollupDailyCountsJob", count: 1, duration: 4000, histogram: 9 } if hour.hour == 1
  routes + jobs.map do |job|
    counts = Array.new(HEALTH_COLUMNS.size, 0).tap { it[job[:histogram]] += job[:count] }
    { hour:, kind: "job", key: job[:key], count: job[:count], failures: 0, duration_ms_sum: job[:count] * job[:duration], duration_ms_max: job[:duration] }
      .merge(HEALTH_COLUMNS.zip(counts).to_h)
  end
end
health_rows.each_slice(500) { Orm::HealthSample.insert_all(it) }
log.call("#{health_rows.size} mesures de santé fictives (#{HEALTH_HOURS} heures), rien remplacé")
