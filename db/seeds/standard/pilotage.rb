# Pilotage produit (chantier pilotage-produit, Lot 0) sur le jeu standard : deux périodes de vacances fictives (une passée, Noël 2026) et,
# pour chaque enseignant du jeu, des consultations de suivi, des relances et des partages de lien fictifs sur 12 semaines, afin que chaque
# onglet du Cockpit ait des chiffres. Joue après db/seeds/standard/activite.rb ; bin/jeu-standard enchaîne ensuite la reprise du journal,
# le cumul quotidien et l'agrégat hebdomadaire.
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
# Jours de la semaine (0 = lundi) : suivi consulté, relance envoyée.
FOLLOWUP_DAYS = [ 1, 3 ].freeze
REMINDER_DAY = 2

HOLIDAYS.each { |holiday| Orm::SchoolHoliday.find_or_create_by!(label: holiday.fetch(:label)) { it.assign_attributes(holiday) } }

yesterday = Date.current - 1
last_monday = Entities::Analytics::SchoolWeek.last_closed(Date.current).monday
teachers = Orm::TeacherProfile.where(joined_via: "standard").joins(:user).order("users.contact").pluck(:user_id)
log.call("#{HOLIDAYS.size} périodes de vacances, #{teachers.size} enseignants du jeu")

events = []
teachers.each_with_index do |teacher_id, rank|
  classroom = Orm::TeacherClassroom.where(teacher_id:).joins(:classroom).order(:classroom_id).first&.classroom
  next if classroom.nil?

  context = { user_id: teacher_id, role: "teacher", school_id: classroom.school_id, classroom_id: classroom.id }
  at = ->(day) { day.in_time_zone.change(hour: 9 + (rank % 6)) }
  WEEKS.times do |back|
    next if (rank + back) % 4 == 3 # un enseignant sur quatre se repose, une semaine sur quatre

    monday = last_monday - (7 * back)
    FOLLOWUP_DAYS.each do |offset|
      day = monday + offset
      next if day > yesterday || (rank + back + offset).odd?

      events << Entities::Analytics::Event.new(name: "followup_viewed", occurred_at: at.(day), properties: { object: "assignment" },
                                               dedup_key: "seed:followup:#{teacher_id}:#{day.iso8601}", **context)
    end
    day = monday + REMINDER_DAY
    if day <= yesterday && ((rank + back) % 3).zero?
      events << Entities::Analytics::Event.new(name: "reminder_sent", occurred_at: at.(day), properties: { count: 3, channel: "whatsapp" },
                                               dedup_key: "seed:reminder:#{teacher_id}:#{day.iso8601}", **context)
    end
  end
  next unless rank.even?

  events << Entities::Analytics::Event.link_shared(user_id: teacher_id, role: "teacher", school_id: classroom.school_id, classroom_id: classroom.id,
                                                   kind: "classroom", channel: "whatsapp", at: at.(last_monday + 3))
end

written = Repositories::Analytics::EventLogRepository.new.record_many(events:)
log.call("#{events.size} événements fictifs préparés, #{written} nouveaux")
