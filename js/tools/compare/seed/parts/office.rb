# Le reste de l'équipe : annonces, articles, campagnes, imports, suivi des écoles, cartes, notifications, santé, mesures.
class ReferenceSeed
  def office
    messages
    articles
    campaigns
    reports
    crm
    billing
    push
    health
    analytics
  end

  def messages
    send = lambda do |id, day, author, **attributes|
      at(day) { keep(:"message_#{id}", create_message(author: ref(author), published_at: Time.current, public_id: pid("Msg#{id}"), **attributes)) }
    end
    drawing = at("2026-10-01 08:00") { create_illustration(name: "Livre ouvert", created_by: ref(:admin), public_id: pid("DessinLivre")) }
    at("2026-10-01 08:10") { create_illustration(name: "Ancien dessin", created_by: ref(:admin), retired_at: Time.current, public_id: pid("DessinRetire")) }
    send.call("Tous", "2026-12-15 08:00", :admin, title: "Bienvenue sur Lnclass", body: "De nouvelles leçons vous attendent.", audience: "all", illustration: "celebration", theme: "mangue")
    send.call("Eleves", "2026-12-14 08:00", :admin, title: "Devoirs communs", body: "Ils commencent lundi. Révise tes fiches.", audience: "students", illustration: drawing, theme: "lagune")
    send.call("Profs", "2026-12-13 08:00", :admin, title: "Réunion", body: "Rendez-vous jeudi à 15 h.", audience: "teachers", illustration: "meeting", theme: "nuit")
    send.call("Direction", "2026-12-12 08:00", :admin, title: "Suivi des classes", body: "Votre suivi est prêt.", audience: "school_admins", theme: "menthe")
    send.call("Classes", "2026-12-15 12:00", :koffi, title: "Interro mercredi", body: "Révisez Thalès.", audience: "classrooms", classrooms: refs(:trois1, :trois2), illustration: "exam", push_requested: true)
    send.call("Retire", "2026-12-11 08:00", :koffi, title: "Annonce retirée", body: "Elle ne se voit plus.", audience: "classrooms", classrooms: refs(:trois1), status: "withdrawn", withdrawn_by: ref(:admin))
    send.call("Archive", "2026-10-15 08:00", :admin, title: "Rentrée", body: "Bonne rentrée à tous.", status: "archived")
    at("2026-12-15 08:00") do
      create_message(author: ref(:admin), title: "Brouillon", body: "À relire.", status: "draft", published_at: nil, public_id: pid("MsgBrouillon"))
      create_message(author: ref(:admin), title: "Vacances", body: "Bonnes vacances !", status: "scheduled", published_at: NOW + 3.days, illustration: "holidays", public_id: pid("MsgProgramme"))
    end
    ref(:message_Tous).audio.attach(io: file_fixture("announcements/nouvelles-fiches.mp3").open, filename: "annonce.mp3", content_type: "audio/mpeg")
    ref(:message_Direction).image.attach(io: file_fixture("photos/photo.jpg").open, filename: "photo.jpg", content_type: "image/jpeg")
    dismiss_message(message: ref(:message_Tous), user: ref(:awa), at: NOW - 1.hour)
  end

  def articles
    at("2026-12-01 09:00") do
      cover = create_article_image(alt: "Une classe").tap { it.update_columns(public_id: pid("ImgCouverture")) }
      inside = create_article_image(alt: "Une fiche", fixture: "photos/photo.png").tap { it.update_columns(public_id: pid("ImgFiche")) }
      create_article(author: ref(:contenu), title: "Bien réviser avant le devoir", excerpt: "Trois conseils simples.", cover:, body: article_body_with(inside, text: "Lis ta fiche, <strong>puis</strong> fais un exercice."),
                     public_id: pid("ArtReviser"), signature: "author", reads_count: 12)
      create_article(author: ref(:contenu), title: "Comprendre ses erreurs", excerpt: "Une erreur se corrige.", public_id: pid("ArtErreurs"), published_at: 10.days.ago)
      create_article(author: ref(:contenu), title: "Article en brouillon", status: "draft", public_id: pid("ArtBrouillon"))
      create_article(author: ref(:contenu), title: "Article archivé", status: "archived", public_id: pid("ArtArchive"))
    end
  end

  def campaigns
    at("2026-12-01 10:00") do
      notions = ref(:thales).essentials.order(:position).to_a
      active = create_revision_campaign(essential: notions[0], short_path: "thales", author: ref(:contenu))
      active.update_columns(public_id: pid("CampThales"))
      Orm::RevisionCampaignContact.create!(revision_campaign_id: active.id, phone: "0100000031")
      create_revision_campaign(essential: notions[1], short_path: "brouillon", status: "draft", author: ref(:contenu)).update_columns(public_id: pid("CampBrouillon"))
      create_revision_campaign(essential: notions[1], short_path: "fermee", status: "closed", author: ref(:contenu)).update_columns(public_id: pid("CampFermee"))
      Orm::RevisionCampaignDestination.order(:id).each { |row| row.update_columns(public_id: pid("Dest#{row.id}")) }
    end
  end

  def reports
    Orm::ImportReport.order(:id).each_with_index { |report, index| report.update_columns(public_id: pid("ImpLecon#{index + 1}")) }
    at("2026-11-02 09:00") do
      dates = { started_at: Time.current, finished_at: 1.minute.from_now }
      create_import_report(imported_by: ref(:terrain), status: "completed", total_count: 4, processed_count: 4, imported_count: 2, skipped_count: 1, error_count: 1, format_version: 1, public_id: pid("ImpEcoles"),
                           files: [ { name: "ecoles.json", byte_size: 2048, imported: 2, skipped: 1, errors: 1 } ],
                           import_errors: [ { path: "$.schools[3].name", code: "blank", message: "le nom manque", file: "ecoles.json" } ], **dates)
      create_import_report(imported_by: ref(:admin), kind: "course_tree", status: "rejected", format_version: 3, public_id: pid("ImpRefuse"),
                           import_errors: [ { path: "version", code: "format_retired", params: { expected: 3, received: 1 } } ], **dates)
      create_import_report(imported_by: ref(:admin), kind: "drenas", status: "failed", public_id: pid("ImpEchec"), import_errors: [ { path: "$", code: "internal_error", message: "erreur" } ], **dates)
      create_import_report(imported_by: ref(:admin), kind: "classrooms", status: "completed", checksum_sha256: nil, total_count: 3, processed_count: 3, imported_count: 3, public_id: pid("ImpClasses"),
                           details: { classrooms: 3 }, **dates)
    end
  end

  def crm
    palmiers, flamboyants, lagune = refs(:palmiers, :flamboyants, :lagune)
    at("2026-12-01 09:00") do
      Orm::CrmAccount.create!(school: palmiers, stage: "subscribed", owner: ref(:terrain), stage_changed_at: Time.current)
      Orm::CrmAccount.create!(school: flamboyants, stage: "demo_done", owner: ref(:terrain), stage_changed_at: Time.current)
      Orm::CrmAccount.create!(school: ref(:port), stage: "lost", lost_reason: "calendar", stage_changed_at: Time.current)
      contact = Orm::CrmContact.create!(school: palmiers, full_name: "Adjoua Konan", position: "director", phone: "0700000041", note: "Préfère WhatsApp.", created_by: ref(:terrain), public_id: pid("ContactAdjoua"))
      Orm::CrmContact.create!(school: palmiers, full_name: "Ancien contact", position: "censor", created_by: ref(:terrain), archived_at: Time.current, public_id: pid("ContactAncien"))
      visit = Orm::CrmInteraction.create!(school: palmiers, author: ref(:terrain), kind: "visit", occurred_at: 2.days.ago, contact:, contact_name: contact.full_name, outcome: "positive",
                                          next_step: "Envoyer les affiches", note: "Très bon accueil.", public_id: pid("EchVisite"))
      Orm::CrmInteraction.create!(school: flamboyants, author: ref(:terrain), kind: "call", occurred_at: 1.day.ago, outcome: "neutral", source: "dictation", public_id: pid("EchAppel"))
      Orm::CrmFollowUp.create!(school: palmiers, assignee: ref(:terrain), due_on: "2026-12-14", reason: "Envoyer les affiches", created_by: ref(:terrain), interaction: visit, public_id: pid("RelanceTard"))
      Orm::CrmFollowUp.create!(school: flamboyants, assignee: ref(:terrain), due_on: "2026-12-16", reason: "Rappeler la directrice", created_by: ref(:admin), public_id: pid("RelanceJour"))
      Orm::CrmFollowUp.create!(school: lagune, assignee: ref(:admin), due_on: "2026-12-22", reason: "Proposer une démonstration", created_by: ref(:admin), public_id: pid("RelanceVenir"))
      Orm::CrmFollowUp.create!(school: palmiers, assignee: ref(:terrain), due_on: "2026-12-02", reason: "Remercier", status: "done", done_at: Time.current, done_by: ref(:terrain), created_by: ref(:terrain), public_id: pid("RelanceFaite"))
    end
    at("2026-12-15 09:00") do
      { briefing: [ "done", "École active.\nDeux classes suivent.\nProposer un atelier." ], whatsapp_draft: [ "done", "Bonjour, merci pour votre accueil." ], pedagogy_report: [ "failed", nil ] }.each do |kind, (status, content)|
        Orm::CrmGeneration.create!(school: palmiers, kind:, status:, content:, error_code: ("timeout" if status == "failed"), requested_by: ref(:terrain), model: "modele-fictif", input_fingerprint: Digest::SHA256.hexdigest(kind.to_s),
                                   public_id: pid({ briefing: "GenBrief", whatsapp_draft: "GenMessage", pedagogy_report: "GenRapport" }.fetch(kind)))
      end
    end
  end

  def billing
    at("2026-11-10 09:00") do
      kiosk = Orm::Billing::RelayPoint.create!(name: "Kiosque du marché", location: "Quartier Commerce", phone: "0700000051", public_id: pid("RelaisMarche"))
      Orm::Billing::RelayPoint.create!(name: "Librairie fermée", location: "Plateau", phone: "0700000052", active: false, public_id: pid("RelaisFerme"))
      kiosk.relay_point_schools.create!(school: ref(:palmiers))
      batch = Orm::Billing::CardBatch.create!(relay_point: kiosk, quantity: 5, unit_price_xof: 10_000, valid_until: "2027-07-31", created_by: ref(:admin), public_id: pid("LotCartes"))
      %w[CARTEXNEUVE2 CARTEXNEUVE3 CARTEXNEUVE4 CARTEXPRSE22 CARTEXANNU22].each_with_index do |code, index|
        state = { 3 => { state: "activated", student: ref(:aminata), school: ref(:palmiers), activated_at: NOW - 6.days },
                  4 => { state: "cancelled", cancelled_at: NOW - 5.days, cancelled_by: ref(:admin), cancel_reason: "Carte perdue" } }.fetch(index, {})
        Orm::Billing::ActivationCard.create!(batch:, relay_point: kiosk, code:, price_xof: 10_000, valid_until: "2027-07-31", public_id: pid("Carte#{index + 1}"), **state)
      end
      Orm::Billing::Remittance.create!(relay_point: kiosk, amount_xof: 9_800, received_at: NOW - 4.days, reference: "REC-001", recorded_by: ref(:admin), public_id: pid("Reversement1"))
      Orm::Billing::Remittance.create!(relay_point: kiosk, amount_xof: -300, received_at: NOW - 3.days, reason: "Erreur de saisie", recorded_by: ref(:admin), public_id: pid("Reversement2"))
    end
  end

  def push
    at("2026-12-10 08:00") do
      create_push_subscription(user: ref(:awa), endpoint: "https://push.invalid/awa")
      create_push_subscription(user: ref(:yann), endpoint: "https://push.invalid/yann", failure_count: 2)
      create_push_preference(user: ref(:aminata), turned_off_at: Time.current)
      create_push_motive_setting(motive: "assignment_due", updated_by: ref(:admin))
      Orm::Communication::PushMotiveSettingChange.create!(motive: "assignment_due", automatic: true, changed_by: ref(:admin), changed_at: Time.current)
      create_push_delivery(user: ref(:awa), motive: "assignment_due", object_key: "assignment_due:DevPasse")
      create_push_delivery(user: ref(:yann), motive: "inactive", object_key: "inactive:2026-12-10:1", status: "gone")
      create_push_approval(motive: "inactive", on_date: Date.current, approved_by: ref(:admin), recipients: [ [ ref(:yann).id, "inactive:2026-12-10:1" ] ])
    end
    at("2026-10-01 08:00") do
      Orm::SchoolHoliday.create!(starts_on: "2026-12-19", ends_on: "2027-01-03", label: "Congés de Noël", public_id: pid("CongesNoel"))
      Orm::SchoolHoliday.create!(starts_on: "2026-11-01", ends_on: "2026-11-02", label: "Toussaint", public_id: pid("CongesTouss"))
    end
  end

  def health
    buckets = %i[le_100 le_200 le_300 le_500 le_750 le_1000 le_1500 le_2000 le_3000 le_10000 gt_10000]
    screens = %w[classroom/student_homes#show catalog/courses#show assessment/exercises#show teams/homes#show]
    (1..30).each do |hours|
      hour = NOW.beginning_of_hour - hours.hours
      screens.each_with_index do |key, index|
        counts = buckets.each_with_index.to_h { |bucket, rank| [ bucket, rank == (index + (hours % 3)) ? 10 : (rank < 3 ? 2 : 0) ] }
        Orm::HealthSample.create!(hour:, kind: "request", key:, count: counts.values.sum, failures: (hours % 7).zero? ? 1 : 0, duration_ms_sum: 4_000 + (index * 900), duration_ms_max: 900 + (index * 400), **counts)
      end
    end
    Orm::HealthSample.create!(hour: NOW.beginning_of_hour - 8.hours, kind: "job", key: "Analytics::RollupDailyCountsJob", count: 1, duration_ms_sum: 900, duration_ms_max: 900, le_1000: 1)
    Orm::HealthSample.create!(hour: NOW.beginning_of_hour - 5.hours, kind: "error", key: "ActiveRecord::Deadlocked", count: 2)
  end

  # Une tâche en échec, comme Mission Control la montre ; posée après l'effacement des files.
  def office_failed_job
    job = SolidQueue::Job.create!(queue_name: "default", class_name: "Crm::GenerateJob", arguments: { "job_class" => "Crm::GenerateJob", "arguments" => [] }, active_job_id: "0c0a80f0-0000-4000-8000-00000000000a", created_at: NOW - 3.hours)
    SolidQueue::ReadyExecution.where(job_id: job.id).delete_all
    SolidQueue::FailedExecution.create!(job:, error: { exception_class: "RuntimeError", message: "panne fictive", backtrace: [] })
  end

  # Présences, entretiens, puis les vrais cumuls de nuit.
  def analytics
    (0..20).each do |days|
      day = NOW.to_date - days
      refs(:awa, :aminata, :koffi).each_with_index { |user, index| Orm::AnalyticsDailyPresence.create!(user_id: user.id, day:, seconds: 300 + (days * 10) + index, last_beat_at: day.to_time(:utc) + 18.hours) if (days + index).even? }
      event = ->(name, user, key, **properties) { Orm::AnalyticsEvent.create!(name:, user_id: user.id, role: user.role, occurred_at: day.to_time(:utc) + 9.hours, occurred_on: day, properties:, dedup_key: "#{key}:#{user.id}:#{day}", school_id: ref(:palmiers).id) }
      event.call("active_day", ref(:koffi), "jour") if days.even?
      event.call("app_opened", ref(:awa), "app", channel: "pwa") if (days % 3).zero?
    end
    signups
    Orm::AnalyticsEvent.create!(name: "visit_landed", visitor_id: "0c0a80f0-0000-4000-8000-000000000002", occurred_at: NOW - 2.days, occurred_on: NOW.to_date - 2, properties: { page: "home", source: "affiche" })
    Orm::AnalyticsUserInterview.create!(user_id: ref(:awa).id, contacted_at: NOW - 5.days, interviewed_at: NOW - 4.days, notes: "Aime les fiches courtes.", updated_by_id: ref(:admin).id)
    create_audit_event(actor: ref(:admin), action: "school.changed", subject_type: "School", subject_id: ref(:palmiers).id, metadata: { fields: [ "name" ] }, created_at: NOW - 3.days, ip_address: "10.0.0.1")
    create_audit_event(actor: ref(:koffi), action: "pin.recovery_code_issued", subject_type: "User", subject_id: ref(:yann).id, created_at: NOW - 2.days)
    Analytics::RollupDailyCountsJob.new.perform
  end

  # L'inscription de chaque élève et enseignant : sans elle, aucun fait n'est cumulé (cohortes, entonnoir).
  def signups
    Orm::User.where(role: %w[student teacher], anonymized_at: nil).order(:id).each do |user|
      member = Orm::ClassroomStudent.where(student_id: user.id, left_at: nil).pick(:classroom_id)
      school = member ? Orm::Classroom.find(member).school_id : Orm::TeacherSchool.where(teacher_id: user.id, primary: true).pick(:school_id)
      event = ->(name, key, **properties) do
        Orm::AnalyticsEvent.create!(name:, user_id: user.id, role: user.role, school_id: school, classroom_id: member, occurred_at: user.created_at, occurred_on: user.created_at.to_date,
                                    properties:, dedup_key: "#{key}:#{user.id}")
      end
      event.call("signup_completed", "inscription", source: "affiche", flow: "standard")
      event.call("classroom_joined", "classe", source: "link") if member
    end
    Orm::AnalyticsEvent.create!(name: "card_activated", user_id: ref(:aminata).id, role: "student", school_id: ref(:palmiers).id, occurred_at: NOW - 6.days, occurred_on: NOW.to_date - 6,
                                properties: { price_xof: 10_000 }, dedup_key: "carte:4")
  end
end
