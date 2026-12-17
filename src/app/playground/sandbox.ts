import { UiControl } from '../content/model';
import type { TraceItem } from './trace';

export type LogLevel = 'log' | 'info' | 'warn' | 'error' | 'system';

export interface SandboxHandlers {
  /** A console line, and when it was printed (ms since the code started, on its own clock). */
  onLog: (level: LogLevel, text: string, t?: number) => void;
  /** Where the code moved a box (animationFrames…): the page draws its own copy there. */
  onBox?: (id: string, style: BoxStyle) => void;
  /** The code is handed to the sandbox and starts now: the moment its times count from. */
  onStart?: () => void;
  /** Live marble data, only when the code runs with tracing on. */
  onTrace?: (items: TraceItem[]) => void;
  /** With tracing on: nothing is left that could emit (no timers or requests pending). */
  onIdle?: () => void;
}

/** What the code may change of a box: only where it is and how visible. */
export interface BoxStyle {
  transform: string;
  opacity: string;
}

/** What the visitor did on a control of the page, replayed on its copy inside the sandbox. */
export type ControlEvent =
  | { event: 'click' }
  | { event: 'keydown' | 'keyup'; key: string; code: string }
  | { event: 'input'; value: string };

export interface SandboxLabels {
  running: string;
  helpers: string;
  /** Resolves a UI label / placeholder key. */
  label: (key: string) => string;
}

const MESSAGE_TAG = 'playrxjs';

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function renderUi(ui: UiControl[], labels: SandboxLabels): string {
  return ui
    .map((control) => {
      switch (control.kind) {
        case 'button':
          return `<button type="button" id="${control.id}" class="btn btn--${control.variant ?? 'primary'}">${escapeHtml(labels.label(control.label))}</button>`;
        case 'input':
          return `<input type="text" id="${control.id}" class="input" autocomplete="off" placeholder="${escapeHtml(labels.label(control.placeholder))}" />`;
        case 'box':
          return `<div class="track"><div id="${control.id}" class="box"></div></div>`;
      }
    })
    .join('');
}

/**
 * Runtime injected into the sandbox iframe. It is plain ES5-ish JS on purpose and
 * communicates with the host page exclusively through postMessage.
 */
