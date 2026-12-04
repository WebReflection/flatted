# Python runner for the cross-language regression fixture.
#
# Prints a single `FLATTED_RESULT {json}` line so test/regression.mjs can
# collect timings and compare the canonical schema across ports.

import json
import os
import sys
import time

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(ROOT, 'python'))
sys.setrecursionlimit(10000)

from flatted import parse, stringify  # noqa: E402


def fail(message):
    print(f'Python: {message}', file=sys.stderr)
    sys.exit(1)


def canonicalize(value):
    ids = {}
    nodes = []

    def visit(item):
        if item is not None and isinstance(item, (list, dict)):
            oid = id(item)
            if oid in ids:
                return ids[oid]
            idx = len(nodes)
            ids[oid] = idx
            nodes.append(None)
            if isinstance(item, list):
                nodes[idx] = {'type': 'array', 'items': [visit(v) for v in item]}
            else:
                nodes[idx] = {
                    'type': 'object',
                    'entries': [[key, visit(item[key])] for key in sorted(item)]
                }
            return idx

        idx = len(nodes)
        if item is None:
            nodes.append({'type': 'null'})
        elif isinstance(item, bool):
            nodes.append({'type': 'boolean', 'value': item})
        elif isinstance(item, (int, float)):
            nodes.append({'type': 'number', 'value': item})
        elif isinstance(item, str):
            nodes.append({'type': 'string', 'value': item})
        else:
            raise TypeError(f'unsupported value: {type(item)!r}')
        return idx

    root = visit(value)
    return {'root': root, 'nodes': nodes}


def stringify_compact(value):
    return stringify(value, separators=(',', ':'))


with open(os.path.join(ROOT, 'test', 'fixtures', 'regression.json'), 'r', encoding='utf-8') as f:
    fixture = f.read().rstrip('\r\n')
with open(os.path.join(ROOT, 'test', 'fixtures', 'regression.schema.json'), 'r', encoding='utf-8') as f:
    expected = json.load(f)

value = parse(fixture)
schema = canonicalize(value)
if schema['root'] != expected['root'] or schema['nodes'] != expected['nodes']:
    fail('parsed graph does not match the expected schema')

serialized = stringify_compact(value)
if serialized != fixture:
    at = 0
    while at < min(len(serialized), len(fixture)) and serialized[at] == fixture[at]:
        at += 1
    fail(
        f'round-trip differs at byte {at}\n'
        f'expected: {fixture[at:at + 80]!r}\n'
        f'actual:   {serialized[at:at + 80]!r}'
    )

iterations = int(os.environ.get('FLATTED_BENCH_ITERATIONS', '50'))

for _ in range(3):
    parse(fixture)
parse_ns = time.perf_counter_ns()
for _ in range(iterations):
    parse(fixture)
parse_ms = (time.perf_counter_ns() - parse_ns) / 1e6 / iterations

for _ in range(3):
    stringify_compact(value)
stringify_ns = time.perf_counter_ns()
for _ in range(iterations):
    stringify_compact(value)
stringify_ms = (time.perf_counter_ns() - stringify_ns) / 1e6 / iterations

print('FLATTED_RESULT ' + json.dumps({
    'language': 'Python',
    'runtime': sys.version.split()[0],
    'parseMs': parse_ms,
    'stringifyMs': stringify_ms,
    'fixtureBytes': len(fixture.encode('utf-8')),
    'iterations': iterations
}, separators=(',', ':')))
