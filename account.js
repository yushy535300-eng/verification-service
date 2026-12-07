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
      if (account) location.replace('/dashboard');
      return;
    }
    if (!account) { location.replace('/login'); return; }
    get('memberArea').hidden = false;
    get('logout').hidden = false;
    get('memberSummary').textContent = account.email+' · 餘額 '+money(account.balance)+' · 單價 '+money(account.price);
    const adminLink = document.querySelector('aside a[href="/dashboard/admin"]');
    if (adminLink) adminLink.hidden = account.role !== 'admin';
    if (get('membershipState')) get('membershipState').textContent = account.active ? '正式 API 已開通' : '正式 API 待開通。沙盒可立即使用。';
    if (get('keyForm')) {
      get('keyForm').hidden = !account.active;
      const key = account.keys[0];
      get('keyInfo').textContent = key ? key.prefix+'… · '+key.mode+' · 白名單 '+key.ips.length+' 個 IP' : account.active ? '尚無正式金鑰' : '正式 API 待開通';
      if (key) {
        get('keyForm').elements.ips.value = key.ips.join(', ');
        get('keyForm').elements.mode.value = key.mode;
      }
    }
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
      if (account.role !== 'admin') { get('accountNotice').textContent = '此頁限管理員使用'; return; }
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
    invalid_credentials_format:'請確認信箱格式與密碼長度（至少 12 碼）',
    invalid_key_settings:'請輸入有效的 IPv4 或 IPv6 位址',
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
  action('keyForm','submit',async event => {
    const data=fields(event);
    const result=await call('/key',{mode:data.mode,ips:data.ips.split(',').map(value=>value.trim()).filter(Boolean)});
    get('keySecret').textContent = result.key;
    get('keySecret').hidden = false;
  });
  action('revoke','click',async () => { await call('/key/revoke',{}); get('keySecret').replaceChildren(); get('keySecret').hidden=true; });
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
