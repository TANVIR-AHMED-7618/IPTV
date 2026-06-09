/* MY IPTV v2 - playlist, link and live source player */

const state = {
  channels: [], filteredChannels: [], grouped: new Map(), openCategory: null,
  selectedMenu: "All", currentIndex: -1, currentChannel: null, currentCategory: null,
  hls: null, autoplay: true, rememberLast: true, search: "",
};

const $ = (id) => document.getElementById(id);
const els = {
  addMenuBtn: $("addMenuBtn"), addDropdown: $("addDropdown"), modalBackdrop: $("modalBackdrop"),
  file: $("playlistFile"), fileName: $("fileName"), loadBtn: $("loadBtn"), loadStatus: $("loadStatus"),
  linkInput: $("linkInput"), linkNameInput: $("linkNameInput"), loadLinkBtn: $("loadLinkBtn"), linkStatus: $("linkStatus"),
  liveInput: $("liveInput"), loadLiveBtn: $("loadLiveBtn"), liveStatus: $("liveStatus"), proxyPrefix: $("proxyPrefix"),
  search: $("channelSearch"), totalChannels: $("totalChannels"), categoryList: $("categoryList"), sidebar: document.querySelector(".sidebar"),
  video: $("videoPlayer"), liveFrame: $("liveFrame"), emptyState: $("emptyState"), errorState: $("errorState"), errorText: $("errorText"),
  nowPlaying: $("nowPlaying"), channelMeta: $("channelMeta"), playerStatus: document.querySelector(".player-status"), playerStateText: $("playerStateText"),
  prevBtn: $("prevBtn"), playBtn: $("playBtn"), nextBtn: $("nextBtn"), muteBtn: $("muteBtn"), volumeRange: $("volumeRange"),
  qualityBtn: $("qualityBtn"), settingsBtn: $("settingsBtn"), miniBtn: $("miniBtn"), fullBtn: $("fullBtn"),
  qualityPanel: $("qualityPanel"), qualityOptions: $("qualityOptions"), settingsPanel: $("settingsPanel"),
  autoplayToggle: $("autoplayToggle"), rememberToggle: $("rememberToggle"), fitToggle: $("fitToggle"), videoFrame: document.querySelector(".video-frame"),
  relatedSubtitle: $("relatedSubtitle"), relatedChannels: $("relatedChannels"), menuLinks: document.querySelectorAll(".menu-link"),
};

const CATEGORY_ORDER = ["News", "Entertainment", "Sports", "Science", "Education", "Others"];

init();

function init() { restoreSettings(); wireEvents(); renderEmptyCategories(); buildNativeQualityOptions(); setPlayerState("Idle"); }

