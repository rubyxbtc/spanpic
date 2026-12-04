require_relative 'spanpic'

trace = SpanPic::Trace.new('Search', service: 'catalog')
answer = trace.span('Request') do
  begin
    trace.span('Read index') { raise IOError, 'simulated timeout' }
  rescue IOError
    trace.span('Read backup') { sleep 0.012 }
  end
  trace.span('Answer "café"') do
    trace.usage('sample', input: 120, output: 30, usd: 0.004)
    'Found'
  end
end
raise 'Lost callback result' unless answer == 'Found'
trace.save('ruby.json')
