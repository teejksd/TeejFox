import { Personal, validKey } from "./personal";
import { details } from "./details";
import { saveCard } from "./cards";
import { Notification } from "electron";
import { theaterCSS } from "./theater";
import { listings, stopBrowse } from "./listings";
let discover = false,
  theater = false;
import { Catalog } from "./catalog";
import { dialog } from "electron";
import { filterAds } from "./ads";
import {
  app,
  BrowserWindow,
  WebContentsView,
  Tray,
  Menu,
  ipcMain,
  screen,
  shell,
} from "electron";
import fs from "node:fs";
import path from "node:path";
import { Presence, Media } from "./discord";
const home = "https://sweetfox.st/",
  root = path.join(__dirname, ".."),
  rpc = new Presence();
const libraryTest = !app.isPackaged && process.argv.includes("--library-test");
const test =
  libraryTest || (!app.isPackaged && process.argv.includes("--smoke"));
if (!test)
  app.setPath(
    "userData",
    path.join(app.getPath("appData"), "SweetFox Desktop"),
  );
if (test) app.setPath("userData", path.join(root, "test-profile"));
if (libraryTest)
  app.setPath("userData", fs.mkdtempSync(path.join(root, "../trial-")));
const personal = new Personal(app.getPath("userData"));
const suffix = personal.id === "main" ? "" : "-" + personal.id;
const file = path.join(personal.dir, "preferences.json");
const defaultId = "1586970790375591956";
let prefs = {
  advance: false,
  intros: {} as Record<string, number>,
  intro: true,
  notify: false,
  theme: "midnight",
  keys: {
    play: " ",
    back10: "arrowleft",
    next10: "arrowright",
    pip: "p",
    settings: ",",
    cinema: "m",
  },
  adBlock: true,
  id: defaultId,
  share: false,
  shareLibrary: false,
  private: false,
  tray: false,
  accent: "#ff8646",
  updates: true,
  bounds: undefined as Electron.Rectangle | undefined,
};
try {
  Object.assign(prefs, JSON.parse(fs.readFileSync(file, "utf8")));
} catch {}
if (!prefs.id) {
  prefs.id = defaultId;
  prefs.share = false;
}
function save() {
  fs.writeFileSync(file, JSON.stringify(prefs));
}
let nextIn = 0,
  sourceIssue = false,
  skipped = false,
  handledNext = false,
  waitingSince = 0;
