import { docsPage } from './docs.mjs';

const pages = {
  "/": [
    "驗證服務",
    "<section class=\"hero\"><div><h1>讓真實使用者<br>順利通過驗證</h1><p>在同一個工作台測試驗證、管理正式金鑰，並追蹤每筆結果與費用。</p><div class=\"actions\"><a class=\"primary\" href=\"/demo\">免費試用</a><a class=\"secondary\" href=\"/docs\">查看 API 文件</a></div></div><div class=\"hero-panel\"><h2>驗證流程</h2><ol><li>建立一次性通行證</li><li>使用者完成指定驗證</li><li>確認結果與請求紀錄</li></ol></div></section><section><div class=\"grid\"><a class=\"panel tile\" href=\"/products\"><h2>驗證方式</h2><p>四種模式與適用情境。</p></a><a class=\"panel tile\" href=\"/pricing\"><h2>服務定價</h2><p>查看單價與扣款規則。</p></a><a class=\"panel tile\" href=\"/dashboard\"><h2>會員中心</h2><p>管理金鑰、錢包與正式紀錄。</p></a></div></section>",
    ""
  ],
  "/products": [
    "驗證方式",
    "<h1>驗證方式</h1><div class=\"grid\"><article class=\"panel\"><h2>免驗證</h2><p>通行證與限流有效時直接放行。</p></article><article class=\"panel\"><h2>一般人機驗證</h2><p>依近期請求量決定是否顯示圖形挑戰。</p></article><article class=\"panel\"><h2>圖形驗證碼</h2><p>輸入圖片中的六位數字，由後端核對。</p></article><article class=\"panel\"><h2>Cloudflare Turnstile</h2><p>使用官方元件，後端查驗憑證。可用狀態顯示在測試台。</p></article></div><p class=\"actions\"><a class=\"primary\" href=\"/demo\">開啟測試台</a></p>",
    ""
  ],
  "/pricing": [
    "定價",
    "<h1>服務定價</h1><div class=\"grid\"><article class=\"panel\"><h2>沙盒試用</h2><p class=\"price\">免費</p><p>直接在網站測試目前已啟用的驗證模式。</p><a class=\"secondary\" href=\"/demo\">免費試用</a></article><article class=\"panel\"><h2>正式驗證</h2><p class=\"price\">%%PRICE%% U <small>／次</small></p><p>正式付費模式驗證成功才扣款。會員專屬價格以會員中心為準。通行證建立、免驗證與驗證失敗免費。</p><a class=\"primary\" href=\"/register\">建立帳號</a></article></div>",
    ""
  ],
  "/demo": [
    "驗證測試台",
    "<section id=\"modes\"><h1>驗證測試台</h1><p>選擇驗證模式，測試後端放行結果。</p>\n<div class=\"grid\">\n<button class=\"mode active\" data-mode=\"none\"><strong>免驗證</strong><span>直接檢查請求與限流</span></button>\n<button class=\"mode\" data-mode=\"adaptive\"><strong>一般人機驗證</strong><span>依近期請求頻率決定是否出題</span></button>\n<button class=\"mode\" data-mode=\"turnstile\"><strong>Cloudflare Turnstile</strong><span id=\"providerState\">檢查服務設定</span></button>\n<button class=\"mode\" data-mode=\"image\"><strong>圖形驗證碼</strong><span>輸入圖片中的六位數字</span></button>\n</div>\n<div class=\"panel\"><div class=\"split\"><h2 id=\"selected\">免驗證</h2><button id=\"start\">建立通行證</button></div>\n<form id=\"challenge\" hidden><div id=\"widget\"></div><label id=\"imagePrompt\" hidden><img id=\"captcha\" alt=\"六位數字驗證碼\"><span>請輸入圖中的六位數字</span><input id=\"answer\" inputmode=\"numeric\" maxlength=\"6\" autocomplete=\"off\"></label><button id=\"submit\" type=\"submit\">送出驗證</button></form>\n<p id=\"message\" role=\"status\">等待建立通行證</p><pre id=\"result\" hidden></pre></div></section>\n<section id=\"records\"><h2>請求紀錄</h2><div class=\"table\"><table><thead><tr><th>時間</th><th>模式</th><th>結果</th><th>耗時</th><th>請求編號</th></tr></thead><tbody id=\"entries\"></tbody></table></div></section>\n",
    "app.js"
  ],
  "/docs": ["驗證對接文件", docsPage(), "docs.js"],
  "/login": [
    "登入",
    "<div class=\"auth panel\"><h1>登入會員中心</h1><form id=\"authForm\"><label>管理員帳號或會員信箱<input name=\"email\" type=\"text\" required autocomplete=\"username\" autocapitalize=\"none\"></label>\n<label>密碼<input name=\"password\" type=\"password\" required minlength=\"8\" maxlength=\"128\" autocomplete=\"current-password\"></label>\n<button type=\"submit\" value=\"login\">登入</button></form><p>還沒有帳號？ <a href=\"/register\">立即註冊</a></p><p id=\"accountNotice\" role=\"status\"></p></div>",
    "account.js"
  ],
  "/register": [
    "註冊",
    "<div class=\"auth panel\"><h1>建立帳號</h1><p>使用電子郵件與至少 8 字元的密碼。</p><form id=\"authForm\"><label>電子郵件<input name=\"email\" type=\"email\" required autocomplete=\"email\"></label>\n<label>密碼<input name=\"password\" type=\"password\" required minlength=\"8\" maxlength=\"128\" autocomplete=\"new-password\"></label>\n<button type=\"submit\" value=\"register\">註冊</button></form><p>已有帳號？ <a href=\"/login\">登入</a></p><p id=\"accountNotice\" role=\"status\"></p></div>",
    "account.js"
  ],
  "/dashboard": [
    "會員總覽",
    "<h1>會員總覽</h1><div class=\"panel\"><p id=\"membershipState\"></p><div class=\"actions\"><a class=\"primary\" href=\"/demo\">測試驗證</a><a class=\"secondary\" href=\"/docs\">API 文件</a></div></div>",
    "account.js"
  ],
  "/dashboard/keys": ["金鑰管理", "<div class=\"split\"><h1>金鑰管理</h1><button id=\"createKey\" type=\"button\">建立金鑰</button></div>\n<div class=\"panel key-overview\"><div><h2>正式驗證 API</h2><p id=\"keyInfo\"></p></div><div class=\"actions\"><a class=\"secondary\" href=\"/dashboard/wallet\">錢包</a><a class=\"secondary\" href=\"/docs\">對接文件</a><a class=\"secondary\" href=\"/demo\">免費試用</a></div></div><pre id=\"keySecret\" tabindex=\"0\" hidden></pre>\n<div class=\"table\"><table><thead><tr><th>名稱</th><th>金鑰</th><th>模式</th><th>白名單</th><th>建立日期</th><th>最後使用</th><th>狀態與操作</th></tr></thead><tbody id=\"keyRows\"></tbody></table></div>\n<dialog id=\"keyDialog\" aria-labelledby=\"keyDialogTitle\"><form id=\"keyForm\"><div class=\"split\"><h2 id=\"keyDialogTitle\"></h2><button id=\"closeKey\" type=\"button\" aria-label=\"關閉\">×</button></div>\n<label id=\"keyName\">名稱<input name=\"name\" maxlength=\"48\" placeholder=\"例如「正式站」\"></label>\n<label id=\"keyMode\">驗證模式<select name=\"mode\"><option value=\"image\">圖形驗證碼</option><option value=\"adaptive\">一般人機驗證</option><option value=\"turnstile\">Cloudflare Turnstile</option><option value=\"none\">免驗證</option></select></label>\n<label id=\"keyIps\">來源 IP 或 CIDR<textarea name=\"ips\" rows=\"4\" placeholder=\"每行一個位址，例如 192.0.2.0/24\"></textarea></label>\n<p id=\"keyDialogMessage\" role=\"status\"></p><div class=\"actions\"><button id=\"cancelKey\" type=\"button\">取消</button><button id=\"saveKey\" type=\"submit\">儲存</button></div></form></dialog>", "account.js"],
  "/dashboard/wallet": [
    "錢包",
    "<h1>錢包</h1><p>目前由管理員加值。每筆金額與餘額以帳務流水為準。</p><div class=\"table\"><table><thead><tr><th>時間 (UTC)</th><th>類型</th><th>金額</th><th>餘額</th><th>請求編號</th></tr></thead><tbody id=\"ledgerRows\"></tbody></table></div>\n",
    "account.js"
  ],
  "/dashboard/requests": [
    "請求紀錄",
    "<h1>正式請求紀錄</h1><div class=\"table\"><table><thead><tr><th>時間 (UTC)</th><th>模式</th><th>結果</th><th>HTTP</th><th>耗時</th><th>請求編號</th></tr></thead><tbody id=\"memberRequests\"></tbody></table></div>",
    "account.js"
  ],
  "/admin": [
    "管理後台",
    "<h1>管理後台</h1><div class=\"panel\"><div id=\"adminArea\" hidden><h3>管理後台</h3>\n<form id=\"priceForm\"><label>預設單價 U<input type=\"number\" name=\"price\" min=\"0\" max=\"1000000\" step=\"0.01\" required></label><button>儲存單價</button></form>\n<form id=\"memberForm\"><label>會員<select name=\"id\" required></select></label>\n<label>正式 API<select name=\"active\"><option value=\"1\">開通</option><option value=\"0\">停用</option></select></label>\n<label>專屬單價 U（留空使用預設）<input type=\"number\" name=\"price\" min=\"0\" max=\"1000000\" step=\"0.01\"></label>\n<label>加值 U<input type=\"number\" name=\"credit\" min=\"0\" max=\"1000000\" step=\"0.01\" value=\"0\" required></label>\n<button>儲存會員設定</button></form></div></div>",
    "account.js"
  ]
};

