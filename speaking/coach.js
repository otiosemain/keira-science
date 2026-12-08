/* Keira Speaking Corner — "Send to Coach".
   Signed in with Google: the relay address is COACH_RELAY_URL below (public, safe: the relay only accepts Keira's verified
   Google account); a relay saved in users/{uid}/private/coach, if present, overrides it. Then it gets a fresh Firebase ID token
   and POSTs the report to the relay (a Google Apps Script web app that verifies the token + her email, then forwards to the coach
   with a secret key that lives only in that script). No webhook secret is ever handled in the browser.
   Signed out, no relay configured, over the daily limit, or if the send fails: falls back to copy-and-paste. */
/* >>> EDIT ONLY THIS LINE: paste the Apps Script relay /exec URL between the quotes, e.g. 'https://script.google.com/macros/s/XXXX/exec' <<< */
const COACH_RELAY_URL = 'https://script.google.com/macros/s/AKfycbzy5CdA4VaQa42PdT98XNJDzos93Zp96SV6Z6Z8Cz5kLLOrXLxUpYv9uBr1nL6cRKFjfQ/exec';
/* ^^^ empty = Send to Coach uses copy-and-paste (unless a relay is saved in her private settings, which is optional) ^^^ */
(function () {
  'use strict';
  var MAX = 5000, PER_DAY = 20, CAPK = 'ks:_coach-sends';   // ks:_ keys are device-only (never synced)
  var RELAY_RE = /^https:\/\/script\.google\.com\/(a\/macros\/[A-Za-z0-9.-]+\/|macros\/)s\/[A-Za-z0-9_-]+\/exec$/;
  var cfg = null, loadingCfg = null;
  function today() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function sentToday() { try { var o = JSON.parse(localStorage.getItem(CAPK) || '{}'); return o.d === today() ? (+o.n || 0) : 0; } catch (e) { return 0; } }
  function countSend() { try { localStorage.setItem(CAPK, JSON.stringify({ d: today(), n: sentToday() + 1 })); } catch (e) {} }
  function validRelay(u) { return typeof u === 'string' && RELAY_RE.test(u); }
  function loadCfg() {                 // her private settings override; otherwise the built-in COACH_RELAY_URL; signed out -> none
    var KS = window.KS;
    if (!KS || !KS.user) { cfg = null; return Promise.resolve(null); }
    var fallback = validRelay(COACH_RELAY_URL) ? { relay: COACH_RELAY_URL } : null;
    if (loadingCfg) return loadingCfg;
    loadingCfg = Promise.resolve().then(function () { return KS.readPrivate ? KS.readPrivate('coach') : null; }).then(function (v) {
      cfg = (v && validRelay(v.relay)) ? { relay: v.relay } : fallback;
      return cfg;
    }).catch(function () { cfg = fallback; return cfg; }).then(function (c) { loadingCfg = null; return c; });
    return loadingCfg;
  }
  function fit(payload) {           // keep the JSON body under MAX characters by trimming the longest answers
    var p = JSON.parse(JSON.stringify(payload)), s = JSON.stringify(p), guard = 0;
    while (s.length > MAX && guard++ < 200) {
      var list = (p.answers || []).slice().sort(function (a, b) { return String(b.answer).length - String(a.answer).length; });
      if (list.length && String(list[0].answer).length > 40) { var a = list[0]; a.answer = String(a.answer).slice(0, Math.max(40, String(a.answer).length - (s.length - MAX) - 20)) + '…'; }
      else if (p.report) { p.report = String(p.report).slice(0, Math.max(0, p.report.length - (s.length - MAX) - 20)); }
      else break;
      s = JSON.stringify(p);
    }
    return s.length > MAX ? s.slice(0, MAX) : s;
  }
  function copyText(text, ta) {
    return new Promise(function (res) {
      function fb() { try { ta.focus(); ta.select(); ta.setSelectionRange(0, ta.value.length); res(document.execCommand('copy')); } catch (e) { res(false); } }
      if (navigator.clipboard && navigator.clipboard.writeText && window.isSecureContext) navigator.clipboard.writeText(text).then(function () { res(true); }, fb); else fb();
    });
  }
  window.KSCoach = {
    /* o = {send, copy, msg, textarea, status, getPayload(), getText()} */
    attach: function (o) {
      var COPIED = '✅ Copied! Now open your chat with your coach and paste it (Ctrl+V on a computer, or press and hold → Paste on a phone).',
          MANUAL = 'Please tap the box below, select all, and copy it yourself. Then paste it to your coach.';
      function say(t) { o.msg.textContent = t; o.msg.classList.remove('hidden'); }
      function paint() {
        var on = !!cfg;
        o.send.classList.toggle('hidden', !on);
        o.copy.classList.toggle('purple', !on); o.copy.classList.toggle('teal', on);
        if (o.status) o.status.textContent = on ? 'You are signed in: one tap sends your report straight to your coach.'
          : (window.KS && KS.user ? 'Copy your report and paste it in your chat with your coach.' : 'Tip: sign in with Google (top of the page) to send your report straight to your coach. For now, copy and paste it.');
      }
      function doCopy(prefix) {
        var t = o.getText(); if (!t) { say('Finish at least one activity first!'); return Promise.resolve(false); }
        o.textarea.value = t;
        return copyText(t, o.textarea).then(function (ok) { say((prefix || '') + (ok ? COPIED : MANUAL)); return ok; });
      }
      o.copy.onclick = function () { doCopy(''); };
      o.send.onclick = function () {
        var t = o.getText(); if (!t) { say('Finish at least one activity first!'); return; }
        if (sentToday() >= PER_DAY) { doCopy('You already sent ' + PER_DAY + ' reports today. '); return; }
        o.send.disabled = true; say('Sending…');
        loadCfg().then(function (c) {
          if (!c) { o.send.disabled = false; paint(); return doCopy('Sending is not set up on this account. '); }
          var u = window.KS && KS.user;
          return Promise.resolve().then(function () { if (!u || typeof u.getIdToken !== 'function') throw new Error('no-user'); return u.getIdToken(); }).then(function (tok) {
            var msg = JSON.parse(fit(o.getPayload())); msg.idToken = tok;      // the relay strips idToken before forwarding (<=5000 chars forwarded)
            return fetch(c.relay, { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'text/plain;charset=UTF-8' }, body: JSON.stringify(msg) });
          })
            .then(function () { countSend(); o.send.textContent = 'Sent ✓'; say('Sent ✓ Your coach will reply in your chat soon!'); setTimeout(function () { o.send.disabled = false; o.send.textContent = '📨 Send to Coach'; }, 4000); })
            .catch(function () { o.send.disabled = false; return doCopy('Could not send right now, so I copied it instead. '); });
        });
      };
      paint();
      function refresh() { loadCfg().then(paint); }
      addEventListener('ks-synced', refresh);
      var tries = 0, iv = setInterval(function () { if (window.KS && KS.user) { clearInterval(iv); refresh(); } else if (++tries > 40) clearInterval(iv); }, 500);
    },
    _fit: fit, _sentToday: sentToday
  };
})();