function wireEvents() {
  els.addMenuBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    const open = els.addDropdown.classList.contains("hidden");
    els.addDropdown.classList.toggle("hidden", !open);
    els.addMenuBtn.setAttribute("aria-expanded", String(open));
  });

  document.querySelectorAll("[data-modal]").forEach(btn => btn.addEventListener("click", () => {
    closeAddDropdown(); openModal(btn.dataset.modal);
  }));
  document.querySelectorAll("[data-close-modal]").forEach(btn => btn.addEventListener("click", closeModal));
  els.modalBackdrop.addEventListener("click", closeModal);

  document.addEventListener("click", (e) => {
    if (!e.target.closest(".add-menu")) closeAddDropdown();
    if (!e.target.closest(".floating-panel") && !e.target.closest("#qualityBtn") && !e.target.closest("#settingsBtn")) {
      els.qualityPanel.classList.add("hidden"); els.settingsPanel.classList.add("hidden");
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { closeModal(); closeAddDropdown(); els.qualityPanel.classList.add("hidden"); els.settingsPanel.classList.add("hidden"); }
    handleKeyboard(e);
  });

  els.file.addEventListener("change", () => {
    const file = els.file.files?.[0];
    els.fileName.textContent = file ? file.name : "Choose Playlist File";
  });

  els.loadBtn.addEventListener("click", loadPlaylistFromFile);
  els.loadLinkBtn.addEventListener("click", loadSingleLink);
  els.loadLiveBtn.addEventListener("click", loadLiveSource);

  els.search.addEventListener("input", debounce(() => {
    state.search = els.search.value.trim().toLowerCase();
    state.openCategory = null;
    rebuildView();
  }, 180));

  els.menuLinks.forEach(btn => btn.addEventListener("click", () => {
    els.menuLinks.forEach(item => item.classList.remove("active"));
    btn.classList.add("active");
    state.selectedMenu = btn.dataset.menu || "All";
    state.search = ""; state.openCategory = null; els.search.value = "";
    rebuildView(); renderRelatedForCategory(state.currentCategory);
  }));

  els.prevBtn.addEventListener("click", playPreviousChannel);
  els.nextBtn.addEventListener("click", playNextChannel);
  els.playBtn.addEventListener("click", togglePlay);
  els.muteBtn.addEventListener("click", toggleMute);
  els.volumeRange.addEventListener("input", setVolume);
  els.qualityBtn.addEventListener("click", () => togglePanel("quality"));
  els.settingsBtn.addEventListener("click", () => togglePanel("settings"));
  els.fullBtn.addEventListener("click", toggleFullscreen);
  els.miniBtn.addEventListener("click", toggleMiniView);

  els.autoplayToggle.addEventListener("change", () => { state.autoplay = els.autoplayToggle.checked; saveSettings(); });
  els.rememberToggle.addEventListener("change", () => { state.rememberLast = els.rememberToggle.checked; saveSettings(); });
  els.fitToggle.addEventListener("change", () => { els.videoFrame.classList.toggle("fit", els.fitToggle.checked); saveSettings(); });
  els.proxyPrefix.addEventListener("change", saveSettings);

  els.video.addEventListener("play", () => { els.playBtn.textContent = "⏸"; setPlayerState("Playing", "playing"); });
  els.video.addEventListener("pause", () => { els.playBtn.textContent = "▶"; if (state.currentChannel) setPlayerState("Paused"); });
  els.video.addEventListener("waiting", () => { if (state.currentChannel) setPlayerState("Buffering..."); });
  els.video.addEventListener("playing", () => { if (state.currentChannel) setPlayerState("Playing", "playing"); });
  els.video.addEventListener("volumechange", () => { els.muteBtn.textContent = els.video.muted || els.video.volume === 0 ? "🔇" : "🔊"; els.volumeRange.value = els.video.volume; });
  els.video.addEventListener("error", () => { if (state.currentChannel) showPlaybackError("Browser এই stream play করতে পারছে না। Stream offline/CORS blocked/geo-blocked/DRM protected অথবা format unsupported হতে পারে। VLC দিয়ে stream URL verify করে দেখতে পারেন।"); });
}

async function loadPlaylistFromFile() {
  const file = els.file.files?.[0];
  if (!file) return showBoxStatus(els.loadStatus, "প্রথমে একটি playlist ফাইল select করুন।", "error");
  els.loadBtn.disabled = true; showBoxStatus(els.loadStatus, "Playlist পড়া হচ্ছে...", "");
  try {
    const ext = getFileExtension(file.name);
    let channels = [];
    if (ext === "xlsx" || ext === "xls") channels = await parseXlsxFile(file);
    else {
      const text = await file.text();
      if (ext === "json") channels = parseJsonPlaylist(text);
      else if (["m3u", "m3u8"].includes(ext) || text.includes("#EXTM3U") || text.includes("#EXTINF")) channels = parseM3U(text);
      else channels = parseTxtPlaylist(text);
    }
    channels = normalizeAndDedupeChannels(channels);
    if (!channels.length) throw new Error("এই ফাইল থেকে কোনো playable channel URL পাওয়া যায়নি।");
    state.channels = channels; state.currentIndex = -1; state.currentChannel = null; state.currentCategory = null; state.openCategory = null;
    localStorage.setItem("myiptv-last-playlist-name", file.name);
    rebuildView(); renderRelatedForCategory(null); closeModal();
    showBoxStatus(els.loadStatus, `${channels.length.toLocaleString()}টি channel লোড হয়েছে।`, "success");
    const lastUrl = localStorage.getItem("myiptv-last-url");
    const last = state.channels.find(c => c.url === lastUrl);
    if (last && state.rememberLast) playChannel(last.index);
  } catch (err) { console.error(err); showBoxStatus(els.loadStatus, err.message || "Playlist load করতে সমস্যা হয়েছে।", "error"); }
  finally { els.loadBtn.disabled = false; }
}