const RUNTIME = `
(function () {
  var TAG = '${MESSAGE_TAG}';
  var host = window.parent;
  function send(type, payload) { host.postMessage({ tag: TAG, type: type, payload: payload }, '*'); }

  function fmt(v, depth, seen) {
    depth = depth || 0; seen = seen || [];
    if (v === null) return 'null';
    var t = typeof v;
    if (t === 'undefined') return 'undefined';
    // Inside an object or array a string is shown as code, with its line breaks escaped, so
    // each field stays on one line
    if (t === 'string') return depth ? "'" + v.replace(/\\r/g, '\\\\r').replace(/\\n/g, '\\\\n').replace(/\\t/g, '\\\\t') + "'" : v;
    if (t === 'number' || t === 'boolean' || t === 'bigint') return String(v);
    if (t === 'symbol') return v.toString();
    if (t === 'function') return '[Function' + (v.name ? ': ' + v.name : '') + ']';
    if (v instanceof Error) return v.name + ': ' + v.message;
    if (typeof Event !== 'undefined' && v instanceof Event) return '[' + v.constructor.name + ' ' + v.type + ']';
    if (typeof Node !== 'undefined' && v instanceof Node) return '<' + v.nodeName.toLowerCase() + (v.id ? '#' + v.id : '') + '>';
    if (v instanceof Date) return v.toISOString();
    // An observable by what it is (interval(700), Subject…), not by the internals of its
    // (minified) classes
    if (typeof rxjs !== 'undefined' && rxjs.isObservable(v)) return observableLabel(v);
    if (seen.indexOf(v) >= 0) return '[Circular]';
    if (depth > 5) return Array.isArray(v) ? '[…]' : '{…}';
    seen = seen.concat([v]);
    var isArr = Array.isArray(v);
    // The marks the tracer leaves on objects (__pgLabel…) are not part of the value
    var keys = isArr ? null : Object.keys(v).filter(function (k) { return k.indexOf('__pg') !== 0; });
    var parts = isArr
      ? v.map(function (x) { return fmt(x, depth + 1, seen); })
      : keys.map(function (k) { return (/^[A-Za-z_$][\\w$]*$/.test(k) ? k : "'" + k + "'") + ': ' + fmt(v[k], depth + 1, seen); });
    // The RxJS bundle is minified, so its classes do not keep a readable constructor name
    var ctor = typeof rxjs !== 'undefined' && v instanceof rxjs.Notification ? 'Notification' : v.constructor && v.constructor.name;
    var prefix = !isArr && ctor && ctor !== 'Object' ? ctor + ' ' : '';
    var open = isArr ? '[' : '{', close = isArr ? ']' : '}';
    if (!parts.length) return prefix + open + close;
    var compact = prefix + open + (isArr ? '' : ' ') + parts.join(', ') + (isArr ? '' : ' ') + close;
    if (compact.length <= 72 && compact.indexOf('\\n') < 0) return compact;
    var pad = new Array(depth + 2).join('  ');
    return prefix + open + '\\n' + pad + parts.join(',\\n' + pad) + '\\n' + pad.slice(2) + close;
  }

  ['log', 'info', 'warn', 'error', 'debug'].forEach(function (level) {
    console[level] = function () {
      var text = Array.prototype.slice.call(arguments).map(function (a) { return fmt(a); }).join(' ');
      // The marbles of what led to this line go first: a run stopped right after it keeps them
      if (outbox && outbox.length) flush();
      // Timed on the clock of the marbles, so both always agree (the page receives it later)
      send('log', { level: level === 'debug' ? 'log' : level, text: text, t: t0 ? Math.round(performance.now() - t0) : undefined });
    };
  });

  function reportError(err) {
    console.error(err && err.name ? err.name + ': ' + err.message : 'Error: ' + fmt(err));
  }
  window.addEventListener('error', function (e) { e.preventDefault(); reportError(e.error || { name: 'Error', message: e.message }); });
  window.addEventListener('unhandledrejection', function (e) { e.preventDefault(); reportError(e.reason); });

  if (typeof rxjs === 'undefined') {
    send('log', { level: 'error', text: 'RxJS could not be loaded in the sandbox (are you offline?)' });
    return;
  }
  rxjs.config.onUnhandledError = reportError;

  var modules = {
    rxjs: rxjs,
    'rxjs/operators': rxjs.operators,
    'rxjs/ajax': rxjs.ajax,
    'rxjs/fetch': rxjs.fetch,
    'rxjs/webSocket': rxjs.webSocket,
  };
  var active = modules;
  function require(name) {
    if (active[name]) return active[name];
    throw new Error("Module '" + name + "' is not available in the playground");
  }

  // Simulated HTTP service used by the examples (no real network involved)
  var USERS = [
    { name: 'John', lastName: 'Smith', age: 40, job: 'Front end developer', salary: 30000 },
    { name: 'Patricia', lastName: 'García', age: 36, job: 'Quality Manager', salary: 40000 },
    { name: 'Benito', lastName: 'Rossi', age: 28, job: 'Content creator', salary: 50000 }
  ];
  var HOBBIES = [
    { name: 'John', hobbies: ['fishing', 'music', 'sport'] },
    { name: 'Patricia', hobbies: ['reading', 'music', 'gym'] },
    { name: 'Benito', hobbies: ['running', 'football', 'restaurants'] }
  ];
  function http(data, ms) {
    return rxjs.defer(function () { return rxjs.of(JSON.parse(JSON.stringify(data))); }).pipe(rxjs.delay(ms == null ? 400 : ms));
  }
  var userService = {
    getUsers: function (ms) { return named(http(USERS, ms), 'userService.getUsers()'); },
    getHobbies: function (ms) { return named(http(HOBBIES, ms), 'userService.getHobbies()'); },
    gethobbies: function (ms) { return named(http(HOBBIES, ms), 'userService.gethobbies()'); }
  };

  // --- Live marbles: records what flows through each step of every pipe() of the user ---
  // Only the operators and sources the user calls are labelled (through wrapped modules), so
  // the pipes RxJS uses internally are left alone. Everything is sent in small batches.
  var tracing = false, t0 = 0, seq = 0, chainSeq = 0, innerDepth = 0;
  var chainKeys = {}, chainLanes = {}, laneCounts = {}, innerSeen = {}, laneRuns = {};
  // MAX_INNER: inner observables of the same shape drawn each in a diagram of its own; the
  // next ones share one, so a hundred clicks do not flood the page. MAX_RUNS: runs of a lane
  // drawn (the next ones are only counted)
  var outbox = [], flushTimer = 0, MAX_EVENTS = 200, MAX_CHAINS = 12, MAX_INNER = 4, MAX_RUNS = 4;
  var origPipe = rxjs.Observable.prototype.pipe, origTap = rxjs.tap;
  var origSubscribe = rxjs.Observable.prototype.subscribe;
  var _setTimeout = window.setTimeout.bind(window), _clearTimeout = window.clearTimeout.bind(window);
  var _setInterval = window.setInterval.bind(window), _clearInterval = window.clearInterval.bind(window);
  // Functions that combine several observables: drawn as one diagram with their inputs
  var COMBINATORS = { merge: 1, concat: 1, race: 1, zip: 1, combineLatest: 1, forkJoin: 1 };
  // Operators that flatten the observables they receive: those are drawn above, as inputs
  var FLATTENERS = { mergeAll: 1, concatAll: 1, switchAll: 1, exhaust: 1, exhaustAll: 1, zipAll: 1, combineLatestAll: 1, combineAll: 1 };

  function flush() { if (flushTimer) _clearTimeout(flushTimer); flushTimer = 0; if (outbox.length) { send('trace', outbox); outbox = []; } }
  function emit(item) { outbox.push(item); if (!flushTimer) flushTimer = _setTimeout(flush, 60); }
  function named(obs, label) { if (tracing) obs.__pgLabel = label; return obs; }
  function generic(label) { var i = label.indexOf('('); return i < 0 ? label : label.slice(0, i) + '(…)'; }

  function shortValue(v) {
    if (v === null || v === undefined) return String(v);
    var t = typeof v;
    if (t === 'number' || t === 'bigint') return String(v);
    if (t === 'boolean') return String(v);
    // Whole (the diagram scrolls sideways); only a huge text is cut, so one pill stays readable
    // A text of only spaces goes in quotes, or its marble would look empty
    if (t === 'string') return v.trim() ? cut(v) : "'" + v + "'";
    if (v instanceof Error) return 'Error';
    if (typeof Event !== 'undefined' && v instanceof Event) {
      // The key pressed, or what was typed, is more telling than the name of the event; the
      // space bar by its name, like Enter or Shift
      if (typeof v.key === 'string' && v.type.indexOf('key') === 0) return v.key === ' ' ? 'Space' : shortValue(v.key);
      var target = v.target;
      if (target && typeof target.value === 'string' && !isClick(v)) return shortValue(target.value);
      return v.type;
    }
    if (Array.isArray(v)) return shortArray(v);
    // An observable is only marked as such: what it is goes in its tooltip
    if (typeof rxjs !== 'undefined' && rxjs.isObservable(v)) return '{…}';
    return shortObject(v);
  }
  /**
   * An object shows the fields that fit whole in 12 characters ({name: 'John', …}): never half
   * a value, unless the first one alone does not fit ({numeroDeIde…}). The details show it whole.
   */
  function shortObject(v) {
    var keys = Object.keys(v).filter(function (k) { return k.indexOf('__pg') !== 0; });
    // Empty only if it is a plain object: an instance (a fetch Response) keeps its data elsewhere
    if (!keys.length) return Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null ? '{}' : '{…}';
    return shortList(keys.map(function (k) {
      return (/^[A-Za-z_$][\\w$]*$/.test(k) ? k : "'" + k + "'") + ': ' + shortItem(v[k]);
    }), '{', '}');
  }
  /** An array, by the same rule: the items that fit whole ([0, 1, 2, 3, …], ['John', 40, …]). */
  function shortArray(v) {
    return shortList(v.map(shortItem), '[', ']');
  }
  /** One item or field value: an array or an object inside is only marked as such. */
  function shortItem(x) {
    if (isObject(x)) return Array.isArray(x) ? '[…]' : '{…}';
    return fmt(x, 1);
  }
  /** The parts that fit whole in 12 characters, and an ellipsis when some are left out. */
  function shortList(parts, open, close) {
    if (!parts.length) return open + close;
    var text = '', i = 0;
    for (; i < parts.length; i++) {
      var next = text ? text + ', ' + parts[i] : parts[i];
      if (next.length > 12) break;
      text = next;
    }
    if (!text) return open + parts[0].slice(0, 11) + '…' + close;
    return open + text + (i < parts.length ? ', …' : '') + close;
  }
  function cut(text, most) {
    most = most || 60;
    return text.length > most ? text.slice(0, most - 1) + '…' : text;
  }
  /** Arrays and objects get their own colour. */
  function isObject(v) {
    return v !== null && typeof v === 'object' && !(v instanceof Error) && !(typeof Event !== 'undefined' && v instanceof Event);
  }
  var CLICKS = { click: 1, dblclick: 1, mousedown: 1, mouseup: 1, pointerdown: 1, pointerup: 1, touchstart: 1, touchend: 1, contextmenu: 1 };
  function isClick(v) { return typeof Event !== 'undefined' && v instanceof Event && CLICKS[v.type] === 1; }
  function argLabel(a) {
    if (typeof a === 'function') return '…';
    if (typeof a === 'string') return "'" + (a.length > 24 ? a.slice(0, 23) + '…' : a) + "'";
    if (a === null || a === undefined || typeof a === 'number' || typeof a === 'boolean') return String(a);
    if (rxjs.isObservable(a)) return a.__pgLabel || 'obs$';
    // fromEvent(button, 'click') → fromEvent(#btn-go, 'click')
    if (a && a.nodeType === 1) return a.id ? '#' + a.id : a.tagName.toLowerCase();
    if (a === document) return 'document';
    if (a === window) return 'window';
    return Array.isArray(a) ? '[…]' : '{…}';
  }
  function callLabel(name, args) { return name + '(' + Array.prototype.map.call(args, argLabel).join(', ') + ')'; }
  // Pipes created inside a callback (switchMap, concatMap, defer…) are inner observables
  function asInner(f) {
    return function () { innerDepth++; try { return f.apply(this, arguments); } finally { innerDepth--; } };
  }
  /** Operators whose output must keep connect(): nothing can be piped after them. */
  var CONNECTABLE = { multicast: 1, publish: 1, publishBehavior: 1, publishLast: 1, publishReplay: 1 };
  function tagged(name, fn) {
    var wrapper = function () {
      var args = Array.prototype.map.call(arguments, function (a) { return tracing && typeof a === 'function' ? asInner(a) : a; });
      var result = fn.apply(this, args);
      if (tracing && result && (typeof result === 'function' || rxjs.isObservable(result))) {
        try {
          result.__pgLabel = callLabel(name, arguments);
          if (CONNECTABLE[name]) result.__pgConnectable = true;
        } catch (e) { /* frozen value */ }
      }
      return result;
    };
    // Functions with methods, like ajax.getJSON
    Object.keys(fn).forEach(function (k) {
      wrapper[k] = typeof fn[k] === 'function' ? tagged(name + '.' + k, fn[k]) : fn[k];
    });
    return wrapper;
  }
  function observableLabel(obs) {
    var label = sourceLabel(obs);
    return label === 'source$' ? 'Observable' : label;
  }
  function sourceLabel(obs) {
    if (obs.__pgLabel) return obs.__pgLabel;
    if (obs instanceof rxjs.BehaviorSubject) return 'BehaviorSubject';
    if (obs instanceof rxjs.ReplaySubject) return 'ReplaySubject';
    if (obs instanceof rxjs.Subject) return 'Subject';
    // asObservable() hides a Subject behind a plain Observable (window gives its first window
    // like that): it is still that Subject, not the source$ of the code
    if (!obs.operator && obs.source instanceof rxjs.Subject) return sourceLabel(obs.source);
    // A group of groupBy, by its key
    if (!obs.operator && !obs.source && 'key' in obs) return 'group ' + cut(fmt(obs.key, 1), 24);
    return 'source$';
  }
  /**
   * Goes just before a flattening operator: every observable it receives becomes an input of
   * the diagram, with its own lanes (its pipe, or a lane of its own if it has none).
   */
  function feeder(chain, lane) {
    var linked = [];
    return rxjs.map(function (v) {
      if (!tracing || !rxjs.isObservable(v)) return v;
      if (v.__pgChain) {
        if (linked.indexOf(v.__pgChain.chain) < 0) {
          linked.push(v.__pgChain.chain);
          emit({ k: 'feed', chain: chain, lane: lane, ref: v.__pgChain.chain });
        }
        return v;
      }
      if (chainSeq >= MAX_CHAINS) return v;
      var id = ++chainSeq;
      chainLanes[id] = 1;
      emit({ k: 'chain', chain: id, lanes: [{ label: observableLabel(v) }] });
      emit({ k: 'feed', chain: chain, lane: lane, ref: id });
      return origPipe.call(v, probe(id, 0, true));
    });
  }
  /**
   * Records what goes through one lane. With cancel, the lane also shows when its
   * subscriber leaves before the end (unsubscribe, or switchMap dropping an inner one).
   */
  function probe(chain, lane, cancel) {
    var key = chain + ':' + lane;
    // Every subscription that reaches this lane is a run of its own (a second subscriber, a
    // retry, a repeat…): it is drawn in a row of its own, never on top of another run
    return function (source) {
      return new rxjs.Observable(function (subscriber) {
        var run = laneRuns[key] = (laneRuns[key] || 0) + 1;
        if (run > 1) emit({ k: 'run', chain: chain, lane: lane, run: run });
        if (run > MAX_RUNS) return source.subscribe(subscriber);
        return origPipe.call(source, origTap(observerFor(run))).subscribe(subscriber);
      });
    };
    function observerFor(run) {
    function record(type, v) {
      laneCounts[key] = (laneCounts[key] || 0) + 1;
      if (laneCounts[key] > MAX_EVENTS) return;
      var item = {
        k: 'ev', chain: chain, lane: lane, type: type, seq: ++seq,
        t: Math.round(performance.now() - t0),
        v: type === 'n' ? shortValue(v) : '',
        // The whole value, for the details of the marble (very long ones are still cut, so a
        // huge response does not flood the page)
        full: type === 'n' || type === 'e' ? cut(fmt(v), 20000) : ''
      };
      if (type === 'n' && isClick(v)) item.icon = 'click';
      if (type === 'n' && isObject(v)) item.obj = Array.isArray(v) ? 'array' : 'object';
      if (run > 1) item.run = run;
      emit(item);
    }
    var observer = {
      next: function (v) { record('n', v); },
      error: function (e) { record('e', e); },
      complete: function () { record('c'); }
    };
    if (cancel) observer.unsubscribe = function () { record('u'); };
    return observer;
    }
  }
  /**
   * Finds or creates the chain for a set of lanes. Inner observables with the same shape
   * (of('a').pipe(delay(1)), of('b').pipe(delay(2))…) share one diagram: the lanes whose
   * arguments differ get a generic label.
   */
  function chainFor(key, labels, create) {
    var info = chainKeys[key];
    if (info) {
      labels.forEach(function (label, i) {
        if (label !== null && info.labels[i] !== null && info.labels[i] !== label && info.labels[i] !== generic(label)) {
          info.labels[i] = generic(label);
          emit({ k: 'relabel', chain: info.chain, lane: info.first + i, label: info.labels[i] });
        }
      });
      return info;
    }
    info = create();
    if (!info) return null;
    info.labels = labels.slice();
    chainKeys[key] = info;
    return info;
  }

  rxjs.Observable.prototype.pipe = function () {
    var ops = Array.prototype.slice.call(arguments);
    // A connectable (publish…): trace the steps before it and leave it, and what follows it
    // (refCount…), as they are, so it keeps connect(); its subscribers are traced as direct
    // subscriptions
    if (tracing) {
      for (var ci = 0; ci < ops.length && !(ops[ci] && ops[ci].__pgConnectable); ci++);
      if (ci < ops.length) {
        var before = ci ? rxjs.Observable.prototype.pipe.apply(this, ops.slice(0, ci)) : this;
        var shared = origPipe.apply(before, ops.slice(ci));
        shared.__pgLabel = ops.slice(ci).map(function (op) { return op.__pgLabel || '?'; }).join('.');
        return shared;
      }
    }
    var fromUser = tracing && ops.length && ops.every(function (op) { return typeof op === 'function' && op.__pgLabel; });
    if (!fromUser) return origPipe.apply(this, ops);
    var labels = ops.map(function (op) { return op.__pgLabel; });
    // Piping the output of a traced pipe continues the same diagram
    var parent = this.__pgChain;
    var source = sourceLabel(this);
    var inner = innerDepth > 0;
    var shape = function (l) { return inner ? generic(l) : l; };
    var key = (inner ? 'inner:' : '') + (parent ? parent.chain + '>' + parent.lane : shape(source)) + '|' + labels.map(shape).join('|');
    // Each inner observable (a request of mergeMap, a window of window…) is a diagram of its
    // own: sharing one, a line would seem to complete once per inner observable
    if (inner && !parent) {
      innerSeen[key] = (innerSeen[key] || 0) + 1;
      key += innerSeen[key] <= MAX_INNER ? '#' + innerSeen[key] : '#more';
    }
    var info = chainFor(key, parent ? labels : [source].concat(labels), function () {
      if (parent) {
        var first = chainLanes[parent.chain];
        chainLanes[parent.chain] += labels.length;
        emit({ k: 'lanes', chain: parent.chain, labels: labels });
        return { chain: parent.chain, first: first, opsFrom: 0 };
      }
      if (chainSeq >= MAX_CHAINS) return null;
      var id = ++chainSeq;
      chainLanes[id] = labels.length + 1;
      emit({ k: 'chain', chain: id, lanes: [source].concat(labels).map(function (l) { return { label: l }; }) });
      return { chain: id, first: 0, opsFrom: 1 };
    });
    if (!info) return origPipe.apply(this, ops);
    var firstOp = info.first + info.opsFrom;
    var piped = parent ? [] : [probe(info.chain, info.first, true)];
    ops.forEach(function (op, i) {
      if (FLATTENERS[op.__pgLabel.split('(')[0]]) piped.push(feeder(info.chain, firstOp + i));
      piped.push(op, probe(info.chain, firstOp + i, true));
    });
    var out = origPipe.apply(this, piped);
    out.__pgChain = { chain: info.chain, lane: firstOp + ops.length - 1 };
    return out;
  };

  function combinator(name, fn) {
    return function () {
      var args = Array.prototype.slice.call(arguments);
      if (!tracing) return fn.apply(this, args);
      // 1. Describe the lanes: one per input (or the diagram of an input that is a traced
      //    pipe) and the output of the combination
      var lanes = [];
      function describe(a, prefix) {
        if (!rxjs.isObservable(a)) return;
        lanes.push(a.__pgChain ? { ref: a.__pgChain.chain } : { label: (prefix ? prefix + ': ' : '') + sourceLabel(a) });
      }
      function isPlain(a) { return a && typeof a === 'object' && !rxjs.isObservable(a) && Object.getPrototypeOf(a) === Object.prototype; }
      args.forEach(function (a) {
        if (Array.isArray(a)) a.forEach(function (x) { describe(x); });
        else if (isPlain(a)) Object.keys(a).forEach(function (k) { describe(a[k], k); });
        else describe(a);
      });
      var label = name + (args.length ? "(…)" : "()"); // its inputs are drawn just above
      lanes.push({ label: label });
      var labels = lanes.map(function (l) { return l.ref ? null : l.label; });
      var inner = innerDepth > 0;
      var key = (inner ? 'inner:' : '') + 'comb:' + name + ':' + lanes.map(function (l) { return l.ref ? '#' + l.ref : inner ? generic(l.label) : l.label; }).join('|');
      var info = chainFor(key, labels, function () {
        if (chainSeq >= MAX_CHAINS) return null;
        var id = ++chainSeq;
        chainLanes[id] = lanes.length;
        emit({ k: 'chain', chain: id, lanes: lanes, inputs: lanes.length - 1 });
        return { chain: id, first: 0, opsFrom: 0 };
      });
      if (!info) return fn.apply(this, args);
      // 2. Run the combination with a probe on every input and on the output
      var lane = 0;
      function wrap(a) {
        if (!rxjs.isObservable(a)) return a;
        var i = lane++;
        return a.__pgChain ? a : origPipe.call(a, probe(info.chain, i));
      }
      var mapped = args.map(function (a) {
        if (Array.isArray(a)) return a.map(wrap);
        if (isPlain(a)) { var o = {}; Object.keys(a).forEach(function (k) { o[k] = wrap(a[k]); }); return o; }
        return wrap(a);
      });
      var out = origPipe.call(fn.apply(this, mapped), probe(info.chain, lanes.length - 1));
      out.__pgLabel = label;
      out.__pgChain = { chain: info.chain, lane: lanes.length - 1 };
      return out;
    };
  }
  /**
   * Subscribing straight to a source, without pipe() (interval(1000).subscribe(…), a Subject…):
   * one lane per subscription. RxJS subscribes internally with Subscriber objects, so only the
   * subscriptions written by the user are drawn.
   */
  rxjs.Observable.prototype.subscribe = function (observer) {
    // The user subscribes to a traced pipe (RxJS subscribes with Subscriber objects): its
    // diagram holds the result, so it goes first
    if (tracing && this.__pgChain && !(observer instanceof rxjs.Subscriber)) emit({ k: 'sub', chain: this.__pgChain.chain });
    var own = tracing && !this.__pgChain && !this.__pgNoTrace && !(observer instanceof rxjs.Subscriber);
    var known = own && (this.__pgLabel || this instanceof rxjs.Subject || this.constructor === rxjs.Observable);
    if (!known) return origSubscribe.apply(this, arguments);
    var direct = this.__pgDirect;
    var label = sourceLabel(this) === 'source$' ? 'Observable' : sourceLabel(this);
    if (!direct) {
      if (chainSeq >= MAX_CHAINS) return origSubscribe.apply(this, arguments);
      direct = this.__pgDirect = { chain: ++chainSeq, lanes: 1 };
      chainLanes[direct.chain] = 1;
      emit({ k: 'chain', chain: direct.chain, lanes: [{ label: label }] });
      emit({ k: 'sub', chain: direct.chain });
    } else {
      // Every subscription is a lane of its own: cold sources start again, Subjects share
      direct.lanes++;
      chainLanes[direct.chain]++;
      emit({ k: 'lanes', chain: direct.chain, labels: [label + ' #' + direct.lanes] });
    }
    var watched = origPipe.call(this, probe(direct.chain, direct.lanes - 1, true));
    watched.__pgNoTrace = true;
    return watched.subscribe.apply(watched, arguments);
  };

  function traceModule(mod) {
    var out = {};
    Object.keys(mod).forEach(function (k) {
      var v = mod[k];
      out[k] = typeof v !== 'function' || !/^[a-z]/.test(k) ? v : COMBINATORS[k] ? combinator(k, v) : tagged(k, v);
    });
    return out;
  }

  // --- Finished: nothing left that could emit (timers, requests, animation frames) ---------
  var pending = 0, timers = {}, idleTimer = 0, idleSent = false;
  function busy(delta) {
    pending += delta;
    if (idleTimer) _clearTimeout(idleTimer);
    idleTimer = _setTimeout(checkIdle, 300);
  }
  function checkIdle() {
    idleTimer = 0;
    if (pending > 0 || idleSent) return;
    idleSent = true;
    flush();
    send('idle');
  }
  function watchPendingWork() {
    window.setTimeout = function (fn, ms) {
      if (typeof fn !== 'function') return _setTimeout.apply(window, arguments);
      var rest = Array.prototype.slice.call(arguments, 2);
      var id = _setTimeout(function () {
        try { fn.apply(window, rest); } finally { if (timers[id]) { delete timers[id]; busy(-1); } }
      }, ms);
      timers[id] = 1; busy(1);
      return id;
    };
    window.clearTimeout = function (id) { if (timers[id]) { delete timers[id]; busy(-1); } _clearTimeout(id); };
    window.setInterval = function () { var id = _setInterval.apply(window, arguments); timers[id] = 1; busy(1); return id; };
    window.clearInterval = function (id) { if (timers[id]) { delete timers[id]; busy(-1); } _clearInterval(id); };
    var send0 = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.send = function () {
      busy(1);
      this.addEventListener('loadend', function () { busy(-1); }, { once: true });
      return send0.apply(this, arguments);
    };
    if (window.fetch) {
      var fetch0 = window.fetch.bind(window);
      window.fetch = function () {
        busy(1);
        return fetch0.apply(null, arguments).then(
          function (r) { busy(-1); return r; },
          function (e) { busy(-1); throw e; }
        );
      };
    }
    if (window.requestAnimationFrame) {
      var raf0 = window.requestAnimationFrame.bind(window), caf0 = window.cancelAnimationFrame.bind(window), frames = {};
      window.requestAnimationFrame = function (cb) {
        var id = raf0(function (t) { try { cb(t); } finally { if (frames[id]) { delete frames[id]; busy(-1); } } });
        frames[id] = 1; busy(1);
        return id;
      };
      window.cancelAnimationFrame = function (id) { if (frames[id]) { delete frames[id]; busy(-1); } caf0(id); };
    }
  }

  var started = Date.now();
  var clock = document.getElementById('clock');
  setInterval(function () {
    var s = Math.floor((Date.now() - started) / 1000);
    clock.textContent = String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
  }, 1000);

  // The controls the visitor uses are drawn by the page (a frame out of sight would have its
  // timers slowed down): what they do there is replayed here, on these invisible copies, so
  // the code reads them as usual (fromEvent(document.getElementById('btn'), 'click')…)
  function replay(m) {
    var el = document.getElementById(m.id);
    if (!el) return;
    if (m.event === 'click') el.click();
    else if (m.event === 'input') {
      el.value = m.value;
      el.dispatchEvent(new Event('input', { bubbles: true }));
    } else el.dispatchEvent(new KeyboardEvent(m.event, { key: m.key, code: m.code, bubbles: true, cancelable: true }));
  }

  // A box the code moves: the page draws it, so it gets where the box is and how visible
  Array.prototype.forEach.call(document.querySelectorAll('.box'), function (box) {
    new MutationObserver(function () {
      send('box', { id: box.id, transform: box.style.transform, opacity: box.style.opacity });
    }).observe(box, { attributes: true, attributeFilter: ['style'] });
  });

  window.addEventListener('message', function (e) {
    if (e.source !== host || !e.data || e.data.tag !== TAG) return;
    if (e.data.type === 'control') return replay(e.data);
    if (e.data.type !== 'run') return;
    tracing = !!e.data.trace;
    t0 = performance.now();
    if (tracing) {
      active = {
        rxjs: traceModule(rxjs),
        'rxjs/operators': traceModule(rxjs.operators),
        'rxjs/ajax': traceModule(rxjs.ajax),
        'rxjs/fetch': traceModule(rxjs.fetch),
        'rxjs/webSocket': rxjs.webSocket,
      };
      watchPendingWork();
    }
    try {
      var module = { exports: {} };
      new Function('require', 'exports', 'module', 'userService', e.data.code)(require, module.exports, module, userService);
    } catch (err) {
      reportError(err);
    }
    // Synchronous code may already be done
    if (tracing) busy(0);
  });

  send('ready');
})();
`;

