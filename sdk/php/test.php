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
