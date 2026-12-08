/* Keira Speaking Corner — shared session engine (s002 onward). A session page defines window.SESSION and loads
   speak.css, coach.js, speak-engine.js. Progress keys (same format as s001): ks:speaking:<id>:a1..aN, :runs-quiz,
   ks:speaking:days-read, ks:speaking:badges-read. Answers merge field-by-field with storage (KS.speakMerge). */
(function () {
'use strict';
var S = window.SESSION; if (!S) return;
var SID = S.id;
function $(s, r) { return (r || document).querySelector(s); }
function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
function K(n) { return 'ks:' + (window.KS_SUBJECT || 'speaking') + ':' + SID + ':' + n; }
function KG(n) { return 'ks:' + (window.KS_SUBJECT || 'speaking') + ':' + n; }
function jget(k, d) { try { var v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } }
function jset(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
function today() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }

/* ---------- speech ---------- */
var SR = window.SpeechRecognition || window.webkitSpeechRecognition; if (typeof SR !== 'function') SR = null;
var TTS = !!window.speechSynthesis && typeof window.SpeechSynthesisUtterance === 'function';
if (!TTS) document.body.classList.add('no-tts'); if (!SR) document.body.classList.add('no-sr');
var slow = false; try { slow = localStorage.getItem('ks:_speak-rate') === 'slow'; } catch (e) {}
var flags = { mic: false, listen: false };
function say(text) {
  if (!TTS) return;
  try { speechSynthesis.cancel(); var u = new SpeechSynthesisUtterance(String(text).replace(/\s+/g, ' ').replace(/_{2,}/g, ' blank '));
    u.lang = 'en-GB'; u.rate = slow ? 0.7 : 0.92; var vs = speechSynthesis.getVoices() || [];
    var v = vs.filter(function (x) { return /^en[-_]GB/i.test(x.lang); })[0] || vs.filter(function (x) { return /^en/i.test(x.lang); })[0]; if (v) u.voice = v;
    speechSynthesis.speak(u); flags.listen = true; } catch (e) {}
}
var curRec = null, curBtn = null;
function stopRec() { try { if (curRec) curRec.stop(); } catch (e) {} }
function mic(btn, ta, msg) {
  if (!SR) return; if (curRec && curBtn === btn) { stopRec(); return; } stopRec();
  var rec; try { rec = new SR(); } catch (e) { msg.textContent = 'The microphone is not available here. You can type instead!'; return; }
  rec.lang = 'en-US'; rec.interimResults = true; rec.continuous = true;
  var base = ta.value, fin = '';
  rec.onstart = function () { btn.classList.add('rec'); btn.textContent = '⏹'; msg.textContent = 'Listening… speak clearly. Tap ⏹ when you finish.'; };
  rec.onresult = function (e) { var itm = ''; for (var i = e.resultIndex; i < e.results.length; i++) { var r = e.results[i]; if (r.isFinal) fin += r[0].transcript + ' '; else itm += r[0].transcript; }
    var sp = (base && !/\s$/.test(base)) ? ' ' : ''; ta.value = (base + sp + fin + itm).replace(/\s+/g, ' ').replace(/^\s+/, ''); ta.dispatchEvent(new Event('input')); flags.mic = true; };
  rec.onerror = function (e) { msg.textContent = (e && (e.error === 'not-allowed' || e.error === 'service-not-allowed')) ? 'Please allow the microphone, or type your answer.' : 'I could not hear that. Try again, or type it!'; };
  rec.onend = function () { btn.classList.remove('rec'); btn.textContent = '🎤'; if (msg.textContent.indexOf('Listening') === 0) msg.textContent = 'Nice! Check your words and fix any mistakes.'; curRec = null; curBtn = null; persist(); };
  curRec = rec; curBtn = btn; try { rec.start(); } catch (e) { curRec = null; curBtn = null; }
}

/* ---------- rule-based analysis (same engine as s001) ---------- */
var CONN = ['because','so','however','first','firstly','next','then','finally','also','but','for example','for instance','after that','in conclusion','that is why',"that's why",'this is why','therefore','although','while','one reason','another reason','as a result','lastly','in the end','to sum up','at last','at first','in addition','even though','instead','suddenly','meanwhile','on the other hand','i understand that','second','secondly','when'];
var ADJ = 'big small tiny huge little brave clever kind gentle shiny bright dark soft loud quiet happy sad proud nervous excited scared afraid worried angry calm cheerful curious friendly funny lovely beautiful amazing wonderful magical magic strong quick slow fast fluffy warm cold cool sweet delicious tasty exciting scary shy lonely lucky special important difficult easy hard fun interesting colourful colorful golden silver creative careful patient helpful smart wise sleepy tired thrilled delighted disappointed embarrassed relieved determined confident joyful glad cute adorable powerful mighty fierce tall young great fantastic awesome gorgeous graceful fearless honest polite energetic peaceful dangerous mysterious secret glowing sparkling super very really extremely safe silly cosy cozy thankful grateful hopeful upset surprised shocked red orange yellow green blue purple pink brown grey gray black white noisy messy tidy bubbly fizzy sticky round square spotty striped furry shiny huge giant enormous ancient sneaky anxious responsible respectful independent hardworking kind-hearted fair useful'.split(' ');
var ADJSET = {}; ADJ.forEach(function (w) { ADJSET[w] = 1; });
var NOTADJ = { finally: 1, firefly: 1, actually: 1, usually: 1, eventually: 1, suddenly: 1, probably: 1, anyway: 1, family: 1, supply: 1, reply: 1, assembly: 1, belly: 1, jelly: 1, butterfly: 1, italy: 1, july: 1, only: 1, early: 1, daily: 1, give: 1, alive: 1, secondly: 1, firstly: 1, lastly: 1 };
function words(t) { return (String(t).replace(/_{2,}/g, ' ').match(/[A-Za-z][A-Za-z'’-]*/g) || []); }
function sentences(t) { var c = String(t).replace(/_{2,}/g, ' ').trim(); if (!c) return []; return c.split(/[.!?]+(?:\s+|$)/).map(function (s) { return s.trim(); }).filter(Boolean); }
function conns(t) { var low = ' ' + String(t).toLowerCase().replace(/[’]/g, "'").replace(/[^a-z' ]/g, ' ').replace(/\s+/g, ' ') + ' ', out = [];
  CONN.forEach(function (c) { if (low.indexOf(' ' + c + ' ') > -1) out.push(c); }); return out; }
function describers(t) { var seen = {}, out = []; words(t).forEach(function (w) { var l = w.toLowerCase().replace(/[’]/g, "'");
  var ok = ADJSET[l] || (l.length >= 6 && !NOTADJ[l] && /(ful|ous|ive|ly)$/.test(l)); if (ok && !seen[l]) { seen[l] = 1; out.push(l); } }); return out; }
function analyse(c, text, boxes) {
  var w = words(text), s = sentences(text), full = s.filter(function (x) { return words(x).length >= 4; }), cn = conns(text), ds = describers(text);
  var start = s.length ? (c.open ? c.open.test(s[0] + ' ') : true) : false, end = s.length ? (c.close ? c.close.test(s[s.length - 1]) : true) : false;
  var struct = c.struct ? !!c.struct(text, boxes, start, end) : (start && end);
  var blanks = /_{2,}/.test(text);
  var crit = [
    { k: 'len', ok: w.length >= c.minW, label: 'Enough words (' + w.length + ', aim for ' + c.minW + '+)', tip: 'Add one more detail so your answer reaches about ' + c.minW + ' words.' },
    { k: 'sent', ok: full.length >= c.minS, label: 'Full sentences (' + full.length + ', aim for ' + c.minS + '+)', tip: 'Try to say it in at least ' + c.minS + ' full sentences. One idea in each sentence, with a full stop at the end.' },
    { k: 'conn', ok: cn.length >= c.minC, label: 'Linking words (' + (cn.length ? cn.join(', ') : 'none yet') + ')', tip: c.tipConn || 'Join your ideas with linking words like “because”, “so” or “for example”.' },
    { k: 'struct', ok: struct, label: c.structLab || 'Clear point at start and end', tip: c.tipStruct },
    { k: 'desc', ok: ds.length >= c.minD, label: 'Describing words (' + (ds.length ? ds.slice(0, 4).join(', ') : 'none yet') + ')', tip: c.tipDesc || 'Add a describing word, like “tiny”, “brave” or “exciting”, to paint a picture for the listener.' }
  ];
  var okN = crit.filter(function (x) { return x.ok; }).length, praise = [];
  if (struct) praise.push(c.goodStruct);
  if (cn.length >= 2) praise.push('Great linking words: ' + cn.slice(0, 4).map(function (x) { return '“' + x + '”'; }).join(', ') + '. They make your ideas easy to follow.');
  else if (cn.length === 1) praise.push('Nice use of “' + cn[0] + '” to link your ideas.');
  if (ds.length) praise.push('Lovely describing word' + (ds.length > 1 ? 's' : '') + ': ' + ds.slice(0, 3).map(function (x) { return '“' + x + '”'; }).join(', ') + '.');
  if (w.length >= c.minW) praise.push('You said ' + w.length + ' words — a good, full answer!');
  if (!praise.length) praise.push('Thank you for trying! Every answer makes your English stronger.');
  var tip = null;
  if (blanks) tip = 'Replace the ______ blanks with your own words, then check again.';
  else { var order = ['struct', 'conn', 'desc', 'sent', 'len']; for (var i = 0; i < order.length; i++) { var cr = crit.filter(function (x) { return x.k === order[i]; })[0]; if (!cr.ok) { tip = cr.tip; break; } } }
  if (!tip) tip = c.nextChallenge || 'Next challenge: say your answer out loud again, smiling, without looking at the screen!';
  return { words: w.length, sents: full.length, conns: cn, desc: ds, start: start, end: end, startLab: c.startLab || 'Clear start', endLab: c.endLab || 'Clear ending', crit: crit, score: okN, pct: okN * 20, praise: praise.slice(0, 2), tip: tip };
}

/* ---------- state ---------- */
var LOAD = Date.now() + '-' + Math.floor(Math.random() * 1e6);
var ST = { choices: {}, done: {}, res: {}, t0: Date.now(), unlocked: {} };
var BOX = {}, BOXACT = {}, BT = {}, CT = {}, LAB = {}, ACT = {};
S.acts.forEach(function (a) { ACT[a.id] = a; });

function persist() {
  S.acts.forEach(function (a) {
    var key = K(a.id), now = Date.now(), mine = { b: {}, bt: {}, c: {}, ct: {}, done: !!ST.done[a.id], ts: now }, any = false;
    a.boxes.forEach(function (bx) { if (BT[bx.id] && BOX[bx.id]) { mine.b[bx.id] = BOX[bx.id].value; mine.bt[bx.id] = BT[bx.id]; any = true; } });
    Object.keys(CT).forEach(function (c) { if (c.indexOf(a.id + '.') === 0 && ST.choices[c] != null) { var n = c.slice(a.id.length + 1); mine.c[n] = ST.choices[c]; mine.ct[n] = CT[c]; any = true; } });
    if (ST.res[a.id]) { var R = ST.res[a.id]; mine.r = { score: R.pct, words: R.words, sents: R.sents, conns: R.conns, desc: R.desc }; any = true; }
    if (!any && !mine.done) return;
    var raw = null; try { raw = localStorage.getItem(key); } catch (e) {}
    var out = (window.KS && KS.speakMerge && raw) ? KS.speakMerge(key, JSON.stringify(mine), raw) : JSON.stringify(raw ? mergeLocal(mine, jget(key, {})) : mine);
    var cmp = function (x) { try { var o = JSON.parse(x); delete o.ts; return JSON.stringify(o); } catch (e) { return x; } };
    if (!raw || cmp(out) !== cmp(raw)) { try { localStorage.setItem(key, out); } catch (e) {} }
  });
}
function mergeLocal(mine, stored) {
  var o = JSON.parse(JSON.stringify(stored || {}));
  ['b', 'c'].forEach(function (f) { o[f] = o[f] || {}; o[f + 't'] = o[f + 't'] || {}; Object.keys(mine[f]).forEach(function (k) { if (!(k in o[f]) || (+mine[f + 't'][k] || 0) >= (+o[f + 't'][k] || +o.ts || 0)) { o[f][k] = mine[f][k]; o[f + 't'][k] = mine[f + 't'][k]; } }); });
  o.done = !!(o.done || mine.done); if (mine.r && (!o.r || mine.r.score >= o.r.score)) o.r = mine.r; var bs = Math.max(+o.best || -1, o.r ? o.r.score : -1); if (bs >= 0) o.best = bs; o.ts = Math.max(+o.ts || 0, mine.ts); return o;
}
var pt = null; function persistSoon() { clearTimeout(pt); pt = setTimeout(persist, 500); }
function markDay() { var d = jget(KG('days-read'), {}), t = today(); if (!d[t]) { d[t] = true; jset(KG('days-read'), d); } }

/* ---------- api for session-specific interactive parts ---------- */
var api = {
  choose: function (actId, name, val) { ST.choices[actId + '.' + name] = val; CT[actId + '.' + name] = Date.now(); persistSoon(); },
  get: function (actId, name) { return ST.choices[actId + '.' + name]; },
  unlock: function (actId) { ST.unlocked[actId] = true; var c = $('#bx-' + actId); if (c) c.classList.remove('hidden'); refill(actId); },
  refill: function (actId) { refill(actId); },
  say: say, esc: esc, $: $, $$: $$
};
function refill(actId) { $$('#bx-' + actId + ' .fld').forEach(function (d) { if (d.fill) d.fill(); }); }

/* ---------- builders ---------- */
function insertAt(ta, txt) {
  var v = ta.value;
  if (!v.trim()) ta.value = txt;
  else { var s = ta.selectionStart, e = ta.selectionEnd;
    if (typeof s === 'number' && document.activeElement === ta && s < v.length) ta.value = v.slice(0, s) + (/\s$/.test(v.slice(0, s)) || /^[,.]/.test(txt) ? '' : ' ') + txt + v.slice(e);
    else ta.value = v.replace(/\s+$/, '') + (/^[,.]/.test(txt) ? '' : ' ') + txt; }
  ta.focus(); ta.dispatchEvent(new Event('input'));
  var p = ta.value.indexOf('___'); if (p > -1 && ta.setSelectionRange) { try { ta.setSelectionRange(p, p + 3); } catch (e) {} }
}
function makeBox(host, a, bx) {
  var d = document.createElement('div'); d.className = 'fld';
  d.innerHTML = '<label for="t_' + bx.id + '">' + esc(bx.label) + (bx.sub ? '<span class="sub">' + esc(bx.sub) + '</span>' : '') + '</label><textarea id="t_' + bx.id + '" rows="' + (bx.rows || 3) + '" placeholder="Type here, or press 🎤 and speak…" autocapitalize="sentences" spellcheck="true"></textarea>' +
    '<div class="chips"></div><div class="tl"><button type="button" class="sp mic" title="Speak your answer" aria-label="Speak your answer">🎤</button><button type="button" class="sp tts" title="Hear my answer" aria-label="Hear my answer read aloud">🔊</button><span class="msg"></span></div>';
  host.appendChild(d);
  var ta = $('textarea', d), cb = $('.chips', d), msg = $('.msg', d);
  BOX[bx.id] = ta; BOXACT[bx.id] = a.id; LAB[bx.id] = bx.short || bx.label;
  d.fill = function () { cb.innerHTML = ''; var list = typeof bx.chips === 'function' ? bx.chips(api) : (bx.chips || []);
    list.forEach(function (c) { var b = document.createElement('button'); b.type = 'button'; b.className = 'chip'; b.textContent = c; b.onclick = function () { insertAt(ta, c); }; cb.appendChild(b); }); };
  d.fill();
  $('.mic', d).onclick = function () { mic(this, ta, msg); };
  $('.tts', d).onclick = function () { if (ta.value.trim()) say(ta.value); else msg.textContent = 'Write or say something first, then I can read it to you!'; };
  ta.addEventListener('input', function () { BT[bx.id] = Date.now(); if (msg.textContent && msg.textContent.indexOf('Listening') !== 0) msg.textContent = ''; persistSoon(); });
}
function textOf(a) { return a.boxes.map(function (bx) { return BOX[bx.id].value.trim(); }).filter(Boolean).join(' '); }
function stars(n) { var s = ''; for (var i = 0; i < 5; i++) s += i < n ? '⭐' : '☆'; return s; }
function renderFB(a, r, quiet) {
  var host = $('#fb-' + a.id);
  host.innerHTML = '<h3>🔎 Your feedback</h3><div class="stars" aria-label="' + r.score + ' out of 5 stars">' + stars(r.score) + '</div>' +
    '<div class="stats"><span class="stat"><b>' + r.words + '</b> words</span><span class="stat"><b>' + r.sents + '</b> full sentences</span><span class="stat"><b>' + r.conns.length + '</b> linking words</span><span class="stat"><b>' + r.desc.length + '</b> describing words</span></div>' +
    '<ul class="crit">' + r.crit.map(function (c) { return '<li>' + (c.ok ? '✅' : '⬜') + ' ' + esc(c.label) + '</li>'; }).join('') + '<li>' + (r.start ? '✅' : '⬜') + ' ' + esc(r.startLab) + '</li><li>' + (r.end ? '✅' : '⬜') + ' ' + esc(r.endLab) + '</li></ul>' +
    r.praise.map(function (p) { return '<div class="praise">🌟 ' + esc(p) + '</div>'; }).join('') + '<div class="tip">💡 <b>Next step:</b> ' + esc(r.tip) + '</div><p style="font-size:17px">You can change your words and press the check button again!</p>';
  host.classList.remove('hidden'); $('#nx-' + a.id).classList.remove('hidden');
  if (!quiet) host.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}
function check(a) {
  var txt = textOf(a), h = $('#fb-' + a.id);
  if (words(txt).length < 3) { h.innerHTML = '<h3>🙂 Let’s try a bit more</h3><p>Write or say a little more first. Tap a starter to help you!</p>'; h.classList.remove('hidden'); return; }
  var r = analyse(a.cfg, txt, a.boxes.map(function (bx) { return BOX[bx.id].value; })); ST.res[a.id] = r; ST.done[a.id] = true;
  markDay(); persist(); renderFB(a, r); paintSteps();
}

/* ---------- page ---------- */
var main = $('main'), N = S.acts.length;
S.acts.forEach(function (a, i) {
  var sec = document.createElement('section'); sec.className = 'act' + (i === 0 ? ' on' : ''); sec.id = 'act' + i;
  sec.innerHTML = '<div class="card"><h2>' + (i + 1) + ' · ' + esc(a.title) + '</h2>' + (a.intro || '') + '</div>' +
    '<div class="card' + (a.gate ? ' hidden' : '') + '" id="bx-' + a.id + '"><h2>' + esc(a.boxTitle || 'Your answer') + '</h2>' + (a.boxIntro ? '<p>' + a.boxIntro + '</p>' : '') + '<div class="boxes"></div>' +
    '<button class="big teal" type="button" data-check="' + a.id + '">✅ Check my answer</button><div class="fb hidden" id="fb-' + a.id + '" aria-live="polite"></div>' +
    '<button class="big nxt hidden" type="button" id="nx-' + a.id + '">' + (i === N - 1 ? 'See my results 🎉' : 'Next activity ▶') + '</button></div>';
  main.appendChild(sec);
  a.boxes.forEach(function (bx) { makeBox($('.boxes', sec), a, bx); });
  $('[data-check]', sec).onclick = function () { check(a); };
  $('#nx-' + a.id, sec).onclick = function () { show(i + 1); };
  $$('[data-say]', sec).forEach(function (b) { b.onclick = function () { var t = $('#' + b.getAttribute('data-say')); say(t ? t.textContent : b.getAttribute('data-say')); }; });
});
var res = document.createElement('section'); res.className = 'act'; res.id = 'act' + N;
res.innerHTML = '<div class="card" id="res"></div><div class="card coach"><h2>📨 Send to Coach</h2><p id="coachstatus">Copy your report and paste it in your chat with your coach.</p>' +
  '<button class="big purple hidden" type="button" id="send">📨 Send to Coach</button><button class="big purple nxt" type="button" id="copy">📋 Copy my report for my coach</button>' +
  '<p id="copymsg" class="hint hidden" aria-live="polite"></p><p style="font-size:17px">If copying does not work, tap inside the box below, select all and copy:</p><textarea id="report" readonly rows="10" aria-label="Report for my coach"></textarea></div>' +
  '<a class="big teal" style="text-align:center;text-decoration:none" href="./">🏠 Back to Speaking Corner</a>';
main.appendChild(res);
$('#slow').onclick = function () { slow = !slow; try { localStorage.setItem('ks:_speak-rate', slow ? 'slow' : 'fast'); } catch (e) {} paintSlow(); };
function paintSlow() { $('#slow').textContent = '🐢 Slow voice: ' + (slow ? 'on' : 'off'); } paintSlow();

var cur = 0;
function paintSteps() {
  var h = $('#steps'); h.innerHTML = '';
  S.acts.concat([{ id: '_res', name: 'Results' }]).forEach(function (a, i) {
    var b = document.createElement('button'); b.type = 'button'; b.textContent = (i + 1) + (i === N ? '🎉' : ''); b.title = a.name; b.setAttribute('aria-label', a.name);
    if (i === cur) b.classList.add('on'); if (ST.done[a.id] || (i === N && ST.done._res)) b.classList.add('ok');
    b.onclick = function () { show(i); }; h.appendChild(b);
  });
}
function show(i) {
  stopRec(); try { if (TTS) speechSynthesis.cancel(); } catch (e) {}
  cur = i; $$('.act').forEach(function (a, j) { a.classList.toggle('on', j === i); });
  if (i === N) results(); paintSteps(); window.scrollTo(0, 0);
}
function total() { return Math.round(S.acts.reduce(function (s, a) { return s + (ST.res[a.id] ? ST.res[a.id].pct : 0); }, 0) / N); }
function badges(t) {
  var all = S.acts.every(function (a) { return ST.done[a.id]; }), b = [], bd = jget(KG('badges-read'), {});
  if (all) b.push(['first', '⭐ First Session']);
  if (flags.mic || bd.brave) b.push(['brave', '🎤 Brave Voice']);
  if (flags.listen || bd.listener) b.push(['listener', '🔊 Good Listener']);
  (S.badges ? S.badges(ST, all, t) : []).forEach(function (x) { b.push(x); });
  if (all && t >= 90) b.push(['perfect', '🏆 Super Speaker']);
  return b;
}
function results() {
  var doneN = S.acts.filter(function (a) { return ST.done[a.id]; }).length, t = total(), el = $('#res'), h = '<h2>🎉 Your results</h2>';
  if (!doneN) { el.innerHTML = h + '<p>You have not checked any answers yet. Go back to an activity and press “Check”!</p>'; $('#report').value = ''; return; }
  h += '<p class="story"><b>Session score: ' + t + '%</b> · ' + doneN + ' of ' + N + ' activities done</p><div class="bar"><i style="width:' + t + '%"></i></div>';
  S.acts.forEach(function (a) { var r = ST.res[a.id]; h += '<div class="sumrow"><span class="nm">' + esc(a.name) + '</span><span class="stars">' + (r ? stars(r.score) : '–') + '</span></div>'; });
  var b = badges(t);
  h += '<h3>🏅 Badges you earned today</h3><div class="badges">' + (b.length ? b.map(function (x) { return '<span class="badge">' + esc(x[1]) + '</span>'; }).join('') : '<span class="pill">Finish all activities to earn badges!</span>') + '</div>';
  if (doneN < N) h += '<p class="hint">Tip: finish the other activities too, then come back here for your full report.</p>';
  el.innerHTML = h;
  var bd = jget(KG('badges-read'), {}), ch = false; b.forEach(function (x) { if (!bd[x[0]]) { bd[x[0]] = true; ch = true; } }); if (ch) jset(KG('badges-read'), bd);
  markDay();
  var runs = jget(K('runs-quiz'), []).filter(function (x) { return x.id !== LOAD; }); runs.push({ ts: Date.now(), d: today(), p: t, n: N, s: doneN, id: LOAD }); jset(K('runs-quiz'), runs);
  $('#report').value = report(t, doneN, b); ST.done._res = true;
}
function report(t, doneN, b) {
  var mins = Math.max(1, Math.round((Date.now() - ST.t0) / 60000));
  var L = ['KEIRA SPEAKING REPORT', 'Session: ' + SID + ' · ' + S.title, 'Date: ' + today() + ' · about ' + mins + ' min on the page', 'Session score: ' + t + '% (' + doneN + '/' + N + ' activities checked)', 'Used the microphone: ' + (flags.mic ? 'yes' : 'no') + ' · Used read-aloud: ' + (flags.listen ? 'yes' : 'no')];
  S.acts.forEach(function (a, i) {
    var r = ST.res[a.id]; L.push('', (i + 1) + ') ' + a.name.toUpperCase() + ' — ' + a.prompt);
    var ex = a.extraReport ? a.extraReport(api) : ''; if (ex) L.push(ex);
    a.boxes.forEach(function (bx) { var v = BOX[bx.id].value.trim(); if (v) L.push((bx.short || bx.label) + ': "' + v.replace(/\s+/g, ' ') + '"'); });
    L.push(r ? ('Auto-score: ' + r.score + '/5 · ' + r.words + ' words · ' + r.sents + ' full sentences · linking words: ' + (r.conns.join(', ') || 'none') + ' · describing words: ' + (r.desc.join(', ') || 'none')) : 'Auto-score: not done yet');
    if (r) L.push('Next-step tip given: ' + r.tip);
  });
  L.push('', 'Badges today: ' + (b.length ? b.map(function (x) { return x[1]; }).join(', ') : 'none yet'));
  return L.join('\n');
}
function payload() {
  var sc = {}, ans = [];
  S.acts.forEach(function (a) {
    a.boxes.forEach(function (bx) { var v = BOX[bx.id].value.trim(); if (v) ans.push({ activity: a.name, part: bx.short || bx.label, prompt: a.prompt, answer: v }); });
    var r = ST.res[a.id]; sc[a.id] = r ? { stars: r.score, pct: r.pct, words: r.words, sentences: r.sents, linking: r.conns, describing: r.desc, tip: r.tip } : null;
  });
  var ch = {}; Object.keys(ST.choices).forEach(function (k) { ch[k] = ST.choices[k]; });
  return { source: 'keira-speaking', session: SID, title: S.title, time: new Date().toString(), prompts: S.acts.map(function (a) { return a.prompt; }), answers: ans, choices: ch, scores: sc, total: total(), report: $('#report').value };
}
if (window.KSCoach) KSCoach.attach({ send: $('#send'), copy: $('#copy'), msg: $('#copymsg'), textarea: $('#report'), status: $('#coachstatus'), getText: function () { return $('#report').value; }, getPayload: payload });

/* ---------- restore, then session-specific setup ---------- */
var any = false;
S.acts.forEach(function (a) {
  var o = jget(K(a.id), null); if (!o) return; any = true;
  Object.keys(o.c || {}).forEach(function (n) { ST.choices[a.id + '.' + n] = o.c[n]; });
  Object.keys(o.b || {}).forEach(function (id) { if (BOX[id]) BOX[id].value = o.b[id]; });
  if (Object.keys(o.b || {}).length || o.done) ST.unlocked[a.id] = true;
});
S.acts.forEach(function (a, i) {
  if (a.setup) { try { a.setup($('#act' + i), api); } catch (e) { if (window.console) console.warn(e); } }
  if (ST.unlocked[a.id]) api.unlock(a.id); else refill(a.id);
  var o = jget(K(a.id), null);
  if (o && o.done) { var txt = textOf(a); if (words(txt).length >= 3) { ST.done[a.id] = true; ST.res[a.id] = analyse(a.cfg, txt, a.boxes.map(function (bx) { return BOX[bx.id].value; })); renderFB(a, ST.res[a.id], true); } }
});
if (any) { var n = document.createElement('p'); n.className = 'hint'; n.textContent = 'Welcome back! Your earlier answers are saved on this device (and in the cloud if you signed in).'; $('#act0 .card').appendChild(n); }
addEventListener('ks-synced', function () {      /* answers merged in from another device: show them in boxes not edited on this page */
  S.acts.forEach(function (a) { var o = jget(K(a.id), null); if (!o) return; Object.keys(o.b || {}).forEach(function (id) { if (BOX[id] && !BT[id]) BOX[id].value = o.b[id]; }); });
});
window.addEventListener('beforeunload', persist);
document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') persist(); });
paintSteps();
window.__show = show; window.__session = { ST: ST, analyse: analyse, api: api };
})();