const STYLES = `
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  html { overflow: hidden; }
  html, body { margin: 0; background: transparent; color: #f5f2f0; font: 14px/1.5 system-ui, -apple-system, 'Segoe UI', sans-serif; }
  .ui { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; padding: 14px 16px 6px; }
  .ui:empty { display: none; }
  .btn { min-height: 38px; padding: 8px 18px; border: 0; border-radius: 999px; font: 600 14px system-ui, sans-serif; color: #2f2630; cursor: pointer; transition: transform .12s ease, box-shadow .2s ease; }
  .btn:active { transform: scale(.96); }
  .btn--primary { background: #f299fb; }
  .btn--primary:hover { box-shadow: 0 0 0 1px rgba(242,153,251,.3), 0 8px 26px -8px rgba(242,153,251,.7); }
  .btn--secondary { background: #a3feff; }
  .btn--secondary:hover { box-shadow: 0 0 0 1px rgba(163,254,255,.3), 0 8px 26px -8px rgba(163,254,255,.7); }
  .btn:focus-visible, .input:focus-visible { outline: 2px solid #a3feff; outline-offset: 2px; }
  .input { flex: 1; min-width: 220px; padding: 10px 14px; border: 1px solid rgba(242,153,251,.35); border-radius: 10px; background: rgba(245,242,240,.05); color: #f5f2f0; font: 14px system-ui, sans-serif; }
  .track { position: relative; width: 100%; max-width: 300px; height: 60px; border: 1px dashed rgba(163,254,255,.35); border-radius: 12px; }
  .box { position: absolute; left: 8px; top: 8px; width: 44px; height: 44px; border-radius: 10px; background: linear-gradient(135deg, #f299fb, #a3feff); box-shadow: 0 0 24px rgba(242,153,251,.6); }
  .status { display: flex; align-items: center; gap: 8px; padding: 8px 16px 10px; font: 12px ui-monospace, Menlo, monospace; color: rgba(245,242,240,.6); }
  .pulse { width: 8px; height: 8px; border-radius: 50%; background: #8dffb5; box-shadow: 0 0 0 0 rgba(141,255,181,.6); animation: pulse 1.6s infinite; }
  .status__helpers { margin-left: auto; opacity: .7; }
  @keyframes pulse { 70% { box-shadow: 0 0 0 8px rgba(141,255,181,0); } 100% { box-shadow: 0 0 0 0 rgba(141,255,181,0); } }
`;

