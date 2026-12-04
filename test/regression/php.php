<?php

// PHP runner for the cross-language regression fixture.
//
// Prints a single `FLATTED_RESULT {json}` line so test/regression.mjs can
// collect timings and compare the canonical schema across ports.

error_reporting(E_ALL);

$root = dirname(__DIR__, 2);
require_once($root . '/php/flatted.php');

function fail($message) {
  fwrite(STDERR, "PHP: " . $message . "\n");
  exit(1);
}

function canonicalize($value) {
  $objectIds = array();
  $arrayValues = array();
  $arrayIds = array();
  $nodes = array();

  $visit = function ($item) use (&$visit, &$objectIds, &$arrayValues, &$arrayIds, &$nodes) {
    if (is_object($item)) {
      $key = spl_object_id($item);
      if (isset($objectIds[$key])) return $objectIds[$key];
      $id = count($nodes);
      $objectIds[$key] = $id;
      $nodes[$id] = null;
      $entries = array();
      foreach (array_keys(get_object_vars($item)) as $name) {
        $entries[] = array($name, $visit($item->$name));
      }
      $nodes[$id] = array('type' => 'object', 'entries' => $entries);
      return $id;
    }

    if (is_array($item)) {
      // Arrays are values in PHP, not objects: match earlier arrays by strict
      // equality. The fixture deliberately has no equal-but-distinct containers.
      $found = array_search($item, $arrayValues, true);
      if ($found !== false) return $arrayIds[$found];
      $id = count($nodes);
      $arrayValues[] = $item;
      $arrayIds[] = $id;
      $nodes[$id] = null;
      $items = array();
      foreach ($item as $child) $items[] = $visit($child);
      $nodes[$id] = array('type' => 'array', 'items' => $items);
      return $id;
    }

    $id = count($nodes);
    if ($item === null) $nodes[] = array('type' => 'null');
    elseif (is_bool($item)) $nodes[] = array('type' => 'boolean', 'value' => $item);
    elseif (is_int($item) || is_float($item)) $nodes[] = array('type' => 'number', 'value' => $item);
    elseif (is_string($item)) $nodes[] = array('type' => 'string', 'value' => $item);
    else fail('unsupported value: ' . gettype($item));
    return $id;
  };

  return array('root' => $visit($value), 'nodes' => $nodes);
}

$fixture = rtrim(file_get_contents($root . '/test/fixtures/regression.json'), "\r\n");
$expected = json_decode(file_get_contents($root . '/test/fixtures/regression.schema.json'), true);

$value = Flatted::parse($fixture);
$schema = canonicalize($value);
if ($schema['root'] != $expected['root'] || $schema['nodes'] != $expected['nodes']) {
  fail('parsed graph does not match the expected schema');
}

$serialized = Flatted::stringify($value);
if ($serialized !== $fixture) {
  $at = 0;
  $length = min(strlen($serialized), strlen($fixture));
  while ($at < $length && $serialized[$at] === $fixture[$at]) $at++;
  fail(
    'round-trip differs at byte ' . $at . "\n" .
    'expected: ' . json_encode(substr($fixture, $at, 80)) . "\n" .
    'actual:   ' . json_encode(substr($serialized, $at, 80))
  );
}

$iterations = intval(getenv('FLATTED_BENCH_ITERATIONS') ?: '50');

for ($i = 0; $i < 3; $i++) Flatted::parse($fixture);
$start = hrtime(true);
for ($i = 0; $i < $iterations; $i++) Flatted::parse($fixture);
$parseMs = (hrtime(true) - $start) / 1e6 / $iterations;

for ($i = 0; $i < 3; $i++) Flatted::stringify($value);
$start = hrtime(true);
for ($i = 0; $i < $iterations; $i++) Flatted::stringify($value);
$stringifyMs = (hrtime(true) - $start) / 1e6 / $iterations;

echo 'FLATTED_RESULT ' . json_encode(array(
  'language' => 'PHP',
  'runtime' => PHP_VERSION,
  'parseMs' => $parseMs,
  'stringifyMs' => $stringifyMs,
  'fixtureBytes' => strlen($fixture),
  'iterations' => $iterations
)) . "\n";
