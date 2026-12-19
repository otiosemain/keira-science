/* Keira Study — shared progress sync (Google sign-in + Firebase Realtime Database)
   + lightweight daily activity, active-study-time, star ledger, and radar logging.
   Works offline: every page keeps progress in localStorage under "ks:<subject>:<key>".
   This file adds optional cloud sync and loads hub-ux.js for shared Stars & Next-up cues. */
(function () {
  'use strict';
  var CFG = {
    apiKey: 'AIzaSyAufSynGj9GfZfYTGM23cq2ESdKlienaSw',
    authDomain: 'keira-study-19aa6.firebaseapp.com',
    databaseURL: 'https://keira-study-19aa6-default-rtdb.asia-southeast1.firebasedatabase.app',
    projectId: 'keira-study-19aa6',
    storageBucket: 'keira-study-19aa6.firebasestorage.app',
    messagingSenderId: '244133783793',
    appId: '1:244133783793:web:0a8e4502cca2877d682150'
  };
  var SDK = 'https://www.gstatic.com/firebasejs/13.4.0/';
  var SITE = 'https://otiosemain.github.io/keira-science/';
  var PFX = 'ks:', META = 'ks:_';            // data keys start with ks:<subject>:, meta keys with ks:_
  var SELF_SRC = (document.currentScript && document.currentScript.src) || '';
  var LS; try { LS = window.localStorage; LS.getItem('x'); } catch (e) { LS = null; }
  var KS = window.KS = window.KS || {};
  KS.state = 'off'; KS.user = null;
  var loadedAt = Date.now(), interacted = false;
  ['pointerdown', 'keydown'].forEach(function (ev) { addEventListener(ev, function () { interacted = true; }, { once: true, capture: true }); });

  // ---- Malaysia date helper (Asia/Kuala_Lumpur, permanent UTC+8) ----
  function mytDate(ts) {
    var d = new Date((ts == null ? Date.now() : ts) + 8 * 3600000);
    return d.getUTCFullYear() + '-' + ('0' + (d.getUTCMonth() + 1)).slice(-2) + '-' + ('0' + d.getUTCDate()).slice(-2);
  }
  KS.mytDate = mytDate;

  if (!LS) return;
  var proto = Storage.prototype, rawSet = proto.setItem, rawRemove = proto.removeItem;
  function isData(k) { return typeof k === 'string' && k.indexOf(PFX) === 0 && k.indexOf(META) !== 0; }
  function tsMap() { try { return JSON.parse(LS.getItem('ks:_ts') || '{}'); } catch (e) { return {}; } }
  function setTs(k, t) { var m = tsMap(); m[k] = t; rawSet.call(LS, 'ks:_ts', JSON.stringify(m)); }
  function getDevId() {
    var id = LS.getItem('ks:_dev');
    if (!id) { id = 'd' + Math.random().toString(36).slice(2, 10); rawSet.call(LS, 'ks:_dev', id); }
    return id;
  }
  KS.getDevId = getDevId;

  // ---- track every local change to ks:* keys ----
  var pending = {}, timer = null, fb = null, inHook = false;
  proto.setItem = function (k, v) {
    var prev = this === LS ? LS.getItem(k) : null;
    rawSet.call(this, k, v);
    if (this === LS && isData(k)) {
      setTs(k, Date.now());
      pending[k] = 1;
      schedule();
      if (!inHook && k.indexOf('ks:log:') !== 0 && k !== 'ks:hub:stars') {
        inHook = true;
        try { onSubjectWrite(k, prev, String(v)); } catch (e) {}
        inHook = false;
      }
      try { window.dispatchEvent(new CustomEvent('ks-local-change', { detail: { key: k } })); } catch (e) {}
    }
  };
  proto.removeItem = function (k) {
    rawRemove.call(this, k);
    if (this === LS && isData(k)) {
      setTs(k, Date.now());
      pending[k] = 1;
      schedule();
      try { window.dispatchEvent(new CustomEvent('ks-local-change', { detail: { key: k } })); } catch (e) {}
    }
  };
  function schedule() { if (!fb || !KS.user) return; clearTimeout(timer); timer = setTimeout(flush, 1500); }
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') { flushActiveTime(); flush(); }
  });
  window.addEventListener('pagehide', function () { flushActiveTime(); flush(); });

  // ---- cloud path encoding: users/{uid}/kv/{subject}/{key} = {v, t} ----
  function enc(s) { return s.replace(/[.#$\[\]\/%]/g, function (c) { return '%' + c.charCodeAt(0).toString(16).toUpperCase(); }); }
  function dec(s) { return s.replace(/%([0-9A-F]{2})/g, function (_, h) { return String.fromCharCode(parseInt(h, 16)); }); }
  function split(k) { var r = k.slice(PFX.length), i = r.indexOf(':'); return i < 0 ? null : [r.slice(0, i), r.slice(i + 1)]; }
  function cloudPath(k) { var p = split(k); return p ? enc(p[0]) + '/' + enc(p[1]) : null; }

  function flush() {
    if (!fb || !KS.user) return;
    clearTimeout(timer);
    var keys = Object.keys(pending); if (!keys.length) return;
    pending = {};
    var upd = {}, ts = tsMap();
    keys.forEach(function (k) {
      var p = cloudPath(k); if (!p) return;
      var v = LS.getItem(k);
      upd[p] = v === null ? null : { v: v, t: ts[k] || Date.now() };
    });
    fb.update(fb.ref(fb.db, 'users/' + KS.user.uid + '/kv'), upd).then(function () { setUI('on'); })
      .catch(function (e) { keys.forEach(function (k) { pending[k] = 1; }); setUI('err', e); });
  }

  // ---- merge rules ----
  function J(s, d) { try { var x = JSON.parse(s); return x == null ? d : x; } catch (e) { return d; } }
  function attemptKey(a) { return JSON.stringify(a); }
  function mergeAttempts(a, b, cap) {
    var seen = {}, out = [];
    a.concat(b).forEach(function (x) { if (x && typeof x === 'object') { var id = attemptKey(x); if (!seen[id]) { seen[id] = 1; out.push(x); } } });
    out.sort(function (x, y) { var tx = x.ts || Date.parse(x.d || 0) || 0, ty = y.ts || Date.parse(y.d || 0) || 0; return tx - ty; });
    var pct = function (x) { return x.p != null ? x.p : (x.n ? 100 * x.s / x.n : 0); };
    var best = out.reduce(function (m, x) { return !m || pct(x) > pct(m) ? x : m; }, null);
    var tail = out.slice(-cap);
    if (best && tail.indexOf(best) < 0) tail.unshift(best);     // never lose the best score
    return tail;
  }

  // ---- merge rules for NEW Phase 1 keys (ks:hub:stars, ks:log:daily, ks:log:radar) ----
  function mergeStars(lv, cv) {
    var A = J(lv, {}), B = J(cv, {});
    if (!A || typeof A !== 'object') A = {};
    if (!B || typeof B !== 'object') B = {};
    var out = { v: 1, s: {} };
    var subjs = {};
    Object.keys(A.s || {}).concat(Object.keys(B.s || {})).forEach(function (k) { subjs[k] = 1; });
    Object.keys(subjs).forEach(function (subj) {
      var a = (A.s && A.s[subj]) || {}, b = (B.s && B.s[subj]) || {}, o = { learn: {}, notes: {}, cards10: {}, quiz: {}, exam: {}, mistakesCleared: 0 };
      ['learn', 'notes', 'cards10'].forEach(function (f) {
        var fa = a[f] || {}, fb2 = b[f] || {};
        Object.keys(fa).concat(Object.keys(fb2)).forEach(function (u) {
          o[f][u] = Math.max(+fa[u] || 0, +fb2[u] || 0);
        });
      });
      ['quiz', 'exam'].forEach(function (f) {
        var fa = a[f] || {}, fb2 = b[f] || {};
        Object.keys(fa).concat(Object.keys(fb2)).forEach(function (id) {
          o[f][id] = Math.max(+fa[id] || 0, +fb2[id] || 0);
        });
      });
      o.mistakesCleared = Math.max(+a.mistakesCleared || 0, +b.mistakesCleared || 0);
      out.s[subj] = o;
    });
    return JSON.stringify(out);
  }

  function mergeDailyLog(lv, cv) {
    var A = J(lv, {}), B = J(cv, {});
    if (!A || typeof A !== 'object') A = {};
    if (!B || typeof B !== 'object') B = {};
    var dates = {};
    Object.keys(A).concat(Object.keys(B)).forEach(function (d) { if (/^\d{4}-\d{2}-\d{2}$/.test(d)) dates[d] = 1; });
    var sorted = Object.keys(dates).sort().slice(-90);
    var out = {};
    sorted.forEach(function (d) {
      var a = A[d] || {}, b = B[d] || {};
      var secDev = {};
      var ad = a.secDev || {}, bd = b.secDev || {};
      Object.keys(ad).concat(Object.keys(bd)).forEach(function (dev) {
        var x = ad[dev] || {}, y = bd[dev] || {}, m = {};
        Object.keys(x).concat(Object.keys(y)).forEach(function (s) { m[s] = Math.max(+x[s] || 0, +y[s] || 0); });
        secDev[dev] = m;
      });
      var sec = {};
      if (Object.keys(secDev).length) {
        Object.keys(secDev).forEach(function (dev) {
          Object.keys(secDev[dev]).forEach(function (s) { sec[s] = (sec[s] || 0) + secDev[dev][s]; });
        });
      }
      var as = a.sec || {}, bs = b.sec || {};
      Object.keys(as).concat(Object.keys(bs)).forEach(function (s) {
        sec[s] = Math.max(sec[s] || 0, +as[s] || 0, +bs[s] || 0);
      });
      function unionList(la, lb, keyFn, cap) {
        var seen = {}, res = [];
        (Array.isArray(la) ? la : []).concat(Array.isArray(lb) ? lb : []).forEach(function (it) {
          if (!it || typeof it !== 'object') return;
          var id = keyFn(it);
          if (!seen[id]) { seen[id] = 1; res.push(it); }
        });
        res.sort(function (x, y) { return (+x.ts || 0) - (+y.ts || 0); });
        return res.slice(-cap);
      }
      var items = unionList(a.items, b.items, function (x) { return [x.s, x.u, x.t, x.k, x.ts].join('|'); }, 200);
      var scores = unionList(a.scores, b.scores, function (x) { return [x.s, x.u, x.k, x.sc, x.n, x.ts].join('|'); }, 100);
      out[d] = {
        sec: sec,
        secDev: secDev,
        stars: Math.max(+a.stars || 0, +b.stars || 0),
        items: items,
        scores: scores
      };
    });
    return JSON.stringify(out);
  }

  function mergeRadar(lv, cv) {
    var A = J(lv, {}), B = J(cv, {});
    if (!A || typeof A !== 'object') A = {};
    if (!B || typeof B !== 'object') B = {};
    var out = { dev: {}, s: {} };
    var ad = A.dev || {}, bd = B.dev || {};
    var devs = {};
    Object.keys(ad).concat(Object.keys(bd)).forEach(function (d) { devs[d] = 1; });
    Object.keys(devs).forEach(function (dev) {
      var x = ad[dev] || {}, y = bd[dev] || {}, dm = {};
      Object.keys(x).concat(Object.keys(y)).forEach(function (subj) {
        var xs = x[subj] || {}, ys = y[subj] || {}, sm = { obj: { ok: 0, tot: 0 }, struct: { ok: 0, tot: 0 }, units: {} };
        ['obj', 'struct'].forEach(function (qt) {
          var qx = xs[qt] || {}, qy = ys[qt] || {};
          sm[qt] = { ok: Math.max(+qx.ok || 0, +qy.ok || 0), tot: Math.max(+qx.tot || 0, +qy.tot || 0) };
        });
        var xu = xs.units || {}, yu = ys.units || {};
        Object.keys(xu).concat(Object.keys(yu)).forEach(function (u) {
          var ux = xu[u] || {}, uy = yu[u] || {};
          sm.units[u] = {
            obj: { ok: Math.max(+(ux.obj && ux.obj.ok) || 0, +(uy.obj && uy.obj.ok) || 0), tot: Math.max(+(ux.obj && ux.obj.tot) || 0, +(uy.obj && uy.obj.tot) || 0) },
            struct: { ok: Math.max(+(ux.struct && ux.struct.ok) || 0, +(uy.struct && uy.struct.ok) || 0), tot: Math.max(+(ux.struct && ux.struct.tot) || 0, +(uy.struct && uy.struct.tot) || 0) }
          };
        });
        dm[subj] = sm;
      });
      out.dev[dev] = dm;
    });
    // Aggregate across devices into out.s for easy reading
    Object.keys(out.dev).forEach(function (dev) {
      var dm = out.dev[dev];
      Object.keys(dm).forEach(function (subj) {
        if (!out.s[subj]) out.s[subj] = { obj: { ok: 0, tot: 0 }, struct: { ok: 0, tot: 0 }, units: {} };
        var dst = out.s[subj], src = dm[subj];
        dst.obj.ok += src.obj.ok; dst.obj.tot += src.obj.tot;
        dst.struct.ok += src.struct.ok; dst.struct.tot += src.struct.tot;
        Object.keys(src.units || {}).forEach(function (u) {
          if (!dst.units[u]) dst.units[u] = { obj: { ok: 0, tot: 0 }, struct: { ok: 0, tot: 0 } };
          dst.units[u].obj.ok += src.units[u].obj.ok; dst.units[u].obj.tot += src.units[u].obj.tot;
          dst.units[u].struct.ok += src.units[u].struct.ok; dst.units[u].struct.tot += src.units[u].struct.tot;
        });
      });
    });
    return JSON.stringify(out);
  }

  // ---- Speaking Corner (ks:speaking:sNNN:aN answer records): field-level merge so neither side is ever lost ----
  function speakMergeAnswer(lv, lt, cv, ct) {
    var A = J(lv, null), B = J(cv, null);
    if (!A || typeof A !== 'object' || Array.isArray(A)) return cv; if (!B || typeof B !== 'object' || Array.isArray(B)) return lv;
    var ta = +A.ts || lt || 0, tb = +B.ts || ct || 0, newer = ta >= tb ? A : B, o = {}, k;
    for (k in (ta >= tb ? B : A)) o[k] = (ta >= tb ? B : A)[k];
    for (k in newer) o[k] = newer[k];
    function items(f, ft) {
      var va = A[f] || {}, vb = B[f] || {}, ma = A[ft] || {}, mb = B[ft] || {}, out = {}, outt = {}, seen = {};
      Object.keys(va).concat(Object.keys(vb)).forEach(function (i) {
        if (seen[i]) return; seen[i] = 1;
        var x = +ma[i] || ta, y = +mb[i] || tb;
        if (!(i in vb) || ((i in va) && x >= y)) { out[i] = va[i]; outt[i] = x; } else { out[i] = vb[i]; outt[i] = y; }
      });
      o[f] = out; o[ft] = outt;
    }
    items('b', 'bt'); items('c', 'ct');
    o.done = !!(A.done || B.done);
    if ('solved' in A || 'solved' in B) o.solved = !!(A.solved || B.solved);
    if ('tries' in A || 'tries' in B) o.tries = Math.max(+A.tries || 0, +B.tries || 0);
    var sa = A.r && A.r.score != null ? +A.r.score : -1, sb = B.r && B.r.score != null ? +B.r.score : -1;
    o.r = sa < 0 && sb < 0 ? (newer.r || null) : (sa > sb ? A.r : sb > sa ? B.r : newer.r);
    var best = Math.max(+A.best || -1, +B.best || -1, sa, sb); if (best >= 0) o.best = best;
    o.ts = Math.max(ta, tb);
    return JSON.stringify(o);
  }
  function speakMerge(sub, lv, lt, cv, ct) {
    if (/^s\d+:a\d+$/.test(sub)) return speakMergeAnswer(lv, lt, cv, ct);
    return null;                                    // -read maps (days, badges) and runs-quiz use the general union rules below
  }
  // returns merged string value (or null if both missing)
  function mergeValue(key, lv, lt, cv, ct) {
    if (lv == null) return cv; if (cv == null) return lv; if (lv === cv) return lv;
    if (key === 'ks:hub:stars') return mergeStars(lv, cv);
    if (key === 'ks:log:daily') return mergeDailyLog(lv, cv);
    if (key === 'ks:log:radar') return mergeRadar(lv, cv);
    var sub = split(key) ? split(key)[1] : key, newerLocal = lt >= ct;
    if (key.indexOf(PFX + 'speaking:') === 0) { var sm = speakMerge(sub, lv, lt, cv, ct); if (sm != null) return sm; }
    if (sub === 'mistakes' || /-xb$/.test(sub)) {  // my-mistakes list / explain-it-back notes: per item, the newer entry (t) wins
      var ma = J(lv, {}), mb = J(cv, {}), mo = {};
      Object.keys(ma).concat(Object.keys(mb)).forEach(function (k) { var x = ma[k], y = mb[k]; mo[k] = !x ? y : !y ? x : ((+y.t || 0) > (+x.t || 0) ? y : x); });
      return JSON.stringify(mo);
    }
    if (/-(read|learn)$/.test(sub) || sub === 'drills') {  // lessons/sections/drills done: union
      var a = J(lv, {}), b = J(cv, {}), o = {};
      Object.keys(a).concat(Object.keys(b)).forEach(function (k) { o[k] = !!(a[k] || b[k]); });
      return JSON.stringify(o);
    }
    if (/-lchk$/.test(sub)) {                      // learn check-questions: max (correct anywhere stays correct)
      var a2 = J(lv, {}), b2 = J(cv, {}), o2 = {};
      Object.keys(a2).concat(Object.keys(b2)).forEach(function (k) { o2[k] = Math.max(+a2[k] || 0, +b2[k] || 0); });
      return JSON.stringify(o2);
    }
    if (/-quiz$/.test(sub)) return JSON.stringify(mergeAttempts(J(lv, []), J(cv, []), 30));
    if (/^exam-/.test(sub)) return JSON.stringify(mergeAttempts(J(lv, []), J(cv, []), 20));
    if (/-cards$/.test(sub)) {                     // flashcards: newer side wins per card; a reset ({}) wins outright
      var nw = J(newerLocal ? lv : cv, {}), od = J(newerLocal ? cv : lv, {});
      if (!Object.keys(nw).length) return '{}';
      var o3 = {}; Object.keys(od).forEach(function (k) { o3[k] = od[k]; }); Object.keys(nw).forEach(function (k) { o3[k] = nw[k]; });
      return JSON.stringify(o3);
    }
    if (/-wrong$/.test(sub)) {                     // quiz questions to review: union, so a question missed on either device is never lost
      var w1 = J(lv, []), w2 = J(cv, []);
      if (Array.isArray(w1) && Array.isArray(w2)) { var wo = w1.slice(); w2.forEach(function (x) { if (wo.indexOf(x) < 0) wo.push(x); }); return JSON.stringify(wo); }
    }
    return newerLocal ? lv : cv;                   // totals (tot-*), anything else: newest wins
  }
  KS._mergeValue = mergeValue;                   // exposed for tests
  KS.speakMerge = function (key, lv, cv) { return mergeValue(key, lv, 0, cv, 0); };

  // ---- Lightweight daily activity + radar + active-study-time logger ----
  function readDaily() { return J(LS.getItem('ks:log:daily'), {}); }
  function writeDaily(log) {
    var keys = Object.keys(log).filter(function (d) { return /^\d{4}-\d{2}-\d{2}$/.test(d); }).sort().slice(-90);
    var trimmed = {}; keys.forEach(function (d) { trimmed[d] = log[d]; });
    LS.setItem('ks:log:daily', JSON.stringify(trimmed));
  }
  function ensureDay(log, d) {
    if (!log[d]) log[d] = { sec: {}, secDev: {}, stars: 0, items: [], scores: [] };
    if (!log[d].sec) log[d].sec = {};
    if (!log[d].secDev) log[d].secDev = {};
    if (!Array.isArray(log[d].items)) log[d].items = [];
    if (!Array.isArray(log[d].scores)) log[d].scores = [];
    return log[d];
  }

  function logDailyItem(item, nowTs) {
    var ts = nowTs || Date.now(), d = mytDate(ts);
    var log = readDaily(), day = ensureDay(log, d);
    item.ts = item.ts || ts;
    day.items.push(item);
    if (day.items.length > 200) day.items = day.items.slice(-200);
    writeDaily(log);
  }
  function logDailyScore(sc, nowTs) {
    var ts = nowTs || Date.now(), d = mytDate(ts);
    var log = readDaily(), day = ensureDay(log, d);
    sc.ts = sc.ts || ts;
    day.scores.push(sc);
    if (day.scores.length > 100) day.scores = day.scores.slice(-100);
    writeDaily(log);
  }
  function addDailyStars(delta, nowTs) {
    if (!(delta > 0)) return;
    var ts = nowTs || Date.now(), d = mytDate(ts);
    var log = readDaily(), day = ensureDay(log, d);
    day.stars = (+day.stars || 0) + delta;
    writeDaily(log);
  }
  KS.addDailyStars = addDailyStars;

  function logRadarHit(subj, unitId, qtype, ok) {
    if (!subj || (qtype !== 'obj' && qtype !== 'struct')) return;
    var r = J(LS.getItem('ks:log:radar'), { dev: {}, s: {} });
    if (!r.dev) r.dev = {};
    var dev = getDevId();
    if (!r.dev[dev]) r.dev[dev] = {};
    if (!r.dev[dev][subj]) r.dev[dev][subj] = { obj: { ok: 0, tot: 0 }, struct: { ok: 0, tot: 0 }, units: {} };
    var sd = r.dev[dev][subj];
    sd[qtype].tot++; if (ok) sd[qtype].ok++;
    if (unitId) {
      if (!sd.units[unitId]) sd.units[unitId] = { obj: { ok: 0, tot: 0 }, struct: { ok: 0, tot: 0 } };
      sd.units[unitId][qtype].tot++; if (ok) sd.units[unitId][qtype].ok++;
    }
    // Recompute aggregate r.s
    r.s = {};
    Object.keys(r.dev).forEach(function (dv) {
      Object.keys(r.dev[dv]).forEach(function (s) {
        if (!r.s[s]) r.s[s] = { obj: { ok: 0, tot: 0 }, struct: { ok: 0, tot: 0 }, units: {} };
        var src = r.dev[dv][s], dst = r.s[s];
        dst.obj.ok += src.obj.ok; dst.obj.tot += src.obj.tot;
        dst.struct.ok += src.struct.ok; dst.struct.tot += src.struct.tot;
        Object.keys(src.units || {}).forEach(function (u) {
          if (!dst.units[u]) dst.units[u] = { obj: { ok: 0, tot: 0 }, struct: { ok: 0, tot: 0 } };
          dst.units[u].obj.ok += src.units[u].obj.ok; dst.units[u].obj.tot += src.units[u].obj.tot;
          dst.units[u].struct.ok += src.units[u].struct.ok; dst.units[u].struct.tot += src.units[u].struct.tot;
        });
      });
    });
    LS.setItem('ks:log:radar', JSON.stringify(r));
  }
  KS.logRadarHit = logRadarHit;

  // Automatically log completions & scores when existing subject keys are written
  function onSubjectWrite(k, prevStr, nextStr) {
    var p = split(k); if (!p) return;
    var subj = p[0], sub = p[1];
    if (!subj || subj === 'hub' || subj === 'log' || subj === 'speaking' || subj.charAt(0) === '_') return;
    var m;
    if ((m = sub.match(/^unit-([^-]+)-learn$/))) {
      var prev = J(prevStr, {}), next = J(nextStr, {});
      Object.keys(next).forEach(function (lk) {
        if (next[lk] && !prev[lk]) logDailyItem({ s: subj, u: m[1], t: 'learn', k: lk });
      });
    } else if ((m = sub.match(/^unit-([^-]+)-read$/))) {
      var prevR = J(prevStr, {}), nextR = J(nextStr, {});
      Object.keys(nextR).forEach(function (rk) {
        if (nextR[rk] && !prevR[rk]) logDailyItem({ s: subj, u: m[1], t: 'notes', k: rk });
      });
    } else if ((m = sub.match(/^unit-([^-]+)-quiz$/))) {
      var prevQ = J(prevStr, []), nextQ = J(nextStr, []);
      if (Array.isArray(nextQ) && nextQ.length > (Array.isArray(prevQ) ? prevQ.length : 0)) {
        var last = nextQ[nextQ.length - 1];
        if (last && last.n) {
          var pct = Math.round(100 * last.s / last.n);
          logDailyItem({ s: subj, u: m[1], t: 'quiz', p: pct, sc: last.s, n: last.n, ts: last.ts });
          logDailyScore({ s: subj, u: m[1], k: 'quiz', sc: last.s, n: last.n, p: pct, ts: last.ts });
        }
      }
    } else if ((m = sub.match(/^exam-(.+)$/))) {
      var prevE = J(prevStr, []), nextE = J(nextStr, []);
      if (Array.isArray(nextE) && nextE.length > (Array.isArray(prevE) ? prevE.length : 0)) {
        var lastE = nextE[nextE.length - 1];
        if (lastE && lastE.n) {
          var pctE = lastE.p != null ? lastE.p : Math.round(100 * lastE.t / lastE.n);
          logDailyItem({ s: subj, u: m[1], t: 'exam', p: pctE, sc: lastE.t, n: lastE.n, ts: lastE.ts });
          logDailyScore({ s: subj, u: m[1], k: 'exam', sc: lastE.t, n: lastE.n, p: pctE, ts: lastE.ts });
        }
      }
    } else if (sub === 'mistakes') {
      var prevM = J(prevStr, {}), nextM = J(nextStr, {});
      Object.keys(nextM).forEach(function (qid) {
        if (nextM[qid] && nextM[qid].d && !(prevM[qid] && prevM[qid].d)) {
          logDailyItem({ s: subj, u: (nextM[qid].s || ''), t: 'mistake-clear', k: qid });
        }
      });
    } else if (sub === 'drills') {
      var prevD = J(prevStr, {}), nextD = J(nextStr, {});
      Object.keys(nextD).forEach(function (did) {
        if (nextD[did] && !prevD[did]) logDailyItem({ s: subj, u: '', t: 'drill', k: did });
      });
    }
  }

  // ---- Active study time tracker (ticks ONLY when visible AND interacted within last 60s) ----
  var IDLE_MS = 60000;
  var lastInteract = Date.now(), pendingSec = 0, pendingDate = mytDate();
  function markActive(now) { lastInteract = now == null ? Date.now() : now; }
  ['pointerdown', 'click', 'keydown', 'scroll', 'touchstart', 'input'].forEach(function (ev) {
    window.addEventListener(ev, function () { markActive(); }, { passive: true, capture: true });
  });
  function detectSubjectFromPath() {
    var segs = (location.pathname || '').split('/').filter(Boolean);
    for (var i = segs.length - 1; i >= 0; i--) {
      var seg = segs[i];
      if (/\.html?$/i.test(seg)) continue;
      if (seg === 'keira-science' || seg === 'hub' || seg === 'log' || seg === 'relay') continue;
      return seg.toLowerCase();
    }
    return null;
  }
  function currentStudySubject() {
    var s = window.KS_SUBJECT;
    if (s && s !== 'hub' && s !== 'log' && s.charAt(0) !== '_') return s;
    return detectSubjectFromPath();
  }
  KS.detectSubject = currentStudySubject;
  function timerTick(now) {
    var s = currentStudySubject(); if (!s) return false;
    var t = now == null ? Date.now() : now;
    if (document.visibilityState !== 'visible') return false;
    if (t - lastInteract > IDLE_MS) return false;
    var d = mytDate(t);
    if (d !== pendingDate && pendingSec > 0) flushActiveTime();
    pendingDate = d;
    pendingSec += 1;
    if (pendingSec >= 15) flushActiveTime();
    return true;
  }
  function flushActiveTime() {
    var s = currentStudySubject();
    if (!s || pendingSec <= 0) return;
    var add = pendingSec, d = pendingDate;
    pendingSec = 0;
    var log = readDaily(), day = ensureDay(log, d), dev = getDevId();
    if (!day.secDev[dev]) day.secDev[dev] = {};
    day.secDev[dev][s] = (+day.secDev[dev][s] || 0) + add;
    var sum = 0;
    Object.keys(day.secDev).forEach(function (dv) { sum += (+(day.secDev[dv] && day.secDev[dv][s]) || 0); });
    day.sec[s] = Math.max(+day.sec[s] || 0, sum);
    writeDaily(log);
  }
  setInterval(function () { timerTick(); }, 1000);
  KS._timer = { tick: timerTick, markActive: markActive, flush: flushActiveTime, getPending: function () { return pendingSec; }, IDLE_MS: IDLE_MS };

  function pullAndMerge() {
    return fb.get(fb.ref(fb.db, 'users/' + KS.user.uid + '/kv')).then(function (snap) {
      var cloud = snap.val() || {}, ts = tsMap(), all = {}, changedLocal = [], upd = {};
      Object.keys(cloud).forEach(function (s) {
        var o = cloud[s] || {}; Object.keys(o).forEach(function (k) { all[PFX + dec(s) + ':' + dec(k)] = o[k]; });
      });
      for (var i = 0; i < LS.length; i++) { var k = LS.key(i); if (isData(k) && !(k in all)) all[k] = null; }
      Object.keys(all).forEach(function (k) {
        var c = all[k], lv = LS.getItem(k), lt = ts[k] || 0, cv = c ? c.v : null, ct = c ? (c.t || 0) : 0;
        var m = mergeValue(k, lv, lt, cv, ct);
        if (m == null) return;
        var t = Math.max(lt, ct, 1);
        if (m !== lv) { rawSet.call(LS, k, m); ts[k] = t; changedLocal.push(k); }
        if (m !== cv) upd[cloudPath(k)] = { v: m, t: m === lv ? (lt || t) : t };
      });
      rawSet.call(LS, 'ks:_ts', JSON.stringify(ts));
      var w = Object.keys(upd).length ? fb.update(fb.ref(fb.db, 'users/' + KS.user.uid + '/kv'), upd) : Promise.resolve();
      return w.then(function () { return changedLocal; });
    });
  }

  function afterSync(changed) {
    setUI('on');
    try { window.dispatchEvent(new CustomEvent('ks-synced', { detail: { changed: changed } })); } catch (e) {}
    if (!changed.length || window.KS_NO_RELOAD) return;
    var flag = 'ks-reloaded:' + location.pathname;
    if (!interacted && Date.now() - loadedAt < 10000 && !sessionStorage.getItem(flag)) {
      try { sessionStorage.setItem(flag, '1'); } catch (e) {}
      location.reload();
    } else banner();
  }

  // ---- Firebase lazy loading ----
  var loading = null, signingIn = false;
  function loadFirebase() {
    if (loading) return loading;
    loading = Promise.all([import(SDK + 'firebase-app.js'), import(SDK + 'firebase-auth.js'), import(SDK + 'firebase-database.js')])
      .then(function (m) {
        var app = m[0].initializeApp(CFG), auth = m[1].getAuth(app);
        fb = { A: m[1], D: m[2], auth: auth, db: m[2].getDatabase(app), ref: m[2].ref, get: m[2].get, update: m[2].update };
        m[1].onAuthStateChanged(auth, function (u) {
          KS.user = u;
          if (u) {
            rawSet.call(LS, 'ks:_auth', '1');
            setUI('busy');
            pullAndMerge().then(afterSync).then(flush).catch(function (e) { setUI('err', e); });
          } else { rawSet.call(LS, 'ks:_auth', '0'); if (!signingIn) setUI('out'); }
        });
        return fb;
      });
    loading.catch(function () { loading = null; });
    return loading;
  }
  function signIn() {
    setUI('busy'); signingIn = true;
    loadFirebase().then(function () {
      var p = new fb.A.GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' });
      return fb.A.signInWithPopup(fb.auth, p).catch(function (e) {
        var c = e && e.code || '';
        if (/popup-blocked|operation-not-supported/.test(c)) return fb.A.signInWithRedirect(fb.auth, p);
        if (/popup-closed-by-user|cancelled-popup/.test(c)) { setUI('out'); return; }
        throw e;
      });
    }).catch(function (e) { setUI(navigator.onLine === false ? 'offline' : 'err', e); })
      .then(function () { signingIn = false; if (!KS.user && KS.state === 'busy') setUI('out'); });
  }
  function signOut() { flushActiveTime(); flush(); if (fb) fb.A.signOut(fb.auth).then(function () { setUI('out'); }); }
  KS.signIn = signIn; KS.signOut = signOut; KS.flush = flush;
  KS.readPrivate = function (name) {
    if (!fb || !KS.user) return Promise.reject(new Error('signed-out'));
    return fb.get(fb.ref(fb.db, 'users/' + KS.user.uid + '/private/' + enc(name))).then(function (s) { return s.val(); });
  };
  KS.writePrivate = function (name, val) {
    if (!fb || !KS.user) return Promise.reject(new Error('signed-out'));
    var u = {}; u[enc(name)] = val == null ? null : val;
    return fb.update(fb.ref(fb.db, 'users/' + KS.user.uid + '/private'), u);
  };

  // ---- header widget ----
  var box;
  var CSS = '.ks-auth{display:flex;justify-content:flex-end;align-items:center;gap:6px;flex-wrap:wrap;margin:0 0 8px;font-size:13px}' +
    '.ks-auth button,.ks-auth a{font:inherit;font-size:13px;border:0;border-radius:999px;padding:4px 12px;cursor:pointer;background:rgba(255,255,255,.92);color:#234;text-decoration:none}' +
    '.ks-auth .ks-st{background:rgba(255,255,255,.22);color:inherit;border-radius:999px;padding:4px 10px}' +
    '.ks-ban{position:fixed;left:50%;bottom:16px;transform:translateX(-50%);background:#234;color:#fff;border-radius:14px;padding:10px 14px;z-index:99;box-shadow:0 4px 14px rgba(0,0,0,.25);font-size:14px}' +
    '.ks-ban button{margin-left:10px;font:inherit;border:0;border-radius:10px;padding:4px 10px;cursor:pointer}' +
    '@media print{.ks-auth,.ks-ban{display:none}}';
  function el(tag, attrs, text) { var e = document.createElement(tag); for (var a in attrs) e.setAttribute(a, attrs[a]); if (text) e.textContent = text; return e; }
  function setUI(state, err) {
    KS.state = state; if (err) { KS.lastError = String(err && (err.code || err.message) || err); }
    if (!box) return;
    box.innerHTML = '';
    if (state === 'file') {
      box.appendChild(el('a', { href: SITE, target: '_blank', rel: 'noopener', title: '在网上版登录，进度可在不同设备同步 Sign in on the website to sync progress across devices' }, '☁ 网上版可登录同步 Sign in on the website'));
    } else if (state === 'on' || state === 'busy') {
      var n = KS.user ? (KS.user.displayName || KS.user.email || '').split(' ')[0] : '';
      box.appendChild(el('span', { 'class': 'ks-st', title: KS.user ? (KS.user.email || '') : '' }, state === 'busy' ? '⏳ 同步中 Syncing…' : '☁ 已同步 Synced' + (n ? ' · ' + n : '')));
      if (KS.user) { var o = el('button', { type: 'button', 'class': 'ks-out' }, '登出 Sign out'); o.onclick = signOut; box.appendChild(o); }
    } else {
      if (state === 'err') box.appendChild(el('span', { 'class': 'ks-st', title: KS.lastError || '' }, '⚠ 同步失败 Sync failed'));
      if (state === 'offline') box.appendChild(el('span', { 'class': 'ks-st' }, '📴 离线 Offline · 进度存在本机 saved on this device'));
      var b = el('button', { type: 'button', 'class': 'ks-in', title: '登录后进度会存到云端，换设备也能继续 Sign in to keep progress across devices' }, '🔑 用 Google 登录 Sign in with Google');
      b.onclick = signIn; box.appendChild(b);
    }
  }
  function banner() {
    if (document.querySelector('.ks-ban')) return;
    var d = el('div', { 'class': 'ks-ban' }, '☁ 已载入其他设备的进度 Progress from your other devices is loaded.');
    var b = el('button', { type: 'button' }, '刷新 Refresh'); b.onclick = function () { location.reload(); };
    d.appendChild(b); document.body.appendChild(d);
  }
  function loadUx() {
    if (window.__KS_UX_LOADED) return;
    window.__KS_UX_LOADED = true;
    var s = document.createElement('script');
    s.src = SELF_SRC ? SELF_SRC.replace(/sync\.js(\?.*)?$/, 'hub-ux.js$1') : 'hub-ux.js';
    s.defer = true;
    document.head.appendChild(s);
  }
  function init() {
    var st = el('style'); st.textContent = CSS; document.head.appendChild(st);
    var h = document.querySelector('header');
    box = el('div', { 'class': 'ks-auth', id: 'ks-auth' });
    if (h) h.insertBefore(box, h.firstChild); else { box.style.cssText = 'position:fixed;top:6px;right:8px;z-index:50'; document.body.appendChild(box); }
    loadUx();
    if (!/^https?:$/.test(location.protocol)) { setUI('file'); return; }
    if (LS.getItem('ks:_auth') === '1') {
      setUI('busy');
      loadFirebase().catch(function (e) { setUI(navigator.onLine === false ? 'offline' : 'err', e); });
    } else setUI('out');
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
