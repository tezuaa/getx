(function initGetXMedia() {
  const PHOTO_PROCESSED_ATTR = "data-gxm-photo-bound";
  const VIDEO_PROCESSED_ATTR = "data-gxm-video-bound";
  const BUTTON_CLASS = "gxm-media-download-btn";
  const HOST_CLASS = "gxm-media-host";
  const PHOTO_SELECTOR = 'article[data-testid="tweet"] a[href*="/status/"][href*="/photo/"]';
  const VIDEO_SELECTOR = 'article[data-testid="tweet"] video';

  let hostSeq = 0;

  let scanScheduled = false;

  const scheduleScan = () => {
    if (scanScheduled) {
      return;
    }
    scanScheduled = true;

    requestAnimationFrame(() => {
      scanScheduled = false;
      bindMediaButtons(document);
    });
  };

  const observer = new MutationObserver(() => scheduleScan());
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true
  });

  bindMediaButtons(document);

  function bindMediaButtons(root) {
    bindPhotoButtons(root);
    bindVideoButtons(root);
  }

  function bindPhotoButtons(root) {
    const mediaAnchors = root.querySelectorAll(
      `${PHOTO_SELECTOR}:not([${PHOTO_PROCESSED_ATTR}="true"])`
    );

    mediaAnchors.forEach((anchor) => {
      const mediaInfo = parsePhotoInfo(anchor.getAttribute("href") || "");
      if (!mediaInfo) {
        return;
      }

      const host = resolveMediaHost(anchor);
      if (!host) {
        return;
      }

      anchor.setAttribute(PHOTO_PROCESSED_ATTR, "true");
      host.classList.add(HOST_CLASS);
      ensureRelativePosition(host);

      const hostId = getOrAssignHostId(host);
      const buttonKey = `p_${mediaInfo.tweetId}_${mediaInfo.mediaIndex}_${hostId}`;
      if (host.querySelector(`.${BUTTON_CLASS}[data-key="${buttonKey}"]`)) {
        return;
      }

      const preferredUrl = getPreferredMediaUrl(host, mediaInfo.mediaType);
      const button = buildButton(mediaInfo, buttonKey, preferredUrl);
      wireButtonEvents(button);
      host.appendChild(button);
    });
  }

  function bindVideoButtons(root) {
    const videos = root.querySelectorAll(`${VIDEO_SELECTOR}:not([${VIDEO_PROCESSED_ATTR}="true"])`);

    videos.forEach((videoEl) => {
      videoEl.setAttribute(VIDEO_PROCESSED_ATTR, "true");

      const article = videoEl.closest('article[data-testid="tweet"]');
      const tweetId = findTweetId(article);
      if (!tweetId) {
        return;
      }

      const host = resolveVideoHost(videoEl);
      if (!host) {
        return;
      }

      host.classList.add(HOST_CLASS);
      ensureRelativePosition(host);

      const mediaIndex = findVideoMediaIndex(article, tweetId);
      const hostId = getOrAssignHostId(host);
      const indexKey = mediaIndex === null ? "x" : String(mediaIndex);
      const buttonKey = `v_${tweetId}_${indexKey}_${hostId}`;
      if (host.querySelector(`.${BUTTON_CLASS}[data-key="${buttonKey}"]`)) {
        return;
      }

      const mediaInfo = {
        tweetId,
        mediaIndex,
        mediaType: "video"
      };

      const preferredUrl = getPreferredMediaUrl(host, "video");
      const button = buildButton(mediaInfo, buttonKey, preferredUrl);
      wireButtonEvents(button);
      host.appendChild(button);
    });
  }

  function buildButton(mediaInfo, buttonKey, preferredUrl) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = BUTTON_CLASS;
    button.dataset.key = buttonKey;
    button.dataset.tweetId = mediaInfo.tweetId;
    button.dataset.mediaIndex = mediaInfo.mediaIndex === null ? "" : String(mediaInfo.mediaIndex);
    button.dataset.mediaType = mediaInfo.mediaType;
    button.dataset.defaultLabel = "下載";
    button.dataset.state = "idle";
    button.textContent = "下載";
    button.title = "下載此媒體";
    button.setAttribute("aria-label", "下載此媒體");

    if (preferredUrl) {
      button.dataset.mediaUrl = preferredUrl;
    }

    return button;
  }

  function wireButtonEvents(button) {
    const stopEvent = (event) => {
      event.preventDefault();
      event.stopImmediatePropagation();
      event.stopPropagation();
    };

    button.addEventListener("pointerdown", stopEvent, true);
    button.addEventListener("mousedown", stopEvent);
    button.addEventListener("touchstart", stopEvent, { passive: false });
    button.addEventListener("click", (event) => {
      stopEvent(event);
      onDownloadButtonClick(button);
    });
  }

  function getOrAssignHostId(host) {
    if (host.dataset.gxmHostId) {
      return host.dataset.gxmHostId;
    }
    hostSeq += 1;
    host.dataset.gxmHostId = String(hostSeq);
    return host.dataset.gxmHostId;
  }

  function findTweetId(article) {
    if (!article) {
      return "";
    }

    const anchors = article.querySelectorAll('a[href*="/status/"]');
    for (const anchor of anchors) {
      const href = anchor.getAttribute("href") || "";
      const match = href.match(/\/status\/(\d+)/);
      if (match?.[1]) {
        return match[1];
      }
    }

    return "";
  }

  function findVideoMediaIndex(article, tweetId) {
    if (!article || !tweetId) {
      return null;
    }

    const videoAnchors = article.querySelectorAll(`a[href*="/status/${tweetId}/video/"]`);
    for (const anchor of videoAnchors) {
      const href = anchor.getAttribute("href") || "";
      const match = href.match(/\/video\/(\d+)/);
      const mediaNumber = Number(match?.[1] || "");
      if (Number.isInteger(mediaNumber) && mediaNumber > 0) {
        return mediaNumber - 1;
      }
    }

    return null;
  }

  function resolveVideoHost(videoEl) {
    const player = videoEl.closest('div[data-testid="videoPlayer"]');
    if (player) {
      return player;
    }

    const nearestContainer = videoEl.closest("div");
    if (nearestContainer) {
      return nearestContainer;
    }

    return videoEl.parentElement;
  }

  function resolveMediaHost(anchor) {
    const photoHost = anchor.closest('div[data-testid="tweetPhoto"]');
    if (photoHost) {
      return photoHost;
    }
    return anchor.parentElement;
  }

  function ensureRelativePosition(element) {
    if (!element) {
      return;
    }
    const currentPosition = window.getComputedStyle(element).position;
    if (currentPosition === "static") {
      element.style.position = "relative";
    }
  }

  function parsePhotoInfo(href) {
    const match = href.match(/\/status\/(\d+)\/photo\/(\d+)/);
    if (!match) {
      return null;
    }

    const tweetId = match[1];
    const mediaNumber = Number(match[2]);
    if (!tweetId || !Number.isInteger(mediaNumber) || mediaNumber <= 0) {
      return null;
    }

    return {
      tweetId,
      mediaIndex: mediaNumber - 1,
      mediaType: "image"
    };
  }

  function onDownloadButtonClick(button) {
    const tweetId = button.dataset.tweetId;
    const mediaIndexRaw = button.dataset.mediaIndex || "";
    const mediaIndex = mediaIndexRaw === "" ? null : Number(mediaIndexRaw);
    const mediaUrl = button.dataset.mediaUrl || "";
    const mediaType = button.dataset.mediaType || "image";

    if (!tweetId || button.dataset.state === "loading") {
      return;
    }

    if (mediaIndex !== null && (!Number.isInteger(mediaIndex) || mediaIndex < 0)) {
      return;
    }

    setButtonState(button, "loading");

    chrome.runtime.sendMessage(
      {
        type: "DOWNLOAD_TWEET_MEDIA",
        tweetId,
        mediaIndex,
        preferredUrl: mediaUrl,
        preferredType: mediaType
      },
      (response) => {
        if (chrome.runtime.lastError) {
          setButtonState(button, "error", "擴充套件連線失敗");
          resetButtonStateLater(button);
          return;
        }

        if (!response?.ok) {
          setButtonState(button, "error", response?.error || "下載失敗");
          resetButtonStateLater(button);
          return;
        }

        setButtonState(button, "success", "已下載");
        resetButtonStateLater(button);
      }
    );
  }

  function getPreferredMediaUrl(container, mediaType) {
    if (mediaType === "image") {
      const imageEl = container.querySelector("img");
      const imageUrl = normalizeCandidateUrl(imageEl?.currentSrc || imageEl?.src || "");
      return imageUrl;
    }

    const article = container.closest('article[data-testid="tweet"]');
    const videoElements = [];

    const directVideos = container.querySelectorAll("video");
    directVideos.forEach((video) => videoElements.push(video));

    if (article) {
      article.querySelectorAll("video").forEach((video) => {
        if (!videoElements.includes(video)) {
          videoElements.push(video);
        }
      });
    }

    const candidates = [];
    videoElements.forEach((videoEl) => {
      candidates.push(normalizeCandidateUrl(videoEl.currentSrc || ""));
      candidates.push(normalizeCandidateUrl(videoEl.src || ""));

      videoEl.querySelectorAll("source[src]").forEach((sourceEl) => {
        candidates.push(normalizeCandidateUrl(sourceEl.getAttribute("src") || ""));
      });
    });

    return chooseBestVideoCandidate(candidates);
  }

  function chooseBestVideoCandidate(candidates) {
    const unique = [];
    const seen = new Set();

    candidates.forEach((candidate) => {
      if (!candidate || candidate.startsWith("blob:") || seen.has(candidate)) {
        return;
      }
      seen.add(candidate);
      unique.push(candidate);
    });

    if (unique.length === 0) {
      return "";
    }

    const preferredMp4 = unique.find((url) => /\.mp4($|[?#])/i.test(url));
    if (preferredMp4) {
      return preferredMp4;
    }

    const nonM3u8 = unique.find((url) => !/\.m3u8($|[?#])/i.test(url));
    if (nonM3u8) {
      return nonM3u8;
    }

    return "";
  }

  function normalizeCandidateUrl(urlValue) {
    if (typeof urlValue !== "string") {
      return "";
    }

    const trimmed = urlValue.trim();
    if (!trimmed) {
      return "";
    }

    if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith("blob:")) {
      return trimmed;
    }

    return "";
  }

  function setButtonState(button, state, titleText) {
    const defaultLabel = button.dataset.defaultLabel || "下載";
    button.dataset.state = state;

    if (state === "loading") {
      button.textContent = "下載中";
      button.disabled = true;
      button.title = titleText || "正在下載媒體";
      return;
    }

    if (state === "success") {
      button.textContent = "完成";
      button.disabled = false;
      button.title = titleText || "下載完成";
      return;
    }

    if (state === "error") {
      button.textContent = "失敗";
      button.disabled = false;
      button.title = titleText || "下載失敗";
      return;
    }

    button.dataset.state = "idle";
    button.textContent = defaultLabel;
    button.disabled = false;
    button.title = "下載此媒體";
  }

  function resetButtonStateLater(button) {
    window.setTimeout(() => {
      if (!document.contains(button)) {
        return;
      }
      setButtonState(button, "idle");
    }, 2200);
  }
})();