function loadSingleLink() {
  const url = els.linkInput.value.trim();
  const name = cleanText(els.linkNameInput.value.trim() || getNameFromUrl(url) || "Custom IPTV Link");
  if (!url) return showBoxStatus(els.linkStatus, "প্রথমে .m3u8 বা stream link দিন।", "error");
  if (!looksLikeStreamUrl(url)) return showBoxStatus(els.linkStatus, "Valid stream link দিন। Link সাধারণত http:// বা https:// দিয়ে শুরু হবে।", "error");
  const channel = appendSingleChannel({ name, url, category: inferCategory(name || url), logo: "" });
  rebuildView(); closeModal(); els.linkInput.value = ""; els.linkNameInput.value = "";
  showBoxStatus(els.linkStatus, "Link লোড হয়েছে।", "success"); playChannel(channel.index);
}

function loadLiveSource() {
  const url = els.liveInput.value.trim();
  if (!url) return showBoxStatus(els.liveStatus, "প্রথমে direct live link দিন।", "error");
  if (!/^https?:\/\//i.test(url)) return showBoxStatus(els.liveStatus, "Valid live URL দিন। URL অবশ্যই http:// অথবা https:// দিয়ে শুরু হতে হবে।", "error");
  closeModal(); els.liveInput.value = ""; showBoxStatus(els.liveStatus, "Live source লোড হয়েছে।", "success"); playLiveUrl(url);
}

function parseM3U(text) {
  const lines = text.replace(/\r/g, "").split("\n").map(l => l.trim()).filter(Boolean);
  const channels = []; let info = null;
  for (const line of lines) {
    if (line.startsWith("#EXTINF")) { info = parseExtInf(line); continue; }
    if (line.startsWith("#")) continue;
    if (looksLikeStreamUrl(line)) {
      channels.push({ name: cleanText(info?.name || getNameFromUrl(line) || `Channel ${channels.length + 1}`), url: line, category: cleanText(info?.category || inferCategory(info?.name || line)), logo: info?.logo || "" });
      info = null;
    }
  }
  return channels;
}
function parseExtInf(line) {
  const attrs = {}; let m; const re = /([\w-]+)="([^"]*)"/g;
  while ((m = re.exec(line))) attrs[m[1].toLowerCase()] = m[2];
  const name = line.lastIndexOf(",") >= 0 ? line.slice(line.lastIndexOf(",") + 1).trim() : "";
  return { name: attrs["tvg-name"] || attrs.name || name, category: attrs["group-title"] || attrs.group || inferCategory(name), logo: attrs["tvg-logo"] || attrs.logo || "" };
}
function parseJsonPlaylist(text) {
  const data = JSON.parse(text), channels = [];
  if (Array.isArray(data)) data.forEach(i => channels.push(jsonItemToChannel(i)));
  else if (data?.channels && Array.isArray(data.channels)) data.channels.forEach(i => channels.push(jsonItemToChannel(i)));
  else if (data && typeof data === "object") Object.entries(data).forEach(([cat, list]) => { if (Array.isArray(list)) list.forEach(i => { const ch = jsonItemToChannel(i); ch.category ||= cat; channels.push(ch); }); });
  return channels.filter(c => c.url);
}
function jsonItemToChannel(item) {
  if (typeof item === "string") return { name: getNameFromUrl(item), url: item, category: inferCategory(item), logo: "" };
  if (!item || typeof item !== "object") return {};
  const url = pickValue(item, ["url", "link", "stream", "stream_url", "m3u8", "src", "file"]);
  const name = pickValue(item, ["name", "title", "channel", "channel_name", "tvg-name"]);
  const category = pickValue(item, ["category", "group", "group-title", "group_title", "type"]);
  const logo = pickValue(item, ["logo", "tvg-logo", "tvg_logo", "image", "icon"]);
  return { name: cleanText(name || getNameFromUrl(url) || "Unnamed Channel"), url, category: cleanText(category || inferCategory(name || url)), logo: logo || "" };
}
function parseTxtPlaylist(text) {
  return text.replace(/\r/g, "").split("\n").map(l => l.trim()).filter(Boolean).map((row, idx) => {
    const parts = row.split(/[,|\t;]/).map(p => p.trim()).filter(Boolean);
    const url = parts.find(looksLikeStreamUrl) || (looksLikeStreamUrl(row) ? row : "");
    const name = parts.find(p => p !== url && !looksLikeStreamUrl(p)) || getNameFromUrl(url) || `Channel ${idx + 1}`;
    return { name, url, category: inferCategory(name), logo: "" };
  }).filter(c => c.url);
}
async function parseXlsxFile(file) {
  if (!window.XLSX) throw new Error("XLSX পড়ার library load হয়নি। Internet connection দিয়ে আবার চেষ্টা করুন।");
  const workbook = XLSX.read(await file.arrayBuffer(), { type: "array" });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  if (!sheet) throw new Error("XLSX ফাইলে কোনো sheet পাওয়া যায়নি।");
  return XLSX.utils.sheet_to_json(sheet, { defval: "" }).map((row, idx) => {
    const r = lowerKeyObject(row);
    const url = pickValue(r, ["url", "link", "stream", "stream_url", "m3u8", "src", "file"]);
    const name = pickValue(r, ["name", "title", "channel", "channel_name", "tvg-name"]) || `Channel ${idx + 1}`;
    return { name, url, category: pickValue(r, ["category", "group", "group-title", "group_title", "type"]) || inferCategory(name), logo: pickValue(r, ["logo", "tvg-logo", "tvg_logo", "image", "icon"]) };
  }).filter(c => c.url);
}

