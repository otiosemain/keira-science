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
