<?php
declare(strict_types=1);

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use SpanPic\Trace;
use Symfony\Component\HttpFoundation\Response;
use Throwable;

require_once app_path('Support/Trace.php');

/** Example for local development. Register on the routes you want to inspect. */
final class TraceRequest
{
    public function handle(Request $request, Closure $next): Response
    {
        if (!app()->environment('local')) {
            return $next($request);
        }
        $trace = new Trace('HTTP request', 'laravel');
        $request->attributes->set(Trace::class, $trace);
        try {
            return $trace->span('Handle request', fn() => $next($request));
        } finally {
            try {
                $file = 'spanpic-' . bin2hex(random_bytes(8)) . '.json';
                $trace->save(storage_path('logs/' . $file));
            } catch (Throwable $error) {
                report($error);
            }
        }
    }
}
