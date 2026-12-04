<?php
declare(strict_types=1);

namespace SpanPic;

use InvalidArgumentException;
use LengthException;
use LogicException;
use RuntimeException;

/** One synchronous request or job. Give each concurrent fiber its own instance. */
final class Trace
{
    private array $rows = [];
    private ?int $parent = null;
    private ?int $origin = null;

    public function __construct(private string $title, private ?string $service = null)
    {
        self::checkLabel($title);
        if ($service !== null) {
            self::checkLabel($service);
        }
    }

    private static function checkLabel(string $label): void
    {
        if (!preg_match('/\A.{1,160}\z/us', $label) || !preg_match('/\S/u', $label)) {
            throw new InvalidArgumentException('Use a label of 1 to 160 characters.');
        }
    }

    /** Return the callback result unchanged. Exceptions propagate after timing stops. */
    public function span(string $name, callable $work): mixed
    {
        self::checkLabel($name);
        $index = count($this->rows);
        if ($index >= 50000) {
            throw new LengthException('Start a new trace after 50,000 steps.');
        }

        $parent = $this->parent;
        $start = hrtime(true);
        $this->origin ??= $start;
        $this->rows[] = [
            'name' => $name,
            'parent' => $parent,
            'start' => ($start - $this->origin) / 1e6,
            'failed' => true,
        ];
        if ($this->service !== null) {
            $this->rows[$index]['service'] = $this->service;
        }
        $this->parent = $index;
        try {
            $result = $work();
            $this->rows[$index]['failed'] = false;
            return $result;
        } finally {
            $this->rows[$index]['duration'] = (hrtime(true) - $start) / 1e6;
            $this->parent = $parent;
        }
    }

    /** Record one call per span. Pass the total USD amount, or null if unknown. */
    public function usage(string $model, int $input, int $output, ?float $usd = null): void
    {
        self::checkLabel($model);
        if ($input < 0 || $output < 0 || $input > 1e12 || $output > 1e12 ||
            ($usd !== null && (!is_finite($usd) || $usd < 0 || $usd > 1e290))) {
            throw new InvalidArgumentException('Invalid token count or cost.');
        }
        if ($this->parent === null || isset($this->rows[$this->parent]['usage'])) {
            throw new LogicException('Record usage once inside an active step.');
        }
        $this->rows[$this->parent]['model'] = $model;
        $this->rows[$this->parent]['usage'] = [
            'input' => $input, 'output' => $output,
            'usd' => $usd ?? 0, 'unpriced' => $usd === null ? 1 : 0,
        ];
    }

    public function snapshot(): array
    {
        if ($this->rows === [] || $this->parent !== null) {
            throw new LogicException('Record at least one step and finish all work before exporting.');
        }
        return ['version' => 1, 'title' => $this->title, 'language' => 'PHP', 'spans' => $this->rows];
    }

    public function save(string $path): void
    {
        $json = json_encode($this->snapshot(), JSON_THROW_ON_ERROR) . "\n";
        if (file_put_contents($path, $json, LOCK_EX) !== strlen($json)) {
            throw new RuntimeException('Could not write the complete trace.');
        }
    }
}
