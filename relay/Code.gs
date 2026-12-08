/**
 * Keira's Speaking Corner - "Send to Coach" relay (Google Apps Script web app).
 *
 * The browser cannot call the coach webhook directly (the webhook needs an Authorization header and sends no CORS
 * headers). This script sits in between:
 *   page --(no-cors text/plain POST: {idToken, session, prompts, answers, scores, time})--> this script --(Bearer)--> webhook
 *
 * Script Properties (Project Settings > Script properties). NEVER put these values in this file:
 *   WEBHOOK_URL  the coach webhook address
 *   WEBHOOK_KEY  the coach webhook secret key (used only as "Authorization: Bearer <key>")
 *   ALLOWED_EMAIL  the Google email address Keira signs in to the study site with
 * Optional: ALLOWED_UID (her Firebase user id) instead of or as well as ALLOWED_EMAIL; either match is accepted.
 * Optional: FIREBASE_API_KEY (defaults to the public web key of the study site's Firebase project).
 *
 * Checks, in order: body size, JSON, Firebase ID token is valid (Firebase Auth accounts:lookup), the verified user's
 * email equals ALLOWED_EMAIL (case-insensitive) AND the email is verified, or the uid equals ALLOWED_UID,
 * forwarded message <= 5000 characters, <= 20 sends per day (Malaysia date). Then it forwards.
 * Nothing secret or personal is logged (no key, no token, no answers).
 */
var MAX_CHARS = 5000;          // forwarded message (without idToken)
var MAX_RAW = 9000;            // whole incoming body incl. the ID token (a Firebase ID token is ~1000-1500 chars)
var PER_DAY = 20;
var TZ = 'Asia/Kuala_Lumpur';
var DEFAULT_API_KEY = 'AIzaSyAufSynGj9GfZfYTGM23cq2ESdKlienaSw';   // public web API key of the study site (it is in sync.js)

function reply_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function doGet() { return reply_({ ok: true, service: 'keira-coach-relay' }); }

function normEmail_(x) { return String(x == null ? '' : x).trim().toLowerCase(); }

function verifiedUser_(idToken, apiKey) {          // {uid, email, emailVerified} or null if the token is not valid

  var res = UrlFetchApp.fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + encodeURIComponent(apiKey), {
    method: 'post', contentType: 'application/json', payload: JSON.stringify({ idToken: idToken }), muteHttpExceptions: true
  });
  if (res.getResponseCode() !== 200) return null;
  var j; try { j = JSON.parse(res.getContentText()); } catch (e) { return null; }
  var u = j && j.users && j.users[0];
  if (!u || !u.localId) return null;
  return { uid: String(u.localId), email: normEmail_(u.email), emailVerified: u.emailVerified === true };
}

function takeSlot_(props) {          // returns true and counts the send if under the daily limit
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var today = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
    var raw = props.getProperty('SENDS') || '', p = raw.split(':');
    var n = (p[0] === today) ? (parseInt(p[1], 10) || 0) : 0;
    if (n >= PER_DAY) return false;
    props.setProperty('SENDS', today + ':' + (n + 1));
    return true;
  } finally { lock.releaseLock(); }
}

function doPost(e) {
  try {
    var props = PropertiesService.getScriptProperties();
    var url = props.getProperty('WEBHOOK_URL'), key = props.getProperty('WEBHOOK_KEY');
    var allowedEmail = normEmail_(props.getProperty('ALLOWED_EMAIL')), allowed = String(props.getProperty('ALLOWED_UID') || '').trim();
    if (!url || !key || (!allowedEmail && !allowed)) return reply_({ ok: false, error: 'not-configured' });

    var raw = (e && e.postData && e.postData.contents) || '';
    if (!raw || raw.length > MAX_RAW) return reply_({ ok: false, error: 'bad-size' });
    var body; try { body = JSON.parse(raw); } catch (err) { return reply_({ ok: false, error: 'bad-json' }); }
    if (!body || typeof body !== 'object' || Array.isArray(body) || typeof body.idToken !== 'string' || !body.idToken) {
      return reply_({ ok: false, error: 'no-token' });
    }

    var u = verifiedUser_(body.idToken, props.getProperty('FIREBASE_API_KEY') || DEFAULT_API_KEY);
    if (!u) return reply_({ ok: false, error: 'bad-token' });
    var okEmail = !!allowedEmail && u.email === allowedEmail && u.emailVerified;
    var okUid = !!allowed && u.uid === allowed;
    if (!okEmail && !okUid) return reply_({ ok: false, error: 'wrong-user' });

    var msg = {}; for (var k in body) { if (k !== 'idToken' && Object.prototype.hasOwnProperty.call(body, k)) msg[k] = body[k]; }
    var out = JSON.stringify(msg);
    if (out.length > MAX_CHARS) return reply_({ ok: false, error: 'too-long' });
    if (!takeSlot_(props)) return reply_({ ok: false, error: 'daily-limit' });

    var r = UrlFetchApp.fetch(url, {
      method: 'post', contentType: 'application/json', payload: out,
      headers: { Authorization: 'Bearer ' + key }, muteHttpExceptions: true
    });
    var code = r.getResponseCode();
    return reply_({ ok: code >= 200 && code < 300, status: code });
  } catch (err) {
    return reply_({ ok: false, error: 'server-error' });      // deliberately no details (could echo input)
  }
}
