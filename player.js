"use strict";
const $ = (id) => document.getElementById(id),
  v = $("screen"),
  api = window.libraryAPI;
const icons = {
  cinema: "M2 5h20v14H2ZM2 8h20M2 16h20",
  sliders: "M3 7h3m4 0h11M3 17h11m4 0h3M6 5h4v4H6zM14 15h4v4h-4z",
  back: "M20 12H4m7 7-7-7 7-7",
  play: "M6 4L20 12 6 20Z",
  pause: "M7 5h2v14H7ZM15 5h2v14h-2Z",
  replay: "M4 11A8 8 0 1 1 6 18M4 5v7h7",
  next: "M5 5l10 7-10 7ZM19 5v14",
  prev: "M4 10a8 8 0 1 1 1 7M4 5v5h5",
  skip: "M20 10a8 8 0 1 0-1 7M20 5v5h-5",
  sound: "M3 9h4l5-4v14l-5-4H3ZM16 9q3 3 0 6M19 5q6 7 0 14",
  mute: "M3 9h4l5-4v14l-5-4H3ZM16 9l6 6m0-6-6 6",
  layers: "M2 7l10-5 10 5-10 5ZM2 12l10 5 10-5M2 17l10 5 10-5",
  cc: "M2 4H22V20H2ZM10 10H6V14H10M18 10H14V14H18",
  pip: "M2 4H22V20H2ZM12 11H19V17H12Z",
  full: "M3 9V4h6M15 4h6v5M21 15v5h-6M9 20H3v-5",
  exit: "M9 4v5H3M21 9h-6V4M15 20v-5h6M3 15h6v5",
};
function icon(el, key) {
  const skip = ["prev", "skip"].includes(key);
  el.innerHTML =
    '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="' +
    icons[key] +
    '" fill="' +
    (["play", "pause"].includes(key) ? "currentColor" : "none") +
    '"/>' +
    (skip
      ? '<text x="12" y="16" font-size="9" font-weight="700" text-anchor="middle" stroke="none" fill="currentColor">10</text>'
      : "") +
    "</svg>";
  if (el.title) el.setAttribute("aria-label", el.title);
}
document
  .querySelectorAll("[data-icon]")
  .forEach((b) => icon(b, b.dataset.icon));
let item,
  index = 0,
  next,
  resume = 0,
  hls,
  loadId = 0,
  hlsScript,
  ready = false,
  failed = false,
  leaving = false;
