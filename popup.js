const hintEl = document.getElementById("domainHint");

chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
  const activeUrl = tabs?.[0]?.url || "";
  if (activeUrl.startsWith("https://x.com/") || activeUrl.startsWith("https://twitter.com/")) {
    hintEl.textContent = "目前頁面已啟用擴充套件。";
  } else {
    hintEl.textContent = "請前往 x.com 或 twitter.com 使用此擴充套件。";
  }
});