export function buildSrcdoc(rxjsUrl: string, ui: UiControl[], labels: SandboxLabels): string {
  return `<!doctype html><html><head><meta charset="utf-8"><style>${STYLES}</style>
<script src="${rxjsUrl}"></script></head><body>
<div class="ui">${renderUi(ui, labels)}</div>
<div class="status"><span class="pulse"></span><span>${escapeHtml(labels.running)}</span><span id="clock">00:00</span><span class="status__helpers">${escapeHtml(labels.helpers)}</span></div>
<script>${RUNTIME}</script></body></html>`;
}

/** Runs user code inside a throw-away, cross-origin sandboxed iframe. */
export class Sandbox {
  private frame?: HTMLIFrameElement;
  private pendingCode?: string;
  private pendingTrace = false;

  private readonly listener = (event: MessageEvent) => {
    const frame = this.frame;
    if (!frame || event.source !== frame.contentWindow) return;
    const data = event.data as { tag?: string; type?: string; payload?: unknown };
    if (data?.tag !== MESSAGE_TAG) return;
    if (data.type === 'ready' && this.pendingCode !== undefined) {
      this.handlers.onStart?.();
      frame.contentWindow?.postMessage(
        { tag: MESSAGE_TAG, type: 'run', code: this.pendingCode, trace: this.pendingTrace },
        '*',
      );
      this.pendingCode = undefined;
    } else if (data.type === 'log') {
      const { level, text, t } = data.payload as { level: LogLevel; text: string; t?: number };
      this.handlers.onLog(level, text, t);
    } else if (data.type === 'box') {
      const { id, transform, opacity } = data.payload as BoxStyle & { id: string };
      this.handlers.onBox?.(String(id), { transform: String(transform), opacity: String(opacity) });
    } else if (data.type === 'trace' && Array.isArray(data.payload)) {
      this.handlers.onTrace?.(data.payload as TraceItem[]);
    } else if (data.type === 'idle') {
      this.handlers.onIdle?.();
    }
  };

