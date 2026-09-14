# GetXMedia

一個 Chrome Extension（Manifest V3），會在 X/Twitter 的媒體區塊上加入下載按鈕，讓你一鍵下載推文中的圖片與影片。

目前版本：`0.2.2`

## 功能特色

- 在推文時間軸與推文詳情頁的每個媒體區塊（圖片/影片）注入 `下載` 按鈕
- 單一媒體下載：按哪個媒體的按鈕，就下載哪個媒體
- 同時支援 X 與舊版 Twitter 網域：
- `https://x.com/*`
- `https://twitter.com/*`
- 圖片與影片處理策略：
- 圖片：優先嘗試原圖品質 URL（可用時加上 `name=orig`）
- 影片：優先使用頁面可取得的直連 URL，失敗時回退到推文 API 解析
- 支援動態載入內容：透過 MutationObserver 處理無限捲動時間軸

## 運作方式

1. `content.js` 監看推文 DOM 更新，並在媒體上注入下載按鈕。
2. 使用者點擊按鈕後，content script 傳訊息給 `background.js`。
3. `background.js` 解析可下載的媒體 URL：
- 先用畫面可見媒體 URL（快速路徑）
- 若不成功，再回退到 `api.vxtwitter.com`（影片尤其常用）
4. 透過 `chrome.downloads.download` 執行下載。

## 專案結構

- `manifest.json`：擴充套件中繼資料、權限、host 權限與腳本註冊
- `content.js`：DOM 掃描、按鈕注入、點擊事件處理、媒體 URL 擷取
- `content.css`：下載按鈕樣式與位置（左上角）
- `background.js`：媒體解析、URL 正規化、回退策略與下載執行
- `popup.html` / `popup.js`：簡易 popup 提示

## 權限說明

- `downloads`：使用 Chrome Downloads API 寫入下載檔案
- `tabs`：讓 popup 判斷目前分頁是否在 X/Twitter
- Host 權限：
- `https://x.com/*`
- `https://twitter.com/*`
- `https://api.fxtwitter.com/*`
- `https://api.vxtwitter.com/*`
- `https://*.twimg.com/*`
- `https://video.twimg.com/*`

## 安裝方式（開發者模式）

1. 打開 Chrome，進入 `chrome://extensions/`
2. 開啟 `開發人員模式`
3. 點擊 `載入未封裝項目`
4. 選擇專案資料夾：
- `C:\Users\ze135\Desktop\project\getxmedia`

## 使用方式

1. 前往 `x.com` 或 `twitter.com` 的推文頁面（時間軸/詳情頁皆可）
2. 將游標移到媒體區塊（圖片或影片）
3. 點擊該媒體左上角的 `下載` 按鈕
4. 檔案會儲存到 Chrome 預設下載資料夾

## 已知限制

- X 的影片 URL 可能是暫時性、帶 token，或為串流格式（`m3u8`），部分推文可能下載失敗。
- 某些推文版型下，媒體索引對應可能不完全精準，回退 API 時會改抓第一個可用影片。
- 媒體解析依賴外部 API（`api.vxtwitter.com`）的可用性與回傳格式穩定度。
- 若 X/Twitter 調整前端 DOM 結構，可能需要更新 `content.js` 的 selector。

## 疑難排解

- 按鈕沒出現：
- 到 `chrome://extensions/` 重新載入擴充套件
- 對 X 頁面做強制重整（`Ctrl+F5`）
- 確認該媒體位於一般推文卡片版型
- 點了沒反應：
- 在 `chrome://extensions/` 查看 extension 錯誤（Service Worker / Inspect views）
- 確認 host 權限沒有被瀏覽器或外掛阻擋
- 影片下載失敗：
- 先重試一次（影片 URL 可能過期）
- 改到推文詳情頁再點下載

## 更新紀錄

### 0.2.2

- 修正影片封面被誤判成圖片下載的問題
- 針對 `pbs.twimg.com/media/` 影片封面加入 DOM 判斷：若同一媒體卡含 Play/Pause 按鈕、影片元素、時間碼或 `/video/` 線索，會改走影片下載流程
- Tweet ID 偵測優先使用目前頁面的外層 tweet，避免 quoted video card 先抓到內層連結造成行為不穩定

### 0.2.1

- 修正部分影片無法下載的問題
- 媒體 API fallback 改為優先使用 `api.fxtwitter.com`
- 保留 `api.vxtwitter.com` 作為備援來源
- 強化 `media.all` / `media.videos` / `tweet.media.videos` 等回傳格式解析

### 0.2.0

- 更新 X 改版後的媒體偵測邏輯
- 圖片改為直接掃描 `pbs.twimg.com/media/` 圖片元素，不再依賴 `/photo/N` 連結
- 影片改為直接掃描頁面中的 `video` 元素與影片縮圖，降低 DOM 改版造成按鈕消失的機率
- 放寬 tweet id 偵測，支援一般 `/status/` 與 `/i/web/status/` 格式

### 0.1.0

- 初版 Chrome Extension
- 支援在 X/Twitter 媒體區塊加入下載按鈕
- 支援圖片與影片下載 fallback

## 本機開發

- 此專案沒有 build 步驟，使用原生 JS/CSS/HTML。
- 主要除錯位置：
- Content Script：按鈕注入、DOM selector 比對
- Background Service Worker：媒體 URL 解析與下載失敗

## 合規聲明

請遵守 X/Twitter 服務條款、著作權法與所在地法規。僅下載你有權限保存的內容。
