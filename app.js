const modes = { none:'免驗證', adaptive:'一般人機驗證', turnstile:'Cloudflare Turnstile', image:'圖形驗證碼' };
const messages = { verified:'驗證成功', allowed:'已放行', wrong_answer:'答案錯誤，請重新建立通行證', challenge_expired:'驗證逾時，請重新建立通行證', challenge_already_used:'這張通行證已使用或已更換', provider_unavailable:'驗證服務暫時無法連線', turnstile_not_configured:'尚未設定 Turnstile 金鑰', rate_limited:'請求過多，請稍後再試', session_required:'工作階段已過期，請重新整理', verification_failed:'未通過 Turnstile 驗證' };
const byId = id => document.getElementById(id);
const buttons = [...document.querySelectorAll('[data-mode]')];
const flow = new URLSearchParams(location.hash.slice(1));
const ticket = flow.get('session');
const channel = flow.get('channel');
const embedded = location.pathname === '/embed';
const embedOrigin = embedded ? new URLSearchParams(location.search).get('parent') : undefined;
let callerOrigin;
try {
  const parsed = new URL(flow.get('caller'));
  if (['http:', 'https:'].includes(parsed.protocol)) callerOrigin = parsed.origin;
} catch { /* Standalone verification does not use an opener. */ }
if (ticket) {
  history.replaceState(null, '', location.pathname);
  buttons.forEach(button => { button.hidden = true; });
  byId('selected').textContent = '指定驗證';
}
let mode = 'none', current, widget, token, loader;
async function api(url, data) {
  const response = await fetch(url, data === undefined ? {} : {
    method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(data)
  });
  return response.json();
}
function clear() {
  if (widget !== undefined) window.turnstile.remove(widget);
  widget = undefined; token = undefined; current = undefined;
  byId('challenge').hidden = true;
  byId('imagePrompt').hidden = true;
  byId('answer').value = '';
  byId('submit').disabled = false;
}
function show(text) { byId('message').textContent = text; }
function loadWidget() {
  if (!loader) loader = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.onload = () => window.turnstile.ready(resolve);
    script.onerror = () => { script.remove(); loader = undefined; reject(new Error('Turnstile')); };
    document.head.append(script);
  });
  return loader;
}
async function refresh() {
  const data = await api('/api/history');
  if (!data.history) throw new Error(data.reason);
  byId('service').textContent = '服務運作中';
  byId('providerState').textContent = data.turnstile ? '已設定官方驗證元件' : '待設定站點金鑰';
  const rows = data.history.map(entry => {
    const row = document.createElement('tr');
    for (const value of [new Date(entry.time).toLocaleTimeString(), modes[entry.mode], messages[entry.reason] ?? entry.reason, entry.ms+' ms', entry.requestId]) {
      row.insertCell().textContent = value;
    }
    return row;
  });
  if (!rows.length) {
    const row = document.createElement('tr');
    const cell = row.insertCell();
    cell.colSpan = 5;
    cell.textContent = '尚無驗證紀錄';
    rows.push(row);
  }
  byId('entries').replaceChildren(...rows);
}
function busy(value) {
  byId('start').disabled = value;
  buttons.forEach(button => { button.disabled = value; });
}
buttons.forEach(button => button.addEventListener('click', () => {
  clear();
  mode = button.dataset.mode;
  buttons.forEach(item => {
    item.classList.toggle('active', item === button);
    item.setAttribute('aria-pressed', String(item === button));
  });
  byId('selected').textContent = modes[mode];
  byId('result').hidden = true;
  show('等待建立通行證');
}));
buttons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.mode === mode)));
function notifyParent(type, fields = {}) {
  if (ticket && channel && callerOrigin) {
    (embedded ? window.parent : window.opener)?.postMessage({ type, channel, ...fields }, callerOrigin);
  }
}

byId('start').addEventListener('click', async () => {
  clear(); busy(true);
  byId('result').hidden = true;
  show('正在建立通行證');
  try {
    current = await api('/api/challenges', {mode,ticket,embedOrigin});
    if (!current.requestId) {
      if (embedded) notifyParent('verification_error', { reason:current.reason });
      return show(messages[current.reason] ?? current.reason);
    }
    byId('challenge').hidden = false;
    if (embedded && current.type === 'none') {
      byId('challenge').requestSubmit();
      return;
    }
    if (embedded) notifyParent('verification_interaction');
    if (current.type === 'image') {
      byId('imagePrompt').hidden = false;
      byId('captcha').src = current.image;
      byId('answer').focus();
    }
    if (current.type === 'turnstile') {
      byId('submit').disabled = true;
      await loadWidget();
      widget = window.turnstile.render('#widget', {
        sitekey:current.sitekey, action:'verify',
        callback:value => { token = value; byId('submit').disabled = false; },
        'expired-callback':() => { token = undefined; byId('submit').disabled = true; show('憑證已逾期'); },
        'error-callback':() => { token = undefined; byId('submit').disabled = true; show('Cloudflare 驗證載入失敗'); }
      });
    }
    show('通行證已建立');
  } catch {
    if (embedded) notifyParent('verification_error', { reason:'verification_unavailable' });
    clear(); show('無法建立驗證，請重試');
  } finally { busy(false); }
});
byId('challenge').addEventListener('submit', async event => {
  event.preventDefault();
  if (!current?.requestId) return;
  busy(true);
  byId('submit').disabled = true;
  try {
    const data = await api('/api/verify', { requestId:current.requestId, answer:byId('answer').value, token,ticket,embedOrigin });
    clear();
    byId('result').textContent = JSON.stringify(data, null, 2);
    byId('result').hidden = false;
    show(messages[data.reason] ?? data.reason);
    if (data.requestId) notifyParent('verification_complete', { requestId:data.requestId });
    else if (embedded) notifyParent('verification_error', { reason:data.reason });
    if (!embedded) await refresh().catch(() => { byId('service').textContent = '紀錄暫時無法更新'; });
  } catch {
    if (embedded) notifyParent('verification_error', { reason:'verification_unavailable' });
    clear(); show('連線中斷，請重新建立通行證');
  } finally { busy(false); }
});
if (embedded) {
  byId('modes').querySelector('h1').textContent = '人機驗證';
  byId('modes').querySelector('p').textContent = '完成本次驗證以繼續。';
  byId('modes').querySelector('.grid').hidden = true;
  byId('start').hidden = true;
  byId('start').click();
} else {
  refresh().catch(() => { byId('service').textContent = '無法取得服務狀態'; });
}