let toastTimer, idleTimer, skipKey, track;
const store = (key, val) => {
  try {
    if (val !== undefined) localStorage.setItem(key, val);
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
function time(t) {
  t = Math.max(0, Math.floor(t || 0));
  const h = Math.floor(t / 3600),
    m = Math.floor(t / 60) % 60;
  return (
    (h ? h + ":" : "") +
    String(m).padStart(h ? 2 : 1, "0") +
    ":" +
    String(t % 60).padStart(2, "0")
  );
}
const duration = () => (Number.isFinite(v.duration) ? v.duration : 0);
const pref = (key, value) =>
  store("player.v3." + key, value === undefined ? undefined : String(value));
const readNumber = (key, fallback, min, max) => {
  const raw = pref(key);
  return raw !== null && Number.isFinite(+raw) && +raw >= min && +raw <= max
    ? +raw
    : fallback;
};
let introRange,
  countdown,
  ctx,
  gainNode,
  stallTimer,
  pausedByHost = false;
const ambient = $("ambient"),
  paint = ambient.getContext("2d");
function draw() {
  if (
    !$("glow").checked ||
    !ready ||
    failed ||
    v.readyState < 2 ||
    document.hidden
  )
    return;
  try {
    paint.drawImage(v, 0, 0, ambient.width, ambient.height);
    ambient.hidden = false;
  } catch {
    ambient.hidden = true;
  }
}
$("glow").checked = pref("glow") === "true";
$("glow").onchange = () => {
  pref("glow", $("glow").checked);
  ambient.hidden = true;
  draw();
};
setInterval(() => {
  if (!v.paused && $("glow").checked) draw();
}, 200);
$("autoNext").checked = pref("autoNext") !== "false";
$("autoNext").onchange = () => {
  pref("autoNext", $("autoNext").checked);
  if (!$("autoNext").checked) cancelNext();
};
function cancelNext() {
  clearInterval(countdown);
  $("cancelNext").hidden = true;
  if (next)
    $("upNext").textContent = "Play S" + next.season + " E" + next.episode;
}
function scheduleNext() {
  cancelNext();
  if (!next || !$("autoNext").checked || leaving || failed || !v.ended) return;
  let remaining = 10;
  $("cancelNext").hidden = false;
  const update = () =>
    ($("upNext").textContent =
      "S" + next.season + " E" + next.episode + " in " + remaining + "s");
  update();
  countdown = setInterval(() => {
    if (!v.ended || leaving || failed) {
      cancelNext();
      return;
    }
    if (--remaining <= 0) {
      cancelNext();
      leave("next");
      return;
    }
    update();
  }, 1000);
}
$("cancelNext").onclick = cancelNext;
$("cinema").onclick = () => api.send("cinema");
// Connecting a cross-origin media element to Web Audio would silence its audio.
function prepareGain() {
  const supported =
    window.AudioContext &&
    item.sources.every(
      (s) =>
        /^file:/i.test(s.url) ||
        (/\.m3u8(?:[?#]|$)/i.test(s.url) &&
          !v.canPlayType("application/vnd.apple.mpegurl")),
    );
  $("gain").disabled = !supported;
  $("gainNote").textContent = supported
    ? "Boost quiet audio with peak limiting. Resets for each video."
    : "Boost available with local files and compatible HLS streams.";
}
$("gain").oninput = async () => {
  const gain = $("gain");
  if (gain.disabled) return;
  try {
    if (!ctx) {
      const audio = new AudioContext();
      await audio.resume();
      if (ctx) {
        await audio.close();
        return;
      }
      const boost = audio.createGain(),
        compressor = audio.createDynamicsCompressor(),
        limiter = audio.createWaveShaper();
      compressor.threshold.value = -5;
      compressor.knee.value = 4;
      compressor.ratio.value = 16;
      compressor.attack.value = 0.003;
      compressor.release.value = 0.12;
      const curve = new Float32Array(4097);
      for (let i = 0; i < curve.length; i++) {
        const x = (2 * i) / (curve.length - 1) - 1;
        curve[i] =
          Math.abs(x) <= 0.85
            ? x
            : Math.sign(x) *
              (0.85 + 0.12 * Math.tanh((Math.abs(x) - 0.85) / 0.12));
      }
      limiter.curve = curve;
      audio
        .createMediaElementSource(v)
        .connect(boost)
        .connect(compressor)
        .connect(limiter)
        .connect(audio.destination);
      ctx = audio;
      gainNode = boost;
    }
    gainNode.gain.setTargetAtTime(
      Number(gain.value) / 100,
      ctx.currentTime,
      0.04,
    );
    $("level").textContent = gain.value + "%";
    gain.style.setProperty(
      "--progress",
      ((Number(gain.value) - 100) / 80) * 100 + "%",
    );
  } catch {
    gain.value = "100";
    gain.disabled = true;
    $("gainNote").textContent = "Audio boost unavailable.";
  }
};
function parseMarker(raw) {
  const fields = raw.trim().split(":");
  if (
    fields.length > 3 ||
    !fields.every((s, i) => /^\d+$/.test(s) && (!i || Number(s) < 60))
  )
    return NaN;
  return fields.reduce((total, s) => total * 60 + Number(s), 0);
}
function populateMarkers() {
  $("from").value = introRange ? time(introRange.start) : "";
  $("to").value = introRange ? time(introRange.end) : "";
  $("intro").title = introRange
    ? "Skip to " + time(introRange.end)
    : "Skip forward " + $("interval").value + " seconds";
  $("validation").hidden = true;
  timeline();
}
$("set").onclick = () => {
  const start = parseMarker($("from").value || "0"),
    end = parseMarker($("to").value);
  if (
    !Number.isFinite(start) ||
    !Number.isFinite(end) ||
    end <= start ||
    end > (duration() || 86400)
  ) {
    $("validation").textContent =
      "Enter start and end times within this episode, such as 0:42 and 2:03.";
    $("validation").hidden = false;
    return;
  }
  introRange = { start, end };
  pref("intro." + item.id, JSON.stringify(introRange));
  populateMarkers();
  panel();
  toast("Intro times saved for this episode");
};
$("clear").onclick = () => {
  introRange = null;
  pref("intro." + item.id, "");
  populateMarkers();
};
function wake() {
  document.body.classList.remove("idle");
  clearTimeout(idleTimer);
  if (!v.paused && !failed && $("panel").hidden)
    idleTimer = setTimeout(() => {
      if (
        !v.paused &&
        $("panel").hidden &&
        !document.querySelector("#tools:hover,#timeline:hover")
      )
        document.body.classList.add("idle");
    }, 3000);
}
function toast(msg) {
  wake();
  $("toast").textContent = msg;
  $("toast").hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($("toast").hidden = true), 2800);
}
function panel(id) {
  $("panel").hidden = !id;
  document
    .querySelectorAll("#panel section")
    .forEach((el) => (el.hidden = el.id !== id));
  document
    .querySelectorAll("[data-panel]")
    .forEach((el) =>
      el.setAttribute("aria-expanded", String(el.dataset.panel === id)),
    );
  wake();
}
document
  .querySelectorAll("[data-panel]")
  .forEach(
    (el) =>
      (el.onclick = () =>
        panel(
          $(el.dataset.panel).hidden || $("panel").hidden
            ? el.dataset.panel
            : null,
        )),
  );
document.addEventListener("pointerdown", (e) => {
  if (!e.target.closest("#panel,[data-panel]")) panel();
});
document.addEventListener("mousemove", wake);
function progress() {
  if (!item || !ready || leaving || failed) return;
  api.send("progress", {
    time: v.currentTime || 0,
    duration: duration(),
    paused: v.paused,
    ended: v.ended,
    index,
  });
}
setInterval(() => {
  if (!v.paused) progress();
}, 2000);
function leave(action) {
  if (leaving) return;
  cancelNext();
  progress();
  leaving = true;
  v.pause();
  api.send(action);
}
$("back").onclick = () => leave("library");
$("upNext").onclick = $("next").onclick = () => leave("next");
function render() {
  $("play").title = v.paused ? "Play (Space)" : "Pause (Space)";
  icon($("play"), v.paused ? "play" : "pause");
  $("center").hidden = !v.paused || v.ended || failed || !ready;
  $("finish").hidden = !v.ended || failed;
  $("problem").hidden = !failed;
  if (ready || failed) $("loading").hidden = true;
  wake();
}
function fail(reason) {
  if (leaving || failed) return;
  clearTimeout(stallTimer);
  cancelNext();
  ambient.hidden = true;
  if (ready) {
    v.pause();
    progress();
  }
  failed = true;
  v.pause();
  render();
  $("reason").textContent = reason;
  $("another").hidden = item.sources.length < 2;
  $("another").textContent =
    "Try " +
    (
      item.sources[(index + 1) % item.sources.length]?.label || "next source"
    ).slice(0, 32);
}
function watchStall() {
  clearTimeout(stallTimer);
  stallTimer = setTimeout(() => {
    if (!leaving && !failed && (!ready || (!v.paused && v.readyState < 3)))
      fail(
        "The video is taking too long to load. Retry or switch to a different source.",
      );
  }, 25000);
}
function timeline() {
  const d = duration(),
    t = v.currentTime || 0;
  $("seek").disabled = !d;
  $("seek").max = d || 1;
  $("seek").value = t;
  $("seek").style.setProperty("--progress", (d ? (t / d) * 100 : 0) + "%");
  $("current").textContent = time(t);
  $("duration").textContent = d ? time(d) : ready ? "Live" : "--:--";
  $("seek").setAttribute("aria-valuetext", time(t));
  $("intro").hidden =
    item?.kind !== "tv" ||
    !ready ||
    failed ||
    v.ended ||
    !d ||
    !!(introRange && (t < introRange.start || t >= introRange.end));
}
function play() {
  if (pausedByHost) return;
  if (ctx?.state === "suspended") ctx.resume().catch(() => {});
  const attempt = loadId;
  v.play().catch((e) => {
    if (attempt !== loadId) return;
    if (e.name === "NotAllowedError") {
      render();
      toast("Press play to start");
    } else if (e.name !== "AbortError")
      fail("Check the file format or try a different video source.");
  });
}
function jump(delta) {
  if (duration())
    v.currentTime = Math.max(0, Math.min(duration(), v.currentTime + delta));
}
function toggle() {
  pausedByHost = false;
  if (failed) load(index);
  else if (v.paused) play();
  else v.pause();
}
function rate(n) {
  pref("speed", n);
  v.defaultPlaybackRate = n;
  v.playbackRate = n;
  $("speed").textContent = n + "×";
  document
    .querySelectorAll("#speeds button")
    .forEach((b) => b.classList.toggle("active", b.dataset.rate === String(n)));
}
for (const n of [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2]) {
  const btn = document.createElement("button");
  btn.textContent = n === 1 ? "Normal" : n + "×";
  btn.dataset.rate = n;
  btn.onclick = () => {
    rate(n);
    panel();
  };
  $("speeds").append(btn);
}
rate(readNumber("speed", 1, 0.5, 2));
$("intro").onclick = () =>
  jump(
    introRange ? introRange.end - v.currentTime : Number($("interval").value),
  );
$("interval").onchange = () => {
  const secs = Math.max(
    1,
    Math.min(600, Math.round(Number($("interval").value) || 85)),
  );
  store(skipKey, String(secs));
  $("interval").value = secs;
  if (!introRange) $("intro").title = "Skip forward " + secs + " seconds";
};
function sound() {
  pref("volume", v.volume);
  pref("muted", v.muted);
  const n = v.muted ? 0 : v.volume;
  $("volume").value = n;
  $("volume").style.setProperty("--progress", n * 100 + "%");
  $("sound").title = n ? "Mute (M)" : "Unmute (M)";
  icon($("sound"), n ? "sound" : "mute");
}
v.volume = readNumber("volume", 1, 0, 1);
v.muted = pref("muted") === "true";
sound();
v.onvolumechange = sound;
$("volume").oninput = () => {
  v.volume = Number($("volume").value);
  v.muted = false;
};
$("sound").onclick = () => {
  v.muted = !v.muted;
  if (!v.volume) {
    v.volume = 0.5;
    v.muted = false;
  }
};
$("seek").oninput = () => {
  v.currentTime = Number($("seek").value);
};
$("seek").onpointermove = (e) => {
  if (!duration()) return;
  const p = Math.max(0, Math.min(1, e.offsetX / e.target.clientWidth));
  $("hover").hidden = false;
  $("hover").style.left = Math.min(96, Math.max(4, p * 100)) + "%";
  $("hover").textContent = time(p * duration());
};
$("seek").onpointerleave = () => ($("hover").hidden = true);
$("play").onclick = $("center").onclick = toggle;
$("prev").onclick = () => jump(-10);
$("skip").onclick = () => jump(10);
$("replay").onclick = () => {
  pausedByHost = false;
  v.currentTime = 0;
  play();
};
$("retry").onclick = () => load(index);
$("another").onclick = () => load((index + 1) % item.sources.length);
$("pip").onclick = async () => {
  try {
    if (document.pictureInPictureElement) await document.exitPictureInPicture();
    else await v.requestPictureInPicture();
  } catch {
    toast("Picture in picture is unavailable for this source");
  }
};
$("full").onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    toast("Fullscreen is unavailable");
  }
};
document.onfullscreenchange = () => {
  const full = !!document.fullscreenElement;
  $("full").title = full ? "Exit fullscreen (F)" : "Fullscreen (F)";
  icon($("full"), full ? "exit" : "full");
};
let clickTimer;
v.onclick = () => {
  clearTimeout(clickTimer);
  clickTimer = setTimeout(toggle, 210);
};
v.ondblclick = () => {
  clearTimeout(clickTimer);
  $("full").click();
};
v.onloadedmetadata = () => {
  if (!v.currentSrc || failed) return;
  ready = true;
  v.playbackRate = v.defaultPlaybackRate;
  if (resume > 0 && resume < duration() - 3) {
    v.currentTime = resume;
    toast("Resumed at " + time(resume));
  }
  resume = 0;
  timeline();
  render();
};
v.onplay = () => {
  cancelNext();
  render();
  progress();
};
v.onpause = () => {
  render();
  progress();
};
v.onended = () => {
  render();
  progress();
  scheduleNext();
};
v.onplaying = () => {
  clearTimeout(stallTimer);
  render();
  progress();
};
v.onwaiting = () => {
  if (!failed && !v.paused) {
    $("loading").hidden = false;
    watchStall();
  }
};
v.onseeked = () => {
  draw();
  if (!v.ended) cancelNext();
  render();
  progress();
};
v.ontimeupdate = v.ondurationchange = timeline;
v.onerror = () => {
  if (v.error)
    fail(
      "The file may be unavailable or the video format may be unsupported. Try another source.",
    );
};
function ensureHls() {
  if (!hlsScript)
    hlsScript = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "node_modules/hls.js/dist/hls.min.js";
      script.onload = resolve;
      script.onerror = reject;
      document.head.append(script);
    });
  return hlsScript;
}
async function load(i) {
  clearTimeout(stallTimer);
  cancelNext();
  watchStall();
  ambient.hidden = true;
  const id = ++loadId;
  if (ready && v.currentTime > 0 && !v.ended) resume = v.currentTime;
  ready = false;
  failed = false;
  index = i;
  if (hls) {
    hls.destroy();
    hls = null;
  }
  v.pause();
  v.removeAttribute("src");
  v.load();
  panel();
  render();
  timeline();
  $("loading").hidden = false;
  const src = item.sources[i];
  $("label").textContent = src?.label || "Source " + (i + 1);
  document
    .querySelectorAll("#sources button")
    .forEach((b, j) => b.classList.toggle("active", i === j));
  try {
    const url = new URL(src.url);
    if (!["file:", "https:"].includes(url.protocol)) throw Error();
    if (
      /\.m3u8$/i.test(url.pathname) &&
      !v.canPlayType("application/vnd.apple.mpegurl")
    ) {
      await ensureHls();
      if (id !== loadId) return;
      if (!window.Hls.isSupported()) throw Error();
      hls = new Hls({ enableWorker: false });
      hls.on(Hls.Events.ERROR, (_, err) => {
        if (err.fatal && id === loadId)
          fail(
            "This stream could not load. Check that the server allows playback in TeejFox or try a different source.",
          );
      });
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        if (id === loadId) play();
      });
      hls.loadSource(url.href);
      hls.attachMedia(v);
    } else {
      v.src = url.href;
      play();
    }
  } catch {
    fail(
      "Choose a supported local file or a direct HTTPS video URL. Web pages cannot be played here.",
    );
  }
}
function subtitles(url) {
  if (!/^data:text\/vtt[;,]|^file:\/\//i.test(url)) return;
  track?.remove();
  track = document.createElement("track");
  track.kind = "subtitles";
  track.label = "External subtitles";
  track.default = true;
  track.onload = () => {
    $("enabled").disabled = false;
    $("enabled").checked = true;
    $("enabled").onchange();
    toast("Subtitles loaded");
  };
  track.onerror = () => {
    toast("Unable to load subtitles. Choose a WebVTT file.");
    $("enabled").checked = false;
    $("enabled").disabled = true;
  };
  track.src = url;
  v.append(track);
  track.track.mode = "showing";
}
$("enabled").onchange = () => {
  if (track) track.track.mode = $("enabled").checked ? "showing" : "disabled";
  $("captions").classList.toggle("active", $("enabled").checked);
};
$("add").onclick = () => {
  panel();
  api.send("subtitle");
};
for (const id of ["size", "color", "shade"]) {
  const saved = pref(id);
  if (id === "shade") $(id).checked = saved !== "false";
  else if ([...$(id).options].some((o) => o.value === saved))
    $(id).value = saved;
  $(id).onchange = () => {
    pref(id, id === "shade" ? $(id).checked : $(id).value);
    const css = document.documentElement.style;
    css.setProperty("--cc-size", $("size").value + "vh");
    css.setProperty("--cc-color", $("color").value);
    css.setProperty("--cc-bg", $("shade").checked ? "#000b" : "transparent");
  };
}
$("shade").onchange();
document.addEventListener("keydown", (e) => {
  if (e.ctrlKey || e.altKey || e.metaKey) return;
  if (e.key === "Escape") {
    if (!$("panel").hidden) panel();
    else if (!$("cancelNext").hidden) cancelNext();
    else if (!document.fullscreenElement) leave("library");
    return;
  }
  if (e.target.closest("select,input[type=number],input[type=text]")) return;
  const key = e.key.toLowerCase(),
    id = {
      " ": "play",
      k: "play",
      arrowleft: "prev",
      arrowright: "skip",
      f: "full",
      t: "cinema",
      m: "sound",
    }[key];
  if (id) {
    e.preventDefault();
    $(id).click();
    wake();
  }
});
api.listen((data) => {
  if (data.accent)
    document.documentElement.style.setProperty("--accent", data.accent);
  if (data.control) {
    if (data.control === "pause") {
      pausedByHost = true;
      cancelNext();
      v.pause();
      return;
    }
    if (data.control === "resume") {
      pausedByHost = false;
      if (failed) load(index);
      else if (v.paused && (ready || v.currentSrc || v.hasAttribute("src")))
        play();
      return;
    }
    if (data.control === "seek" && Number.isFinite(data.time)) {
      const position = Math.max(0, data.time);
      if (ready && duration()) v.currentTime = Math.min(position, duration());
      else resume = position;
      return;
    }
    const id = {
      pip: "pip",
      play: "play",
      toggle: "play",
      back10: "prev",
      next10: "skip",
    }[data.control];
    if (id) $(id).click();
  }
  if (data.item) {
    item = data.item;
    next = data.next;
    resume = Number(item.position) || 0;
    $("title").textContent = item.title;
    $("eyebrow").textContent =
      item.kind === "tv"
        ? [item.show, "S" + item.season + " E" + item.episode]
            .filter(Boolean)
            .join("  ·  ")
        : "MOVIE";
    $("next").hidden = $("upNext").hidden = !next;
    $("episodePrefs").hidden = $("autoLabel").hidden = item.kind !== "tv";
    prepareGain();
    skipKey = "intro:" + String(item.show || item.title).toLowerCase();
    $("interval").value = Number(store(skipKey)) || 85;
    introRange = null;
    try {
      const m = JSON.parse(pref("intro." + item.id));
      if (
        m &&
        Number.isFinite(m.start) &&
        Number.isFinite(m.end) &&
        m.start >= 0 &&
        m.end > m.start
      )
        introRange = m;
    } catch {}
    populateMarkers();
    if (next) {
      $("next").title = next.title;
      $("upNext").textContent = "Play S" + next.season + " E" + next.episode;
    }
    $("sources")
      .querySelectorAll("button")
      .forEach((b) => b.remove());
    item.sources.forEach((source, i) => {
      const btn = document.createElement("button");
      btn.textContent = source.label || "Source " + (i + 1);
      btn.onclick = () => load(i);
      $("sources").append(btn);
    });
    load(data.index || 0);
  }
  if (data.subtitle) subtitles(data.subtitle);
});
api.send("ready");
