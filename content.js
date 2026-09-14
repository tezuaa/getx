(function initGetXMedia() {
  const BOUND_ATTR = "data-gxm-bound";
  const BUTTON_CLASS = "gxm-media-download-btn";
  const HOST_CLASS = "gxm-media-host";
  const IMAGE_SELECTOR = [
    'img[src*="pbs.twimg.com/media/"]',
    'img[src*="pbs.twimg.com/ext_tw_video_thumb/"]',
    'img[src*="pbs.twimg.com/amplify_video_thumb/"]'
  ].join(",");
  const VIDEO_SELECTOR = "video";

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
    subtree: true,
    attributes: true,
    attributeFilter: ["src", "href"]
  });

  bindMediaButtons(document);

  function bindMediaButtons(root) {
    bindImageButtons(root);
    bindVideoButtons(root);
  }

  function bindImageButtons(root) {
    root.querySelectorAll(`${IMAGE_SELECTOR}:not([${BOUND_ATTR}="true"])`).forEach((imageEl) => {
      const imageUrl = normalizeCandidateUrl(imageEl.currentSrc || imageEl.src || "");
      const imageKind = getTweetMediaImageKind(imageUrl);
      if (!imageUrl || !imageKind) {
        return;
      }

      const article = findTweetContainer(imageEl);
      if (imageKind === "video" && article?.querySelector(VIDEO_SELECTOR)) {
        imageEl.setAttribute(BOUND_ATTR, "true");
        return;
      }

      const host = resolveMediaHost(imageEl, article);
      if (!host) {
        return;
      }

      imageEl.setAttribute(BOUND_ATTR, "true");
      prepareHost(host);

      const tweetId = findTweetId(article || host);
      const mediaType =
        imageKind === "video" || isLikelyVideoThumbnail(imageEl, article, host) ? "video" : "image";
      const mediaIndex =
        mediaType === "video" ? findVideoMediaIndex(article, tweetId) : findImageMediaIndex(article, imageEl);
      const buttonKey = buildButtonKey(mediaType, tweetId, mediaIndex, host);
      if (host.querySelector(`.${BUTTON_CLASS}[data-key="${buttonKey}"]`)) {
        return;
      }

      const button = buildButton(
        {
          tweetId,
          mediaIndex,
          mediaType
        },
        buttonKey,
        mediaType === "image" ? imageUrl : ""
      );

      wireButtonEvents(button);
      host.appendChild(button);
    });
  }

  function bindVideoButtons(root) {
    root.querySelectorAll(`${VIDEO_SELECTOR}:not([${BOUND_ATTR}="true"])`).forEach((videoEl) => {
      const article = findTweetContainer(videoEl);
      const host = resolveMediaHost(videoEl, article);
      if (!host) {
        return;
      }

      videoEl.setAttribute(BOUND_ATTR, "true");
      prepareHost(host);

      const tweetId = findTweetId(article || host);
      const mediaIndex = findVideoMediaIndex(article, tweetId);
      const buttonKey = buildButtonKey("video", tweetId, mediaIndex, host);
      if (host.querySelector(`.${BUTTON_CLASS}[data-key="${buttonKey}"]`)) {
        return;
      }

      const preferredUrl = getPreferredVideoUrl(videoEl, article || host);
      const button = buildButton(
        {
          tweetId,
          mediaIndex,
          mediaType: "video"
        },
        buttonKey,
        preferredUrl
      );

      wireButtonEvents(button);
      host.appendChild(button);
    });
  }

  function prepareHost(host) {
    host.classList.add(HOST_CLASS);
    ensureRelativePosition(host);
  }

  function buildButton(mediaInfo, buttonKey, preferredUrl) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = BUTTON_CLASS;
    button.dataset.key = buttonKey;
    button.dataset.tweetId = mediaInfo.tweetId || "";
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

  function onDownloadButtonClick(button) {
    const tweetId = button.dataset.tweetId || "";
    const mediaUrl = button.dataset.mediaUrl || "";
    const mediaType = button.dataset.mediaType || "image";
    const mediaIndexRaw = button.dataset.mediaIndex || "";
    const mediaIndex = mediaIndexRaw === "" ? null : Number(mediaIndexRaw);

    if ((!tweetId && !mediaUrl) || button.dataset.state === "loading") {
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

  function findTweetContainer(element) {
    return (
      element.closest('article[data-testid="tweet"]') ||
      element.closest("article") ||
      element.closest('[data-testid="cellInnerDiv"]') ||
      element.closest('[role="article"]')
    );
  }

  function findTweetId(container) {
    if (!container) {
      return "";
    }

    const pageMatch = window.location.pathname.match(/\/(?:i\/(?:web\/)?)?status\/(\d+)/);
    const pageTweetId = pageMatch?.[1] || "";
    const anchors = container.querySelectorAll(
      'a[href*="/status/"], a[href*="/i/status/"], a[href*="/i/web/status/"]'
    );
    if (
      pageTweetId &&
      Array.from(anchors).some((anchor) => {
        const href = anchor.getAttribute("href") || "";
        return href.includes(`/status/${pageTweetId}`) || href.includes(`/i/status/${pageTweetId}`);
      })
    ) {
      return pageTweetId;
    }

    for (const anchor of anchors) {
      const href = anchor.getAttribute("href") || "";
      const match = href.match(/\/(?:i\/(?:web\/)?)?status\/(\d+)/);
      if (match?.[1]) {
        return match[1];
      }
    }

    return pageTweetId;
  }

  function findImageMediaIndex(article, imageEl) {
    if (!article) {
      return null;
    }

    const images = Array.from(article.querySelectorAll(IMAGE_SELECTOR)).filter(
      (item) => getTweetMediaImageKind(item.currentSrc || item.src || "") === "image"
    );
    const index = images.indexOf(imageEl);
    return index >= 0 ? index : null;
  }

  function findVideoMediaIndex(article, tweetId) {
    if (!article || !tweetId) {
      return null;
    }

    const videoAnchors = article.querySelectorAll(
      `a[href*="/status/${tweetId}/video/"], a[href*="/i/web/status/${tweetId}/video/"]`
    );
    for (const anchor of videoAnchors) {
      const href = anchor.getAttribute("href") || "";
      const match = href.match(/\/video\/(\d+)/);
      const mediaNumber = Number(match?.[1] || "");
      if (Number.isInteger(mediaNumber) && mediaNumber > 0) {
        return mediaNumber - 1;
      }
    }

    const videos = Array.from(article.querySelectorAll(VIDEO_SELECTOR));
    return videos.length === 1 ? 0 : null;
  }

  function resolveMediaHost(mediaEl, article) {
    const knownHost = mediaEl.closest(
      '[data-testid="tweetPhoto"], [data-testid="videoPlayer"], a[href*="/status/"][href*="/photo/"], a[href*="/status/"][href*="/video/"], a[href*="/i/web/status/"][href*="/photo/"], a[href*="/i/web/status/"][href*="/video/"]'
    );

    if (knownHost) {
      return knownHost.tagName === "A" ? knownHost.parentElement || knownHost : knownHost;
    }

    let current = mediaEl.parentElement;
    while (current && current !== article && current !== document.body) {
      const rect = current.getBoundingClientRect();
      if (rect.width >= 80 && rect.height >= 80) {
        return current;
      }
      current = current.parentElement;
    }

    return mediaEl.parentElement;
  }

  function getPreferredVideoUrl(videoEl, scope) {
    const videos = [];
    videos.push(videoEl);

    if (scope) {
      scope.querySelectorAll("video").forEach((item) => {
        if (!videos.includes(item)) {
          videos.push(item);
        }
      });
    }

    const candidates = [];
    videos.forEach((item) => {
      candidates.push(normalizeCandidateUrl(item.currentSrc || ""));
      candidates.push(normalizeCandidateUrl(item.src || ""));

      item.querySelectorAll("source[src]").forEach((sourceEl) => {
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

    return (
      unique.find((url) => /\.mp4($|[?#])/i.test(url)) ||
      unique.find((url) => !/\.m3u8($|[?#])/i.test(url)) ||
      ""
    );
  }

  function buildButtonKey(mediaType, tweetId, mediaIndex, host) {
    const id = tweetId || "direct";
    const index = mediaIndex === null ? "x" : String(mediaIndex);
    return `${mediaType}_${id}_${index}_${getOrAssignHostId(host)}`;
  }

  function getOrAssignHostId(host) {
    if (host.dataset.gxmHostId) {
      return host.dataset.gxmHostId;
    }

    hostSeq += 1;
    host.dataset.gxmHostId = String(hostSeq);
    return host.dataset.gxmHostId;
  }

  function ensureRelativePosition(element) {
    const currentPosition = window.getComputedStyle(element).position;
    if (currentPosition === "static") {
      element.style.position = "relative";
    }
  }

  function isLikelyVideoThumbnail(imageEl, article, host) {
    const scopes = [host, imageEl.closest("a"), imageEl.parentElement, article].filter(Boolean);

    return scopes.some((scope) => {
      if (scope.querySelector("video")) {
        return true;
      }

      const hasPlaybackButton = Array.from(scope.querySelectorAll("button,[aria-label]")).some((item) => {
        const label = item.getAttribute("aria-label") || "";
        return /play|pause|gif|播放|暫停/i.test(label);
      });
      if (hasPlaybackButton) {
        return true;
      }

      const text = scope.textContent || "";
      if (/\b\d{1,2}:\d{2}\b|gif|無法播放媒體|cannot play media/i.test(text)) {
        return true;
      }

      return Array.from(scope.querySelectorAll('a[href*="/video/"]')).length > 0;
    });
  }

  function getTweetMediaImageKind(urlValue) {
    if (/https?:\/\/pbs\.twimg\.com\/media\//i.test(urlValue)) {
      return "image";
    }

    if (/https?:\/\/pbs\.twimg\.com\/(ext_tw_video_thumb|amplify_video_thumb)\//i.test(urlValue)) {
      return "video";
    }

    return "";
  }

  function normalizeCandidateUrl(urlValue) {
    if (typeof urlValue !== "string") {
      return "";
    }

    const trimmed = urlValue.trim().replace(/&amp;/g, "&");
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
      if (document.contains(button)) {
        setButtonState(button, "idle");
      }
    }, 2200);
  }
})();