function resetSession() {
  nextIn = 0;
  skipped = false;
  handledNext = false;
  sourceIssue = false;
  waitingSince = 0;
}
function watchKey() {
  return media?.url.match(/#watch\/((?:movie|tv)\/\d+)/)?.[1] || "";
}
function siteTools(
  m: Media,
  key: string,
  canAdvance: boolean,
  stalled: boolean,
) {
  const end = Number(prefs.intros[key] || 0);
  if (
    !skipped &&
    end &&
    m.time < end - 1 &&
    !m.paused &&
    m.duration > end + 5
  ) {
    skipped = true;
    control("seek", end);
  }
  if (stalled && !m.paused) {
    waitingSince ||= Date.now();
    if (Date.now() - waitingSince > 15000) sourceIssue = true;
  } else {
    waitingSince = 0;
    sourceIssue = false;
  }
  const left = m.duration - m.time;
  if (
    !prefs.advance ||
    !canAdvance ||
    !key.startsWith("tv/") ||
    m.duration < 90 ||
    left > 10 ||
    m.paused
  ) {
    nextIn = 0;
    return;
  }
  if (handledNext) return;
  nextIn = Math.ceil(left);
  if (left < 1.3) {
    handledNext = true;
    nextIn = 0;
    view.webContents
      .executeJavaScript(
        "document.querySelector('[data-watch-step=\"1\"]:not([disabled])')?.click()",
        true,
      )
      .catch(() => {});
  }
}

let cinema = false,
  hiddenBar = false,
  lastMotion = 0,
  mouse = "",
  sleepUntil = 0,
  resumeAt = 0,
  boot = !test && prefs.intro;
function setCinema(on: boolean) {
  cinema = on;
  hiddenBar = false;
  lastMotion = Date.now();
  layout();
  state();
}
function tick() {
  if (sleepUntil && Date.now() >= sleepUntil) {
    sleepUntil = 0;
    control("pause");
    return;
  }
  if (!cinema || full || win.isDestroyed()) return;
  const p = screen.getCursorScreenPoint(),
    pos = p.x + "," + p.y;
  if (
    pos !== mouse ||
    settings ||
    (p.y - win.getBounds().y < 52 && p.y >= win.getBounds().y)
  ) {
    lastMotion = Date.now();
    mouse = pos;
  }
  const hide = !nextIn && !sourceIssue && Date.now() - lastMotion > 2300;
  if (hide !== hiddenBar) {
    hiddenBar = hide;
    layout();
  }
}
let checking = false,
  checkIndex = 0;
async function checkShows() {
  if (checking || !prefs.notify || test) return;
  const shows = personal.watchlist.filter((x) => x.kind === "tv");
  if (!shows.length) return;
  checking = true;
  try {
    const item = shows[checkIndex++ % shows.length];
    const d = await details(item.key);
    if (d.episodeCount) {
      const prev = personal.data.episodes[item.key];
      if (prev && d.episodeCount > prev && prefs.notify)
        new Notification({
          title: "New episodes · TeejFox",
          body: item.title + " has new episode listings.",
        }).show();
      personal.data.episodes[item.key] = d.episodeCount;
      personal.dirty = true;
    }
  } catch {
  } finally {
    checking = false;
  }
}

let blockedCount = () => 0;
let mode: "library" | "player" | "site" = "site",
  local: WebContentsView;
let win: BrowserWindow,
  view: WebContentsView,
  tray: Tray,
  settings = false,
  full = false,
  error = "",
  media: Media | null = null,
  update = "No release feed configured",
  busy = false;
const safe = (s: string) => {
  try {
    return new URL(s).origin === new URL(home).origin;
  } catch {
    return false;
  }
};
function layout() {
  const [width, height] = win.getContentSize(),
    y = (full || hiddenBar) && !settings ? 0 : 52;
  view.setBounds({ x: 0, y, width, height: Math.max(1, height - y) });
  local.setBounds(view.getBounds());
  local.setVisible(!boot && mode !== "site" && !settings);
  view.setVisible(!boot && mode === "site" && !settings && !error);
}
function state() {
  if (win.isDestroyed()) return;
  rpc.update(
    !test &&
      prefs.share &&
      (mode === "site" || prefs.shareLibrary) &&
      /^\d{17,20}$/.test(prefs.id)
      ? prefs.id
      : "",
    media,
    prefs.private,
  );
  win.webContents.send("state", {
    mode,
    boot,
    cinema,
    nextIn,
    sourceIssue,
    siteKey: watchKey(),
    sleepUntil,
    profile: personal.names[personal.id],
    profileID: personal.id,
    profiles: personal.names,
    watchlist: personal.watchlist,
    stats: settings ? personal.data.stats : undefined,
    watching:
      mode === "site" &&
      safe(view.webContents.getURL()) &&
      new URL(view.webContents.getURL()).hash.startsWith("#watch/"),
    discover,
    theater,
    prefs,
    blocked: blockedCount(),
    settings,
    error,
    update,
    version: app.getVersion(),
    status: rpc.status,
    media,
    max: win.isMaximized(),
  });
}
function toggle() {
  settings = !settings;
  hiddenBar = false;
  lastMotion = Date.now();
  layout();
  (settings
    ? win.webContents
    : mode === "site"
      ? view.webContents
      : local.webContents
  ).focus();
  state();
}
function show() {
  win.show();
  win.restore();
  win.focus();
}

let player: Electron.WebFrameMain | undefined;
const videoSelector =
  "(document.querySelector('#watch-video')||[...document.querySelectorAll('video')].sort((a,b)=>Number(b.played.length>0)-Number(a.played.length>0)||b.clientWidth-a.clientWidth)[0])";
async function readPlayer(w: Electron.WebContents) {
  const top = w.mainFrame;
  const info = (await top.executeJavaScript(`(()=>{
 const frame=document.querySelector('iframe#kino-player')
 const title=document.querySelector('#watch-layout h1 a,#main h1 a,h1 a,h1')?.textContent?.trim()||frame?.title
 return {canAdvance:!!document.querySelector('[data-watch-step="1"]:not([disabled])'),episodeName:document.querySelector('#watch-layout h1 span')?.textContent?.trim().replace(/^S[0-9]+ E[0-9]+ */i,"")||"",title,index:frame?Array.from(window.frames,(_,i)=>window.frames[i]).indexOf(frame.contentWindow):-1}
 })()`)) as {
    index: number;
    title: string;
    canAdvance: boolean;
    episodeName: string;
  };
  let frames = [top];
  if (info.index >= 0) {
    const children = top.frames;
    const found = await Promise.all(
      children.map(async (f) => {
        try {
          return (await f.executeJavaScript(
            "window.parent.frames[" + info.index + "]===window",
          ))
            ? f
            : null;
        } catch {
          return null;
        }
      }),
    );
    const root = found.find((f) => f);
    if (!root) return null;
    frames = root.framesInSubtree;
  }
  const results = await Promise.all(
    frames.slice(0, 12).map(async (f) => {
      try {
        const value = (await f.executeJavaScript(
          `(()=>{const v=${videoSelector};if(!v||v.ended||(!v.played.length&&v.paused&&v.currentTime===0))return null;return {time:v.currentTime||0,duration:Number.isFinite(v.duration)?v.duration:0,paused:v.paused,stalled:v.readyState<3}})()`,
        )) as
          | (Pick<Media, "paused" | "time" | "duration"> & { stalled: boolean })
          | null;
        return value ? { f, value } : null;
      } catch {
        return null;
      }
    }),
  );
  const selected =
    results.find((r) => r && !r.value.paused) || results.find(Boolean);
  if (!selected) return null;
  player = selected.f;
  return {
    ...selected.value,
    canAdvance: info.canAdvance,
    title: info.title,
    episodeName: info.episodeName,
  };
}
function control(action: string, time = 0) {
  if (mode !== "site") {
    if (mode === "player")
      local.webContents.send("catalog", { control: action, time });
    return;
  }
  const code: Record<string, string> = {
    pip: "document.pictureInPictureElement?document.exitPictureInPicture():v.requestPictureInPicture()",
    play: "v.paused?v.play():v.pause()",
    pause: "v.pause()",
    resume: "v.play()",
    seek:
      "v.currentTime=" + JSON.stringify(Math.min(864000, Math.max(0, time))),
    back10: "v.currentTime=Math.max(0,v.currentTime-10)",
    next10: "v.currentTime+=10",
  };
  if (Object.hasOwn(code, action))
    (player && !player.detached ? player : view.webContents.mainFrame)
      .executeJavaScript(
        "(()=>{const v=" +
          videoSelector +
          ";if(!v)return false;return Promise.resolve(" +
          code[action] +
          ").then(()=>true)})()",
        true,
      )
      .then((ok) => {
        if (!ok) win.webContents.send("notice", "Start a video first");
      })
      .catch(() =>
        win.webContents.send("notice", "Player control unavailable"),
      );
}
async function poll() {
  if (mode !== "site") {
    state();
    return;
  }
  const w = view.webContents;
  if (busy || w.isDestroyed() || win.isDestroyed()) return;
  busy = true;
  try {
    const url = w.getURL(),
      u = new URL(url),
      match = u.hash.match(/^#watch\/(tv|movie)\/(\d+)/);
    if (!match || !safe(url)) {
      media = null;
      return;
    }
    const m = await Promise.race([
      readPlayer(w),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 2500)),
    ]);
    if (mode !== "site") return;
    if (url !== w.getURL() || !m) {
      media = null;
      nextIn = 0;
      if (theater) {
        waitingSince ||= Date.now();
        sourceIssue = Date.now() - waitingSince > 20000;
      }
      return;
    }
    const q = new URLSearchParams(u.hash.split("?")[1]),
      num = (k: string) =>
        Math.max(1, Math.min(9999, parseInt(q.get(k) || "1") || 1));
    const tv = match[1] === "tv",
      s = num("s"),
      e = num("e"),
      title = String(m.title || "TeejFox").slice(0, 100);
    const key = match[1] + "/" + match[2];
    if (resumeAt > 0 && m.duration) {
      if (m.time < 8 && resumeAt > 8 && resumeAt < m.duration - 4) {
        control("seek", resumeAt);
        m.time = resumeAt;
      }
      resumeAt = 0;
    }
    media = {
      ...m,
      poster: personal.data.titles[key]?.poster,
      title: title.length < 2 ? title + " · TeejFox" : title,
      episode: tv ? "S" + s + " E" + e : "",
      url: home + match[0] + (tv ? "?s=" + s + "&e=" + e : ""),
    };
    siteTools(media, key, m.canAdvance, m.stalled);
    if (!resumeAt) personal.track(key, media, s, e);
  } catch {
    media = null;
  } finally {
    busy = false;
    if (!media) player = undefined;
    state();
  }
}
let refreshUpdates = () => {};
function updates() {
  const feed = JSON.parse(
    fs.readFileSync(path.join(root, "feed.json"), "utf8"),
  );
  if (
    !app.isPackaged ||
    (!(feed.owner && feed.repo) && !feed.url?.startsWith("https://"))
  )
    return;
  const { autoUpdater: a } =
    require("electron-updater") as typeof import("electron-updater");
  a.setFeedURL(
    feed.owner
      ? { provider: "github", owner: feed.owner, repo: feed.repo }
      : { provider: "generic", url: feed.url },
  );
  a.on("error", () => (update = "Could not check for updates"));
  a.on("update-available", () => (update = "Downloading update…"));
  a.on("update-not-available", () => (update = "Up to date"));
  a.on("update-downloaded", () => (update = "Ready to install on quit"));
  const check = () => {
    a.autoInstallOnAppQuit = !!prefs.updates;
    if (prefs.updates) {
      update = "Checking…";
      a.checkForUpdates().catch(() => (update = "Update failed"));
    } else update = "Automatic updates off";
  };
  refreshUpdates = check;
  check();
  setInterval(check, 6 * 3600000);
}
if (!app.requestSingleInstanceLock()) app.quit();
else
  app.whenReady().then(() => {
    app.setAppUserModelId("community.sweetfox.desktop");
    const icon = path.join(root, "icon.png"),
      b = prefs.bounds;
    win = new BrowserWindow({
      width: 1220,
      height: 800,
      ...(b &&
      screen.getAllDisplays().some((d) => {
        const r = d.workArea;
        return (
          b.x + 100 < r.x + r.width &&
          b.x + b.width > r.x + 100 &&
          b.y >= r.y &&
          b.y < r.y + r.height - 60
        );
      })
        ? b
        : {}),
      minWidth: 800,
      minHeight: 600,
      frame: false,
      backgroundColor: "#101014",
      icon,
      show: !test,
      webPreferences: {
        backgroundThrottling: !test,
        preload: path.join(__dirname, "preload.js"),
        sandbox: true,
        contextIsolation: true,
      },
    });
    app.on("second-instance", show);
    win.removeMenu();
    view = new WebContentsView({
      webPreferences: {
        partition: "persist:sweetfox" + suffix,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    win.contentView.addChildView(view);
    local = new WebContentsView({
      webPreferences: {
        preload: path.join(__dirname, "local.js"),
        partition: "persist:teejfox-library" + suffix,
        sandbox: true,
        contextIsolation: true,
        backgroundThrottling: false,
      },
    });
    local.setBackgroundColor("#101014");
    win.contentView.addChildView(local);
    view.setBackgroundColor("#0b0b0e");
    const w = view.webContents,
      h = w.navigationHistory;
    w.on("render-process-gone", () => {
      media = null;
      error = "Player stopped";
      layout();
      state();
    });
    blockedCount = filterAds(w, () => prefs.adBlock);
    w.session.setPermissionRequestHandler((_, p, cb) => cb(p === "fullscreen"));
    w.session.setPermissionCheckHandler((_, p) => p === "fullscreen");
    w.session.on("will-download", (e) => e.preventDefault());
    w.setWindowOpenHandler(() => ({ action: "deny" }));
    w.on("will-navigate", (e, url) => {
      if (!safe(url)) e.preventDefault();
    });
    w.on("will-redirect", (e, url, _i, main) => {
      if (main && !safe(url)) e.preventDefault();
    });
    w.on("enter-html-full-screen", () => {
      full = true;
      layout();
    });
    w.on("leave-html-full-screen", () => {
      full = false;
      layout();
    });
    w.on("did-start-navigation", () => {
      if (mode !== "site") return;
      media = null;
    });
    w.on("did-fail-load", (_, code, desc, url, main) => {
      if (mode === "site" && main && code !== -3) {
        error = desc;
        layout();
        state();
      }
    });
    let theaterKey = "",
      revision = 0,
      watchRoute = "";
    async function applyTheater() {
      const seq = ++revision;
      const previous = theaterKey;
      theaterKey = "";
      if (previous) await w.removeInsertedCSS(previous).catch(() => {});
      if (seq !== revision || !theater || w.isDestroyed() || !safe(w.getURL()))
        return;
      try {
        const key = await w.insertCSS(theaterCSS, { cssOrigin: "user" });
        if (seq === revision) theaterKey = key;
        else if (!w.isDestroyed()) await w.removeInsertedCSS(key);
      } catch {}
    }
    function followRoute(fresh: boolean) {
      if (mode !== "site" || !safe(w.getURL())) return;
      const hash = new URL(w.getURL()).hash;
      const route = /^#watch\/(tv|movie)\/\d+/.test(hash) ? hash : "";
      if (fresh || watchRoute !== route) {
        watchRoute = route;
        resetSession();
        theater = !!route;
        if (route) active = route;
        void applyTheater();
        state();
      }
    }
    w.on("dom-ready", () => followRoute(true));
    w.on("did-navigate-in-page", (_, url, main) => {
      if (main) followRoute(false);
    });
    w.on("did-finish-load", () => {
      followRoute(false);
      error = "";
      layout();
      state();
    });
    function load(route = "") {
      error = "";
      layout();
      w.loadURL(home + route).catch(() => {});
    }
    const catalog = new Catalog(personal.dir);
    let active = "",
      index = 0;
    function watch(input: any) {
      let key = String(input?.key || input);
      const match = key.match(/^(tv\/\d+)\?s=(\d+)&e=(\d+)$/);
      if (match) {
        key = match[1];
        input = { season: +match[2], episode: +match[3] };
      }
      if (!validKey(key)) return;
      const history = personal.data.history.find((x) => x.key === key);
      const ordinal = (x: number) =>
        Math.max(1, Math.min(9999, Math.floor(Number(x) || 1)));
      const season = ordinal(input?.season || history?.season),
        episode = ordinal(input?.episode || history?.episode);
      navigate(
        "site",
        "#watch/" +
          key +
          (key.startsWith("tv/") ? "?s=" + season + "&e=" + episode : ""),
      );
      if (history && history.season === season && history.episode === episode)
        resumeAt = history.time;
    }
    function snapshot(message = "") {
      if (mode === "site") return;
      const item = catalog.items.find((x) => x.id === active);
      local.webContents.send(
        "catalog",
        mode === "library"
          ? {
              items: catalog.items,
              error: message,
              accent: prefs.accent,
              theme: prefs.theme,
              history: personal.data.history.map((h) => ({
                ...personal.data.titles[h.key],
                ...h,
                kind: h.key.split("/")[0],
              })),
              watchlist: personal.data.watchlist,
              sharedRows: personal.watchlist,
            }
          : { item, index, next: catalog.next(active), accent: prefs.accent },
      );
    }
    function navigate(
      dest: "library" | "player" | "site",
      id = "",
      source = 0,
    ) {
      if (
        dest === "player" &&
        !catalog.items.some((x) => x.id === id && x.sources[source])
      )
        throw Error("Select a valid source.");
      if (mode === "site" && dest !== "site")
        w.loadURL("about:blank").catch(() => {});
      if (full) {
        win.setFullScreen(false);
        full = false;
      }
      stopBrowse();
      discover = dest === "library" && id === "discover";
      theater = dest === "site" && id.startsWith("#watch/");
      resetSession();
      cinema = false;
      hiddenBar = false;
      resumeAt = 0;
      personal.last = 0;
      personal.save();
      mode = dest;
      active = id;
      index = source;
      media = null;
      player = undefined;
      settings = false;
      error = "";
      if (dest !== "site")
        local.webContents
          .loadFile(path.join(root, (discover ? "discover" : dest) + ".html"))
          .catch(() => {});
      else {
        local.webContents.loadURL("about:blank").catch(() => {});
        load(id);
      }
      layout();
      state();
      (mode === "site" ? w : local.webContents).focus();
    }
    const lc = local.webContents;
    lc.setWindowOpenHandler(() => ({ action: "deny" }));
    lc.on("will-navigate", (e) => e.preventDefault());
    lc.session.setPermissionRequestHandler((_, perm, cb) =>
      cb(perm === "fullscreen"),
    );
    lc.session.on("will-download", (e) => e.preventDefault());
    lc.on("enter-html-full-screen", () => {
      full = true;
      layout();
    });
    lc.on("leave-html-full-screen", () => {
      full = false;
      layout();
    });
    let lastWrite = 0;
    ipcMain.on("library", async (ev, a, v) => {
      if (
        ev.sender !== lc ||
        ev.senderFrame !== lc.mainFrame ||
        mode === "site" ||
        !lc.getURL().endsWith("/" + (discover ? "discover" : mode) + ".html")
      )
        return;
      try {
        if (a === "cinema") {
          setCinema(!cinema);
          return;
        }
        if (a === "ready") return snapshot();
        if (a === "library") return navigate("library");
        if (a === "settings") return toggle();
        if (mode === "library") {
          switch (a) {
            case "hydrate":
              if (discover && Array.isArray(v.rows) && Array.isArray(v.saved)) {
                personal.remember(v.rows);
                if (!personal.data.watchlist.length)
                  personal.data.watchlist = v.saved.filter(validKey);
              }
              return;
            case "discover": {
              if (!discover) return;
              const q = String(v.query || "")
                .slice(0, 120)
                .trim();
              const data = await listings(q);
              personal.remember(data);
              personal.save();
              if (discover && !lc.isDestroyed())
                lc.send("catalog", {
                  listings: data,
                  token: v.token,
                  query: q,
                });
              return;
            }
            case "watch":
              watch(v);
              return;
            case "watchlist":
              if (Array.isArray(v)) {
                personal.data.watchlist = v.filter(validKey);
                personal.dirty = true;
                personal.save();
                state();
              }
              return;
            case "details": {
              if (!validKey(v)) return;
              const d = await details(v).catch(() => ({
                key: v,
                overview: "",
                cast: [],
                trailer: "",
              }));
              if (discover && !lc.isDestroyed())
                lc.send("catalog", { details: d });
              return;
            }
            case "card":
              if (validKey(v?.key)) await saveCard(win, v);
              return;
            case "trailer":
              if (/^[a-zA-Z0-9_-]{11}$/.test(v))
                await shell.openExternal(
                  "https://www.youtube.com/watch?v=" + v,
                );
              return;
            case "trailerSearch":
              await shell.openExternal(
                "https://www.youtube.com/results?search_query=" +
                  encodeURIComponent(
                    String(v).slice(0, 160) + " official trailer",
                  ),
              );
              return;
            case "site":
              return navigate("site");
            case "demo": {
              const sample = path.join(
                app.getPath("userData"),
                "Afterglow.webm",
              );
              if (!fs.existsSync(sample))
                fs.copyFileSync(path.join(root, "Afterglow.webm"), sample);
              const [entry] = catalog.pick([sample]);
              return navigate("player", entry.id);
            }
            case "pick": {
              const result = await dialog.showOpenDialog(win, {
                properties: ["openFile", "multiSelections"],
                filters: [
                  {
                    name: "Video",
                    extensions: ["mp4", "m4v", "webm", "mkv", "mov", "ogv"],
                  },
                ],
              });
              if (!result.canceled)
                catalog.pick(result.filePaths, v || undefined);
              break;
            }
            case "save":
              catalog.save(v);
              break;
            case "remove":
              catalog.remove(v);
              break;
            case "play":
              return navigate("player", v.id, v.index ?? 0);
          }
          snapshot();
        } else {
          const item = catalog.items.find((x) => x.id === active);
          if (!item) return;
          if (a === "next") {
            const next = catalog.next(active);
            if (next) navigate("player", next.id);
            return;
          }
          if (a === "subtitle") {
            const result = await dialog.showOpenDialog(win, {
              properties: ["openFile"],
              filters: [{ name: "WebVTT subtitles", extensions: ["vtt"] }],
            });
            if (result.canceled || active !== item.id) return;
            const file = result.filePaths[0];
            if (fs.statSync(file).size > 5e6)
              throw Error("Subtitles exceed 5 MB.");
            const data = fs.readFileSync(file);
            if (
              !data
                .toString("utf8", 0, 16)
                .replace(/^\uFEFF/, "")
                .startsWith("WEBVTT")
            )
              throw Error("Choose a valid WebVTT file.");
            lc.send("catalog", {
              subtitle: "data:text/vtt;base64," + data.toString("base64"),
            });
          }
          if (a === "progress" && Number.isFinite(v.time)) {
            const duration = Number.isFinite(v.duration) ? v.duration : 0;
            if (item.sources[v.index]) index = v.index;
            if (
              v.ended ||
              v.paused ||
              !media ||
              Date.now() - lastWrite >= 4000
            ) {
              catalog.progress(active, v.time, duration, !!v.ended);
              lastWrite = Date.now();
            }
            const title = (item.show || item.title).slice(0, 100);
            media = v.ended
              ? null
              : {
                  time: v.time,
                  duration,
                  paused: !!v.paused,
                  title: title.length < 2 ? title + " · TeejFox" : title,
                  episode:
                    item.kind === "tv"
                      ? "S" + item.season + " E" + item.episode
                      : "",
                  url: "",
                };
            if (media) personal.track("file/" + active, media);
            state();
          }
        }
      } catch (e) {
        const msg = e instanceof Error ? e.message : "Library operation failed";
        if (mode === "library") snapshot(msg);
        else dialog.showErrorBox("TeejFox", msg);
      }
    });

    for (const c of [w, win.webContents, lc])
      c.on("before-input-event", (ev, i) => {
        if (i.type !== "keyDown") return;
        const key = i.key.toLowerCase();
        if (settings && key === "escape") {
          ev.preventDefault();
          toggle();
          return;
        }
        if (!i.control || i.alt || i.shift || i.meta) return;
        const action = Object.entries(prefs.keys).find(
          ([a, k]) => k === key,
        )?.[0];
        if (!action) return;
        ev.preventDefault();
        if (action === "settings") toggle();
        else if (action === "cinema") setCinema(!cinema);
        else control(action);
      });
    ipcMain.on("action", (ev, a, v) => {
      if (ev.sender !== win.webContents) return;
      switch (a) {
        case "cancelNext":
          nextIn = 0;
          handledNext = true;
          break;
        case "seriesIntro":
          if (watchKey().startsWith("tv/")) {
            prefs.intros[watchKey()] = Math.max(
              0,
              Math.min(600, Math.round(+v || 0)),
            );
            save();
          }
          break;
        case "endIntro":
          boot = false;
          layout();
          break;
        case "cinema":
          setCinema(!cinema);
          break;
        case "timer":
          sleepUntil = v
            ? Date.now() + Math.min(240, Math.max(1, +v)) * 60000
            : 0;
          break;
        case "profile":
          if (
            !test &&
            personal.change(String(v.id || ""), String(v.name || ""))
          ) {
            personal.save();
            app.relaunch();
            app.quit();
            return;
          }
          break;
        case "watchKey":
          watch(v);
          break;
        case "sync":
          if (
            !media ||
            media.title !== v.title ||
            media.episode !== v.episode ||
            !Number.isFinite(v.time) ||
            v.time < 0
          )
            return;
          if (Math.abs(media.time - v.time) > 1.7) control("seek", v.time);
          if (!!v.paused !== media.paused)
            control(v.paused ? "pause" : "resume");
          break;
        case "importWatchlist":
          if (Array.isArray(v)) {
            const rows = v
              .slice(0, 50)
              .filter((x) => validKey(x?.key) && typeof x.title === "string")
              .map((x) => ({
                key: x.key,
                title: x.title.slice(0, 160),
                kind: x.key.split("/")[0],
                year: String(x.year || "").slice(0, 4),
                genre: String(x.genre || "").slice(0, 40),
                poster:
                  /^https:\/\/image\.tmdb\.org\/t\/p\/[a-z0-9]+\/[a-zA-Z0-9_.-]+$/.test(
                    x.poster,
                  )
                    ? x.poster
                    : "",
              }));
            personal.remember(rows);
            personal.data.watchlist = [
              ...new Set([
                ...personal.data.watchlist,
                ...rows.map((x) => x.key),
              ]),
            ];
            personal.save();
            if (discover) snapshot();
          }
          break;
        case "prefs":
          Object.assign(prefs, v);
          save();
          if (mode === "library" && (v.accent || v.theme)) snapshot();
          if (v.notify) void checkShows();
          if ("updates" in v) refreshUpdates();
          break;
        case "settings":
          toggle();
          break;
        case "discover":
          navigate("library", "discover");
          break;
        case "theater":
          theater = !theater;
          applyTheater();
          break;
        case "library":
          navigate("library");
          break;
        case "site":
          navigate("site");
          break;
        case "home":
          theater = false;
          applyTheater();
          if (settings) toggle();
          load();
          break;
        case "back":
          if (h.canGoBack()) h.goBack();
          break;
        case "forward":
          if (h.canGoForward()) h.goForward();
          break;
        case "reload":
          if (error) load(theater ? active : "");
          else w.reload();
          break;
        case "min":
          win.minimize();
          break;
        case "max":
          win.isMaximized() ? win.unmaximize() : win.maximize();
          break;
        case "close":
          win.close();
          return;
        case "portal":
          shell.openExternal("https://discord.com/developers/applications");
          break;
        default:
          control(a);
      }
      state();
    });
    tray = new Tray(icon);
    tray.setToolTip("TeejFox");
    tray.on("click", show);
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: "Open TeejFox", click: show },
        { label: "Play / pause", click: () => control("play") },
        { label: "Quit", click: () => app.quit() },
      ]),
    );
    win.on("resize", layout);
    win.on("minimize", () => {
      if (prefs.tray) win.hide();
    });
    win.on("close", () => {
      personal.save();
      prefs.bounds = win.getNormalBounds();
      save();
      rpc.update("", null, false);
      stopBrowse();
      lc.close();
      w.close();
    });
    win.on("closed", () => app.quit());
    layout();
    win.loadFile(path.join(root, "index.html")).then(state);
    updates();
    if (boot)
      setTimeout(() => {
        if (boot && !win.isDestroyed()) {
          boot = false;
          layout();
        }
      }, 3700);
    setInterval(tick, 180);
    setInterval(() => personal.save(), 12000);
    setTimeout(checkShows, 25000);
    setInterval(checkShows, 300000);
    if (!test) setInterval(poll, 1000);
    if (test && !libraryTest) {
      w.once("did-finish-load", async () => {
        const title = await w.executeJavaScript("document.title");
        await win.webContents.insertCSS("article{animation:none!important}");
        toggle();
        await new Promise((r) => setTimeout(r, 900));
        fs.writeFileSync(
          path.join(root, "../settings.png"),
          (await win.webContents.capturePage()).toPNG(),
        );
        toggle();
        await w.executeJavaScript(
          `history.replaceState(null,'','#watch/tv/123?s=2&e=4');document.body.replaceChildren();const heading=document.createElement('h1');heading.textContent='Example Show';const v=document.createElement('video');v.id='watch-video';Object.defineProperties(v,{played:{value:{length:1}},duration:{value:1800},currentTime:{value:120},paused:{value:true}});const frame=document.createElement('iframe');frame.id='kino-player';document.body.append(heading,frame);frame.contentDocument.body.append(v)`,
        );
        await poll();
        if (!media || media.title !== "Example Show" || media.time !== 120)
          throw Error("iframe detection failed");
        await w.executeJavaScript(
          `new Promise(resolve=>{const f=document.querySelector('#kino-player');f.onload=()=>resolve(true);f.sandbox='allow-scripts';f.srcdoc='<html><body><video></video></body></html>'})`,
        );
        const fixture = w.mainFrame.frames.find(
          (f) => f.url === "about:srcdoc",
        );
        if (!fixture) throw Error("missing sandbox");
        await fixture.executeJavaScript(
          `(()=>{const v=document.querySelector('video');Object.defineProperties(v,{played:{value:{length:1}},duration:{value:1800},currentTime:{value:145},paused:{value:false}});return self.origin})()`,
        );
        await poll();
        if (!media || Number(media.time) !== 145 || media.paused)
          throw Error("isolated frame detection failed");

        fs.writeFileSync(
          path.join(root, "../player.json"),
          JSON.stringify(media),
        );
        fs.writeFileSync(
          path.join(root, "../smoke.json"),
          JSON.stringify({
            title,
            blocked: blockedCount(),
            url: w.getURL(),
            visible: view.getVisible(),
            id: prefs.id,
            share: prefs.share,
            bounds: view.getBounds(),
          }),
        );
        app.quit();
      });
      setTimeout(() => app.quit(), 30000);
    }
    if (libraryTest) {
      const sleep = (n: number) => new Promise((r) => setTimeout(r, n));
      const check = async () => {
        win.setOpacity(0);
        win.showInactive();
        lc.on("console-message", (e) => console.log(e.message));
        const capture = async (name: string) =>
          fs.writeFileSync(
            path.join(root, "../" + name + ".png"),
            (
              await lc.capturePage(undefined, {
                stayHidden: true,
                stayAwake: true,
              })
            ).toPNG(),
          );
        const script = (s: string) => lc.executeJavaScript(s, true);
        if (process.argv.includes("--browse")) {
          navigate("library", "discover");
          await sleep(1200);
          for (let i = 0; i < 32; i++) {
            if (await script("!document.getElementById('refresh').disabled"))
              break;
            await sleep(500);
          }
          await sleep(1000);
          console.log(
            "Counts",
            await script(
              "JSON.parse(localStorage.listings).reduce((a,r)=>({...a,[r.kind]:(a[r.kind]||0)+1}),{})",
            ),
          );
          console.log(
            "Discover",
            await script("document.body.innerText.slice(0,210)"),
          );
          await capture("discover");
          await script(
            "document.querySelector('#q').value='Resident Evil';document.querySelector('form').requestSubmit()",
          );
          await sleep(4200);
          console.log(
            "Search",
            await script("document.body.innerText.slice(0,200)"),
          );
          w.session.webRequest.onBeforeRequest(
            { urls: ["https://*/*"] },
            (d, cb) =>
              cb({
                cancel:
                  d.resourceType === "subFrame" ||
                  d.url.includes("/fx.js") ||
                  d.resourceType === "media",
              }),
          );
          await script("document.querySelector('.cover').click()");
          await sleep(4200);
          const verify = async () => {
            const ok = await w.executeJavaScript(`(()=>{
            const f=document.querySelector('iframe#kino-player')
            if(!f)return false
            const r=f.getBoundingClientRect()
            const points=[1,0.2*innerWidth,innerWidth/2,innerWidth-2]
            return r.width===innerWidth&&r.height===innerHeight&&points.every(x=>[1,innerHeight/2,innerHeight-2].every(y=>document.elementFromPoint(x,y)===f))&& !document.body.innerText.trim()
            })()`);
            if (!ok) throw Error("Theater layout or hit testing failed");
          };
          await verify();
          await w.executeJavaScript(
            `(()=>{window.testPlayer=document.getElementById('kino-player');const box=document.createElement('aside');box.id='test-overlay';box.textContent='Comments';box.style.cssText='position:fixed;inset:0;z-index:2147483647;visibility:visible!important';document.body.append(box)})()`,
          );
          await verify();
          theater = false;
          await applyTheater();
          if (
            !(await w.executeJavaScript(
              "document.getElementById('test-overlay').offsetWidth>0",
            ))
          )
            throw Error("Source page was not restored");
          theater = true;
          await applyTheater();
          await verify();
          if (
            !(await w.executeJavaScript(
              "window.testPlayer===document.querySelector('iframe#kino-player')",
            ))
          )
            throw Error("Player was replaced");
          win.setSize(900, 640);
          await sleep(400);
          await verify();
          console.log("THEATER PASS", w.getURL());
          app.quit();
          return;
        }
        navigate("library");
        await sleep(1500);
        await capture("shelf").catch(console.warn);
        console.log(await script("document.body.innerText.slice(0,380)"));
        await script("window.libraryAPI.send('demo')");
        await sleep(2000);
        console.log(await script("document.body.innerText.slice(0,250)"));
        await script("document.querySelector('video').play()");
        await sleep(1800);
        await script("document.dispatchEvent(new MouseEvent('mousemove'))");
        await sleep(200);
        await capture("watching").catch(console.warn);
        const playback = await script(
          "document.querySelector('video').currentTime",
        );
        if (!playback) throw Error("no playback");
        console.log("PLAYBACK OK", playback);
        await script(
          "document.querySelector('video').currentTime=7;document.querySelector('video').pause()",
        );
        await sleep(800);
        console.log("resume point", catalog.items[0].position);
        if (!catalog.items[0].position || catalog.items[0].position < 6)
          throw Error("resume not saved");
        await script("window.libraryAPI.send('library')");
        await sleep(900);
        await capture("populated").catch(console.warn);
        console.log(await script("document.body.innerText.slice(0,380)"));
        await script(
          "window.libraryAPI.send('play',{id:'" +
            catalog.items[0].id +
            "',index:0})",
        );
        await sleep(1200);
        const resumed = await script(
          "document.querySelector('video').currentTime",
        );
        if (resumed < 6) throw Error("did not resume");
        console.log("LIBRARY PASS", resumed);
        app.quit();
      };
      check().catch((e) => {
        console.error(e);
        app.exit(1);
      });
      setTimeout(() => app.exit(2), 65000);
    } else if (test) load();
    else navigate("library", "discover");
  });
