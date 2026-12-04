// Shared canonical graph helpers for the cross-language regression fixture.
//
// The schema is a flat node table so no JSON parser has to deal with the
// graph's own 500-level nesting (serde_json caps recursion at 128, PHP's
// json_decode defaults to 512):
//
//   {version, root: <node id>, nodes: [<node>, ...]}
//
// Object entries are sorted by key so every port can reproduce the schema even
// when its map implementation does not preserve insertion order (Go). A
// container is emitted once; later visits reuse its id, which checks that
// shared references and cycles keep their identity after parsing.

export const canonicalize = value => {
  const ids = new Map();
  const nodes = [];

  const visit = value => {
    if (value !== null && typeof value === 'object') {
      if (ids.has(value)) return ids.get(value);
      const id = nodes.length;
      ids.set(value, id);
      nodes.push(null);
      if (Array.isArray(value)) {
        nodes[id] = {type: 'array', items: value.map(visit)};
      } else {
        nodes[id] = {
          type: 'object',
          entries: Object.keys(value).sort().map(key => [key, visit(value[key])])
        };
      }
      return id;
    }

    const id = nodes.length;
    if (value === null) nodes.push({type: 'null'});
    else if (typeof value === 'boolean') nodes.push({type: 'boolean', value});
    else if (typeof value === 'number') nodes.push({type: 'number', value});
    else if (typeof value === 'string') nodes.push({type: 'string', value});
    else throw new Error(`unsupported value: ${typeof value}`);
    return id;
  };

  const root = visit(value);
  return {root, nodes};
};

export const stats = root => {
  const seen = new Map();
  const counters = {
    arrays: 0,
    booleans: 0,
    containers: 0,
    maxDepth: 0,
    nulls: 0,
    numbers: 0,
    objects: 0,
    references: 0,
    strings: 0
  };
  const visit = (value, depth) => {
    if (depth > counters.maxDepth) counters.maxDepth = depth;
    if (value === null) {
      counters.nulls++;
      return;
    }
    switch (typeof value) {
      case 'boolean':
        counters.booleans++;
        return;
      case 'number':
        counters.numbers++;
        return;
      case 'string':
        counters.strings++;
        return;
      case 'object': {
        if (seen.has(value)) {
          counters.references++;
          return;
        }
        seen.set(value, true);
        counters.containers++;
        if (Array.isArray(value)) {
          counters.arrays++;
          for (const item of value) visit(item, depth + 1);
        } else {
          counters.objects++;
          for (const key of Object.keys(value)) visit(value[key], depth + 1);
        }
        return;
      }
      default:
        throw new Error(`unsupported value: ${typeof value}`);
    }
  };
  visit(root, 1);
  return counters;
};

export const deepEqual = (a, b) => {
  if (a === b) return true;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') {
    return false;
  }
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (!deepEqual(a[i], b[i])) return false;
    }
    return true;
  }
  const aKeys = Object.keys(a);
  const bKeys = Object.keys(b);
  if (aKeys.length !== bKeys.length) return false;
  for (const key of aKeys) {
    if (!Object.hasOwn(b, key) || !deepEqual(a[key], b[key])) return false;
  }
  return true;
};
