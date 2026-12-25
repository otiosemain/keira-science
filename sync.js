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
  function isForeign(s) { return /phonics/i.test(String(s || '')); }   // other learners' apps sharing this Firebase project: never read, copied, counted or written
  KS.isForeign = isForeign;
  function isData(k) { if (typeof k !== 'string' || k.indexOf(PFX) !== 0 || k.indexOf(META) === 0) return false; var r = k.slice(PFX.length), i = r.indexOf(':'); return !isForeign(i < 0 ? r : r.slice(0, i)); }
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
    var sorted = Object.keys(dates).sort().slice(-366);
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
    var keys = Object.keys(log).filter(function (d) { return /^\d{4}-\d{2}-\d{2}$/.test(d); }).sort().slice(-366);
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
    if (!subj || subj === 'hub' || subj === 'log' || subj === 'speaking' || subj.charAt(0) === '_' || isForeign(subj)) return;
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
      return /phonics/i.test(seg) ? null : seg.toLowerCase();
    }
    return null;
  }
  function currentStudySubject() {
    var s = window.KS_SUBJECT;
    if (s && s !== 'hub' && s !== 'log' && s.charAt(0) !== '_' && !isForeign(s)) return s;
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
        if (isForeign(dec(s))) return;   // leave other apps' data in the cloud untouched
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
        var app;
        try { app = m[0].getApp('keira'); } catch (e0) { app = m[0].initializeApp(CFG, 'keira'); }
        var A = m[1], auth;
        try {
          auth = A.initializeAuth(app, {
            persistence: [A.indexedDBLocalPersistence, A.browserLocalPersistence],
            popupRedirectResolver: A.browserPopupRedirectResolver
          });
        } catch (e1) { auth = A.getAuth(app); }
        var ready = function () { return auth.authStateReady ? auth.authStateReady().catch(function () {}) : Promise.resolve(); };
        fb = { A: m[1], D: m[2], auth: auth, db: m[2].getDatabase(app), ref: m[2].ref, get: m[2].get, update: m[2].update };
        m[1].onAuthStateChanged(auth, function (u) {
          KS.user = u;
          if (u) {
            rawSet.call(LS, 'ks:_auth', '1');
            setUI('busy');
            pullAndMerge().then(afterSync).then(flush).catch(function (e) { setUI('err', e); });
          } else {
            // A null user before the persisted session is restored is not a sign-out: wait for authStateReady().
            ready().then(function () { if (!auth.currentUser && !signingIn) setUI('out'); });
          }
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
  function signOut() { flushActiveTime(); flush(); if (fb) fb.A.signOut(fb.auth).then(function () { rawSet.call(LS, 'ks:_auth', '0'); setUI('out'); }); }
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
    if (!/^https?:$/.test(location.protocol)) { setUI('file'); return; }
    // Always restore any persisted Firebase session on startup (no ks:_auth gate).
    if (LS.getItem('ks:_auth') === '1') setUI('busy'); else setUI('out');
    loadFirebase().catch(function (e) {
      if (navigator.onLine === false) setUI('offline');
      else if (LS.getItem('ks:_auth') === '1') setUI('err', e);
      else setUI('out');
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();


// ---- Bundled hub-ux.js (shared Stars, Next-up cues, step strip, radar hooks) ----
/* Keira Study — Shared Star Bar, Game-Style Next-Up Cues, Per-Unit Step Strip,
   End-of-Tab Next Buttons, Gentle 3-Mistake Nudge, and Radar Hooks.
   Dynamically discovers subjects from hub DOM, URL path, and ks:<subject>:* keys
   so any future subject added to the hub stays in sync automatically. */
(function () {
  'use strict';
  var LS; try { LS = window.localStorage; LS.getItem('x'); } catch (e) { return; }
  var KS = window.KS = window.KS || {};

  // Optional bilingual labels for known subjects; any brand-new subject falls back cleanly to its slug or hub card title.
  var KNOWN_LABELS = {
    science: { zh: '科学', en: 'Science', ic: '🔬', c: '#2f7fd1' },
    math:    { zh: '数学', en: 'Mathematics', ic: '📐', c: '#e07a2f' },
    chinese: { zh: '华文', en: 'Chinese', ic: '📖', c: '#c84b61' },
    sejarah: { zh: '历史', en: 'History', ic: '🏛️', c: '#7a52a8' },
    english: { zh: '英文', en: 'English', ic: '📘', c: '#2a8f7b' },
    bm:      { zh: '国文', en: 'Bahasa Melayu', ic: '🇲🇾', c: '#2d7a4f' },
    malay:   { zh: '国文', en: 'Bahasa Melayu', ic: '🇲🇾', c: '#2d7a4f' },
    moral:   { zh: '道德', en: 'Moral Education', ic: '💛', c: '#c78a1e' },
    rbt:     { zh: '设计与工艺', en: 'RBT', ic: '🛠️', c: '#5b6d82' }
  };

  // Default unit catalog for the 4 live subjects (future subjects auto-discover from their index.html DOM + localStorage)
  var DEFAULT_UNITS = {
    science: [
      { id: 'U1', file: 'unit01-science-skills.html', exam: 'exam-unit01.html', zh: '单元 1：科学技能', en: 'Unit 1: Scientific Skills', rn: 6, ln: 6, kn: 54 },
      { id: 'U2', file: 'unit02-humans.html', exam: 'exam-unit02.html', zh: '单元 2：人类', en: 'Unit 2: Humans', rn: 4, ln: 4, kn: 54 },
      { id: 'U3', file: 'unit03-animals.html', exam: 'exam-unit03.html', zh: '单元 3：动物', en: 'Unit 3: Animals', rn: 3, ln: 3, kn: 54 },
      { id: 'U4', file: 'unit04-plants.html', exam: 'exam-unit04.html', zh: '单元 4：植物', en: 'Unit 4: Plants', rn: 2, ln: 2, kn: 52 },
      { id: 'U5', file: 'unit05-electricity.html', exam: 'exam-unit05.html', zh: '单元 5：电', en: 'Unit 5: Electricity', rn: 3, ln: 3, kn: 58 },
      { id: 'U6', file: 'unit06-heat.html', exam: 'exam-unit06.html', zh: '单元 6：热', en: 'Unit 6: Heat', rn: 2, ln: 2, kn: 58 },
      { id: 'U7', file: 'unit07-rusting.html', exam: 'exam-unit07.html', zh: '单元 7：生锈', en: 'Unit 7: Rusting', rn: 2, ln: 2, kn: 57 },
      { id: 'U8', file: 'unit08-matter.html', exam: 'exam-unit08.html', zh: '单元 8：物质', en: 'Unit 8: Matter', rn: 2, ln: 2, kn: 57 },
      { id: 'U9', file: 'unit09-moon-and-constellations.html', exam: 'exam-unit09.html', zh: '单元 9：月相和星座', en: 'Unit 9: Moon & Constellations', rn: 2, ln: 2, kn: 57 },
      { id: 'U10', file: 'unit10-machines.html', exam: 'exam-unit10.html', zh: '单元 10：机械', en: 'Unit 10: Machines', rn: 2, ln: 2, kn: 52 }
    ],
    math: [
      { id: 'U1', file: 'unit01-whole-numbers.html', exam: 'exam-unit01.html', zh: '单元 1：整数与运算', en: 'Unit 1: Whole Numbers', rn: 6, ln: 6, kn: 50 },
      { id: 'U2', file: 'unit02-fractions-decimals-percentages.html', exam: 'exam-unit02.html', zh: '单元 2：分数、小数与百分比', en: 'Unit 2: Fractions, Decimals & %', rn: 5, ln: 5, kn: 50 },
      { id: 'U3', file: 'unit03-money.html', exam: 'exam-unit03.html', zh: '单元 3：钱币', en: 'Unit 3: Money', rn: 5, ln: 5, kn: 50 },
      { id: 'U4', file: 'unit04-time.html', exam: 'exam-unit04.html', zh: '单元 4：时间与时刻', en: 'Unit 4: Time', rn: 4, ln: 4, kn: 50 },
      { id: 'U5', file: 'unit05-measurement.html', exam: 'exam-unit05.html', zh: '单元 5：度量衡', en: 'Unit 5: Measurement', rn: 4, ln: 4, kn: 50 },
      { id: 'U6', file: 'unit06-space.html', exam: 'exam-unit06.html', zh: '单元 6：空间', en: 'Unit 6: Space', rn: 5, ln: 5, kn: 50 },
      { id: 'U7', file: 'unit07-coordinates-ratio-proportion.html', exam: 'exam-unit07.html', zh: '单元 7：坐标、比与比例', en: 'Unit 7: Coordinates & Ratio', rn: 4, ln: 4, kn: 50 },
      { id: 'U8', file: 'unit08-data-handling.html', exam: 'exam-unit08.html', zh: '单元 8：数据处理', en: 'Unit 8: Data Handling', rn: 4, ln: 4, kn: 50 }
    ],
    chinese: [
      { id: 'U1', file: 'unit01-growing-up.html', exam: 'exam-unit01.html', zh: '单元 1：蜕变之旅', en: 'Unit 1: Growing Up', rn: 7, ln: 7, kn: 58 },
      { id: 'U2', file: 'unit02-harmony.html', exam: 'exam-unit02.html', zh: '单元 2：和谐之旅', en: 'Unit 2: Harmony', rn: 7, ln: 7, kn: 58 },
      { id: 'U3', file: 'unit03-knowledge.html', exam: 'exam-unit03.html', zh: '单元 3：知性之旅', en: 'Unit 3: Knowledge', rn: 7, ln: 7, kn: 62 },
      { id: 'U4', file: 'unit04-lasting-ideas.html', exam: 'exam-unit04.html', zh: '单元 4：永恒之旅', en: 'Unit 4: Lasting Ideas', rn: 7, ln: 7, kn: 64 },
      { id: 'U5', file: 'unit05-composition.html', exam: 'exam-unit05.html', zh: '单元 5：写作', en: 'Unit 5: Composition', rn: 7, ln: 7, kn: 53 },
      { id: 'U6', file: 'unit06-comprehension.html', exam: 'exam-unit06.html', zh: '单元 6：理解与语文知识', en: 'Unit 6: Comprehension', rn: 8, ln: 8, kn: 64 }
    ],
    sejarah: [
      { id: 'u01', file: 'unit01-monarchy.html', exam: 'exam-unit01.html', zh: '单元 1：君主制度', en: 'Unit 1: The Monarchy', rn: 5, ln: 5, kn: 50 },
      { id: 'u02', file: 'unit02-islam.html', exam: 'exam-unit02.html', zh: '单元 2：伊斯兰教', en: 'Unit 2: Islam', rn: 5, ln: 5, kn: 50 },
      { id: 'u03', file: 'unit03-malay-language.html', exam: 'exam-unit03.html', zh: '单元 3：马来语', en: 'Unit 3: Malay Language', rn: 4, ln: 4, kn: 48 },
      { id: 'u04', file: 'unit04-colonial-rule.html', exam: 'exam-unit04.html', zh: '单元 4：外来势力与殖民统治', en: 'Unit 4: Colonial Rule', rn: 5, ln: 5, kn: 52 },
      { id: 'u05', file: 'unit05-local-heroes.html', exam: 'exam-unit05.html', zh: '单元 5：地方英雄', en: 'Unit 5: Local Heroes', rn: 5, ln: 5, kn: 51 },
      { id: 'u06', file: 'unit06-independence.html', exam: 'exam-unit06.html', zh: '单元 6：国家独立', en: 'Unit 6: Independence', rn: 5, ln: 5, kn: 50 },
      { id: 'u07', file: 'unit07-agong.html', exam: 'exam-unit07.html', zh: '单元 7：国家元首', en: 'Unit 7: Yang di-Pertuan Agong', rn: 5, ln: 5, kn: 50 },
      { id: 'u08', file: 'unit08-coat-of-arms.html', exam: 'exam-unit08.html', zh: '单元 8：国徽', en: 'Unit 8: Coat of Arms', rn: 4, ln: 4, kn: 49 },
      { id: 'u09', file: 'unit09-flag.html', exam: 'exam-unit09.html', zh: '单元 9：国旗', en: 'Unit 9: National Flag', rn: 5, ln: 5, kn: 50 },
      { id: 'u10', file: 'unit10-anthem.html', exam: 'exam-unit10.html', zh: '单元 10：国歌', en: 'Unit 10: National Anthem', rn: 4, ln: 4, kn: 50 },
      { id: 'u11', file: 'unit11-national-language.html', exam: 'exam-unit11.html', zh: '单元 11：国语', en: 'Unit 11: National Language', rn: 4, ln: 4, kn: 50 },
      { id: 'u12', file: 'unit12-hibiscus.html', exam: 'exam-unit12.html', zh: '单元 12：国花', en: 'Unit 12: National Flower', rn: 4, ln: 4, kn: 50 }
    ]
  };

  function J(s, d) { try { var x = JSON.parse(s); return x == null ? d : x; } catch (e) { return d; } }
  function titleCase(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1).replace(/[-_]+/g, ' ') : ''; }
  function isReservedSubj(s) { return !s || s === 'hub' || s === 'log' || s === 'speaking' || s === 'relay' || s.charAt(0) === '_' || /phonics/i.test(s); }

  function detectPage() {
    var path = location.pathname || '';
    var file = path.split('/').pop() || 'index.html';
    var subj = window.KS_SUBJECT;
    if (subj === 'hub') return { kind: 'hub', subj: null, file: file };
    if (!subj && KS.detectSubject) subj = KS.detectSubject();
    if (!subj || isReservedSubj(subj)) {
      if (document.querySelector('.pg[data-s]')) return { kind: 'hub', subj: null, file: file };
      return { kind: 'other', subj: subj || null, file: file };
    }
    if (document.getElementById('learn') && document.getElementById('notes') && document.getElementById('cards') && document.getElementById('quiz')) {
      return { kind: 'unit', subj: subj, file: file };
    }
    if (/^exam-/.test(file) && document.getElementById('pdata')) return { kind: 'exam', subj: subj, file: file };
    if (file === 'index.html' || file === '' || /\/$/.test(path)) return { kind: 'subject-home', subj: subj, file: 'index.html' };
    return { kind: 'subject-page', subj: subj, file: file };
  }

  // ---- Dynamic subject catalog discovery ----
  function readCachedCatalog() { return J(LS.getItem('ks:_catalog'), {}); }
  function saveCachedCatalog(cat) { try { LS.setItem('ks:_catalog', JSON.stringify(cat)); } catch (e) {} }

  function scanHubDomIntoCatalog() {
    var cat = readCachedCatalog(), changed = false;
    document.querySelectorAll('a.subj[href], .subj a[href]').forEach(function (a) {
      var card = a.closest('.subj');
      if (card && card.classList.contains('soon')) return;
      var href = (a.getAttribute('href') || '').replace(/^\.\//, '').replace(/\/+$/, '');
      if (!href || href.indexOf('/') >= 0 || href.indexOf('.') >= 0 || isReservedSubj(href)) return;
      var slug = href.toLowerCase();
      var zhEl = card && card.querySelector('.zh');
      var enEl = card && card.querySelector('.en');
      var zh = zhEl ? zhEl.textContent.replace(/^[^\u4e00-\u9fffA-Za-z0-9]+/, '').trim() : '';
      var en = enEl ? enEl.textContent.trim() : '';
      var prev = cat[slug] || {};
      cat[slug] = {
        zh: zh || prev.zh || (KNOWN_LABELS[slug] && KNOWN_LABELS[slug].zh) || titleCase(slug),
        en: en || prev.en || (KNOWN_LABELS[slug] && KNOWN_LABELS[slug].en) || titleCase(slug),
        ic: (KNOWN_LABELS[slug] && KNOWN_LABELS[slug].ic) || prev.ic || '📚',
        c:  (KNOWN_LABELS[slug] && KNOWN_LABELS[slug].c)  || prev.c  || '#2f7fd1'
      };
      changed = true;
    });
    if (changed) saveCachedCatalog(cat);
    return cat;
  }

  function scanSubjectHomeUnits(subj) {
    if (!subj || isReservedSubj(subj)) return;
    var seen = {}, list = [];
    document.querySelectorAll('a[href^="unit"]').forEach(function (a) {
      var href = (a.getAttribute('href') || '').split('#')[0];
      if (!/^unit\d+[^/]*\.html$/i.test(href) || seen[href]) return;
      seen[href] = 1;
      var numM = href.match(/^unit0*(\d+)/i);
      var num = numM ? parseInt(numM[1], 10) : list.length + 1;
      var txt = (a.textContent || '').replace(/\s+/g, ' ').trim();
      var zhM = txt.match(/单元[^A-Za-z]{0,20}/);
      var enM = txt.match(/Unit\s*\d+[^\u4e00-\u9fff]{0,30}/i);
      list.push({
        id: 'U' + num,
        file: href,
        exam: 'exam-unit' + ('0' + num).slice(-2) + '.html',
        zh: zhM ? zhM[0].trim() : ('单元 ' + num),
        en: enM ? enM[0].trim() : ('Unit ' + num),
        rn: 0, ln: 0, kn: 0
      });
    });
    if (list.length) {
      try { LS.setItem('ks:_units:' + subj, JSON.stringify(list)); } catch (e) {}
    }
  }

  function discoverSubjects() {
    var cat = readCachedCatalog();
    var set = {}, order = [];
    function add(s) {
      if (!s || isReservedSubj(s) || set[s]) return;
      set[s] = 1; order.push(s);
    }
    ['science', 'math', 'chinese', 'sejarah'].forEach(add);
    Object.keys(cat).forEach(add);
    // Discover ANY subject that has ks:<subject>:* keys in localStorage!
    for (var i = 0; i < LS.length; i++) {
      var k = LS.key(i);
      if (!k || k.indexOf('ks:') !== 0 || k.indexOf('ks:_') === 0) continue;
      var r = k.slice(3), idx = r.indexOf(':');
      if (idx > 0) add(r.slice(0, idx).toLowerCase());
    }
    return order.map(function (slug) {
      var c = cat[slug] || KNOWN_LABELS[slug] || {};
      return {
        slug: slug,
        zh: c.zh || titleCase(slug),
        en: c.en || titleCase(slug),
        ic: c.ic || '📚',
        c:  c.c  || '#2f7fd1'
      };
    });
  }

  function getUnitsForSubject(subj) {
    if (DEFAULT_UNITS[subj]) return DEFAULT_UNITS[subj];
    var cached = J(LS.getItem('ks:_units:' + subj), []);
    if (Array.isArray(cached) && cached.length) return cached;
    // Fallback: synthesize from ks:<subj>:unit-<id>-* keys
    var ids = {}, out = [];
    var pfx = 'ks:' + subj + ':unit-';
    for (var i = 0; i < LS.length; i++) {
      var k = LS.key(i);
      if (!k || k.indexOf(pfx) !== 0) continue;
      var rest = k.slice(pfx.length);
      var m = rest.match(/^([^-]+)-(?:learn|read|cards|quiz)$/);
      if (m && !ids[m[1]]) {
        ids[m[1]] = 1;
        out.push({ id: m[1], file: '', exam: '', zh: '单元 ' + m[1], en: 'Unit ' + m[1], rn: 0, ln: 0, kn: 0 });
      }
    }
    return out;
  }

  // ---- Shared Additive, Zero-Penalty Star Computation ----
  // Formula:
  //  +1 per Learn lesson completed
  //  +1 per unit Notes completed (all sections read)
  //  +1 per 10 flashcards mastered
  //  +1 per quiz finished (+1 bonus at 80%+)
  //  +2 per 3 My Mistakes cleared
  //  +2 per exam paper finished (+2 bonus at 80%+)
  function attemptSig(a) {
    if (!a || typeof a !== 'object') return '';
    return String(a.ts || [a.d || '', a.s != null ? a.s : a.t, a.n || '', a.p != null ? a.p : '', a.m || ''].join('|'));
  }

  function computeAndPersistStars() {
    var ledger = J(LS.getItem('ks:hub:stars'), { v: 1, s: {} });
    if (!ledger || typeof ledger !== 'object') ledger = { v: 1, s: {} };
    if (!ledger.s || typeof ledger.s !== 'object') ledger.s = {};

    var prevTotal = sumLedger(ledger).total;
    var subjects = discoverSubjects();
    var changed = false;

    subjects.forEach(function (info) {
      var subj = info.slug;
      var st = ledger.s[subj] || { learn: {}, notes: {}, cards10: {}, quiz: {}, exam: {}, mistakesCleared: 0 };
      ['learn', 'notes', 'cards10', 'quiz', 'exam'].forEach(function (f) { if (!st[f] || typeof st[f] !== 'object') st[f] = {}; });
      st.mistakesCleared = +st.mistakesCleared || 0;

      // Scan all ks:<subj>:* keys dynamically so unknown units/exams are always counted
      var pfx = 'ks:' + subj + ':';
      var units = getUnitsForSubject(subj);
      var unitMap = {};
      units.forEach(function (u) { unitMap[u.id] = u; });

      for (var i = 0; i < LS.length; i++) {
        var k = LS.key(i);
        if (!k || k.indexOf(pfx) !== 0) continue;
        var sub = k.slice(pfx.length), m;

        if ((m = sub.match(/^unit-([^-]+)-learn$/))) {
          var uid = m[1], obj = J(LS.getItem(k), {});
          var cnt = Object.keys(obj).filter(function (x) { return !!obj[x]; }).length;
          if (cnt > (+st.learn[uid] || 0)) { st.learn[uid] = cnt; changed = true; }
        } else if ((m = sub.match(/^unit-([^-]+)-read$/))) {
          var uidR = m[1], objR = J(LS.getItem(k), {});
          var rcnt = Object.keys(objR).filter(function (x) { return !!objR[x]; }).length;
          var tot = J(LS.getItem(pfx + 'tot-' + uidR), null);
          var rn = (tot && tot.rn) || (unitMap[uidR] && unitMap[uidR].rn) || 0;
          if (rn > 0 && rcnt >= rn && (+st.notes[uidR] || 0) < 1) { st.notes[uidR] = 1; changed = true; }
        } else if ((m = sub.match(/^unit-([^-]+)-cards$/))) {
          var uidC = m[1], objC = J(LS.getItem(k), {});
          var known = Object.keys(objC).filter(function (x) { return objC[x] === 1; }).length;
          var batches = Math.floor(known / 10);
          if (batches > (+st.cards10[uidC] || 0)) { st.cards10[uidC] = batches; changed = true; }
        } else if ((m = sub.match(/^unit-([^-]+)-quiz$/))) {
          var uidQ = m[1], arrQ = J(LS.getItem(k), []);
          if (Array.isArray(arrQ)) {
            arrQ.forEach(function (a) {
              if (!a || !a.n) return;
              var pct = Math.round(100 * (+a.s || 0) / (+a.n || 1));
              var earned = pct >= 80 ? 2 : 1;
              var sid = uidQ + ':' + attemptSig(a);
              if (earned > (+st.quiz[sid] || 0)) { st.quiz[sid] = earned; changed = true; }
            });
          }
        } else if ((m = sub.match(/^exam-(.+)$/))) {
          var pid = m[1], arrE = J(LS.getItem(k), []);
          if (Array.isArray(arrE)) {
            arrE.forEach(function (a) {
              if (!a || !a.n) return;
              var pctE = a.p != null ? +a.p : Math.round(100 * (+a.t || 0) / (+a.n || 1));
              var earnedE = pctE >= 80 ? 4 : 2;
              var sidE = pid + ':' + attemptSig(a);
              if (earnedE > (+st.exam[sidE] || 0)) { st.exam[sidE] = earnedE; changed = true; }
            });
          }
        } else if (sub === 'mistakes') {
          var mObj = J(LS.getItem(k), {});
          var cleared = Object.keys(mObj).filter(function (id) { return mObj[id] && mObj[id].d; }).length;
          if (cleared > st.mistakesCleared) { st.mistakesCleared = cleared; changed = true; }
        }
      }
      ledger.s[subj] = st;
    });

    var summary = sumLedger(ledger);
    if (changed || !LS.getItem('ks:hub:stars')) {
      try { LS.setItem('ks:hub:stars', JSON.stringify(ledger)); } catch (e) {}
    }
    var delta = summary.total - prevTotal;
    if (delta > 0 && prevTotal > 0 && KS.addDailyStars) {
      KS.addDailyStars(delta);
    } else if (delta > 0 && prevTotal === 0 && LS.getItem('ks:_stars_init') === '1' && KS.addDailyStars) {
      KS.addDailyStars(delta);
    }
    try { LS.setItem('ks:_stars_init', '1'); } catch (e) {}
    return summary;
  }

  function sumLedger(ledger) {
    var bySubj = {}, total = 0;
    var sMap = (ledger && ledger.s) || {};
    Object.keys(sMap).forEach(function (subj) {
      var st = sMap[subj] || {};
      var sumObj = function (o) { var t = 0; Object.keys(o || {}).forEach(function (k) { t += (+o[k] || 0); }); return t; };
      var learn = sumObj(st.learn);
      var notes = sumObj(st.notes);
      var cards = sumObj(st.cards10);
      var quiz  = sumObj(st.quiz);
      var exam  = sumObj(st.exam);
      var mist  = Math.floor((+st.mistakesCleared || 0) / 3) * 2;
      var subTot = learn + notes + cards + quiz + exam + mist;
      bySubj[subj] = { total: subTot, learn: learn, notes: notes, cards: cards, quiz: quiz, exam: exam, mistakes: mist, mistakesCleared: +st.mistakesCleared || 0 };
      total += subTot;
    });
    return { total: total, bySubj: bySubj };
  }
  KS.computeStars = computeAndPersistStars;

  // ---- Unit step state + Next-up finder ----
  function getUnitProgress(subj, u) {
    var pfx = 'ks:' + subj + ':unit-' + u.id;
    var tot = J(LS.getItem('ks:' + subj + ':tot-' + u.id), null);
    var ln = (tot && tot.ln) || u.ln || 0;
    var rn = (tot && tot.rn) || u.rn || 0;
    var kn = (tot && tot.kn) || u.kn || 0;
    var learnObj = J(LS.getItem(pfx + '-learn'), {});
    var readObj  = J(LS.getItem(pfx + '-read'), {});
    var cardObj  = J(LS.getItem(pfx + '-cards'), {});
    var quizArr  = J(LS.getItem(pfx + '-quiz'), []);
    var drillsObj = J(LS.getItem('ks:' + subj + ':drills'), {});
    var lDone = Object.keys(learnObj).filter(function (k) { return !!learnObj[k]; }).length;
    var rDone = Object.keys(readObj).filter(function (k) { return !!readObj[k]; }).length;
    var cDone = Object.keys(cardObj).filter(function (k) { return cardObj[k] === 1; }).length;
    var qDone = Array.isArray(quizArr) ? quizArr.length : 0;
    var numM = (u.id || '').match(/(\d+)/);
    var uNum = numM ? parseInt(numM[1], 10) : 0;
    var examArr = uNum ? J(LS.getItem('ks:' + subj + ':exam-u' + uNum), []) : [];
    var scoreDone = (Array.isArray(examArr) && examArr.length > 0) || Object.keys(drillsObj).length > 0;

    var steps = {
      learn: ln > 0 ? lDone >= ln : lDone > 0,
      notes: rn > 0 ? rDone >= rn : rDone > 0,
      cards: cDone >= Math.min(10, kn || 10),
      quiz:  qDone > 0,
      score: scoreDone
    };
    var started = lDone > 0 || rDone > 0 || cDone > 0 || qDone > 0;
    var allDone = steps.learn && steps.notes && steps.cards && steps.quiz && steps.score;
    return { lDone: lDone, ln: ln, rDone: rDone, rn: rn, cDone: cDone, kn: kn, qDone: qDone, steps: steps, started: started, allDone: allDone };
  }

  var STEP_META = [
    { id: 'learn', zh: '学习', en: 'Learn', ic: '🎓' },
    { id: 'notes', zh: '笔记', en: 'Notes', ic: '📖' },
    { id: 'cards', zh: '闪卡', en: 'Flashcards', ic: '🃏' },
    { id: 'quiz',  zh: '测验', en: 'Quiz', ic: '✅' },
    { id: 'score', zh: '拿分', en: 'Score', ic: '🎯' }
  ];

  function findNextForSubject(subj, prefixHref) {
    var units = getUnitsForSubject(subj);
    var pfx = prefixHref || '';
    if (!units.length) {
      return { href: pfx + 'index.html', zh: '开始学习', en: 'Start learning', step: 'learn' };
    }
    // Prefer an in-progress unit first, else first unstarted unit
    var candidate = null;
    for (var i = 0; i < units.length; i++) {
      var up = getUnitProgress(subj, units[i]);
      if (up.started && !up.allDone) { candidate = { u: units[i], up: up }; break; }
    }
    if (!candidate) {
      for (var j = 0; j < units.length; j++) {
        var up2 = getUnitProgress(subj, units[j]);
        if (!up2.allDone) { candidate = { u: units[j], up: up2 }; break; }
      }
    }
    if (!candidate) {
      return { href: pfx + 'exam.html', zh: '所有单元已完成！来做模拟试卷', en: 'All units done! Try a Mock Exam', step: 'exam' };
    }
    var step = STEP_META[0];
    for (var k = 0; k < STEP_META.length; k++) {
      if (!candidate.up.steps[STEP_META[k].id]) { step = STEP_META[k]; break; }
    }
    var href = candidate.u.file ? (pfx + candidate.u.file + '#' + step.id) : (pfx + 'index.html');
    return {
      href: href,
      zh: candidate.u.zh + ' · ' + step.ic + ' ' + step.zh,
      en: candidate.u.en + ' · ' + step.en,
      step: step.id,
      unit: candidate.u
    };
  }

  function findMistakesNudge(subjFilter) {
    var subjects = subjFilter ? [{ slug: subjFilter }] : discoverSubjects();
    var best = null;
    subjects.forEach(function (info) {
      var m = J(LS.getItem('ks:' + info.slug + ':mistakes'), {});
      var open = 0, repeat = 0;
      Object.keys(m).forEach(function (id) {
        var x = m[id];
        if (x && !x.d) { open++; if ((+x.w || 0) >= 2) repeat++; }
      });
      if (open > 0 && (!best || repeat > best.repeat || (repeat === best.repeat && open > best.open))) {
        best = { subj: info.slug, open: open, repeat: repeat };
      }
    });
    return best;
  }

  // ---- CSS ----
  var UX_CSS = [
    '.ks-starbar{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;background:linear-gradient(135deg,#fff8dc,#ffefc2);border:2px solid #f2c94c;border-radius:16px;padding:10px 14px;margin:0 0 14px;box-shadow:0 2px 8px rgba(212,160,23,.14);color:#3a2b00;max-width:100%;box-sizing:border-box}',
    '.ks-star-main{display:flex;align-items:center;gap:10px;flex-wrap:wrap;font-weight:700;font-size:17px}',
    '.ks-star-count{font-size:22px;color:var(--color-star,#8a5300)}',
    '.ks-star-sub{font-size:13.5px;font-weight:600;background:rgba(255,255,255,.78);padding:4px 10px;border-radius:999px;color:#5c4300}',
    '.ks-star-help{min-height:44px;min-width:44px;padding:6px 12px;border-radius:12px;border:1.5px solid #e0b43c;background:#fff;color:#5c4300;font:inherit;font-size:13px;font-weight:600;cursor:pointer}',
    '.ks-star-rules{width:100%;font-size:13px;line-height:1.55;background:rgba(255,255,255,.86);border-radius:12px;padding:10px 12px;color:#4a3b10;margin-top:4px}',
    '.ks-nextup{display:flex;align-items:center;justify-content:space-between;gap:12px;background:var(--color-next,#1b7a4e);color:#fff;text-decoration:none;border-radius:16px;padding:14px 16px;margin:0 0 14px;box-shadow:0 4px 12px rgba(31,138,91,.22);min-height:56px;max-width:100%;box-sizing:border-box}',
    '.ks-nextup:hover{background:var(--color-next-hover,#15613e)}',
    '.ks-nextup:focus-visible,.ks-nexttab:focus-visible,.ks-step:focus-visible,.ks-star-help:focus-visible,.ks-nudge:focus-visible{outline:3px solid var(--color-focus,#1f5fa8);outline-offset:3px}',
    '.ks-nextup-l{display:flex;align-items:center;gap:12px;min-width:0}',
    '.ks-nextup-ic{font-size:26px;flex:0 0 auto}',
    '.ks-nextup-txt{min-width:0}',
    '.ks-nextup-tag{font-size:14px;font-weight:700;letter-spacing:.03em;opacity:.92;text-transform:uppercase}',
    '.ks-nextup-zh{font-size:17px;font-weight:700;word-break:break-word}',
    '.ks-nextup-en{font-size:13.5px;opacity:.94;word-break:break-word}',
    '.ks-nextup-go{flex:0 0 auto;background:rgba(255,255,255,.22);padding:8px 14px;border-radius:999px;font-weight:700;font-size:14px;min-height:44px;display:inline-flex;align-items:center}',
    '.ks-nudge{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;background:linear-gradient(135deg,#f3f0ff,#e8f6f3);border:1.5px solid #b8c9e8;border-radius:14px;padding:10px 14px;margin:0 0 14px;color:#283c54;text-decoration:none;min-height:48px;max-width:100%;box-sizing:border-box}',
    '.ks-nudge:hover{filter:brightness(.98)}',
    '.ks-nudge-txt{font-size:14px;line-height:1.45}.ks-nudge-txt b{color:#2f5ea8}',
    '.ks-nudge-pill{background:#fff;border:1.5px solid #8fb2e6;color:#275399;font-weight:700;font-size:13px;padding:6px 12px;border-radius:999px;min-height:44px;display:inline-flex;align-items:center}',
    '.ks-stepstrip{display:flex;align-items:stretch;gap:6px;flex-wrap:wrap;background:#fff;border:1.5px solid #dde6f0;border-radius:14px;padding:8px;margin:0 0 14px;box-shadow:0 2px 6px rgba(0,0,0,.04);max-width:100%;box-sizing:border-box}',
    '.ks-step{flex:1 1 88px;min-height:44px;padding:6px 8px;border-radius:10px;border:1.5px solid #d7e2ee;background:#f7fafd;color:#334;font:inherit;font-size:13px;font-weight:600;cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;line-height:1.25;box-sizing:border-box}',
    '.ks-step .ks-st-en{font-size:13px;font-weight:400;opacity:.82}',
    '.ks-step.done{background:#e7f7ee;border-color:#5bb884;color:#17633a}',
    '.ks-step.cur{border-color:#2f7fd1;box-shadow:0 0 0 2px rgba(47,127,209,.22);background:#edf5ff;color:#184f8f}',
    '.ks-nexttab-wrap{margin:20px 0 6px;display:flex;justify-content:flex-end}',
    '.ks-nexttab{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:48px;padding:10px 18px;border-radius:14px;border:0;background:linear-gradient(135deg,#2f7fd1,#1f8a5b);color:#fff;font:inherit;font-size:15.5px;font-weight:700;cursor:pointer;text-decoration:none;box-shadow:0 3px 10px rgba(47,127,209,.22);max-width:100%;box-sizing:border-box}',
    '@media(max-width:500px){.ks-nextup{flex-direction:column;align-items:stretch}.ks-nextup-go{justify-content:center}.ks-nexttab-wrap{justify-content:stretch}.ks-nexttab{width:100%}}',
    '.ks-nextup-left,.ks-steps-left{font-size:14px;font-weight:600}',
    '.ks-nextup-left{opacity:.95;margin-top:2px}',
    '.ks-steps-left{flex:1 1 100%;color:var(--color-ink-2,#4a5563);padding:0 4px}',
    '@media print{.ks-starbar,.ks-nextup,.ks-nudge,.ks-stepstrip,.ks-nexttab-wrap{display:none}}'
  ].join('');

  function el(tag, attrs, html) {
    var e = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    if (html != null) e.innerHTML = html;
    return e;
  }

  function injectCss() {
    if (document.getElementById('ks-ux-css')) return;
    var s = el('style', { id: 'ks-ux-css' });
    s.textContent = UX_CSS;
    document.head.appendChild(s);
  }

  // ---- Render Star Bar ----
  function renderStarBar(page) {
    var main = document.querySelector('main');
    if (!main) return;
    var summary = computeAndPersistStars();
    var bar = document.getElementById('ks-starbar');
    if (!bar) {
      bar = el('div', { id: 'ks-starbar', 'class': 'ks-starbar', 'data-novoice': '1' });
      main.insertBefore(bar, main.firstChild);
    }
    var subInfo = null;
    if (page.subj) {
      var list = discoverSubjects();
      for (var i = 0; i < list.length; i++) if (list[i].slug === page.subj) subInfo = list[i];
    }
    var subStars = page.subj && summary.bySubj[page.subj] ? summary.bySubj[page.subj].total : 0;
    var rulesOpen = bar.dataset.open === '1';
    bar.innerHTML =
      '<div class="ks-star-main">' +
        '<span>⭐ <span class="ks-star-count">' + summary.total + '</span> 颗星 Stars</span>' +
        (subInfo ? '<span class="ks-star-sub">' + subInfo.ic + ' ' + subInfo.zh + ' ' + subInfo.en + ': ⭐ ' + subStars + '</span>' : '') +
      '</div>' +
      '<button type="button" class="ks-star-help" aria-expanded="' + (rulesOpen ? 'true' : 'false') + '">✨ 怎么赚星 How to earn</button>' +
      '<div class="ks-star-rules"' + (rulesOpen ? '' : ' hidden') + '>' +
        '<b>星星只加不减！Stars only go up — wrong answers never lose stars:</b><br>' +
        '• 🎓 每学完 1 课 Learn lesson: <b>+1 ⭐</b> · 📖 每读完 1 单元笔记 Unit Notes: <b>+1 ⭐</b> · 🃏 每记住 10 张闪卡 10 flashcards: <b>+1 ⭐</b><br>' +
        '• ✅ 每完成 1 次测验 Quiz: <b>+1 ⭐</b>（80%+ 再加 <b>+1 ⭐</b>） · 🌟 每清除 3 道错题 3 mistakes cleared: <b>+2 ⭐</b> · 📝 每完成 1 份试卷 Exam paper: <b>+2 ⭐</b>（80%+ 再加 <b>+2 ⭐</b>）' +
      '</div>';
    bar.querySelector('.ks-star-help').onclick = function () {
      bar.dataset.open = bar.dataset.open === '1' ? '0' : '1';
      renderStarBar(page);
    };
  }

  // ---- Remaining steps (read-only, computed from progress already read; no storage writes) ----
  function stepsLeftInUnit(up) { var n = 0; STEP_META.forEach(function (st) { if (!up.steps[st.id]) n++; }); return n; }
  function unitsLeftInSubject(subj) {
    var left = 0, steps = 0;
    getUnitsForSubject(subj).forEach(function (u) { var up = getUnitProgress(subj, u); if (!up.allDone) { left++; steps += stepsLeftInUnit(up); } });
    return { units: left, steps: steps };
  }
  function leftLine(zh, en) { return '<div class="ks-nextup-left">' + zh + ' · ' + en + '</div>'; }

  // ---- Render Next-Up Card & Gentle 3-Mistake Nudge (Hub & Subject Home) ----
  function renderHomeCues(page) {
    var main = document.querySelector('main');
    if (!main) return;
    var anchor = document.getElementById('ks-starbar');

    // Choose next step
    var next = null;
    if (page.kind === 'subject-home' && page.subj) {
      next = findNextForSubject(page.subj, '');
      var ul = unitsLeftInSubject(page.subj);
      if (ul.units > 0) next.left = leftLine('还剩 ' + ul.units + ' 个单元', ul.units + (ul.units === 1 ? ' unit left' : ' units left'));
      // Hide legacy Sejarah #next so there is strictly ONE obvious Next-up button
      var oldNext = document.getElementById('next');
      if (oldNext && oldNext.tagName === 'A' && oldNext.id !== 'ks-nextup') oldNext.style.display = 'none';
    } else if (page.kind === 'hub') {
      var subjects = discoverSubjects();
      // Prefer a subject with an in-progress unit, else first subject
      var picked = subjects[0];
      for (var i = 0; i < subjects.length; i++) {
        var uList = getUnitsForSubject(subjects[i].slug);
        var hasInProg = uList.some(function (u) { var up = getUnitProgress(subjects[i].slug, u); return up.started && !up.allDone; });
        if (hasInProg) { picked = subjects[i]; break; }
      }
      if (picked) {
        var nxt = findNextForSubject(picked.slug, picked.slug + '/');
        var hl = 0;
        subjects.forEach(function (si) { hl += unitsLeftInSubject(si.slug).units; });
        next = {
          left: hl > 0 ? leftLine('还剩 ' + hl + ' 个单元', hl + (hl === 1 ? ' unit left' : ' units left')) : '',
          href: nxt.href,
          zh: picked.ic + ' ' + picked.zh + ' · ' + nxt.zh,
          en: picked.en + ' · ' + nxt.en
        };
      }
    }

    if (next) {
      var card = document.getElementById('ks-nextup');
      if (!card) {
        card = el('a', { id: 'ks-nextup', 'class': 'ks-nextup', 'data-novoice': '1' });
        if (anchor && anchor.nextSibling) main.insertBefore(card, anchor.nextSibling);
        else main.insertBefore(card, main.firstChild);
      }
      card.setAttribute('href', next.href);
      card.innerHTML =
        '<div class="ks-nextup-l"><span class="ks-nextup-ic">▶️</span>' +
        '<div class="ks-nextup-txt"><div class="ks-nextup-tag">下一步 · Next up</div>' +
        '<div class="ks-nextup-zh">' + next.zh + '</div>' +
        '<div class="ks-nextup-en">' + next.en + '</div>' + (next.left || '') + '</div></div>' +
        '<span class="ks-nextup-go">继续 Go ➜</span>';
    }

    // Gentle 3-mistake nudge (warm, zero red warning badges!)
    var nudgeInfo = findMistakesNudge(page.kind === 'subject-home' ? page.subj : null);
    var nudgeEl = document.getElementById('ks-nudge');
    if (nudgeInfo && (nudgeInfo.repeat >= 1 || nudgeInfo.open >= 3)) {
      if (!nudgeEl) {
        nudgeEl = el('a', { id: 'ks-nudge', 'class': 'ks-nudge', 'data-novoice': '1' });
        var after = document.getElementById('ks-nextup') || anchor;
        if (after && after.nextSibling) main.insertBefore(nudgeEl, after.nextSibling);
        else main.insertBefore(nudgeEl, main.firstChild);
      }
      var href = page.kind === 'hub' ? (nudgeInfo.subj + '/mistakes.html') : 'mistakes.html';
      var cntText = nudgeInfo.repeat >= 1
        ? ('有 ' + nudgeInfo.repeat + ' 道常错题等你拿下')
        : ('错题本有 ' + nudgeInfo.open + ' 道题');
      nudgeEl.setAttribute('href', href);
      nudgeEl.innerHTML =
        '<div class="ks-nudge-txt">🌟 <b>赚额外星星 Bonus stars!</b> ' + cntText + ' — 复习清除 3 道错题就能赚 <b>+2 ⭐</b>！<br>' +
        '<span style="font-size:12.5px;opacity:.88">Clear 3 mistakes in My Mistakes to earn +2 bonus stars. No pressure, take your time!</span></div>' +
        '<span class="ks-nudge-pill">去赚 +2 ⭐ Practise ➜</span>';
    } else if (nudgeEl) {
      nudgeEl.remove();
    }
  }

  // ---- Per-Unit Step Strip & End-of-Tab "Next step ->" Buttons ----
  function currentUnitMeta(subj) {
    var dEl = document.getElementById('data');
    var uid = null, kn = 0;
    if (dEl) {
      var d = J(dEl.textContent, null);
      if (d) { uid = d.id; kn = Array.isArray(d.cards) ? d.cards.length : 0; }
    }
    var ln = document.querySelectorAll('.ld').length;
    var rn = document.querySelectorAll('.rd').length;
    var units = getUnitsForSubject(subj);
    for (var i = 0; i < units.length; i++) {
      if (uid && units[i].id === uid) return { id: uid, file: units[i].file, exam: units[i].exam, zh: units[i].zh, en: units[i].en, ln: ln || units[i].ln, rn: rn || units[i].rn, kn: kn || units[i].kn };
    }
    var numM = (uid || location.pathname).match(/(\d+)/);
    var num = numM ? parseInt(numM[1], 10) : 0;
    return { id: uid || ('U' + num), file: '', exam: num ? ('exam-unit' + ('0' + num).slice(-2) + '.html') : 'exam.html', zh: '', en: '', ln: ln, rn: rn, kn: kn };
  }

  function activeTabId() {
    var on = document.querySelector('nav button.on[data-p]');
    return on ? on.dataset.p : 'learn';
  }

  function goTab(id) {
    var btn = document.querySelector('nav button[data-p="' + id + '"]');
    if (btn) { btn.click(); window.scrollTo({ top: 0, behavior: 'smooth' }); }
  }

  function renderUnitCues(page) {
    var main = document.querySelector('main');
    if (!main) return;
    var u = currentUnitMeta(page.subj);
    var up = getUnitProgress(page.subj, u);
    var cur = activeTabId();

    var strip = document.getElementById('ks-stepstrip');
    if (!strip) {
      strip = el('div', { id: 'ks-stepstrip', 'class': 'ks-stepstrip', 'data-novoice': '1', role: 'navigation', 'aria-label': 'Unit steps' });
      var prog = main.querySelector('.prog');
      if (prog && prog.nextSibling) main.insertBefore(strip, prog.nextSibling);
      else {
        var star = document.getElementById('ks-starbar');
        if (star && star.nextSibling) main.insertBefore(strip, star.nextSibling);
        else main.insertBefore(strip, main.firstChild);
      }
    }

    strip.innerHTML = '';
    var leftN = stepsLeftInUnit(up);
    var leftEl = document.createElement('div');
    leftEl.className = 'ks-steps-left';
    leftEl.textContent = leftN > 0 ? ('还剩 ' + leftN + ' 步 · ' + leftN + (leftN === 1 ? ' step left' : ' steps left')) : '全部完成！ All steps done! ⭐';
    strip.appendChild(leftEl);
    STEP_META.forEach(function (st, idx) {
      var done = !!up.steps[st.id];
      var cls = 'ks-step' + (done ? ' done' : '') + (cur === st.id ? ' cur' : '');
      var b = el('button', { type: 'button', 'class': cls, 'data-step': st.id },
        '<span>' + (done ? '✅ ' : (idx + 1) + '. ') + st.ic + ' ' + st.zh + '</span>' +
        '<span class="ks-st-en">' + st.en + '</span>'
      );
      if (cur === st.id) b.setAttribute('aria-current', 'step');
      b.onclick = function () { goTab(st.id); renderUnitCues(page); };
      strip.appendChild(b);
    });

    // End-of-tab "Next step ->" buttons
    var nextFlow = [
      { pane: 'learn', target: 'notes', zh: '下一步：📖 笔记', en: 'Next step: Notes' },
      { pane: 'notes', target: 'cards', zh: '下一步：🃏 闪卡', en: 'Next step: Flashcards' },
      { pane: 'cards', target: 'quiz',  zh: '下一步：✅ 测验', en: 'Next step: Quiz' },
      { pane: 'quiz',  target: 'score', zh: '下一步：🎯 拿分', en: 'Next step: Score' },
      { pane: 'score', href: u.exam || 'exam.html', zh: '下一步：📝 单元试卷', en: 'Next step: Unit Exam' }
    ];
    // Hide legacy #go-notes to avoid duplicate button at bottom of Learn
    var legacyGo = document.getElementById('go-notes');
    if (legacyGo) legacyGo.style.display = 'none';

    nextFlow.forEach(function (nf) {
      var pane = document.getElementById(nf.pane);
      if (!pane || pane.querySelector('.ks-nexttab-wrap')) return;
      var wrap = el('div', { 'class': 'ks-nexttab-wrap', 'data-novoice': '1' });
      if (nf.href) {
        var a = el('a', { 'class': 'ks-nexttab', href: nf.href }, nf.zh + ' · ' + nf.en + ' ➜');
        wrap.appendChild(a);
      } else {
        var btn = el('button', { type: 'button', 'class': 'ks-nexttab' }, nf.zh + ' · ' + nf.en + ' ➜');
        btn.onclick = function () { goTab(nf.target); renderUnitCues(page); };
        wrap.appendChild(btn);
      }
      pane.appendChild(wrap);
    });
  }

  // ---- Lightweight Radar Capture (MCQ/True-False vs Structured/Keyword) ----
  function wireRadarHooks(page) {
    if (!page.subj || !KS.logRadarHit) return;
    if (page.kind === 'unit') {
      var u = currentUnitMeta(page.subj);
      // Observe quiz answers in #qarea
      var qarea = document.getElementById('qarea');
      if (qarea && !qarea.dataset.ksRadar) {
        qarea.dataset.ksRadar = '1';
        qarea.addEventListener('click', function (ev) {
          var t = ev.target && ev.target.closest ? ev.target.closest('.opt, #chk') : null;
          if (!t) return;
          setTimeout(function () {
            var fb = document.getElementById('fb');
            if (!fb || !fb.classList.contains('show')) return;
            var ok = fb.classList.contains('ok');
            var qnum = qarea.querySelector('.qnum');
            var txt = qnum ? qnum.textContent : '';
            var qt = /(Multiple choice|True \/ False|选择题|对错题)/i.test(txt) ? 'obj' : 'struct';
            KS.logRadarHit(page.subj, u.id, qt, ok);
          }, 0);
        });
      }
      // Observe score-tab data questions (.dq .dop -> obj) and drills (.drill .dbtn -> struct)
      var scorePane = document.getElementById('score');
      if (scorePane && !scorePane.dataset.ksRadar) {
        scorePane.dataset.ksRadar = '1';
        scorePane.addEventListener('click', function (ev) {
          var dop = ev.target && ev.target.closest ? ev.target.closest('.dq .dop') : null;
          if (dop) {
            var dq = dop.closest('.dq');
            var ok = dq && (+dop.dataset.k === +dq.dataset.a);
            KS.logRadarHit(page.subj, u.id, 'obj', !!ok);
          }
        });
      }
    } else if (page.kind === 'exam') {
      var submitBtn = document.getElementById('submit');
      if (submitBtn && !submitBtn.dataset.ksRadar) {
        submitBtn.dataset.ksRadar = '1';
        submitBtn.addEventListener('click', function () {
          setTimeout(function () {
            if (!document.body.classList.contains('done')) return;
            var pEl = document.getElementById('pdata');
            var P = pEl ? J(pEl.textContent, null) : null;
            if (!P) return;
            var uid = P.id || '';
            // Section A (MCQ) -> obj
            document.querySelectorAll('.qa .op.sel').forEach(function (op) {
              KS.logRadarHit(page.subj, uid, 'obj', op.classList.contains('right'));
            });
            // Section B -> tick/true-false = obj, dropdown/matching = struct
            document.querySelectorAll('.tkrow .tb.sel').forEach(function (tb) {
              KS.logRadarHit(page.subj, uid, 'obj', tb.classList.contains('right'));
            });
            document.querySelectorAll('select.bm').forEach(function (sel) {
              if (sel.value !== '') KS.logRadarHit(page.subj, uid, 'struct', sel.classList.contains('right'));
            });
          }, 50);
        });
      }
    }
  }

  // ---- Boot & live refresh ----
  function refresh() {
    var page = detectPage();
    if (page.kind === 'hub') scanHubDomIntoCatalog();
    if (page.kind === 'subject-home' && page.subj) scanSubjectHomeUnits(page.subj);
    if (page.kind === 'hub' || page.subj) {
      injectCss();
      renderStarBar(page);
      if (page.kind === 'hub' || page.kind === 'subject-home') renderHomeCues(page);
      if (page.kind === 'unit') {
        renderUnitCues(page);
        document.querySelectorAll('nav button[data-p]').forEach(function (b) {
          if (!b.dataset.ksStepBound) {
            b.dataset.ksStepBound = '1';
            b.addEventListener('click', function () { setTimeout(function () { renderUnitCues(page); }, 0); });
          }
        });
      }
      wireRadarHooks(page);
    }
  }

  function boot() {
    refresh();
    window.addEventListener('ks-local-change', refresh);
    window.addEventListener('ks-synced', refresh);
    window.addEventListener('storage', refresh);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