function normalizeAndDedupeChannels(channels) {
  const seen = new Set(), result = [];
  for (const raw of channels) {
    const ch = normalizeChannel(raw, result.length);
    if (!looksLikeStreamUrl(ch.url) || seen.has(dedupeKey(ch.url))) continue;
    seen.add(dedupeKey(ch.url)); result.push(ch);
  }
  return result;
}
function normalizeChannel(raw, index) { const url = String(raw?.url || "").trim(), name = cleanText(raw?.name || getNameFromUrl(url) || `Channel ${index + 1}`); return { index, name, url, category: normalizeCategory(raw?.category || inferCategory(name || url)), logo: String(raw?.logo || "").trim() }; }
function appendSingleChannel(raw) {
  const ch = normalizeChannel(raw, state.channels.length);
  const existing = state.channels.findIndex(c => dedupeKey(c.url) === dedupeKey(ch.url));
  if (existing >= 0) { state.channels[existing] = { ...state.channels[existing], ...ch, index: existing }; return state.channels[existing]; }
  ch.index = state.channels.length; state.channels.push(ch); return ch;
}

function rebuildView() {
  state.filteredChannels = state.channels.filter(c => (state.selectedMenu === "All" || c.category === state.selectedMenu) && (!state.search || c.name.toLowerCase().includes(state.search) || c.category.toLowerCase().includes(state.search)));
  state.grouped = groupChannels(state.filteredChannels);
  if (state.openCategory && !state.grouped.has(state.openCategory)) state.openCategory = null;
  renderCategories(); els.totalChannels.textContent = state.filteredChannels.length.toLocaleString();
}
function groupChannels(channels) {
  const grouped = new Map(); channels.forEach(c => { if (!grouped.has(c.category)) grouped.set(c.category, []); grouped.get(c.category).push(c); });
  const ordered = new Map(); CATEGORY_ORDER.forEach(c => grouped.has(c) && ordered.set(c, grouped.get(c))); [...grouped.keys()].sort().forEach(c => !ordered.has(c) && ordered.set(c, grouped.get(c))); return ordered;
}
function renderCategories() {
  const sidebarTop = els.sidebar.scrollTop, bodyScroll = getBodyScrollMap();
  els.categoryList.innerHTML = "";
  if (!state.filteredChannels.length) { renderEmptyCategories(); return; }
  const frag = document.createDocumentFragment();
  state.grouped.forEach((channels, category) => {
    const wrap = document.createElement("article"); wrap.className = `category ${category === state.openCategory ? "open" : ""}`;
    const header = document.createElement("button"); header.className = "category-header"; header.innerHTML = `<strong><span class="chevron">›</span>${escapeHtml(category)}</strong><span class="category-count">${channels.length}</span>`;
    header.addEventListener("click", () => { state.openCategory = state.openCategory === category ? null : category; renderCategories(); renderRelatedForCategory(state.openCategory || state.currentCategory); });
    const body = document.createElement("div"); body.className = "category-body"; body.dataset.body = category;
    if (category === state.openCategory) channels.forEach(c => body.appendChild(createChannelButton(c)));
    wrap.append(header, body); frag.appendChild(wrap);
  });
  els.categoryList.appendChild(frag); els.sidebar.scrollTop = sidebarTop;
  requestAnimationFrame(() => { restoreBodyScrollMap(bodyScroll); markActiveChannel(); });
}
function createChannelButton(channel) {
  const btn = document.createElement("button"); btn.className = `channel-btn ${state.currentIndex === channel.index ? "active" : ""}`; btn.dataset.channelIndex = channel.index; btn.title = channel.name;
  btn.innerHTML = `${renderChannelLogo(channel)}<span><span class="channel-name">${escapeHtml(channel.name)}</span><span class="channel-group">${escapeHtml(channel.category)}</span></span>`;
  btn.addEventListener("click", () => playChannel(channel.index)); return btn;
}
function renderEmptyCategories() { els.categoryList.innerHTML = `<div class="status-box">Header-এর Add বাটন থেকে playlist বা link load করলে category অনুযায়ী channel list দেখা যাবে।</div>`; els.totalChannels.textContent = "0"; }