const publicLinks = [['/products','驗證方式'],['/pricing','定價'],['/demo','免費試用'],['/docs','API 文件']];
const memberLinks = [['/dashboard','總覽'],['/dashboard/keys','金鑰'],['/dashboard/wallet','錢包'],['/dashboard/requests','請求紀錄'],['/admin','管理後台']];
const nav = (links, path) => links.map(([url, name]) => '<a href="'+url+'"'+(url===path?' aria-current="page"':'')+'>'+name+'</a>').join('');

export function page(path, price) {
  const embedded = path === '/embed';
  const route = pages[embedded ? '/demo' : path];
  if (!route) return null;
  const [title, content, script] = route;
  if (embedded) {
    return '<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>人機驗證</title><link rel="stylesheet" href="/style.css"><script src="/app.js" defer></script></head><body><main>'+content.split('<section id="records">')[0]+'</main></body></html>';
  }
  const admin = path === '/admin';
  const dashboard = path.startsWith('/dashboard') || admin;
  return '<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+title+'｜驗證工作台</title><link rel="stylesheet" href="/style.css">'+(script?'<script src="/'+script+'" defer></script>':'')+'</head><body class="'+(admin?'admin-page':dashboard?'member-page':path==='/'?'home-page':'public-page')+'"><header class="sitebar"><a class="brand" href="/">驗證工作台'+(admin?' · 管理後台':'')+'</a><nav aria-label="網站導覽">'+nav(publicLinks,path)+'</nav><div class="userlinks"><a href="/login">登入</a><a class="secondary" href="/dashboard">會員中心</a></div></header><div class="shell'+(dashboard?' with-sidebar':'')+'">'+(dashboard?'<aside aria-label="會員導覽"><nav>'+(admin ? nav([['/admin','管理後台'],['/dashboard','返回會員中心']],path) : nav(memberLinks,path))+'</nav></aside>':'')+'<main>'+(dashboard?'<div class="split context"><span id="memberSummary"></span><button id="logout" type="button" hidden>登出</button></div><p id="accountNotice" role="status"></p><div id="memberArea" hidden>':'')+content.replace('%%PRICE%%',(price/100).toFixed(2))+(dashboard?'</div>':'')+'</main></div><footer><a href="/">驗證工作台</a><a href="/docs">對接文件</a><a href="/register">建立帳號</a></footer></body></html>';
}
