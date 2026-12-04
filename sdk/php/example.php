<?php
require __DIR__ . '/Trace.php';

$trace = new SpanPic\Trace('Search', 'catalog');
$trace->span('Request', function () use ($trace) {
    $trace->span('Read index', fn() => usleep(12000));
});
$trace->save('php.json');
