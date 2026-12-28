# Établissements, classes et comptes de chaque rôle.
class ReferenceSeed
  LAST = %w[Kouassi Traoré Bamba Koné Yao Ouattara Diallo Kouamé Aka Soro Gnahoré Touré Zadi Konan Diabaté].freeze

  def places
    at("2026-09-01 08:00") do
      @referential = seed_referential
      { palmiers: [ "Abidjan 1", { name: "Lycée moderne des Palmiers", sigle: "LMP", school_code: "pamers", national_code: "900001" } ],
        flamboyants: [ "Bouaké 1", { name: "Collège Les Flamboyants", school_type: "private", cycle: "first", school_code: "fammby", national_code: "900002" } ],
        lagune: [ "Abidjan 1", { name: "Groupe scolaire La Lagune", school_type: "mixed", status: "draft", school_code: "sagune" } ],
        port: [ "Abidjan 1", { name: "Lycée du Vieux Port", status: "inactive", school_code: "vepxrt", national_code: "900004" } ]
      }.each do |key, (drena, attributes)|
        drena = Orm::Drena.find_by(name: drena) || Orm::Drena.create!(name: drena, public_id: pid("Drena#{Orm::Drena.count + 1}"))
        keep(key, create_school(drena:, public_id: pid("Eco#{key.to_s.capitalize[0, 8]}"), **attributes))
      end
    end
    { trois1: [ :palmiers, "3ème", nil, "3ème 1", "C3e1" ], trois2: [ :palmiers, "3ème", nil, "3ème 2", "C3e2" ], cinq1: [ :palmiers, "5ème", nil, "5ème 1", "C5e1" ],
      tled1: [ :palmiers, "Tle", "D", "Tle D 1", "CTeD1" ], tlec1: [ :palmiers, "Tle", "C", "Tle C 1", "CTeC1" ], secA: [ :palmiers, "2nde", "A", "2nde A 1", "C2ndA1" ],
      troisA: [ :flamboyants, "3ème", nil, "3ème A", "C3eA" ], sixA: [ :flamboyants, "6ème", nil, "6ème A", "C6eA" ],
      port1: [ :port, "Tle", "D", "Tle D 1", "CPortD1" ] }.each do |key, (school, level, series, name, id)|
      at("2026-09-07 09:00") do
        keep(key, create_classroom(school: ref(school), level: level(level), series: series && serie(series), name:, public_id: pid(id), study_room_pilot: %i[tled1 trois1].include?(key)))
      end
    end
    at("2026-10-02 09:00") { keep(:trois9, create_classroom(school: ref(:palmiers), level: level("3ème"), name: "3ème 9", status: "archived", public_id: pid("C3e9Arch"))) }
    at("2025-09-08 09:00") { keep(:quatre1, create_classroom(school: ref(:palmiers), level: level("4ème"), name: "4ème 1", public_id: pid("C4e1Passe"))) }
    at("2025-09-08 09:30") { keep(:prem1, create_classroom(school: ref(:palmiers), level: level("1ère"), series: serie("D"), name: "1ère D 1", public_id: pid("C1eD1Passe"))) }
    at("2026-07-31 09:00") { ref(:quatre1).update!(status: "archived", archived_at: Time.current) }
  end

  def level(name) = @referential[:levels].fetch(name.parameterize)
  def serie(name) = @referential[:series].fetch(name.parameterize)
  def material(slug) = @referential[:materials].fetch(slug)

  def people
    at("2026-09-02 08:00") do
      keep(:admin, member("0700000001", "Kouassi", "Aya", "admin", "Aya"))
      keep(:contenu, member("0700000002", "Bamba", "Fanta", "content", "Fanta"))
      keep(:terrain, member("0700000003", "Soro", "Moussa", "field", "Moussa", gender: "male"))
      keep(:sans_code, create_user(role: "team", team_role: "admin", contact: "0700000004", last_name: "Aka", first_name: "Inès", public_id: pid("Ines")))
      create_backup_code(user: ref(:admin), code: "abcd-efgh")
    end
    staff
    teachers
    students
    requests
  end

  def member(contact, last_name, first_name, team_role, id, **attributes)
    create_user(role: "team", team_role:, contact:, last_name:, first_name:, public_id: pid(id), **attributes).tap do |user|
      Orm::TotpCredential.create!(user:, secret: "JBSWY3DPEHPK3PXP", confirmed_at: Time.current)
    end
  end

  def staff
    at("2026-09-08 10:00") do
      { proviseur: [ :palmiers, "head", "0700000011", "Konan", "Adjoua" ], censeur: [ :palmiers, "deputy", "0700000012", "Zadi", "Didier" ],
        educateur: [ :palmiers, "educator", "0700000013", "Touré", "Salif" ], secretaire: [ :palmiers, "secretary", "0700000014", "Diabaté", "Rokia" ],
        directrice: [ :flamboyants, "head", "0700000015", "Gnahoré", "Edwige" ] }.each do |key, (school, position, contact, last_name, first_name)|
        keep(key, create_school_admin(school: ref(school), position:, contact:, last_name:, first_name:, invited_by: ref(:admin), public_id: pid(key.to_s.capitalize)))
      end
      keep(:ancien_censeur, create_school_admin(school: ref(:palmiers), contact: "0700000016", last_name: "Yao", first_name: "Honoré", joined_via: "code",
                                                archived_at: Time.zone.parse("2026-11-20 10:00"), archived_by: ref(:proviseur), public_id: pid("AncienCenseur")))
    end
  end

  def teachers
    maths, pc, svt = %w[mathematiques physique-chimie svt].map { material(it) }
    { koffi: [ "0500000001", "Yao", "Koffi", { school: ref(:palmiers), materials: [ maths, pc ], classrooms: refs(:trois1, :trois2, :tled1), gender: "male" } ],
      mariam: [ "0500000002", "Ouattara", "Mariam", { school: ref(:palmiers), materials: [ svt ], classrooms: refs(:tled1, :tlec1), joined_via: "colleague" } ],
      serge: [ "0500000003", "Aka", "Serge", { school: ref(:palmiers), materials: [ pc ], classrooms: refs(:trois2, :troisA), gender: "male", joined_via: "code" } ],
      attente: [ "0500000004", "Koné", "Brigitte", { school: nil } ],
      nouveau: [ "0500000005", "Zadi", "Armand", { school: ref(:palmiers), materials: [ maths ], onboarded: false, gender: "male" } ],
      parti: [ "0500000006", "Soro", "Clarisse", { school: nil } ],
      refusee: [ "0500000007", "Bamba", "Estelle", { school: nil } ] }.each_with_index do |(key, (contact, last_name, first_name, options)), index|
      at("2026-09-#{10 + index} 11:00") { keep(key, create_teacher(contact:, last_name:, first_name:, public_id: pid(first_name), **options)) }
    end
    at("2026-10-01 08:00") do
      add_teacher_school(ref(:serge), ref(:flamboyants))
      { trois1: [ 1, 3 ], trois2: [ 2 ], tled1: [ 3, 5 ] }.each do |classroom, days|
        days.each { |weekday| Orm::ClassroomSessionDay.create!(teacher: ref(:koffi), classroom: ref(classroom), weekday:) }
      end
      create_teacher_departure(teacher: ref(:parti), school: ref(:palmiers), detached_by: ref(:proviseur), detached_at: Time.zone.parse("2026-11-12 09:00"))
      create_referral(referrer: ref(:koffi), referee: ref(:mariam))
      create_referral_share(user: ref(:koffi))
    end
  end

  def refs(*names) = names.map { ref(it) }

  def students
    { awa: [ :trois1, "0100000001", "Traoré", "Awa", "link" ], yann: [ :trois1, "0100000002", "Kouamé", "Yann", "code" ], sans_classe: [ nil, "0100000003", "Koné", "Sita", nil ],
      ancienne: [ nil, "0100000004", "Diallo", "Mariame", nil ], aminata: [ :tled1, "0100000005", "Diallo", "Aminata", "standard" ], jean: [ :tlec1, "0100000006", "Konan", "Jean", "link" ],
      flore: [ :troisA, "0100000007", "Gnahoré", "Flore", "standard" ], retire: [ :trois1, "0100000008", "Soro", "Issa", "standard" ],
      suppression: [ :trois2, "0100000009", "Touré", "Kadi", "standard" ] }.each_with_index do |(key, (room, contact, last_name, first_name, joined_via)), index|
      at("2026-10-0#{index + 1} 16:00") do
        keep(key, create_student(classroom: room && ref(room), joined_via: joined_via || "standard", contact:, last_name:, first_name:, public_id: pid(first_name),
                                 gender: %i[yann jean retire].include?(key) ? "male" : "female"))
      end
    end
    # Une classe entière autour d'Awa, et trois camarades en Tle D 1.
    @camarades = Array.new(9) do |index|
      room = index < 6 ? :trois1 : :tled1
      at("2026-10-1#{index} 17:20") do
        create_student(classroom: ref(room), joined_via: "code", contact: "010000002#{index}", last_name: LAST.fetch(index), first_name: %w[Rose Ali Paul Esther Noé Inza Prisca Léa Hervé].fetch(index),
                       gender: index.odd? ? "male" : "female", public_id: pid("Eleve#{index + 1}"))
      end
    end
    at("2025-10-06 16:00") do
      { ancienne: :quatre1, awa: :quatre1, aminata: :prem1 }.each do |student, room|
        Orm::ClassroomStudent.create!(classroom: ref(room), student: ref(student), primary: student == :ancienne, joined_at: Time.current, joined_via: "standard",
                                      left_at: (Time.zone.parse("2026-09-30 08:00") unless student == :ancienne))
      end
    end
    at("2026-11-25 09:00") do
      Orm::ClassroomStudent.find_by!(student: ref(:retire)).update!(left_at: Time.current, removed_at: Time.current, removed_by: ref(:koffi), primary: false)
    end
    at("2026-10-05 16:00") do
      Orm::StudentInviteCode.create!(student: ref(:awa), code: "awatraar")
      Orm::SignupAttribution.create!(student: ref(:yann), classroom: ref(:trois1), source: "student_invite", inviter: ref(:awa))
      Orm::SignupAttribution.create!(student: ref(:awa), classroom: ref(:trois1), source: "qr")
      Orm::GrowthVisit.create!(source: "qr", campaign: "affiche", student_id: ref(:awa).id)
      Orm::GrowthVisit.create!(source: "whatsapp")
    end
    at("2026-10-20 08:00") { keep(:anonyme, create_student(classroom: ref(:trois2), last_name: "Effacé", first_name: "Compte", contact: "0100000010", public_id: pid("Anonyme"))) }
  end

  # Demandes : établissement, suppression de compte, invitations, codes de récupération, appareil connu.
  def requests
    pending = Time.zone.parse("2026-12-14 09:00")
    at("2026-12-14 09:00") { create_join_request(school: ref(:palmiers), teacher: ref(:attente), materials: [ material("francais") ], public_id: pid("DemandeEco")) }
    at("2026-12-01 09:00") { create_join_request(school: ref(:palmiers), teacher: ref(:refusee), status: "rejected", decided_by_id: ref(:admin).id) }
    Orm::AccountDeletionRequest.create!(user: ref(:suppression), requested_on: pending.to_date, recorded_by: ref(:admin), created_at: pending)
    Orm::AccountDeletionRequest.create!(user: ref(:yann), requested_on: "2026-11-02", recorded_by: ref(:admin), status: "cancelled", closed_at: pending - 30.days, closed_by: ref(:admin))
    Orm::AccountDeletionRequest.create!(user: ref(:anonyme), requested_on: "2026-11-01", recorded_by: ref(:admin), status: "processed", closed_at: pending - 20.days, closed_by: ref(:admin))
    at("2026-11-24 09:00") { Repositories::Identity::UserRepository.new.anonymize(user_id: ref(:anonyme).id, first_name: "Compte", last_name: "supprimé", at: Time.current) }
    at("2026-12-15 09:00") do
      create_invitation(contact: "0700000021", token: "invitation-equipe-0000000000000001", invited_by: ref(:admin))
      create_invitation(kind: "school_staff", contact: "0700000022", school: ref(:palmiers), position: "educator", token: "invitation-direction-00000000001", invited_by: ref(:proviseur))
      create_invitation(contact: "0700000023", token: "invitation-revoquee-000000000001", invited_by: ref(:admin), revoked_at: Time.current)
    end
    at("2026-12-10 09:00") { create_invitation(contact: "0700000024", token: "invitation-expiree-0000000000001", invited_by: ref(:admin)) }
    at("2026-12-16 10:25") { create_pin_recovery_code(user: ref(:yann), issued_by: ref(:koffi), code: "24682468") }
    at("2026-12-12 09:00") do
      device = Orm::Identity::KnownDevice.create!(token_digest: secret_digest("ref-appareil"))
      device.accounts.create!(user: ref(:awa), public_id: pid("AppareilAwa"), last_used_at: Time.current)
      device.accounts.create!(user: ref(:yann), public_id: pid("AppareilYann"), last_used_at: 1.day.ago)
    end
    create_login_attempt(user: ref(:yann), created_at: pending)
  end

  # Une image de synthèse, celle des tests : ni visage ni personne.
  def photos
    %i[awa koffi].each { |name| Repositories::Identity::ProfilePhotoStore.new.attach(user_id: ref(name).id, data: file_fixture("photos/photo.jpg").binread, content_type: "image/jpeg") }
  end

  # Une session déjà ouverte par compte : jeton « ref-session-<nom> », le seul que le comparateur signe.
  def logins
    @db.select { |_, record| record.is_a?(Orm::User) && record.anonymized_at.nil? }.each do |name, user|
      create_login_session(user:, token: "ref-session-#{name}", created_at: NOW - 1.hour, last_seen_at: NOW - 1.minute, user_agent: "Comparateur",
                           second_factor_verified_at: (NOW - 1.hour if user.role == "team" && name != :sans_code))
    end
    create_login_session(user: ref(:admin), token: "ref-session-admin_sans_code_saisi", created_at: NOW - 1.minute, last_seen_at: NOW - 1.minute, user_agent: "Comparateur")
  end
end
