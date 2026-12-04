/* Keira study hub — voice player (shared by every subject).
   <script src="../voice.js" data-dir="audio/<page-stem>/" defer></script>
   - Adds a 🔊 button to each study part (Learn / Notes / Flashcards / Quiz / Summary).
   - Plays pre-recorded clips <data-dir><id>-zh.mp3 / <id>-en.mp3, where <id> = hash of the part's spoken text,
     so the same JS that builds the clips (gen/voice_build.py runs KSV.collect() in Chrome) finds them again.
   - No data-dir (offline zip) or a clip that fails to load -> the device voice (speechSynthesis).
   - Prefs: localStorage ks:_voice-mode (zh|en|both), ks:_voice-rate (0.85|1|1.15). ks:_* keys are never synced. */
(function () {
  'use strict';
  var me = document.currentScript;
  var DIR = me && me.getAttribute('data-dir');
  var BASE = DIR ? new URL(DIR, location.href).href : null;
  var LS; try { LS = window.localStorage; } catch (e) { LS = null; }
  function lget(k, d) { try { var v = LS && LS.getItem(k); return v == null ? d : v; } catch (e) { return d; } }
  function lset(k, v) { try { LS && LS.setItem(k, v); } catch (e) {} }

  // ---- which parts get a speaker: [selector, extra skip selector] (a page may set window.KS_VOICE_BLOCKS first) ----
  var BLOCKS = window.KS_VOICE_BLOCKS || [
    ['#learn .hook', '.lans'], ['#learn .lans', ''], ['#learn .chunk', '.lq,.cnum'], ['#learn .lq', '.lfb,.lans'],
    ['#learn .big', ''], ['#learn .sowhat', ''],
    ['#notes .sec:not(.plus)', '.exp,.rem,.dyk,.tblw,.mm,.chips'], ['#notes .exp', ''], ['#notes .rem', ''], ['#notes .dyk', ''],
    ['#notes .mist li', ''], ['#notes .life', ''], ['#notes .wk', ''],
    ['#cards #cf', ''], ['#cards #cb', ''],
    ['#quiz .qbox.q', '.qnum,.opts,.ordpick,.mt,.fb,.hint,.ordans,.qimg,#nq,.tag'], ['#quiz .fb.show', 'b,.stat'],
    ['#summary .sumcols > div', ''],
    // exam-scoring layer (unit 🎯 tab, Learn explain-it-back, skills.html, mistakes.html)
    ['.sbcov', ''], ['.kwi', '.kwsrc'], ['.drill', '.dans,.dbtn,.dun'], ['.dans', ''], ['.dctx', ''], ['.dq', '.dopts,.dfb,.dans,.dres,.dqn,.dbtn,textarea'], ['.dfb', ''],
    ['#learn .xb', '.xbw'], ['#learn .xbm', ''], ['.tinfo', ''], ['.ttpl', ''], ['.tex', ''], ['.ttrap', ''], ['.pacet', '.btn'],
    ['#rv .qbox.q', '.qnum,.opts,.ordpick,.mt,.fb,.hint,.ordans,.qimg,#nq,.tag'], ['#rv .fb.show', 'b,.stat']
  ];
  var SKIP = '.kv-b,.src,.xbadge,.tbadge,.lsrc,.meta,.cimg,svg,figure,.anim,script,style,select,.readrow,.lrv,.rd,.ld,[hidden],.sic,nav';
  var BLOCK_TAGS = /^(DIV|LI|P|H[1-6]|SECTION|OL|UL|TR|TD|TH|TABLE|FIGCAPTION|BR|BUTTON|ARTICLE|HEADER|DT|DD)$/;
  var PREFIX = window.KS_VOICE_PREFIX || { mw: ['错误的想法：', 'Wrong idea: '], mr: ['正确的想法：', 'Right idea: '] };
  var CJK = /[\u3400-\u9fff\uf900-\ufaff]/;
  var UNITS = /^(cm|mm|km|kg|mg|ml|mL|g|m|s|h|min|kHz|Hz|LED|pH|°C|[A-Z0-9]{1,4})$/;

  // ---- text extraction: Chinese stream / English stream ----
  function streamOf(n, root) {  // 'en' | 'zh' | null (outside both)
    for (var e = n.parentNode; e && e !== root.parentNode; e = e.parentNode) {
      if (e.nodeType !== 1 || !e.classList) continue;
      if (e.classList.contains('en')) return 'en';
      if (e.classList.contains('zh')) return 'zh';
    }
    return null;
  }
  function extract(root, extraSkip) {
    var skip = SKIP + (extraSkip ? ',' + extraSkip : '');
    var out = { zh: [''], en: [''] };
    function brk() { if (out.zh[out.zh.length - 1].trim()) out.zh.push(''); if (out.en[out.en.length - 1].trim()) out.en.push(''); }
    function add(lang, t) { out[lang][out[lang].length - 1] += t; }
    (function walk(el) {
      for (var c = el.firstChild; c; c = c.nextSibling) {
        if (c.nodeType === 3) {
          var t = c.nodeValue; if (!t.trim()) { add('zh', ' '); add('en', ' '); continue; }
          var s = streamOf(c, root);
          if (s) add(s, t);
          else if (!CJK.test(t)) { if (/[A-Za-z]/.test(t)) add('en', t); }
          else if (!/[A-Za-z]{2}/.test(t)) add('zh', t);
          else {  // mixed label like "弱答案 Weak answer · 2/3": Chinese words -> zh, English words -> en
            add('zh', t.replace(/[A-Za-z][A-Za-z'’\-]*(?:\s+[A-Za-z][A-Za-z'’\-]*)*/g, function (w) { return UNITS.test(w) ? w : ' '; }));
            add('en', t.replace(/[\u3400-\u9fff\uf900-\ufaff\u3000-\u303f\uff00-\uffef]+/g, ' '));
          }
        } else if (c.nodeType === 1) {
          if (c.matches && c.matches(skip)) continue;
          var cl = c.classList, b = BLOCK_TAGS.test(c.tagName) || (cl && (cl.contains('zh') || cl.contains('en') || cl.contains('term')));
          if (b) brk();
          for (var k in PREFIX) if (cl && cl.contains(k)) { add('zh', PREFIX[k][0]); add('en', PREFIX[k][1]); }
          walk(c); if (b) brk();
        }
      }
    })(root);
    return { zh: join(out.zh, 'zh'), en: join(out.en, 'en') };
  }
  var EMOJI = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{2190}-\u{21FF}\u{2300}-\u{23FF}\u{25A0}-\u{25FF}\u{FE0F}\u{200D}\u{20E3}\u{E0020}-\u{E007F}\u{1F1E6}-\u{1F1FF}\u2705\u274C\u2714\u2718\u2716]/gu;
  function clean(s, lang) {
    s = s.replace(/\*\*/g, '').replace(/[➜➡→⟶⇒]/g, lang === 'zh' ? '，' : ', ').replace(EMOJI, ' ')
      .replace(/📗\s*课本/g, ' ')
      .replace(/[（(]?\s*(?:S\d+|课本|练习册|Textbook|Workbook)\s*(?:p\.?|pp\.?|页)\s*\d+(?:\s*[-–,]\s*\d+)*\s*[)）]?/gi, ' ')
      .replace(/\bS\d{1,2}\b(?:\s*p\.?\s*\d+(?:[-–]\d+)?)?/g, ' ')
      .replace(/\bpp?\.\s?\d+(?:[-–]\d+)?/g, ' ')
      .replace(/_{2,}|＿+|\.{4,}/g, lang === 'zh' ? '（空格）' : ' (blank) ')
      .replace(/[\[\]{}<>#*`|~^=\\]/g, ' ').replace(/([^\d\s])\s*\/\s*(?=[^\d\s])/g, lang === 'zh' ? '$1或' : '$1 or ').replace(/\s*[·•]\s*/g, lang === 'zh' ? '，' : ', ')
      .replace(/\s+/g, ' ').trim();
    if (lang === 'zh') s = s.replace(/([\u3000-\u303f\u3400-\u9fff\uff00-\uffef])\s+(?=[\u3000-\u303f\u3400-\u9fff\uff00-\uffef])/g, '$1');
    s = s.replace(/^[\s,，、.。:：;；!！?？\-–/]+/, '').replace(/\s+([,，.。!！?？;；:：])/g, '$1').replace(/([,，、])\s*(?=[,，.。!！?？;；:：])/g, '');
    return s.trim();
  }
  function join(parts, lang) {
    var r = '', P = /[。！？；：，、.!?;:,…)）"”'’]$/;
    parts.forEach(function (p) {
      p = clean(p, lang); if (!p || !(lang === 'zh' ? CJK.test(p) : /[A-Za-z]/.test(p))) return;
      if (r) r += P.test(r) ? (lang === 'zh' ? '' : ' ') : (lang === 'zh' ? '。' : '. ');
      r += p;
    });
    return r;
  }
  function hash(s) {  // FNV-1a 32-bit -> 7 base36 chars (gen/voice_build.py uses this same function via the page)
    var h = 0x811c9dc5;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    return ('000000' + h.toString(36)).slice(-7);
  }
  function info(el, extraSkip) { var t = extract(el, extraSkip); t.id = hash(t.zh + '\u0001' + t.en); return t; }

  // ---- playback ----
  var mode = lget('ks:_voice-mode', 'both'), rate = parseFloat(lget('ks:_voice-rate', '1')) || 1;
  var audio = null, cur = null, queue = [], token = 0;
  function voiceFor(lang) {
    if (!window.speechSynthesis) return null;
    var vs = speechSynthesis.getVoices() || [], pref = lang === 'zh' ? ['zh-CN', 'zh_CN', 'cmn', 'zh'] : ['en-GB', 'en_GB', 'en-US', 'en_US', 'en'];
    for (var i = 0; i < pref.length; i++) for (var j = 0; j < vs.length; j++) if ((vs[j].lang || '').indexOf(pref[i]) === 0) return vs[j];
    return null;
  }
  function speakTTS(item, tk) {
    try {
      if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) return next(tk);
      var u = new SpeechSynthesisUtterance(item.text); u.lang = item.lang === 'zh' ? 'zh-CN' : 'en-GB';
      var v = voiceFor(item.lang); if (v) u.voice = v; u.rate = rate;
      u.onend = u.onerror = function () { next(tk); };
      speechSynthesis.speak(u);
    } catch (e) { next(tk); }
  }
  function playItem(item, tk) {
    if (!item.url) return speakTTS(item, tk);
    try {
      if (!audio) { audio = new Audio(); audio.preload = 'auto'; }
      var done = false, fail = function () { if (done || tk !== token) return; done = true; speakTTS(item, tk); };
      audio.onended = function () { if (!done && tk === token) { done = true; next(tk); } };
      audio.onerror = fail;
      audio.src = item.url; audio.playbackRate = rate; try { audio.defaultPlaybackRate = rate; } catch (e) {}
      var p = audio.play(); if (p && p.catch) p.catch(function (e) { if (e && e.name === 'AbortError') return; fail(); });
    } catch (e) { speakTTS(item, tk); }
  }
  function next(tk) {
    if (tk !== token) return;
    var it = queue.shift();
    if (!it) return stop();
    playItem(it, tk);
  }
  function stop() {
    token++; queue = [];
    try { if (audio) { audio.onended = audio.onerror = null; audio.pause(); audio.removeAttribute('src'); audio.load && audio.load(); } } catch (e) {}
    try { window.speechSynthesis && speechSynthesis.cancel(); } catch (e) {}
    if (cur) { cur.classList.remove('kv-on'); cur.textContent = '🔊'; cur.setAttribute('aria-pressed', 'false'); }
    cur = null; paintBar();
  }
  // a part inside [data-vdir] (skills / mistakes pages) reuses the clips of the unit page it comes from
  function baseFor(el) {
    if (!BASE) return null;
    var v = el && el.closest && el.closest('[data-vdir]');
    try { return v ? new URL(v.getAttribute('data-vdir'), location.href).href : BASE; } catch (e) { return BASE; }
  }
  function play(btn, el, extraSkip) {
    if (cur === btn) return stop();
    stop();
    var t = info(el, extraSkip), langs = mode === 'zh' ? ['zh'] : mode === 'en' ? ['en'] : ['zh', 'en'], base = baseFor(el);
    var items = langs.filter(function (l) { return t[l]; }).map(function (l) { return { lang: l, text: t[l], url: base ? base + t.id + '-' + l + '.mp3' : null }; });
    if (!items.length) items = ['zh', 'en'].filter(function (l) { return t[l]; }).map(function (l) { return { lang: l, text: t[l], url: base ? base + t.id + '-' + l + '.mp3' : null }; }).slice(0, 1);
    if (!items.length) return;
    cur = btn; btn.classList.add('kv-on'); btn.textContent = '⏹'; btn.setAttribute('aria-pressed', 'true');
    queue = items; var tk = ++token; paintBar(); next(tk);
  }

  // ---- UI ----
  var CSS = '.kv-b{float:right;margin:0 0 4px 8px;width:38px;height:38px;border-radius:50%;border:2px solid #cfd8e3;background:#fff;font-size:19px;line-height:1;cursor:pointer;box-shadow:0 2px 4px rgba(0,0,0,.12);padding:0;position:relative;z-index:2;color:#25303b}' +
    '.kv-b:hover{background:#f0f7ff;border-color:#2f7fd1}.kv-b:active{transform:scale(.92)}' +
    '.kv-b.kv-on{background:#2f7fd1;border-color:#2f7fd1;color:#fff;animation:kvp 1.1s ease-in-out infinite}' +
    '@keyframes kvp{0%,100%{box-shadow:0 0 0 0 rgba(47,127,209,.55)}50%{box-shadow:0 0 0 8px rgba(47,127,209,0)}}' +
    '.face>.kv-b{position:absolute;top:10px;right:10px;margin:0}.qbox.q>.kv-b,.fb>.kv-b{margin-top:-2px}' +
    '#kv-bar{position:fixed;right:12px;bottom:12px;z-index:60;display:flex;align-items:center;gap:6px;flex-wrap:wrap;background:#fff;border:2px solid #cfd8e3;border-radius:22px;padding:5px 8px;box-shadow:0 4px 14px rgba(0,0,0,.18);font:14px/1.2 "Noto Sans CJK SC","PingFang SC","Microsoft YaHei",Arial,sans-serif;color:#25303b;max-width:calc(100vw - 24px)}' +
    '#kv-bar .kv-l{font-size:17px}#kv-bar .kv-g{display:flex;border:1px solid #cfd8e3;border-radius:14px;overflow:hidden}' +
    '#kv-bar .kv-g button{border:0;background:#fff;font:inherit;padding:5px 9px;cursor:pointer;color:#25303b}#kv-bar .kv-g button+button{border-left:1px solid #cfd8e3}' +
    '#kv-bar .kv-g button.on{background:#2f7fd1;color:#fff;font-weight:700}' +
    '#kv-bar .kv-stop{border:0;background:#d9362b;color:#fff;border-radius:14px;padding:5px 10px;font:inherit;cursor:pointer;display:none}#kv-bar.kv-playing .kv-stop{display:inline-block}' +
    '#kv-bar .kv-x{border:0;background:none;font:inherit;cursor:pointer;color:#778;padding:2px 4px}#kv-bar.kv-min .kv-g,#kv-bar.kv-min .kv-x{display:none}' +
    '@media(max-width:520px){#kv-bar{font-size:12.5px;gap:4px;padding:4px 6px}#kv-bar .kv-g button{padding:4px 6px}}' +
    '@media print{.kv-b,#kv-bar{display:none!important}}';
  var bar = null;
  function seg(cls, opts, val, on) {
    var g = document.createElement('div'); g.className = 'kv-g ' + cls;
    opts.forEach(function (o) {
      var b = document.createElement('button'); b.type = 'button'; b.textContent = o[1]; b.title = o[2]; b.dataset.v = o[0];
      if (String(o[0]) === String(val)) b.className = 'on';
      b.onclick = function () { g.querySelectorAll('button').forEach(function (x) { x.classList.toggle('on', x === b); }); on(o[0]); };
      g.appendChild(b);
    });
    return g;
  }
  function makeBar() {
    if (bar) return;
    bar = document.createElement('div'); bar.id = 'kv-bar'; bar.setAttribute('role', 'group'); bar.setAttribute('aria-label', '朗读 Read aloud');
    var l = document.createElement('button'); l.type = 'button'; l.className = 'kv-x kv-l'; l.style.display = 'inline'; l.textContent = '🔊'; l.title = '朗读设置 Voice settings (tap to hide/show)';
    l.onclick = function () { bar.classList.toggle('kv-min'); lset('ks:_voice-min', bar.classList.contains('kv-min') ? '1' : '0'); };
    bar.appendChild(l);
    bar.appendChild(seg('kv-mode', [['zh', '中文', '只听中文 Chinese only'], ['en', 'English', 'English only 只听英文'], ['both', '中+英', '先中文后英文 Chinese then English']], mode,
      function (v) { mode = v; lset('ks:_voice-mode', v); }));
    bar.appendChild(seg('kv-rate', [['0.85', '0.85×', '慢一点 Slower'], ['1', '1×', '正常 Normal'], ['1.15', '1.15×', '快一点 Faster']], String(rate),
      function (v) { rate = parseFloat(v); lset('ks:_voice-rate', v); try { if (audio) audio.playbackRate = rate; } catch (e) {} }));
    var s = document.createElement('button'); s.type = 'button'; s.className = 'kv-stop'; s.textContent = '⏹ 停 Stop'; s.onclick = stop; bar.appendChild(s);
    if (lget('ks:_voice-min', '0') === '1') bar.classList.add('kv-min');
    document.body.appendChild(bar);
  }
  function paintBar() { if (bar) bar.classList.toggle('kv-playing', !!cur); }
  function attach() {
    var n = 0;
    BLOCKS.forEach(function (b) {
      document.querySelectorAll(b[0]).forEach(function (el) {
        n++;
        var have = el.firstElementChild && el.firstElementChild.classList.contains('kv-b') ? el.firstElementChild : null;
        if (have) return;
        var t = extract(el, b[1]); if (!t.zh && !t.en) return;
        var btn = document.createElement('button'); btn.type = 'button'; btn.className = 'kv-b'; btn.textContent = '🔊';
        btn.title = '听 Listen'; btn.setAttribute('aria-label', '听 Listen'); btn.setAttribute('aria-pressed', 'false');
        btn.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); play(btn, el, b[1]); });
        el.insertBefore(btn, el.firstChild);
      });
    });
    if (cur && !document.body.contains(cur)) stop();
    if (n && !bar) makeBar();
  }
  // build-time helper: every part currently in the page -> [{id, zh, en, sel}]
  function collect() {
    var seen = {}, r = [];
    BLOCKS.forEach(function (b) {
      document.querySelectorAll(b[0]).forEach(function (el) {
        var t = info(el, b[1]); if ((!t.zh && !t.en) || seen[t.id]) return; seen[t.id] = 1; t.sel = b[0];
        var v = el.closest && el.closest('[data-vdir]'); if (v) t.vdir = v.getAttribute('data-vdir'); r.push(t);
      });
    });
    return r;
  }
  window.KSV = { extract: extract, info: info, hash: hash, collect: collect, stop: stop, base: BASE, attach: attach, baseFor: baseFor,
    get mode() { return mode; }, get rate() { return rate; } };
  function init() {
    var st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    attach();
    var pend = false;
    try {
      new MutationObserver(function (ms) {
        if (pend) return;
        for (var i = 0; i < ms.length; i++) { var t = ms[i].target; if (!(t.id === 'kv-bar' || (t.closest && t.closest('#kv-bar')) || (t.classList && t.classList.contains('kv-b')))) { pend = true; break; } }
        if (pend) setTimeout(function () { pend = false; attach(); }, 30);
      }).observe(document.body, { childList: true, subtree: true });
    } catch (e) {}
    try { if (window.speechSynthesis) { speechSynthesis.getVoices(); speechSynthesis.onvoiceschanged = function () {}; } } catch (e) {}
    addEventListener('pagehide', stop);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
