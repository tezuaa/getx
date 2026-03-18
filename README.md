# GetXMedia

A Chrome Extension (Manifest V3) that adds a download button directly on X/Twitter media cards, so you can download photos and videos from tweets with one click.

## Features

- Injects a `下載` button on each media block (photo/video) in tweet timeline/detail pages
- Per-media download: click the button on a specific media item to download only that item
- Supports both X and legacy Twitter domains:
- `https://x.com/*`
- `https://twitter.com/*`
- Image and video handling:
- Images: prefers original quality URL (`name=orig` when available)
- Videos: tries direct media URL first, then falls back to tweet API parsing
- Dynamic timeline support: works with infinite scrolling content via mutation observation

## How It Works

1. `content.js` watches tweet DOM updates and injects media-level download buttons.
2. When clicked, content script sends a message to `background.js`.
3. `background.js` resolves downloadable media URL:
- first from visible media URL (fast path)
- then from `api.vxtwitter.com` as fallback (especially for videos)
4. Download is executed by `chrome.downloads.download`.

## Project Structure

- `manifest.json`: Extension metadata, permissions, host permissions, script registration
- `content.js`: DOM scanning, button injection, click handling, media URL extraction
- `content.css`: Media download button styling and placement (left-top corner)
- `background.js`: Media resolution, URL normalization, fallback logic, download execution
- `popup.html` / `popup.js`: Minimal extension popup and usage hint

## Permissions

- `downloads`: required to save files via Chrome Downloads API
- `tabs`: used by popup to detect whether current tab is on X/Twitter
- Host permissions:
- `https://x.com/*`
- `https://twitter.com/*`
- `https://api.vxtwitter.com/*`
- `https://*.twimg.com/*`
- `https://video.twimg.com/*`

## Install (Developer Mode)

1. Open Chrome and go to `chrome://extensions/`
2. Enable `Developer mode`
3. Click `Load unpacked`
4. Select this folder:
- `C:\Users\ze135\Desktop\project\getxmedia`

## Usage

1. Open a tweet timeline or tweet detail page on `x.com` / `twitter.com`
2. Move cursor to media area (photo/video)
3. Click the `下載` button in the left-top corner of that media block
4. File is downloaded to your default Chrome download folder

## Known Limitations

- Video URLs on X can be temporary, tokenized, or stream-based (`m3u8`), so some tweets may fail.
- For some tweet layouts, media index mapping may be approximate, and fallback API chooses first available video.
- Media resolution depends on external API (`api.vxtwitter.com`) behavior and payload stability.
- Platform-side changes in X/Twitter DOM may require selector updates in `content.js`.

## Troubleshooting

- Button not showing:
- Reload extension in `chrome://extensions/`
- Hard refresh X page (`Ctrl+F5`)
- Check if media is in a standard tweet card layout
- Click has no response:
- Open extension error logs in `chrome://extensions/` -> `Service Worker` / `Inspect views`
- Verify host permissions are not blocked
- Video download fails:
- Retry once (some video URLs expire quickly)
- Try opening tweet detail page and click again

## Local Development

- There is no build step. This project uses plain JS/CSS/HTML.
- Main debug entry points:
- content script: button injection/DOM matching issues
- background service worker: media URL extraction/download failures

## Compliance Note

Use this tool responsibly and comply with X/Twitter terms, copyright laws, and local regulations. Only download content you have the right to save.
