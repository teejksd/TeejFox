import { WebContentsView } from "electron";
import { filterAds } from "./ads";
export type Listing = {
  key: string;
  kind: string;
  title: string;
  year: string;
  genre: string;
  rating?: string;
  poster: string;
};
let current: WebContentsView | undefined;
export function stopBrowse() {
  const old = current;
  current = undefined;
  old?.webContents.close();
}
export async function listings(query: string) {
  stopBrowse();
  const v = (current = new WebContentsView({
    webPreferences: {
      partition: "teejfox-listings",
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  }));
  v.setBounds({ x: 0, y: 0, width: 1280, height: 880 });
  const w = v.webContents;
  w.setAudioMuted(true);
  w.setWindowOpenHandler(() => ({ action: "deny" }));
  w.session.setPermissionRequestHandler((_, p, cb) => cb(false));
  w.session.setPermissionCheckHandler(() => false);
  if (!w.session.listenerCount("will-download"))
    w.session.on("will-download", (e) => e.preventDefault());
  filterAds(w, () => true);
  w.on("will-navigate", (e) => e.preventDefault());
  w.on("will-redirect", (e, url, _, main) => {
    if (main && !url.startsWith("https://sweetfox.st/")) e.preventDefault();
  });
  const results = new Map<string, Listing>();
  try {
    for (const hash of query
      ? ["search/" + encodeURIComponent(query)]
      : ["movies", "series"]) {
      if (current !== v) break;
      try {
        if (hash === "series") await w.loadURL("about:blank");
        await Promise.race([
          w.loadURL("https://sweetfox.st/#" + hash),
          new Promise((_, reject) => setTimeout(reject, 10000)),
        ]);
        for (let i = 0; i < 14; i++) {
          await new Promise((resolve) => setTimeout(resolve, 480));
          if (
            current !== v ||
            w.isDestroyed() ||
            !w.getURL().startsWith("https://sweetfox.st/#" + hash)
          )
            break;
          const list =
            (await w.executeJavaScript(`Array.from(document.querySelectorAll('a[href^="#title/"]')).map(a=>{
 const wrap=a.closest('[data-open]'),meta=wrap?.querySelector('[class*="__meta"]')
 const poster=wrap?.querySelector('img')?.src||''
 const year=Array.from(meta?.querySelectorAll('span')||[]).find(el=>/^[12][0-9]{3}$/.test(el.textContent))?.textContent||''
 return {rating:meta?.querySelector('[class*="__rating"]')?.textContent.trim()||'',key:a.getAttribute('href').slice(7),title:a.textContent.trim(),year,genre:wrap?.dataset.genres?.split('|')[0]||'',poster}
 }).filter(x=>x.title).slice(0,350)`)) as Listing[];
          if (!Array.isArray(list)) continue;
          for (const x of list) {
            if (
              !/^(movie|tv)\/[0-9]{1,12}$/.test(x.key) ||
              typeof x.title !== "string"
            )
              continue;
            results.set(x.key, {
              key: x.key,
              rating: String(x.rating || "").slice(0, 5),
              kind: x.key.split("/")[0],
              title: x.title.slice(0, 160),
              year: String(x.year).slice(0, 4),
              genre: String(x.genre).slice(0, 40),
              poster:
                /^https:\/\/image\.tmdb\.org\/t\/p\/[a-z0-9]+\/[a-zA-Z0-9_.-]+$/.test(
                  x.poster,
                )
                  ? x.poster
                  : "",
            });
          }
          if (!query && [3, 5, 7].includes(i))
            await w.executeJavaScript(
              "window.scrollTo(0,document.body.scrollHeight)",
            );
          if (i >= (query ? 4 : 9) && list.length) break;
        }
      } catch {}
    }
  } finally {
    if (current === v) stopBrowse();
  }
  return [...results.values()];
}
