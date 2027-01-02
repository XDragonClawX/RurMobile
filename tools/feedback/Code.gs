// Standalone Google Apps Script. Never deploy this as a public web app.
function setting_(key) {
  const value = PropertiesService.getScriptProperties().getProperty(key);
  if (!value || !value.trim()) throw new Error('Skripteigenschaft fehlt: ' + key);
  return value.trim();
}

function telegram_(method, payload) {
  const token = setting_('TELEGRAM_TOKEN');
  try {
    const response = UrlFetchApp.fetch('https://api.telegram.org/bot' + token + '/' + method, {
      method: 'post', contentType: 'application/json', payload: JSON.stringify(payload),
      muteHttpExceptions: true, followRedirects: false
    });
    const data = JSON.parse(response.getContentText());
    if (response.getResponseCode() === 200 && data.ok) return data.result;
  } catch (_) {
    // UrlFetch exceptions can contain the token. Never log the exception or URL.
  }
  throw new Error('Telegram nicht bestätigt. Token und Chat-ID prüfen.');
}

// Run manually after /start. Never select an unverified chat automatically.
function findChat() {
  const chats = new Set();
  for (const item of telegram_('getUpdates', { limit: 100 })) {
    const chat = item.message && item.message.chat;
    if (chat && chat.type === 'private') chats.add((chat.username || chat.first_name) + ': ' + chat.id);
  }
  console.log(Array.from(chats).join('\n') || 'Dem Bot zuerst /start senden.');
}

function sendTelegram_(text) {
  telegram_('sendMessage', {
    chat_id: setting_('TELEGRAM_CHAT_ID'), text: text,
    link_preview_options: { is_disabled: true }, protect_content: true
  });
}

function sendMail_(text) {
  if (MailApp.getRemainingDailyQuota() < 1) throw new Error('Mailkontingent ausgeschöpft.');
  MailApp.sendEmail(setting_('FALLBACK_EMAIL'), 'RurNova · Feedback', text);
}

function testTelegram() { sendTelegram_('RurNova · Telegram-Test erfolgreich.'); }
function testGmail() { sendMail_('RurNova · E-Mail-Test erfolgreich.'); }

function database_() {
  const project = setting_('FIREBASE_PROJECT_ID');
  const configured = PropertiesService.getScriptProperties().getProperty('FIRESTORE_DATABASE_ID');
  const database = configured && configured.trim() || (project === 'fundamental-aggregator-v52jj'
    ? 'ai-studio-rurnova-ec9b6571-9779-4c44-87bd-58e2cc1b78f8' : '');
  if (!database || !/^(?:\(default\)|[a-z][a-z0-9-]*[a-z0-9])$/.test(database))
    throw new Error('FIRESTORE_DATABASE_ID fehlt oder ist ungültig.');
  return 'projects/' + encodeURIComponent(project) + '/databases/' + database;
}

function firestore_(path, method, data) {
  const url = 'https://firestore.googleapis.com/v1/' + database_() + '/documents' + path;
  const response = UrlFetchApp.fetch(url, {
    method: method, contentType: 'application/json', payload: JSON.stringify(data),
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true
  });
  if (response.getResponseCode() !== 200)
    throw new Error('Firestore HTTP ' + response.getResponseCode() + ': Projekt, API und Zugriffsrechte prüfen.');
  return JSON.parse(response.getContentText());
}

function pending_() {
  const result = firestore_(':runQuery', 'post', {
    structuredQuery: {
      from: [{ collectionId: 'feedback' }],
      where: { fieldFilter: { field: { fieldPath: 'delivery' }, op: 'EQUAL', value: { stringValue: 'pending' } } },
      limit: 5
    }
  });
  return result.filter(row => row.document).map(row => row.document);
}

function testFirestore() { console.log(database_() + ' · Offen im Testabruf: ' + pending_().length); }

function format_(id, data) {
  const value = key => (data[key]?.stringValue || '').replace(/[\r\n\t]+/g, ' ').trim();
  return [
    'RurNova · RN-' + id.slice(0, 8),
    value('topic') + ' · Version ' + value('version'),
    Number(data.rating?.integerValue) ? 'Bewertung: ' + data.rating.integerValue + '/5' : '',
    value('context'),
    value('contact') ? 'Kontakt: ' + value('contact') : '',
    '\nNachricht:\n' + data.message.stringValue
  ].filter(Boolean).join('\n');
}

function notify_(text) {
  try {
    sendTelegram_(text);
    return 'telegram';
  } catch (_) {
    sendMail_(text);
    return 'gmail';
  }
}

function processFeedback() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  const props = PropertiesService.getScriptProperties();
  try {
    if (Number(props.getProperty('retryAt')) > Date.now()) return;
    const batch = pending_();
    for (const doc of batch) {
      const id = doc.name.split('/').pop();
      const key = 'receipt_' + id;
      // Retain a receipt if the write-back fails after successful delivery.
      let channel = props.getProperty(key);
      if (!channel) {
        channel = notify_(format_(id, doc.fields));
        props.setProperty(key, channel);
      }
      firestore_('/feedback/' + encodeURIComponent(id) +
        '?updateMask.fieldPaths=delivery&updateMask.fieldPaths=channel&updateMask.fieldPaths=sentAt&currentDocument.exists=true',
        'patch', { fields: {
          delivery: { stringValue: 'sent' }, channel: { stringValue: channel },
          sentAt: { timestampValue: new Date().toISOString() }
        } });
      props.deleteProperty(key);
      if (batch.length > 1) Utilities.sleep(1100);
    }
    if (props.getProperty('retryAt')) props.deleteProperty('retryAt');
  } catch (_) {
    props.setProperty('retryAt', String(Date.now() + 5 * 60000));
    throw new Error('Versand oder Speicherung fehlgeschlagen. Neuer Versuch in fünf Minuten.');
  } finally {
    lock.releaseLock();
  }
}

function install() {
  ['FIREBASE_PROJECT_ID', 'TELEGRAM_TOKEN', 'TELEGRAM_CHAT_ID', 'FALLBACK_EMAIL'].forEach(setting_);
  testFirestore();
  if (!ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'processFeedback'))
    ScriptApp.newTrigger('processFeedback').timeBased().everyMinutes(1).create();
}
