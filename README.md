# 驗證服務

獨立的驗證網站與 API。使用 Node.js 24 和內建 SQLite，無第三方 npm 套件。包含公開註冊、登入、會員中心、管理後台、金鑰輪替、請求測試台、錢包與瀏覽器 SDK。

## 部署到 Render

1. 解壓縮，把資料夾內檔案（包含 `.gitignore`）推到自己的 GitHub 儲存庫。
2. 在 Render 建立 Blueprint，選取該 GitHub 儲存庫。內附 `render.yaml`，它會建立單一 Node Web Service 及 1 GB 持久磁碟，屬付費配置。
3. 在 Render 填寫至少 8 字元的 `ADMIN_PASSWORD`。首次啟動會建立預設管理員 `admin`，可選填 `ADMIN_USERNAME` 改用自己的帳號。既有管理員的密碼不會因環境變數改動而更新。
4. 部署完成後開啟 Render 提供的網址。先註冊測試會員，再用管理員登入，在 `/dashboard/admin` 開通測試會員與加值。
5. 正式啟用 Turnstile 時，設定 `TURNSTILE_SITEKEY`、`TURNSTILE_SECRET` 和 `TURNSTILE_HOSTNAME`，主機名填實際驗證站的網域，不含通訊協定。

本機可以執行 `npm start`，預設 http://127.0.0.1:3000 。本機管理員同樣由上述管理員環境變數建立。

## 客戶串接

1. 會員中心建立正式 API Key，複製後由合作方後端保管。每個會員最多可同時啟用五把金鑰。各把可獨立改名、設定白名單、輪替或停用。
2. 合作方後端以 `apikey` 標頭呼叫 `POST /v1/verify/session`，JSON 送入 `{"player":"客戶系統會員編號"}`。申請通行證免費。回應包含 `session`、`expiresIn`、`scope` 和開啟驗證頁的 `path`。
3. 合作方網頁載入本服務的 `/sdk/verify-embed.js`。在使用者點按時以 `VerificationStudio.open({ session })` 開啟驗證視窗。也可以直接開啟 `path`。金鑰只放在合作方後端。
4. 合作方後端向 `POST /v1/verify/result` 傳入相同的 `player`、`session` 及金鑰。202 表示等待驗證，200 且 `ok: true` 才表示通過。結果查詢可重送。SDK 的完成通知只用來觸發後端查詢。
5. 來源白名單接受 IPv4、IPv6 和 CIDR，可逐行填入。應用程式比對 TCP 來源，不直接信任任意轉送標頭。Render 反向代理環境須另接可信的來源 IP 設定，驗收前請把白名單留空。
6. 可在站上沙盒操作免驗證、一般人機驗證、圖形驗證碼和已設定的 Turnstile。圖形模式為基礎挑戰。一般模式按請求頻率出題。

## 計費和資料

預設每次 0.15 U，可在後台調整全站單價及會員專屬價。通行證建立時鎖定單價。正式付費模式驗證成功才扣款，扣款和錢包流水使用同一個 SQLite 交易。沙盒、免驗證、驗證失敗與逾期免費。錢包以管理員手動加值，沒有支付閘道。U 是站內記帳單位。

資料庫持久保存會員、金鑰、價格、錢包與扣款紀錄。進行中的通行證和短期驗證結果暫存於服務記憶體，重啟後需重新申請。此版本使用單一服務執行個體。公開註冊目前以電子郵件和密碼建立帳號，尚無寄信驗證、忘記密碼和自動支付。

## 網站入口

首頁 `/`，驗證方式 `/products`，定價 `/pricing`，試用 `/demo`，文件 `/docs`，註冊 `/register`，登入 `/login`。會員總覽在 `/dashboard`，另有金鑰、錢包、正式請求紀錄與管理員分頁。

### 客戶原頁嵌入

合作方後端申請通行證時送入 `{"player":"會員識別碼","origin":"https://客戶網站網域"}`，把回應的 `session` 交給前端。該網站前端載入本服務的 `/sdk/verify-embed.js`，並執行 `await VerificationStudio.mount({container: document.querySelector('#verify'), session})`。完成通知只有請求編號。合作方後端仍需呼叫結果 API，確認 `ok: true` 才接受操作。

嵌入模式不依賴第三方 Cookie。正式網域用 HTTPS，本機開發可用 localhost 或 127.0.0.1。合作方若設定 CSP，須允許本服務為 script-src 和 frame-src。原本不帶 origin 的通行證使用獨立驗證頁或彈窗。

嵌入元件預設隱藏。免驗證模式及一般人機模式的低風險請求會在背景送交後端，只有後端要求圖形挑戰或 Turnstile 時顯示視窗。一般人機模式會跨通行證計算同一客戶及會員識別碼的短時間請求頻率。嵌入結果只通知請求編號，合作方仍須查驗。
