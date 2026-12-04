import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'spanpic.dart';

Future<void> main() async {
  final trace = SpanPic('Search', 'catalog');
  final answer = await trace.span('Request', () async {
    try {
      await trace.span(
        'Read index',
        () => throw TimeoutException('simulated timeout'),
      );
    } on TimeoutException {
      await trace.span(
        'Read backup',
        () => Future<void>.delayed(const Duration(milliseconds: 12)),
      );
    }
    return trace.span('Answer "café"', () {
      trace.usage('sample', 120, 30);
      return 'Found';
    });
  });
  if (answer != 'Found') throw StateError('Lost callback result');
  await File('dart.json').writeAsString(trace.json());

  // Sibling futures must keep their parents after an async suspension.
  final parallel = SpanPic('Parallel', 'catalog');
  await Future.wait(
    ['a', 'b'].map(
      (name) => parallel.span(name, () async {
        await Future<void>.delayed(Duration.zero);
        await parallel.span(name.toUpperCase(), () => 1);
      }),
    ),
  );
  final rows = jsonDecode(parallel.json())['spans'] as List;
  for (final row in rows) {
    if (row['parent'] is int &&
        rows[row['parent']]['name'] != row['name'].toLowerCase()) {
      throw StateError('Concurrent parent mismatch');
    }
  }
}
