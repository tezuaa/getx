const MEDIA_API_ENDPOINTS = [
  "https://api.fxtwitter.com/status/",
  "https://api.vxtwitter.com/Twitter/status/"
];

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type !== "DOWNLOAD_TWEET_MEDIA") {
    return;
  }

  let mediaIndex = null;
  let preferredUrl = null;
  let preferredType = "image";
  try {
    mediaIndex = parseMediaIndex(message.mediaIndex);
    preferredUrl = parsePreferredUrl(message.preferredUrl);
    preferredType = normalizeType(message.preferredType || "image");
  } catch (error) {
    sendResponse({
      ok: false,
      error: error instanceof Error ? error.message : "Invalid request data."
    });
    return false;
  }

  downloadTweetMedia(message.tweetId, mediaIndex, preferredUrl, preferredType)
    .then((result) => sendResponse({ ok: true, ...result }))
    .catch((error) => {
      sendResponse({
        ok: false,
        error: error instanceof Error ? error.message : "Unknown error"
      });
    });

  return true;
});

async function downloadTweetMedia(
  tweetId,
  mediaIndex = null,
  preferredUrl = null,
  preferredType = "image"
) {
  if (preferredUrl) {
    try {
      const finalDirectUrl = enhanceMediaUrl(preferredUrl, preferredType);
      const ext = detectExtension(finalDirectUrl, preferredType);
      const order = Number.isInteger(mediaIndex) ? mediaIndex + 1 : 1;
      const filename = `twitter_${tweetId || "media"}_${String(order).padStart(2, "0")}.${ext}`;
      const downloadId = await downloadFile(finalDirectUrl, filename);
      return { count: 1, downloadIds: [downloadId] };
    } catch (error) {
      // If direct URL download fails (often for temporary video URLs), fall back to API lookup.
      if (!/^\d+$/.test(String(tweetId))) {
        throw error;
      }
    }
  }

  if (!/^\d+$/.test(String(tweetId))) {
    throw new Error("Invalid tweet id.");
  }

  const payload = await fetchTweetPayload(tweetId);
  const mediaItems = extractMediaItems(payload);

  if (mediaItems.length === 0) {
    throw new Error("No downloadable media found in this tweet.");
  }

  let targetIndices = mediaItems.map((_, index) => index);
  if (mediaIndex !== null) {
    if (mediaIndex >= 0 && mediaIndex < mediaItems.length) {
      targetIndices = [mediaIndex];
    } else if (preferredType === "video") {
      const fallbackVideoIndex = mediaItems.findIndex((item) => item.type === "video");
      if (fallbackVideoIndex < 0) {
        throw new Error("No downloadable video found in this tweet.");
      }
      targetIndices = [fallbackVideoIndex];
    } else {
      throw new Error("Selected media index is out of range.");
    }
  } else if (preferredType === "video") {
    const firstVideoIndex = mediaItems.findIndex((item) => item.type === "video");
    if (firstVideoIndex >= 0) {
      targetIndices = [firstVideoIndex];
    }
  }

  const downloadIds = [];
  for (let i = 0; i < targetIndices.length; i += 1) {
    const mediaOrder = targetIndices[i];
    const media = mediaItems[mediaOrder];
    const finalUrl = enhanceMediaUrl(media.url, media.type);
    const ext = detectExtension(finalUrl, media.type);
    const filename = `twitter_${tweetId}_${String(mediaOrder + 1).padStart(2, "0")}.${ext}`;
    const id = await downloadFile(finalUrl, filename);
    downloadIds.push(id);
  }

  return { count: downloadIds.length, downloadIds };
}

async function fetchTweetPayload(tweetId) {
  const errors = [];

  for (const baseUrl of MEDIA_API_ENDPOINTS) {
    const endpoint = `${baseUrl}${tweetId}`;
    try {
      const response = await fetch(endpoint, {
        method: "GET",
        headers: { Accept: "application/json" }
      });

      if (!response.ok) {
        errors.push(`${new URL(baseUrl).hostname}: ${response.status}`);
        continue;
      }

      const payload = await response.json();
      if (payload && Object.keys(payload).length > 0) {
        return payload;
      }

      errors.push(`${new URL(baseUrl).hostname}: empty response`);
    } catch (error) {
      errors.push(
        `${new URL(baseUrl).hostname}: ${
          error instanceof Error ? error.message : "request failed"
        }`
      );
    }
  }

  throw new Error(`Media API failed (${errors.join("; ")}).`);
}

function parseMediaIndex(value) {
  if (value === null || value === undefined || value === "") {
    return null;
  }

  const index = Number(value);
  if (!Number.isInteger(index) || index < 0) {
    throw new Error("Invalid media index.");
  }

  return index;
}

function parsePreferredUrl(value) {
  if (value === null || value === undefined || value === "") {
    return null;
  }

  if (typeof value !== "string") {
    throw new Error("Invalid preferred media url.");
  }

  const trimmed = value.trim().replace(/&amp;/g, "&");
  if (!trimmed) {
    return null;
  }

  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }

  throw new Error("Invalid preferred media url.");
}