function playChannel(index) {
  const ch = state.channels[index]; if (!ch) return;
  state.currentIndex = index; state.currentChannel = ch; state.currentCategory = ch.category;
  els.nowPlaying.textContent = ch.name; els.channelMeta.textContent = `${ch.category} • Live channel`;
  els.emptyState.classList.add("hidden"); els.errorState.classList.add("hidden");
  els.liveFrame.classList.add("hidden"); els.liveFrame.removeAttribute("src"); els.video.classList.remove("hidden"); els.playBtn.textContent = "▶";
  setPlayerState("Loading..."); setupStream(ch);
  if (state.rememberLast) localStorage.setItem("myiptv-last-url", ch.url);
  markActiveChannel(); renderRelatedForCategory(ch.category);
}
function setupStream(channel) {
  destroyHls();
  const url = applyProxy(channel.url), isM3u8 = /\.m3u8($|\?)/i.test(url) || url.includes("m3u8");
  els.video.pause(); els.video.removeAttribute("src"); els.video.load();
  if (isM3u8 && window.Hls && Hls.isSupported()) {
    state.hls = new Hls({ enableWorker: true, lowLatencyMode: true, backBufferLength: 60, maxBufferLength: 45, maxMaxBufferLength: 90, liveSyncDurationCount: 3, liveMaxLatencyDurationCount: 8 });
    state.hls.loadSource(url); state.hls.attachMedia(els.video);
    state.hls.on(Hls.Events.MANIFEST_PARSED, () => { buildQualityOptions(state.hls); safeAutoPlay(); });
    state.hls.on(Hls.Events.LEVEL_SWITCHED, (_, d) => updateActiveQuality(d.level));
    state.hls.on(Hls.Events.ERROR, (_, data) => { if (!data.fatal) return; if (data.type === Hls.ErrorTypes.NETWORK_ERROR) state.hls.startLoad(); else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) state.hls.recoverMediaError(); else { showPlaybackError("HLS stream play করা যায়নি। Source offline, blocked, geo-restricted অথবা DRM protected হতে পারে।"); destroyHls(); } });
  } else if (els.video.canPlayType("application/vnd.apple.mpegurl") || !isM3u8) {
    els.video.src = url; buildNativeQualityOptions(); els.video.addEventListener("loadedmetadata", safeAutoPlay, { once: true });
  } else showPlaybackError("এই browser HLS stream support করছে না। Chrome/Edge/Firefox হলে internet connection দিয়ে hls.js library load করুন।");
}
function playLiveUrl(url) {
  destroyHls(); state.currentIndex = -1; state.currentChannel = null; state.currentCategory = null; markActiveChannel(); renderRelatedForCategory(null);
  els.nowPlaying.textContent = "Direct Live"; els.channelMeta.textContent = "External live source"; els.emptyState.classList.add("hidden"); els.errorState.classList.add("hidden");
  if (isDirectVideoUrl(url)) { els.liveFrame.classList.add("hidden"); els.liveFrame.removeAttribute("src"); els.video.classList.remove("hidden"); setupStream({ name: "Direct Live", url, category: "Live", logo: "", index: -1 }); return; }
  els.video.pause(); els.video.removeAttribute("src"); els.video.load(); els.video.classList.add("hidden");
  els.liveFrame.classList.remove("hidden"); els.liveFrame.src = getEmbeddableUrl(url); buildNativeQualityOptions(); setPlayerState("Live view", "playing");
}
async function safeAutoPlay() {
  if (!state.autoplay) return setPlayerState("Ready");
  try { await els.video.play(); }
  catch { try { els.video.muted = true; await els.video.play(); setPlayerState("Playing muted", "playing"); showTemporaryPlayerNote("Autoplay policy এড়াতে muted play শুরু হয়েছে। চাইলে Unmute করুন।"); } catch { setPlayerState("Autoplay blocked"); els.errorState.classList.remove("hidden"); els.errorText.textContent = "Browser autoplay block করেছে। Player-এর Play বাটনে ক্লিক করুন।"; } }
}
function showTemporaryPlayerNote(msg) { els.channelMeta.textContent = `${state.currentCategory || "Live"} • ${msg}`; setTimeout(() => { if (state.currentChannel) els.channelMeta.textContent = `${state.currentChannel.category} • Live channel`; }, 4200); }

