# Salles d'étude : la Tle D 1 (classe pilote) et une salle privée ; séances à venir, en cours, finies, corrigées, notées.
class ReferenceSeed
  def rooms
    room = { classroom: ref(:tled1) }
    seance(:venir, room, "Révision de la cellule", "2026-12-17 16:00", "2026-12-17 17:00", exercises: 2, by: :koffi)
    live = seance(:cours, room, "Composition du mercredi", "2026-12-16 10:00", "2026-12-16 11:00", exercises: 2, by: :koffi)
    copy(live, :aminata, { "q1" => "o1", "q2" => "o1" })
    graded = seance(:notee, room, "Composition de novembre", "2026-11-25 10:00", "2026-11-25 11:00", exercises: 3, by: :koffi, closed: "2026-11-25 11:00")
    copy(graded, :aminata, answers_for(graded, true), frozen: true)
    copy(graded, @camarades[6], answers_for(graded, false), frozen: true)
    at("2026-11-26 08:00") do
      Orm::StudyRoomAnswerKey.create!(study_room_session: graded, entries: { "q1" => "La bicouche de phospholipides." }, published_by: ref(:koffi), published_at: Time.current)
      Orm::StudyRoomGrade.create!(study_room_session: graded, student: ref(:aminata), mark: 15.5, comment: "Très bon travail.", question_points: { "q1" => 1.0, "q2" => 1.0 }, graded_by: ref(:koffi))
      Orm::StudyRoomGrade.create!(study_room_session: graded, student: @camarades[6], comment: "Relis la fiche.", graded_by: ref(:koffi))
    end
    ended = seance(:finie, room, "Questions libres", "2026-12-15 10:00", "2026-12-15 11:00", by: :aminata,
                   custom: [ { type: "written", prompt: "Explique la mitose.", details: "Cinq lignes." }, { type: "true_false", prompt: "L'ADN est dans le noyau.", details: "" } ])
    copy(ended, :aminata, { "q1" => "Une division cellulaire.", "q2" => "o1" }, frozen: true)
    posts(room, live)
    private_room
  end

  def seance(key, room, title, starts_at, ends_at, by:, exercises: 0, custom: nil, closed: nil, invitation: nil)
    course = ref(:cellule)
    chosen = exercises_of(course).select { it.status == "published" }.first(exercises)
    source = custom ? { custom_questions: custom.map(&:stringify_keys) } : { course:, sheet_key: sheet_key(course), exercise_public_ids: chosen.map(&:public_id) }
    at("2026-11-20 09:00") do
      keep(:"seance_#{key}", Orm::StudyRoomSession.create!(**room, **source, title:, instructions: "Téléphone en silencieux.", starts_at: "#{starts_at} UTC", ends_at: "#{ends_at} UTC",
                                                          closed_at: closed && "#{closed} UTC", public_id: pid("Seance#{key.to_s.capitalize}"),
                                                          **(invitation ? { organizer_invitation: invitation } : { organizer: ref(by) })))
    end.tap do |session|
      members = room[:classroom] ? [ ref(:aminata), *@camarades[6, 2] ] : [ ref(:aminata) ]
      members.each { |student| session.participations.create!(student:) }
      freeze_questions(session) if session.starts_at <= NOW
    end
  end

  # L'ancre de la première fiche de la leçon, comme l'écran la donne.
  def sheet_key(course)
    actor = Repositories::Identity::UserRepository.new.actor_for(user_id: ref(:koffi).id)
    Queries::Catalog::PrepareSheetsQuery.new.call(course_slug: course.slug, actor:).sheets.first.dom_id
  end

  def freeze_questions(session)
    subject = Queries::Classroom::StudyRoomSubjectBuilder.new.call(session)
    Orm::StudyRoomSubject.create!(study_room_session: session, questions: subject.questions, corrections: subject.corrections, frozen_at: session.starts_at)
  end

  def copy(session, student, answers, frozen: false)
    student = ref(student) if student.is_a?(Symbol)
    Orm::StudyRoomCopy.create!(study_room_session: session, student:, answers:, revision: 2, saved_at: session.starts_at + 20.minutes, frozen_at: (session.ends_at if frozen))
  end

  # Une copie entièrement juste, ou presque vide.
  def answers_for(session, right)
    corrections = session.reload.subject.corrections
    session.subject.questions.to_h do |question|
      key = question["key"]
      found = corrections.fetch(key)
      value = case question["input"]
      when "choice_one" then found["correct"].first
      when "choice_many" then found["correct"]
      when "blanks_text" then found["values"] || found["accepted"].map(&:first)
      when "blanks_select" then found["correct"]
      when "order" then found["order"].each_with_index.to_h { |id, index| [ id, (index + 1).to_s ] }
      when "match" then found["pairs"]
      else "Le noyau contient l'ADN."
      end
      [ key, value ]
    end.then { right ? it : it.first(2).to_h }
  end

  def posts(room, live)
    write = ->(id, body, author, day, **attributes) { at(day) { Orm::StudyRoomPost.create!(**room, author: ref(author), kind: "message", body:, public_id: pid("Post#{id}"), **attributes) } }
    announce = write.call("Annonce", "La composition commence à 10 h.", :koffi, "2026-12-15 18:00", kind: "announcement")
    question = write.call("Question", "Est-ce que la calculatrice est permise ?", :aminata, "2026-12-15 18:20")
    write.call("Reponse", "Non, pas cette fois.", :koffi, "2026-12-15 18:30", reply_to: question)
    write.call("Seance", "Voici la séance du jour.", :koffi, "2026-12-16 10:01", study_room_session: live)
    hidden = write.call("Cache", "Message retiré.", :aminata, "2026-12-14 18:30", hidden_by: ref(:koffi), hidden_at: NOW - 1.day)
    Orm::StudyRoomReport.create!(study_room_post: question, reporter: @camarades[6], created_at: NOW - 10.hours)
    Orm::StudyRoomReport.create!(study_room_post: hidden, reporter: @camarades[7], resolved_by: ref(:koffi), resolved_at: NOW - 1.day)
    Orm::StudyRoomMute.create!(classroom: ref(:tled1), student: @camarades[8], teacher: ref(:koffi), expires_at: NOW + 1.day)
    announce
  end

  def private_room
    at("2026-12-13 09:00") do
      room = keep(:salle, Orm::PrivateStudyRoom.create!(owner: ref(:aminata), name: "Révisions du bac", public_id: pid("SalleBac")))
      room.memberships.create!(student: ref(:aminata), admin: true)
      room.memberships.create!(student: @camarades[6])
      room.memberships.create!(student: @camarades[7], revoked_at: Time.current)
      # La forme des vrais codes : 16 chiffres hexadécimaux pour un élève, 48 pour un enseignant.
      code = ->(text) { Digest::SHA256.hexdigest(text) }
      room.invitations.create!(role: "student", code_digest: code.call("e1e1000000000001"), expires_at: 7.days.from_now, public_id: pid("InvEleve"))
      guest = room.invitations.create!(role: "teacher", guest_name: "Mme Ouattara", code_digest: code.call("acacacacacacacac00000000000000000000000000000001"), expires_at: 7.days.from_now, activated_at: Time.current, public_id: pid("InvProf"))
      room.invitations.create!(role: "teacher", guest_name: "M. Aka", code_digest: code.call("acacacacacacacac00000000000000000000000000000002"), expires_at: 7.days.from_now, public_id: pid("InvProfNeuf"))
      room.invitations.create!(role: "student", code_digest: code.call("e1e1000000000002"), expires_at: 7.days.from_now, revoked_at: Time.current, public_id: pid("InvRetiree"))
      Orm::StudyRoomPost.create!(private_study_room: room, author_invitation: guest, kind: "message", body: "Bonjour à tous.", public_id: pid("PostInvite"))
      Orm::StudyRoomPost.create!(private_study_room: room, author: ref(:aminata), kind: "message", body: "Merci d'être venue.", public_id: pid("PostSalle"))
      @guest = guest
    end
    seance(:privee, { private_study_room: ref(:salle) }, "Entraînement privé", "2026-12-16 09:30", "2026-12-16 11:30", by: :aminata, invitation: @guest,
           custom: [ { type: "written", prompt: "Résume la leçon.", details: "" } ])
  end
end
