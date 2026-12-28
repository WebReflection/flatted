self.Flatted = (function (exports) {
  'use strict';

  function _typeof(o) {
    "@babel/helpers - typeof";

    return _typeof = "function" == typeof Symbol && "symbol" == typeof Symbol.iterator ? function (o) {
      return typeof o;
    } : function (o) {
      return o && "function" == typeof Symbol && o.constructor === Symbol && o !== Symbol.prototype ? "symbol" : typeof o;
    }, _typeof(o);
  }

  /// <reference types="../types/index.d.ts" />

  // (c) 2020-present Andrea Giammarchi

  var $parse = JSON.parse,
    $stringify = JSON.stringify;
  var keys = Object.keys;
  var Primitive = String; // it could be Number
  var primitive = 'string'; // it could be 'number'

  var none = [];
  var object = 'object';
  var noop = function noop(_, value) {
    return value;
  };

  // Wrap string references iteratively: using JSON.parse with a reviver would
  // recurse once per nesting level and throw on deeply nested input.
  var box = function box(value) {
    if (_typeof(value) === object && value) {
      for (var ke = keys(value), length = ke.length, y = 0; y < length; y++) {
        var k = ke[y];
        if (_typeof(value[k]) === primitive) value[k] = new Primitive(value[k]);
      }
    }
    return value;
  };

  // Replace indexes with their values. When there is a reviver, `slots` keeps,
  // per container, the properties that hold other containers.
  var resolve = function resolve(input, slots) {
    for (var i = 0; i < input.length; i++) {
      var o = input[i];
      if (_typeof(o) === object && o) {
        var own = none;
        for (var ke = keys(o), length = ke.length, y = 0; y < length; y++) {
          var k = ke[y];
          var value = o[k];
          if (value instanceof Primitive) {
            var r = o[k] = input[+value];
            if (slots && _typeof(r) === object && r) {
              if (own === none) own = [];
              own.push({
                o: o,
                k: k,
                r: r
              });
            }
          }
        }
        if (slots) slots.set(o, own);
      }
    }
  };
  var revive = function revive(value, slots, $) {
    slots.forEach(function (_, o) {
      for (var ke = keys(o), length = ke.length, y = 0; y < length; y++) {
        var k = ke[y];
        var _value = o[k];
        if (_typeof(_value) !== object || !slots.has(_value)) o[k] = $.call(o, k, _value);
      }
    });

    // A container is passed to the reviver after the containers it owns.
    // Each is entered once, without recursion, so that cycles terminate.
    var root = {
      '': value
    };
    var stack = [{
      o: root,
      k: '',
      r: value
    }];
    while (stack.length) {
      var _stack = stack[stack.length - 1],
        o = _stack.o,
        k = _stack.k,
        r = _stack.r;
      var own = slots.get(r);
      if (own) {
        slots["delete"](r);
        for (var i = 0; i < own.length; i++) stack.push(own[i]);
      } else {
        stack.pop();
        o[k] = $.call(o, k, r);
      }
    }
    return root[''];
  };
  var set = function set(known, input, value) {
    var index = Primitive(input.push(value) - 1);
    known.set(value, index);
    return index;
  };

  /**
   * Converts a specialized flatted string into a JS value.
   * @param {string} text
   * @param {(this: any, key: string, value: any) => any} [reviver]
   * @returns {any}
   */
  var parse = function parse(text, reviver) {
    var input = $parse(text).map(box);
    var slots = reviver && new Map();
    resolve(input, slots);
    return reviver ? revive(input[0], slots, reviver) : input[0];
  };

  /**
   * Converts a JS value into a specialized flatted string.
   * @param {any} value
   * @param {((this: any, key: string, value: any) => any) | (string | number)[] | null | undefined} [replacer]
   * @param {string | number | undefined} [space]
   * @returns {string}
   */
  var stringify = function stringify(value, replacer, space) {
    // An array replacer only filters object keys, never array elements.
    var properties = Array.isArray(replacer) ? [] : null;
    if (properties) {
      for (var _i = 0; _i < replacer.length; _i++) {
        var key = replacer[_i];
        if (_typeof(key) === primitive || typeof key === 'number') properties.push(Primitive(key));
      }
    }
    // The root is always kept; nested empty-string keys are not special.
    var root = {
      '': value
    };
    var $ = properties ? function (k, v) {
      return this === root || Array.isArray(this) || -1 < properties.indexOf(k) ? v : void 0;
    } : replacer || noop;
    var known = new Map();
    var input = [];
    var output = [];
    var i = +set(known, input, $.call(root, '', value));
    var firstRun = !i;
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
      var after = $.call(this, key, value);
      switch (_typeof(after)) {
        case object:
          if (after === null) return after;
        case primitive:
          return known.get(after) || set(known, input, after);
      }
      return after;
    }
  };

  /**
   * Converts a generic value into a JSON serializable object without losing recursion.
   * @param {any} value
   * @returns {any}
   */
  var toJSON = function toJSON(value) {
    return $parse(stringify(value));
  };

  /**
   * Converts a previously serialized object with recursion into a recursive one.
   * @param {any} value
   * @returns {any}
   */
  var fromJSON = function fromJSON(value) {
    return parse($stringify(value));
  };

  exports.fromJSON = fromJSON;
  exports.parse = parse;
  exports.stringify = stringify;
  exports.toJSON = toJSON;

  return exports;

})({});
