require "test_helper"

module Entities
  module Classroom
    class StudyRoomWindowTest < ActiveSupport::TestCase
      setup do
        @starts = Time.utc(2026, 12, 8, 10)
        @window = StudyRoomWindow.new(starts_at: @starts, ends_at: @starts + 600)
      end

      test "starts included, ends excluded" do
        assert_equal :waiting, @window.state(@starts - 1)
        assert_equal :running, @window.state(@starts)
        assert_equal :running, @window.state(@starts + 599)
        assert_equal :closed, @window.state(@starts + 600)
      end

      test "remaining seconds count down to the shared deadline" do
        assert_equal 600, @window.remaining(@starts)
        assert_equal 1, @window.remaining(@starts + 599)
        assert_equal 0, @window.remaining(@starts + 700)
      end

      test "time until the start" do
        assert_equal 30, @window.until_start(@starts - 30)
        assert_equal 0, @window.until_start(@starts + 1)
      end
    end
  end
end