  constructor(
    private readonly host: HTMLElement,
    private readonly handlers: SandboxHandlers,
  ) {
    window.addEventListener('message', this.listener);
  }

  get running(): boolean {
    return !!this.frame;
  }

  /** Runs the code; with `trace`, the sandbox also reports live marble data. */
  run(code: string, ui: UiControl[], labels: SandboxLabels, trace = false): void {
    this.stop();
    const frame = document.createElement('iframe');
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.setAttribute('title', 'RxJS sandbox');
    frame.setAttribute('referrerpolicy', 'no-referrer');
    frame.className = 'sandbox-frame';
    // Out of sight but always inside the viewport: Chrome slows the timers of a cross-origin
    // frame it considers hidden (clipped or scrolled away) to one per second, and pauses its
    // animation frames, so interval(300) would tick every second. Its controls are drawn by
    // the page (see control), which the visitor can scroll freely. Not fully transparent:
    // at opacity 0 Chrome also slows its animation frames (animationFrames ran at ~1/9).
    frame.style.cssText =
      'position:fixed;left:0;bottom:0;width:1px;height:1px;border:0;opacity:0.01;pointer-events:none';
    frame.setAttribute('aria-hidden', 'true');
    frame.tabIndex = -1;
    frame.srcdoc = buildSrcdoc(`${location.origin}/vendor/rxjs.umd.min.js`, ui, labels);
    this.pendingCode = code;
    this.pendingTrace = trace;
    this.frame = frame;
    this.host.appendChild(frame);
  }

  /** Replays on the sandbox what the visitor did on a control of the page. */
  control(id: string, event: ControlEvent): void {
    this.frame?.contentWindow?.postMessage(
      { tag: MESSAGE_TAG, type: 'control', id, ...event },
      '*',
    );
  }

  stop(): void {
    this.frame?.remove();
    this.frame = undefined;
    this.pendingCode = undefined;
  }

  destroy(): void {
    this.stop();
    window.removeEventListener('message', this.listener);
  }
}
