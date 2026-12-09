# 🔌 INFRASTRUCTURE · Classroom::PurgeStudyRoomResultsJob
# Rôle : chaque nuit, supprime les copies, sujets figés, corrigés et notes des séances d'années scolaires révolues ; journalise les nombres, zéro compris
# ADR  : 0153
module Classroom
  class PurgeStudyRoomResultsJob < ApplicationJob
    def perform
      result = UseCases::Classroom::PurgeStudyRoomResults.new(results: Repositories::Classroom::StudyRoomPurgeRepository.new, clock: -> { Time.current }).call
      raise "Study room results purge failed: #{result.code}" unless result.success?

      counts = result.value
      Rails.logger.info("[#{self.class.name}] #{counts[:copies]} copy(ies), #{counts[:subjects]} subject(s), #{counts[:answer_keys]} answer key(s) and #{counts[:grades]} grade(s) deleted")
      counts
    end
  end
end
