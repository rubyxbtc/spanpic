<?php
require __DIR__ . '/Trace.php';

function check(bool $ok): void
{
    if (!$ok) {
        throw new RuntimeException('Trace assertion failed');
    }
}

$t = new SpanPic\Trace('Café', 'web');
$failure = new RuntimeException('private detail');
$result = $t->span('Outer', function () use ($t, $failure) {
    try {
        $t->span('Inner', fn() => throw $failure);
        throw new LogicException('Expected error');
    } catch (RuntimeException $e) {
        check($failure === $e);
    }
    try {
        $t->snapshot();
        throw new RuntimeException('Exported unfinished trace');
    } catch (LogicException $e) {
        // Expected while Outer is still active.
    }
    return $t->span('Retry', fn() => 42);
});
check($result === 42);
$t->span('Next', fn() => null);
$rows = $t->snapshot()['spans'];
check(array_column($rows, 'parent') === [null, 0, 0, null]);
check(array_column($rows, 'failed') === [false, true, false, false]);
check($rows[0]['start'] == 0 && $rows[0]['duration'] >= $rows[1]['duration']);
check(!str_contains(json_encode($t->snapshot()), 'private detail'));
try {
    $t->span(' ', fn() => null);
    throw new RuntimeException('Accepted empty label');
} catch (InvalidArgumentException $e) {
    // Expected.
}

$usage = new SpanPic\Trace('Charges');
$usage->span('Unknown price', fn() => $usage->usage('sample', 120, 30));
$usage->span('Free', fn() => $usage->usage('sample', 120, 30, 0));
$rows = $usage->snapshot()['spans'];
check($rows[0]['usage']['unpriced'] === 1 && $rows[1]['usage']['unpriced'] === 0);
try {
    $usage->usage('sample', 1, 1);
    throw new RuntimeException('Recorded usage outside a span');
} catch (LogicException $e) {
    // Expected.
}
try {
    $usage->span('Bad price', fn() => $usage->usage('sample', 1, 1, NAN));
    throw new RuntimeException('Accepted NaN');
} catch (InvalidArgumentException $e) {
    // Expected.
}
