'use strict';
/// <reference types="../types/index.d.ts" />

// (c) 2020-present Andrea Giammarchi

const {parse: $parse, stringify: $stringify} = JSON;
const {keys} = Object;

const Primitive = String;   // it could be Number
const primitive = 'string'; // it could be 'number'

const none = [];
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

// Replace indexes with their values. When there is a reviver, `slots` keeps,
// per container, the properties that hold other containers.
const resolve = (input, slots) => {
  for (let i = 0; i < input.length; i++) {
    const o = input[i];
    if (typeof o === object && o) {
      let own = none;
      for (let ke = keys(o), {length} = ke, y = 0; y < length; y++) {
        const k = ke[y];
        const value = o[k];
        if (value instanceof Primitive) {
          const r = o[k] = input[+value];
          if (slots && typeof r === object && r) {
            if (own === none) own = [];
            own.push({o, k, r});
          }
        }
      }
      if (slots) slots.set(o, own);
    }
  }
};

const revive = (value, slots, $) => {
  slots.forEach((_, o) => {
    for (let ke = keys(o), {length} = ke, y = 0; y < length; y++) {
      const k = ke[y];
      const value = o[k];
      if (typeof value !== object || !slots.has(value))
        o[k] = $.call(o, k, value);
    }
  });

  // A container is passed to the reviver after the containers it owns.
  // Each is entered once, without recursion, so that cycles terminate.
  const root = {'': value};
  const stack = [{o: root, k: '', r: value}];
  while (stack.length) {
    const {o, k, r} = stack[stack.length - 1];
    const own = slots.get(r);
    if (own) {
      slots.delete(r);
      for (let i = 0; i < own.length; i++)
        stack.push(own[i]);
    }
    else {
      stack.pop();
      o[k] = $.call(o, k, r);
    }
  }
  return root[''];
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
  const slots = reviver && new Map;
  resolve(input, slots);
  return reviver ? revive(input[0], slots, reviver) : input[0];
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
