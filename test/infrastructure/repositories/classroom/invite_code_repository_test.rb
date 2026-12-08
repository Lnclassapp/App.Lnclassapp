require "test_helper"

module Repositories
  module Classroom
    class InviteCodeRepositoryTest < ActiveSupport::TestCase
      setup do
        @repository = InviteCodeRepository.new
        @student = create_student(classroom: create_classroom)
      end

      test "the code is created once, stable and well formed" do
        first = @repository.code_for(student_id: @student.id)
        second = @repository.code_for(student_id: @student.id)

        assert_predicate first, :success?
        assert_equal first.value, second.value
        assert Entities::Classroom::InviteCode.valid?(first.value)
        assert_equal 1, Orm::StudentInviteCode.where(student_id: @student.id).count
      end

      # Le code est le tirage aléatoire tel quel : rien de l'identifiant n'y entre. On fige le tirage plutôt que de chercher
      # l'identifiant dans le code, qu'un tirage de 8 signes contient parfois par hasard (« xe74b292 » pour l'élève 292).
      test "the code carries neither the id nor the public id" do
        drawn = Entities::Classroom::InviteCode.generate
        generator = Entities::Classroom::InviteCode.singleton_class
        generator.alias_method :real_generate, :generate
        generator.define_method(:generate) { |**| drawn }

        code = @repository.code_for(student_id: @student.id).value

        assert_equal drawn, code
        assert_not_includes code, @student.public_id.to_s.downcase
      ensure
        generator.alias_method :generate, :real_generate
        generator.remove_method :real_generate
      end

      test "the inviter is found by code, written in any case" do
        code = @repository.code_for(student_id: @student.id).value

        assert_equal @student.id, @repository.inviter_for(code:)
        assert_equal @student.id, @repository.inviter_for(code: " #{code.upcase} ")
      end

      test "an anonymised student, an unknown or a malformed code designate nobody" do
        code = @repository.code_for(student_id: @student.id).value
        Orm::User.where(id: @student.id).update_all(anonymized_at: Time.current)

        assert_nil @repository.inviter_for(code:)
        assert_nil @repository.inviter_for(code: "zzzzzzzz")
        assert_nil @repository.inviter_for(code: "nope")
        assert_nil @repository.inviter_for(code: nil)
      end

      test "a collision is retried, three times at most" do
        other = create_student(classroom: create_classroom)
        taken = @repository.code_for(student_id: other.id).value
        codes = [ taken, taken, "abcdefgh" ]

        stub_method(Entities::Classroom::InviteCode, :generate, ->(**) { codes.shift }) do
          assert_equal "abcdefgh", @repository.code_for(student_id: @student.id).value
        end

        codes = [ taken, taken, taken ]
        third = create_student(classroom: create_classroom)
        stub_method(Entities::Classroom::InviteCode, :generate, ->(**) { codes.shift }) do
          result = @repository.code_for(student_id: third.id)

          assert_predicate result, :failure?
          assert_equal :unavailable, result.code
        end
      end

      test "a concurrent insertion for the same student returns the code that won the race" do
        winner = "abcdefgh"
        racing = lambda do |*|
          Orm::StudentInviteCode.create!(student_id: @student.id, code: winner)
          []
        end

        stub_method(Orm::StudentInviteCode, :insert, racing) do
          assert_equal winner, @repository.code_for(student_id: @student.id).value
        end
        assert_equal 1, Orm::StudentInviteCode.where(student_id: @student.id).count
      end
    end
  end
end