function extractMediaItems(payload) {
  const found = [];
  const seenUrls = new Set();

  const addMedia = (urlValue, typeValue = "image") => {
    const url = normalizeUrl(urlValue);
    if (!url || seenUrls.has(url)) {
      return;
    }

    const type = normalizeType(typeValue);
    seenUrls.add(url);
    found.push({ type, url });
  };

  const chooseVariant = (variants) => {
    if (!Array.isArray(variants)) {
      return null;
    }

    const mp4Variants = variants
      .map((item) => ({
        url: normalizeUrl(item?.url),
        bitrate: Number(item?.bitrate) || 0
      }))
      .filter((item) => item.url && !item.url.includes(".m3u8"));

    if (mp4Variants.length === 0) {
      return null;
    }

    mp4Variants.sort((a, b) => b.bitrate - a.bitrate);
    return mp4Variants[0].url;
  };

  const parseMediaNode = (node, forcedType) => {
    if (!node) {
      return;
    }

    if (typeof node === "string") {
      addMedia(node, forcedType || "image");
      return;
    }

    if (typeof node !== "object") {
      return;
    }

    const nodeType = forcedType || node.type || node.media_type || node.kind || "";

    const variantUrl =
      chooseVariant(node.variants) ||
      chooseVariant(node.video?.variants) ||
      chooseVariant(node.video_info?.variants);

    if (variantUrl) {
      addMedia(variantUrl, "video");
      return;
    }

    const directUrl =
      node.url ||
      node.download_url ||
      node.source ||
      node.src ||
      node.media_url_https ||
      node.media_url ||
      node.video_url;

    if (directUrl) {
      addMedia(directUrl, nodeType);
    }
  };

  const candidateArrays = [
    payload?.tweet?.media?.all,
    payload?.tweet?.media?.videos,
    payload?.tweet?.media?.photos,
    payload?.media?.all,
    payload?.media?.videos,
    payload?.media?.photos,
    payload?.media_extended,
    payload?.media,
    payload?.mediaDetails,
    payload?.mediaURLs,
    payload?.photos,
    payload?.videos,
    payload?.tweet?.media,
    payload?.tweet?.media_extended,
    payload?.data?.tweet?.media,
    payload?.legacy?.extended_entities?.media
  ];

  candidateArrays.forEach((list) => {
    if (!Array.isArray(list)) {
      return;
    }
    list.forEach((item) => parseMediaNode(item));
  });

  if (found.length === 0) {
    crawlForMedia(payload, parseMediaNode);
  }

  return found;
}

function crawlForMedia(value, onNode, depth = 0) {
  if (depth > 4 || value == null) {
    return;
  }

  if (Array.isArray(value)) {
    value.forEach((item) => crawlForMedia(item, onNode, depth + 1));
    return;
  }

  if (typeof value !== "object") {
    return;
  }

  const keys = Object.keys(value);

  if (typeof value.url === "string" || typeof value.media_url_https === "string") {
    onNode(value);
  }

  keys.forEach((key) => {
    const normalized = key.toLowerCase();
    if (
      normalized.includes("media") ||
      normalized.includes("photo") ||
      normalized.includes("video") ||
      normalized === "variants"
    ) {
      crawlForMedia(value[key], onNode, depth + 1);
    }
  });
}

function normalizeType(typeValue) {
  const value = String(typeValue || "").toLowerCase();
  if (value.includes("video") || value.includes("gif")) {
    return "video";
  }
  return "image";
}

function normalizeUrl(urlValue) {
  if (typeof urlValue !== "string") {
    return null;
  }

  let url = urlValue.trim().replace(/&amp;/g, "&");
  if (!url) {
    return null;
  }

  if (url.startsWith("//")) {
    url = `https:${url}`;
  }

  if (!/^https?:\/\//i.test(url)) {
    return null;
  }

  return url;
}

function detectExtension(urlValue, type) {
  let extension = "";
  try {
    const url = new URL(urlValue);
    const path = url.pathname || "";
    const pathMatch = path.match(/\.([a-zA-Z0-9]{2,5})$/);
    if (pathMatch) {
      extension = pathMatch[1].toLowerCase();
    }

    if (!extension) {
      const format = url.searchParams.get("format");
      if (format) {
        extension = format.toLowerCase();
      }
    }
  } catch (_error) {
    extension = "";
  }

  if (extension) {
    return extension;
  }

  return type === "video" ? "mp4" : "jpg";
}

function enhanceMediaUrl(urlValue, type) {
  if (type !== "image") {
    return urlValue;
  }

  try {
    const url = new URL(urlValue);
    if (url.hostname.endsWith("twimg.com")) {
      url.searchParams.set("name", "orig");
      return url.toString();
    }
  } catch (_error) {
    return urlValue;
  }

  return urlValue;
}

function downloadFile(url, filename) {
  return new Promise((resolve, reject) => {
    chrome.downloads.download(
      {
        url,
        filename,
        conflictAction: "uniquify",
        saveAs: false
      },
      (downloadId) => {
        if (chrome.runtime.lastError || !downloadId) {
          reject(
            new Error(chrome.runtime.lastError?.message || "Download failed.")
          );
          return;
        }
        resolve(downloadId);
      }
    );
  });
}