function togglePlay() { if (els.video.classList.contains("hidden") || (!els.video.src && !state.hls)) return; els.video.paused ? els.video.play().catch(() => showPlaybackError("Play শুরু করা যায়নি। Stream বা browser policy সমস্যা হতে পারে।")) : els.video.pause(); }
function playPreviousChannel() { const list = state.filteredChannels.length ? state.filteredChannels : state.channels; if (!list.length) return; const i = list.findIndex(c => c.index === state.currentIndex); playChannel((i <= 0 ? list[list.length - 1] : list[i - 1]).index); }
function playNextChannel() { const list = state.filteredChannels.length ? state.filteredChannels : state.channels; if (!list.length) return; const i = list.findIndex(c => c.index === state.currentIndex); playChannel((i < 0 || i >= list.length - 1 ? list[0] : list[i + 1]).index); }
function toggleMute() { els.video.muted = !els.video.muted; }
function setVolume() { els.video.volume = Number(els.volumeRange.value); els.video.muted = els.video.volume === 0; }
function toggleFullscreen() { !document.fullscreenElement ? els.videoFrame.requestFullscreen?.() : document.exitFullscreen?.(); }
async function toggleMiniView() { if (els.video.classList.contains("hidden")) return showBoxStatus(els.liveStatus, "Iframe/website live source-এ browser Mini View support নাও করতে পারে।", "error"); try { document.pictureInPictureElement ? await document.exitPictureInPicture() : await els.video.requestPictureInPicture(); } catch { showBoxStatus(els.loadStatus, "Mini View চালু করা যায়নি। আগে channel play করুন।", "error"); } }
function togglePanel(type) { const q = type === "quality"; els.qualityPanel.classList.toggle("hidden", !q || !els.qualityPanel.classList.contains("hidden")); els.settingsPanel.classList.toggle("hidden", q || !els.settingsPanel.classList.contains("hidden")); }
function buildQualityOptions(hls) { els.qualityOptions.innerHTML = ""; const auto = qualityBtn("Auto", () => { hls.currentLevel = -1; updateActiveQuality(-1); }, true); els.qualityOptions.appendChild(auto); hls.levels.forEach((l, i) => els.qualityOptions.appendChild(qualityBtn(l.height ? `${l.height}p` : `Level ${i + 1}`, () => { hls.currentLevel = i; updateActiveQuality(i); }))); if (!hls.levels.length) buildNativeQualityOptions(); }
function qualityBtn(text, fn, active=false) { const b = document.createElement("button"); b.className = `quality-option ${active ? "active" : ""}`; b.textContent = text; b.addEventListener("click", fn); return b; }
function buildNativeQualityOptions() { els.qualityOptions.innerHTML = `<button class="quality-option active">Auto / Source</button>`; }
function updateActiveQuality(level) { els.qualityOptions.querySelectorAll(".quality-option").forEach((o, i) => o.classList.toggle("active", level === -1 ? i === 0 : i === level + 1)); }
function renderRelatedForCategory(category) { els.relatedChannels.innerHTML = ""; const related = category ? state.channels.filter(c => c.category === category && c.index !== state.currentIndex).slice(0, 18) : []; els.relatedSubtitle.textContent = category ? `${category} category থেকে related channel` : "Same category channels will appear here."; if (!related.length) { els.relatedChannels.innerHTML = `<div class="status-box">Channel select করলে related channel এখানে দেখাবে।</div>`; return; } related.forEach(c => { const b = document.createElement("button"); b.className = "related-item"; b.innerHTML = `${renderChannelLogo(c)}<span><span class="channel-name">${escapeHtml(c.name)}</span><span class="channel-group">${escapeHtml(c.category)}</span></span>`; b.addEventListener("click", () => playChannel(c.index)); els.relatedChannels.appendChild(b); }); }
function destroyHls() { if (state.hls) { state.hls.destroy(); state.hls = null; } }
function showPlaybackError(msg) { els.errorState.classList.remove("hidden"); els.errorText.textContent = msg; setPlayerState("Error", "error"); }
function setPlayerState(text, cls="") { els.playerStateText.textContent = text; els.playerStatus.classList.remove("playing", "error"); if (cls) els.playerStatus.classList.add(cls); }
function showBoxStatus(box, msg, type="") { box.textContent = msg; box.className = `status-box ${type}`; }
function markActiveChannel() { document.querySelectorAll(".channel-btn.active").forEach(b => b.classList.remove("active")); if (state.currentIndex < 0) return; document.querySelector(`.channel-btn[data-channel-index="${state.currentIndex}"]`)?.classList.add("active"); }
function getBodyScrollMap() { const m = {}; document.querySelectorAll("[data-body]").forEach(b => m[b.dataset.body] = b.scrollTop); return m; }
function restoreBodyScrollMap(m) { document.querySelectorAll("[data-body]").forEach(b => { if (typeof m[b.dataset.body] === "number") b.scrollTop = m[b.dataset.body]; }); }
function openModal(id) { els.modalBackdrop.classList.remove("hidden"); document.querySelectorAll(".modal").forEach(m => m.classList.toggle("hidden", m.id !== id)); setTimeout(() => document.querySelector(`#${id} input:not([type='file'])`)?.focus(), 80); }
function closeModal() { els.modalBackdrop.classList.add("hidden"); document.querySelectorAll(".modal").forEach(m => m.classList.add("hidden")); }
function closeAddDropdown() { els.addDropdown.classList.add("hidden"); els.addMenuBtn.setAttribute("aria-expanded", "false"); }

