# Pilotage produit (chantier pilotage-produit, Lot 0) sur le jeu standard : deux périodes de vacances fictives (une passée, Noël 2026) et,
# pour chaque enseignant du jeu, des consultations de suivi, des relances et des partages de lien fictifs sur 12 semaines, afin que chaque
# onglet du Cockpit ait des chiffres. Joue après db/seeds/standard/activite.rb ; bin/jeu-standard enchaîne ensuite la reprise du journal,
# le cumul quotidien et l'agrégat hebdomadaire.
# Les dates d'inscription des élèves et des enseignants du jeu sont étalées sur les 8 dernières semaines closes (sinon tous sont inscrits le jour du
# chargement et Rétention comme Entonnoir n'ont qu'une cohorte) : la date de création du compte, puis, si le journal les a déjà repris, leurs faits
# d'inscription ; le cumul quotidien rejoué par bin/jeu-standard recalcule ensuite les faits d'élèves.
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

SIGNUP_WEEKS = 8
HOLIDAYS.each { |holiday| Orm::SchoolHoliday.find_or_create_by!(label: holiday.fetch(:label)) { it.assign_attributes(holiday) } }

yesterday = Date.current - 1
last_monday = Entities::Analytics::SchoolWeek.last_closed(Date.current).monday
teachers = Orm::TeacherProfile.where(joined_via: "standard").joins(:user).order("users.contact").pluck(:user_id)
log.call("#{HOLIDAYS.size} périodes de vacances, #{teachers.size} enseignants du jeu")

# Un rang par compte (élèves puis enseignants, par identifiant) : la semaine tourne sur 8, le jour sur 7, l'heure sur 10 ; tout avant aujourd'hui.
signup_ids = Orm::ClassroomStudent.where(joined_via: "standard").distinct.order(:student_id).pluck(:student_id) + teachers.sort
signup_ids.each_with_index.group_by do |_id, rank|
  (last_monday - (7 * (rank % SIGNUP_WEEKS)) + ((rank / SIGNUP_WEEKS) % 7)).in_time_zone.change(hour: 7 + (rank % 10))
end.each do |moment, ranked|
  ids = ranked.map(&:first)
  Orm::User.where(id: ids).update_all(created_at: moment)
  Orm::AnalyticsEvent.where(name: "signup_completed", user_id: ids).update_all(occurred_at: moment, occurred_on: moment.utc.to_date)
end
log.call("#{signup_ids.size} inscriptions étalées sur #{SIGNUP_WEEKS} semaines")

# Les arrivées fictives des enseignants : établissement rejoint (4 sur 5) puis classe choisie (3 sur 4), une heure après l'inscription ; la suite de
# l'entonnoir (lien partagé, élèves, devoir) vient des faits ci-dessous et du jeu.
signed_up_at = Orm::User.where(id: teachers).pluck(:id, :created_at).to_h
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
  joined_at = signed_up_at.fetch(teacher_id) + 1.hour
  events << Entities::Analytics::Event.new(name: "school_joined", occurred_at: joined_at, properties: { via: "code" },
                                           dedup_key: "seed:school_joined:#{teacher_id}", **context) unless (rank % 5) == 4
  events << Entities::Analytics::Event.new(name: "class_created", occurred_at: joined_at, properties: { level: classroom.level.slug },
                                           dedup_key: "seed:class_created:#{teacher_id}", **context) unless (rank % 4) == 3
  next unless rank.even?

  events << Entities::Analytics::Event.link_shared(user_id: teacher_id, role: "teacher", school_id: classroom.school_id, classroom_id: classroom.id,
                                                   kind: "classroom", channel: "whatsapp", at: at.(last_monday + 3))
end

written = Repositories::Analytics::EventLogRepository.new.record_many(events:)
log.call("#{events.size} événements fictifs préparés, #{written} nouveaux")
