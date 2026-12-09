# 🌐 DELIVERY · StudyRoomLifecycle — figement du sujet et clôture des séances, câblés sur leurs dépôts
# Rôle : toute lecture ou écriture d'une séance rattrape un figement ou une clôture que le job différé n'aurait pas encore faits ; les use cases sont idempotents
# ADR  : 0153
module StudyRoomLifecycle
  extend ActiveSupport::Concern

  private

  def freeze_subject(session)
    UseCases::Classroom::FreezeStudyRoomSubject.new(policy: ->(access) { access.student? }, subjects: Repositories::Classroom::StudyRoomSubjectRepository.new,
                                                    clock: -> { Time.current })
                                               .call(session_id: session.id, access: @access)
  end

  def settle_session(session)
    return session if session.closed_at || Time.current < session.ends_at

    UseCases::Classroom::CloseStudyRoomSession.new(sessions: Repositories::Classroom::StudyRoomClosingRepository.new,
                                                   event_log: Repositories::Analytics::EventLogRepository.new, clock: -> { Time.current })
                                              .call(session_id: session.id)
    session.reload
  end
end
