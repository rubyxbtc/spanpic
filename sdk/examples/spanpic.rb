# frozen_string_literal: true

require 'json'

module SpanPic
  # Keep a separate recorder for each request and fiber.
  class Trace
    def initialize(title, service:)
      @title = label(title)
      @service = label(service)
      @rows = []
      @active = nil
    end

    def span(name)
      name = label(name)
      raise RangeError, 'Trace is full' if @rows.size >= 50_000

      start = clock
      @origin ||= start
      row = { name: name, service: @service, parent: @active, start: (start - @origin) / 1e6, failed: true }
      @active = @rows.length
      @rows << row
      begin
        value = yield
        row[:failed] = false
        value
      ensure
        row[:duration] = (clock - start) / 1e6
        @active = row[:parent]
      end
    end

    def usage(model, input:, output:, usd: nil)
      raise 'Call usage inside a span' unless @active
      row = @rows.fetch(@active)
      raise 'Use one span per model call' if row.key?(:usage)
      unless [input, output].all? { |n| n.is_a?(Integer) && n.between?(0, 10**12) }
        raise ArgumentError, 'Invalid token count'
      end
      unless usd.nil? || ((usd.is_a?(Integer) || usd.is_a?(Float)) && usd.between?(0, 1e290))
        raise ArgumentError, 'Invalid cost'
      end

      row[:model] = label(model)
      row[:usage] = { input: input, output: output, usd: usd || 0, unpriced: usd.nil? ? 1 : 0 }
    end

    def json
      raise 'Finish recording first' if @active || @rows.empty?

      JSON.generate(version: 1, language: 'Ruby', title: @title, spans: @rows)
    end

    def save(path)
      File.write(path, json + "\n")
    end

    private

    def clock
      Process.clock_gettime(Process::CLOCK_MONOTONIC, :nanosecond)
    end

    def label(text)
      value = text.encode(Encoding::UTF_8)
      raise ArgumentError, 'Invalid label' unless value.valid_encoding? && value.match?(/[^[:space:]]/) && value.size <= 160

      value
    end
  end
end
