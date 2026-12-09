# Pilotage produit (chantier pilotage-produit, Lot 0) sur le jeu standard : deux périodes de vacances fictives (une passée, Noël 2026) et,
# pour chaque enseignant du jeu, des consultations de suivi, des relances et des partages de lien fictifs sur 12 semaines, afin que chaque
# onglet du Cockpit ait des chiffres. Joue après db/seeds/standard/activite.rb ; bin/jeu-standard enchaîne ensuite la reprise du journal,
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

written = Repositories::Analytics::EventLogRepository.new.record_many(events:)
log.call("#{events.size} événements fictifs préparés, #{written} nouveaux")
