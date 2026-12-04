# PHP

Use 64-bit PHP 8 or newer. Copy [Trace.php](Trace.php) into your project or try the example here.

```sh
php test.php
php example.php
spanpic view php.json -o php.html
```

Each synchronous callback runs inside a named step. Its return value passes through. A thrown exception marks the step as failed and propagates. Returned HTTP error responses are ordinary return values. For lazy work, put the iteration inside the callback. Use separate Trace objects for concurrent fibers. Save replaces the named file.

## Laravel

For local debugging, copy Trace.php to app/Support and [TraceRequest.php](TraceRequest.php) to app/Http/Middleware. Attach the middleware class to a route.

```php
use App\Http\Middleware\TraceRequest;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;
use SpanPic\Trace;

Route::get('/catalog-count', function (Request $request) {
    $count = fn() => App\Models\Product::count();
    $trace = $request->attributes->get(Trace::class);
    return ['count' => $trace ? $trace->span('Count products', $count) : $count()];
})->middleware(TraceRequest::class);
```

Replace the model with one from your app. In the local environment the middleware writes a separate JSON file under storage/logs for each request. Keep the directory private and clear old files after debugging. It times the handler through the returned response, excluding later streaming. Use constant labels so customer input stays out of the report.

Call `$trace->usage('model-name', 120, 30, 0.004)` once inside a model span. The numbers are input tokens, output tokens and the total charge in USD. Omit the price if unknown.

**Bahasa Indonesia** · Gunakan satu perekam per request sinkron. Contoh middleware Laravel menyimpan tiap hasil secara lokal. Di dalam langkah model, panggil `usage` sekali untuk mencatat token dan biaya total dalam USD. Kosongkan biaya jika belum diketahui.
