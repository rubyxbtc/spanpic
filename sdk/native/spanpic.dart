import 'dart:async';
import 'dart:convert';

/// One recorder per request, shared by the Futures you await in that isolate.
class SpanPic {
  final String title;
  final String service;
  final _clock = Stopwatch();
  final _rows = <Map<String, Object?>>[];
  final _parentKey = Object();
  int _active = 0;

  SpanPic(String title, String service)
    : title = _label(title),
      service = _label(service);

  static String _label(String text) {
    if (text.trim().isEmpty || text.runes.length > 160) {
      throw ArgumentError('Use a nonblank label of at most 160 characters');
    }
    return text;
  }

  int? _parent() {
    final index = Zone.current[_parentKey] as int?;
    if (index != null && _rows[index].containsKey('duration')) {
      throw StateError('Await children before their parent finishes');
    }
    return index;
  }

  Future<T> span<T>(String name, FutureOr<T> Function() work) async {
    final index = _rows.length;
    if (index >= 50000) throw StateError('Trace is full');
    final parent = _parent();
    final label = _label(name);
    final start = _clock.elapsedMicroseconds;
    if (!_clock.isRunning) _clock.start();
    final row = <String, Object?>{
      'name': label,
      'service': service,
      'parent': parent,
      'start': start / 1000,
      'failed': true,
    };
    _rows.add(row);
    _active++;
    try {
      final result = await runZoned(work, zoneValues: {_parentKey: index});
      row['failed'] = false;
      return result;
    } finally {
      row['duration'] = (_clock.elapsedMicroseconds - start) / 1000;
      _active--;
    }
  }

  void usage(String model, int input, int output, {double? usd}) {
    final index = _parent();
    if (index == null) throw StateError('Call usage inside a span');
    final row = _rows[index];
    if (row.containsKey('usage'))
      throw StateError('Use one span per model call');
    if (input < 0 ||
        output < 0 ||
        input > 1000000000000 ||
        output > 1000000000000 ||
        (usd != null && (!usd.isFinite || usd < 0 || usd > 1e290))) {
      throw ArgumentError('Invalid token count or cost');
    }
    row['model'] = _label(model);
    row['usage'] = {
      'input': input,
      'output': output,
      'usd': usd ?? 0,
      'unpriced': usd == null ? 1 : 0,
    };
  }

  String json() {
    if (_active != 0 || _rows.isEmpty)
      throw StateError('Finish recording first');
    return jsonEncode({
      'version': 1,
      'title': title,
      'language': 'Dart',
      'spans': _rows,
    });
  }
}
