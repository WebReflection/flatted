'use strict';
/// <reference types="../types/index.d.ts" />

// (c) 2020-present Andrea Giammarchi

const {parse: $parse, stringify: $stringify} = JSON;
const {keys} = Object;

const Primitive = String;   // it could be Number
const primitive = 'string'; // it could be 'number'

const ignore = {};
const object = 'object';

const noop = (_, value) => value;

// Wrap string references iteratively: using JSON.parse with a reviver would
// recurse once per nesting level and throw on deeply nested input.
const box = value => {
  if (typeof value === object && value) {
    for (let ke = keys(value), {length} = ke, y = 0; y < length; y++) {
      const k = ke[y];
      if (typeof value[k] === primitive)
        value[k] = new Primitive(value[k]);
    }
  }
  return value;
};

const resolver = (input, lazy, parsed, $) => output => {
  for (let ke = keys(output), {length} = ke, y = 0; y < length; y++) {
    const k = ke[y];
    const value = output[k];
    if (value instanceof Primitive) {
      const tmp = input[+value];
      if (typeof tmp === object && tmp && !parsed.has(tmp)) {
        parsed.add(tmp);
        output[k] = ignore;
        lazy.push({ o: output, k, r: tmp });
      }
      else
        output[k] = $.call(output, k, tmp);
    }
    else if (output[k] !== ignore)
      output[k] = $.call(output, k, value);
  }
  return output;
};

const set = (known, input, value) => {
  const index = Primitive(input.push(value) - 1);
  known.set(value, index);
  return index;
};

/**
 * Converts a specialized flatted string into a JS value.
 * @param {string} text
 * @param {(this: any, key: string, value: any) => any} [reviver]
 * @returns {any}
 */
const parse = (text, reviver) => {
  const input = $parse(text).map(box);
  const $ = reviver || noop;

  let value = input[0];

  if (typeof value === object && value) {
    const lazy = [];
    const revive = resolver(input, lazy, new Set, $);
    value = revive(value);

    // Revive all containers first so that each reviver receives nested
    // values that are already revived.
    let i = 0;
    while (i < lazy.length)
      revive(lazy[i++].r);

    // A container is always queued before the containers it owns, so a
    // reverse walk fills nested references in before their parent is
    // passed to the reviver, without recursion.
    while (i--) {
      const {o, k, r} = lazy[i];
      o[k] = $.call(o, k, r);
    }
  }

  return $.call({'': value}, '', value);
};
exports.parse = parse;

/**
 * Converts a JS value into a specialized flatted string.
 * @param {any} value
 * @param {((this: any, key: string, value: any) => any) | (string | number)[] | null | undefined} [replacer]
 * @param {string | number | undefined} [space]
 * @returns {string}
 */
const stringify = (value, replacer, space) => {
  // An array replacer only filters object keys, never array elements.
  const properties = Array.isArray(replacer) ? [] : null;
  if (properties) {
    for (let i = 0; i < replacer.length; i++) {
      const key = replacer[i];
      if (typeof key === primitive || typeof key === 'number')
        properties.push(Primitive(key));
    }
  }
  // The root is always kept; nested empty-string keys are not special.
  const root = {'': value};
  const $ = properties ?
            function (k, v) {
              return this === root || Array.isArray(this) || -1 < properties.indexOf(k) ? v : void 0;
            } :
            (replacer || noop);
  const known = new Map;
  const input = [];
  const output = [];
  let i = +set(known, input, $.call(root, '', value));
  let firstRun = !i;
  while (i < input.length) {
    firstRun = true;
    output[i] = $stringify(input[i++], replace, space);
  }
  return '[' + output.join(',') + ']';
  function replace(key, value) {
    if (firstRun) {
      firstRun = !firstRun;
      return value;
    }
    const after = $.call(this, key, value);
    switch (typeof after) {
      case object:
        if (after === null) return after;
      case primitive:
        return known.get(after) || set(known, input, after);
    }
    return after;
  }
};
exports.stringify = stringify;

/**
 * Converts a generic value into a JSON serializable object without losing recursion.
 * @param {any} value
 * @returns {any}
 */
const toJSON = value => $parse(stringify(value));
exports.toJSON = toJSON;

/**
 * Converts a previously serialized object with recursion into a recursive one.
 * @param {any} value
 * @returns {any}
 */
const fromJSON = value => parse($stringify(value));
exports.fromJSON = fromJSON;