function normalizeCategory(category) { const raw = cleanText(category || ""), lower = raw.toLowerCase(); if (!raw) return "Others"; if (lower.includes("news")) return "News"; if (/(sport|cricket|football|soccer|tennis|nba|nfl|fifa|espn|star sports|sky sports)/i.test(lower)) return "Sports"; if (/(science|discovery|nat geo|national geographic|animal|history|space|nature)/i.test(lower)) return "Science"; if (/(education|learn|school|university|course|documentary|kids learning)/i.test(lower)) return "Education"; if (/(entertainment|movie|cinema|drama|music|series|show|comedy|hbo|sony|zee|star plus|colors)/i.test(lower)) return "Entertainment"; return CATEGORY_ORDER.includes(raw) ? raw : inferCategory(raw); }
function inferCategory(value="") { const t = String(value).toLowerCase(); if (/(news|cnn|bbc|aljazeera|sky news|dw|rt news|fox news|nbc news|abc news|somoy|jamuna|ekattor|independent)/.test(t)) return "News"; if (/(sport|sports|cricket|football|soccer|tennis|golf|fifa|nba|nfl|formula|espn|bein|star sports|sky sports|ptv sports|tsports|t sports)/.test(t)) return "Sports"; if (/(science|discovery|nat geo|national geographic|animal planet|history|space|nature|wild|explore)/.test(t)) return "Science"; if (/(education|educational|learn|school|university|course|tutorial|documentary|kids learning|classroom)/.test(t)) return "Education"; if (/(movie|cinema|drama|music|series|show|comedy|entertainment|hbo|sony|zee|star plus|colors|mtv|natok)/.test(t)) return "Entertainment"; return "Others"; }
function lowerKeyObject(obj) { const out = {}; Object.entries(obj).forEach(([k, v]) => out[String(k).trim().toLowerCase()] = v); return out; }
function pickValue(obj, keys) { for (const k of keys) if (obj?.[k] !== undefined && obj?.[k] !== null && String(obj[k]).trim() !== "") return String(obj[k]).trim(); return ""; }
function getFileExtension(name) { return String(name).split(".").pop().toLowerCase(); }
function looksLikeStreamUrl(v) { return /^(https?:\/\/|rtmp:\/\/|rtsp:\/\/|udp:\/\/)/i.test(String(v || "").trim()); }
function isDirectVideoUrl(url) { return /\.(m3u8|mp4|webm|ogg|mov|m4v)($|\?)/i.test(url) || url.includes(".m3u8"); }
function applyProxy(url) { const p = els.proxyPrefix.value.trim(); if (!p) return url; return p.includes("{url}") ? p.replace("{url}", encodeURIComponent(url)) : p + url; }
function getEmbeddableUrl(url) { const id = extractYouTubeId(url); return id ? `https://www.youtube.com/embed/${id}?autoplay=1&mute=1&playsinline=1&rel=0` : url; }
function extractYouTubeId(url) { try { const u = new URL(url), h = u.hostname.replace(/^www\./, ""); if (h === "youtu.be") return u.pathname.split("/").filter(Boolean)[0] || ""; if (h.includes("youtube.com")) { if (u.searchParams.get("v")) return u.searchParams.get("v"); const p = u.pathname.split("/").filter(Boolean), i = p.findIndex(x => ["embed", "live", "shorts"].includes(x)); if (i >= 0 && p[i + 1]) return p[i + 1]; } } catch {} return ""; }
function dedupeKey(url) { return String(url || "").trim().replace(/\?.*$/, ""); }
function getNameFromUrl(url="") { try { const clean = decodeURIComponent(String(url).split("?")[0]); return (clean.split("/").filter(Boolean).pop() || "").replace(/\.(m3u8|m3u|mp4|ts|webm|ogg|mov|m4v)$/i, "").replace(/[_-]+/g, " ").trim(); } catch { return ""; } }
function cleanText(v) { return String(v || "").replace(/\s+/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').trim(); }
function renderChannelLogo(ch) { const first = escapeHtml((ch.name || "TV").slice(0, 1).toUpperCase()); if (ch.logo && /^https?:\/\//i.test(ch.logo)) return `<span class="channel-logo"><img src="${escapeAttribute(ch.logo)}" alt="" loading="lazy" onerror="this.remove();this.parentElement.textContent='${first}'" /></span>`; return `<span class="channel-logo">${first}</span>`; }
function escapeHtml(v) { return String(v || "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#039;"); }
function escapeAttribute(v) { return escapeHtml(v).replaceAll("`", "&#096;"); }
function debounce(fn, delay) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), delay); }; }
function handleKeyboard(e) { if (e.target.matches("input,textarea")) return; if (e.code === "Space") { e.preventDefault(); togglePlay(); } else if (e.code === "ArrowRight") playNextChannel(); else if (e.code === "ArrowLeft") playPreviousChannel(); else if (e.key.toLowerCase() === "m") toggleMute(); else if (e.key.toLowerCase() === "f") toggleFullscreen(); }
function restoreSettings() { const s = JSON.parse(localStorage.getItem("myiptv-settings") || "{}"); state.autoplay = s.autoplay ?? true; state.rememberLast = s.rememberLast ?? true; els.autoplayToggle.checked = state.autoplay; els.rememberToggle.checked = state.rememberLast; els.fitToggle.checked = s.fit ?? false; els.proxyPrefix.value = s.proxyPrefix || ""; els.videoFrame.classList.toggle("fit", els.fitToggle.checked); const last = localStorage.getItem("myiptv-last-playlist-name"); if (last) els.fileName.textContent = `Last: ${last}`; }
function saveSettings() { localStorage.setItem("myiptv-settings", JSON.stringify({ autoplay: els.autoplayToggle.checked, rememberLast: els.rememberToggle.checked, fit: els.fitToggle.checked, proxyPrefix: els.proxyPrefix.value.trim() })); }
