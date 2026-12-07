(() => {
  const get = id => document.getElementById(id);
  const money = value => (value / 100).toFixed(2)+' U';
  async function call(path,data) {
    const res = await fetch('/api/account'+path,data === undefined ? {} : {
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.reason);
    return json;
  }
  let members = [];
  function displayMember() {
    const form = get('memberForm');
    const member = members.find(item => item.id === Number(form.elements.id.value));
    if (!member) return;
    form.elements.active.value = String(member.active);
    form.elements.price.value = member.price === null ? '' : String(member.price/100);
    form.elements.credit.value = '0';
  }
  async function refreshAccount() {
    const account = await call('').catch(error => {
      if (error.message !== 'login_required') throw error;
      return null;
    });
    if (get('authForm')) {
      if (account) location.replace(account.role === 'admin' ? '/admin' : '/dashboard');
      return;
    }
    if (!account) { location.replace('/login'); return; }
    get('memberArea').hidden = false;
    get('logout').hidden = false;
    get('memberSummary').textContent = account.email+' · 餘額 '+money(account.balance)+' · 單價 '+money(account.price);
    const adminLink = document.querySelector('aside a[href="/admin"]');
    if (adminLink) adminLink.hidden = account.role !== 'admin';
    if (get('membershipState')) get('membershipState').textContent = account.active ? '正式 API 已開通' : '正式 API 待開通。沙盒可立即使用。';
    if (get('keyForm')) renderKeys(account);
    function tableRows(id, entries, columns, toCells) {
      const table = get(id);
      if (!table) return;
      table.replaceChildren(...entries.map(entry => {
        const row = document.createElement('tr');
        for (const value of toCells(entry)) row.insertCell().textContent = value;
        return row;
      }));
      if (!entries.length) {
        const cell = table.insertRow().insertCell();
        cell.colSpan = columns;
        cell.textContent = '目前沒有紀錄';
      }
    }
    tableRows('ledgerRows',account.ledger,5,entry => [entry.time,entry.kind === 'credit' ? '加值' : '驗證',money(entry.amount),money(entry.balance),entry.request_id ?? '—']);
    const modes = { none:'免驗證',adaptive:'一般人機',image:'圖形驗證',turnstile:'Turnstile' };
    const outcomes = { verified:'驗證成功',allowed:'已放行',wrong_answer:'答案錯誤',challenge_expired:'已逾時',billing_or_account_unavailable:'餘額不足或正式 API 已停用',provider_unavailable:'驗證服務暫時無法連線',verification_failed:'驗證失敗' };
    tableRows('memberRequests',account.requests,6,entry => [entry.time,modes[entry.mode] ?? entry.mode,outcomes[entry.reason] ?? entry.reason,entry.status,entry.ms+' ms',entry.request_id]);
    if (get('adminArea')) {
      get('adminArea').hidden = account.role !== 'admin';
      if (account.role !== 'admin') { get('accountNotice').textContent = '此頁限管理員使用。請登出後使用管理員帳號登入。'; return; }
      get('priceForm').elements.price.value = (account.defaultPrice/100).toFixed(2);
      members = account.members;
      const select = get('memberForm').elements.id;
      const previous = select.value;
      select.replaceChildren(...members.map(member => new Option(member.email+' · '+money(member.balance),member.id)));
      if (members.some(member=>String(member.id)===previous)) select.value=previous;
      get('memberForm').hidden = !members.length;
      displayMember();
    }
  }
  const errors = {
    invalid_credentials:'帳號或密碼錯誤',account_exists:'此信箱已註冊',
    invalid_credentials_format:'請確認帳號或信箱格式，密碼至少 8 碼',
    invalid_key_settings:'請確認名稱與 IPv4、IPv6 或 CIDR 白名單格式',key_limit:'最多可同時啟用 5 把金鑰',
    account_not_enabled:'正式 API 尚未開通',rate_limited:'請求過多，請稍後重試'
  };
  function action(id,type,handler) {
    get(id)?.addEventListener(type,async event => {
      event.preventDefault();
      const form=get(id);
      const buttons=form.matches('button') ? [form] : Array.from(form.querySelectorAll('button'));
      buttons.forEach(button=>{button.disabled=true});
      try {
        get('accountNotice').textContent = '';
        await handler(event);
        await refreshAccount();
        get('accountNotice').textContent = '已完成';
      } catch(error) { get('accountNotice').textContent = errors[error.message] ?? '操作失敗，請重試'; }
      finally { buttons.forEach(button=>{button.disabled=false}); }
    });
  }
  const fields = event => Object.fromEntries(new FormData(event.currentTarget));
  action('authForm','submit',async event => {
    await call('/'+event.submitter.value,fields(event));
    event.currentTarget?.reset();
  });
  const labels = { create:'建立金鑰',rename:'改名',ips:'白名單',rotate:'輪替',revoke:'停用' };
  const modeNames = {image:'圖形驗證',adaptive:'一般人機',turnstile:'Turnstile',none:'免驗證'};
  let selectedKey, keyAction;
  function editKey(type,key) {
    const form = get('keyForm');
    keyAction = type;
    selectedKey = key;
    form.reset();
    get('keyName').hidden = type !== 'create' && type !== 'rename';
    get('keyMode').hidden = type !== 'create';
    get('keyIps').hidden = type !== 'ips';
    form.elements.name.required = !get('keyName').hidden;
    form.elements.name.value = key?.name ?? '';
    form.elements.ips.value = key?.ips.join('\n') ?? '';
    get('keyDialogTitle').textContent = labels[type];
    get('keyDialogMessage').textContent = type === 'rotate' ? '輪替後，舊金鑰將立即失效。' : type === 'revoke' ? '停用後，這把金鑰將立即失效。' : type === 'ips' ? '每行一個 IP 或 CIDR 網段。留空允許任意來源。' : '';
    get('saveKey').textContent = ['rotate','revoke','create'].includes(type) ? labels[type] : '儲存';
    get('keyDialog').showModal();
  }
  function renderKeys(account) {
    const count = account.keys.filter(key=>!key.revoked_at).length;
    get('createKey').disabled = !account.active || count >= 5;
    get('keyInfo').textContent = account.active ? count+' / 5 把使用中' : '正式 API 待開通';
    const date = value => value ? new Date(value).toLocaleString('zh-TW',{timeZone:'Asia/Taipei'}) : '—';
    const table = get('keyRows');
    table.replaceChildren(...account.keys.map(key => {
      const row = document.createElement('tr');
      const status = key.revoked_at ? '已停用' : account.active ? '使用中' : '帳號未開通';
      for (const value of [key.name,key.prefix+'…',modeNames[key.mode],key.ips.length ? key.ips.length+' 個來源' : '不限來源',date(key.created_at),key.last_used_at ? date(key.last_used_at) : '未有使用紀錄']) row.insertCell().textContent=value;
      const cell = row.insertCell();
      cell.textContent=status;
      if (!key.revoked_at && account.active) {
        for (const type of ['ips','rename','rotate','revoke']) {
          const button = document.createElement('button');
          button.type='button';
          button.className='key-action';
          button.textContent=labels[type];
          button.addEventListener('click',()=>editKey(type,key));
          cell.append(button);
        }
      }
      return row;
    }));
    if (!account.keys.length) {
      const cell = table.insertRow().insertCell();
      cell.colSpan=7;
      cell.textContent='尚無金鑰';
    }
  }
  get('createKey')?.addEventListener('click',()=>editKey('create'));
  for (const id of ['cancelKey','closeKey']) get(id)?.addEventListener('click',()=>get('keyDialog').close());
  action('keyForm','submit',async event => {
    const data=fields(event);
    const payload = {id:selectedKey?.key_id,name:data.name,mode:data.mode,ips:data.ips.split(/[\n,]+/).map(value=>value.trim()).filter(Boolean)};
    try {
      const result=await call('/key'+(keyAction==='create'?'':'/'+keyAction),payload);
      const secret = get('keySecret');
      secret.textContent = result.key ? '請立即保存完整金鑰。這是唯一顯示機會。\n'+result.key : '';
      secret.hidden = !result.key;
      get('keyDialog').close();
      if (result.key) secret.focus();
    } catch(error) {
      get('keyDialogMessage').textContent=errors[error.message] ?? '操作失敗，請重試';
      throw error;
    }
  });
  action('logout','click',async () => { await call('/logout',{}); location.replace('/login'); });
  const cents = value => Math.round(Number(value)*100);
  action('priceForm','submit',event => call('/admin/price',{price:cents(fields(event).price)}));
  action('memberForm','submit',event => {
    const data=fields(event);
    return call('/admin/member',{id:Number(data.id),active:data.active==='1',price:data.price===''?null:cents(data.price),credit:cents(data.credit)});
  });
  get('memberForm')?.elements.id.addEventListener('change',displayMember);
  refreshAccount().catch(()=>{ get('accountNotice').textContent='會員服務暫時無法連線'; });
})();
