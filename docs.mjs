const base = 'https://verification-service-200w.onrender.com';
const sdk = base+'/sdk/verify-embed.js';
const rows = [
  ['201','已建立通行證','將 session 傳給當次操作的前端。'],
  ['202 / pending','尚未完成驗證','等待 SDK 完成通知，再重新查驗。'],
  ['400 / bad_request','缺少欄位或網域格式錯誤','確認 player 和 origin。'],
  ['401 / invalid_api_key','API 金鑰無效','使用目前有效的正式金鑰。'],
  ['403 / source_not_allowed','呼叫來源不在白名單','確認合作方伺服器的對外 IP。'],
  ['403 / account_not_enabled','正式 API 未開通或已停用','由管理員確認帳號狀態。'],
  ['404 / challenge_not_found','通行證不屬於此金鑰或識別碼','核對申請時使用的會員識別碼與工作階段。'],
  ['410 / challenge_expired','通行證或查詢期限逾時','重新申請通行證。'],
  ['429 / rate_limited','請求過密','稍後重試。'],
  ['503 / turnstile_not_configured','Turnstile 未啟用','由服務管理員完成站點設定。'],
  ['200 / ok: false','本次驗證未通過','依 reason 處理。餘額不足或帳號無法扣款時不可放行。']
];
const overview = [
  ['服務網址',base],['後端認證','apikey HTTP 標頭'],['瀏覽器 SDK',sdk],
  ['通行證期限','預設 300 秒，正式驗證只允許提交一次']
];
const fields = [
  ['player','必填','合作方伺服器判定的會員或當次操作識別碼。'],
  ['origin','原頁模式必填','合作方前端的 HTTPS origin，包含通訊協定與網域，有非預設埠時也包含埠。'],
  ['session','回傳','交給該次操作前端的短效通行證，由合作方後端保留一份以供查驗。'],
  ['expiresIn','回傳','通行證的有效秒數。'],
  ['scope','回傳','固定為 verify。']
];
const nav = [['overview','服務概覽'],['session','申請通行證'],['browser','前端嵌入'],['result','後端查驗'],['billing','計費與錯誤']];
const intro = '合作方網站用這套服務驗證自己網站上的操作。訪客留在原頁，後端要求互動時才顯示挑戰。';
const flow = '合作方後端應在自己的工作階段內綁定通行證、會員與當次操作。使用同一張通行證放行操作時，應在合作方後端消耗該次操作，避免重複執行。';
const billing = '申請通行證、沙盒、免驗證和未通過的驗證免費。正式付費模式驗證成功時扣款，通行證建立時鎖定本次單價。預設單價可由管理員調整，會員單價及扣款以會員中心為準。';
const blocks = {
  curl: ['cURL', [
    'curl -X POST '+base+'/v1/verify/session '+String.fromCharCode(92),
    '  -H "apikey: ${VERIFY_API_KEY}" '+String.fromCharCode(92),
    '  -H "Content-Type: application/json" '+String.fromCharCode(92),
    '  --data \'{"player":"member-42","origin":"https://customer.example"}\''
  ].join('\n')],
  response: ['JSON 回應', JSON.stringify({ok:true,session:'短效通行證',expiresIn:300,scope:'verify'},null,2)],
  server: ['Node.js 後端', [
    'async function verificationRequest(endpoint, payload) {',
    '  const response = await fetch("'+base+'/v1/verify/" + endpoint, {',
    '    method: "POST",',
    '    headers: { apikey: process.env.VERIFY_API_KEY, "Content-Type": "application/json" },',
    '    body: JSON.stringify(payload),',
    '    signal: AbortSignal.timeout(10000)',
    '  });',
    '  return { status: response.status, body: await response.json() };',
    '}',
    '',
    '// 從自己的登入狀態或操作工作階段取得 player',
    'const issued = await verificationRequest("session", {',
    '  player, origin: "https://customer.example"',
    '});',
    'if (issued.status !== 201 || !issued.body.session) throw new Error("無法建立驗證");',
    '// 在合作方後端保存 session，前端只需取得 session'
  ].join('\n')],
  browser: ['HTML 與 JavaScript', [
    '<div id="verification"></div>',
    '<script src="'+sdk+'"></script>',
    '<script>',
    '  async function verifyInPage(session) {',
    '    // session 來自合作方自己的後端',
    '    return VerificationStudio.mount({',
    '      container: document.getElementById("verification"), session',
    '    });',
    '  }',
    '</script>'
  ].join('\n')],
  result: ['Node.js 查驗', [
    '// 使用後端保存的 player 和 session',
    'const result = await verificationRequest("result", { player, session });',
    'const passed = result.status === 200 && result.body.ok === true;',
    '// 只有 passed 才能繼續執行對應的站內操作'
  ].join('\n')]
};
const text = value => value.replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const anchor = (id,label) => '<a href="#'+id+'">'+text(label)+'</a>';
const table = (head,body) => '<div class="table"><table><thead><tr>'+head.map(x=>'<th scope="col">'+text(x)+'</th>').join('')+'</tr></thead><tbody>'+body.map(row=>'<tr>'+row.map(x=>'<td>'+text(x)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
const block = key => '<div class="doc-code"><div><span>'+text(blocks[key][0])+'</span><button type="button" data-copy="'+key+'">複製</button></div><pre><code id="code-'+key+'">'+text(blocks[key][1])+'</code></pre></div>';
const part = (index,body) => '<section id="'+nav[index][0]+'"><h2>'+nav[index][1]+'</h2>'+body+'</section>';
export function docsPage() {
 return '<div class="doc-layout"><nav class="doc-toc" aria-label="本頁目錄">'+nav.map(([id,label])=>anchor(id,label)).join('')+'</nav><article><div class="split"><h1>驗證對接文件</h1><a class="secondary" href="/docs/download.md" download>下載 Markdown</a></div><p id="copy-status" class="sr-only" role="status"></p>'+
 part(0,'<p>'+intro+'</p>'+table(['項目','內容'],overview))+
 part(1,'<p>API 金鑰保留在合作方的伺服器。前端取得本次通行證即可。</p>'+block('curl')+block('response')+table(['欄位','適用','說明'],fields)+block('server'))+
 part(2,'<p>嵌入元件預設隱藏，需要操作時展開。SDK 完成通知只包含請求編號。</p>'+block('browser'))+
 part(3,'<p>'+flow+'</p>'+block('result'))+
 part(4,'<p>'+billing+'</p>'+table(['狀態／原因','說明','處理方式'],rows)+'<p><a href="/pricing">查看公開定價</a> · <a href="/dashboard/wallet">查看會員錢包</a></p>')+'</article></div>';
}
const mdTable = (head,body) => [head,head.map(()=> '---'),...body].map(r=>'| '+r.join(' | ')+' |').join('\n');
const mdCode = (key,lang) => '### '+blocks[key][0]+'\n\n'+String.fromCharCode(96).repeat(3)+lang+'\n'+blocks[key][1]+'\n'+String.fromCharCode(96).repeat(3);
export function docsMarkdown() {
 return ['# 驗證對接文件','## 服務概覽',intro,mdTable(['項目','內容'],overview),'## 申請通行證',mdCode('curl','bash'),mdCode('response','json'),mdTable(['欄位','適用','說明'],fields),mdCode('server','js'),'## 前端嵌入',mdCode('browser','html'),'## 後端查驗',flow,mdCode('result','js'),'## 計費與錯誤',billing,mdTable(['狀態／原因','說明','處理方式'],rows)].join('\n\n')+'\n';
}
