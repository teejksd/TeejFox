import { WebContentsView } from "electron";
import { validKey } from "./personal";
import { filterAds } from "./ads";
export type Details = {
  key: string;
  overview: string;
  cast: string[];
  rating: string;
  trailer: string;
  seasons: number[];
  episodeCount: number;
};
const cache = new Map<string, { at: number; value: Details }>();
const pending = new Map<string, Promise<Details>>();
let queue = Promise.resolve();
export function details(key: string): Promise<Details> {
  const known = cache.get(key);
  if (known && Date.now() - known.at < 1800000)
    return Promise.resolve(known.value);
  if (pending.has(key)) return pending.get(key)!;
  if (!validKey(key) || pending.size >= 5)
    return Promise.reject(Error("Title unavailable"));
  const request = queue
    .then(() => fetchTitle(key))
    .finally(() => pending.delete(key));
  pending.set(key, request);
  queue = request.then(
    () => {},
    () => {},
  );
  return request;
}
async function fetchTitle(key: string) {
  const v = new WebContentsView({
    webPreferences: {
      partition: "teejfox-info",
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });
  const w = v.webContents;
  v.setBounds({ x: 0, y: 0, width: 1220, height: 860 });
  w.setAudioMuted(true);
  w.setWindowOpenHandler(() => ({ action: "deny" }));
  w.session.setPermissionRequestHandler((_, p, cb) => cb(false));
  if (!w.session.listenerCount("will-download"))
    w.session.on("will-download", (e) => e.preventDefault());
  filterAds(w, () => true);
  w.on("will-navigate", (e) => e.preventDefault());
  w.on("will-redirect", (e, url, _, main) => {
    if (main && !url.startsWith("https://sweetfox.st/")) e.preventDefault();
  });
  try {
    await Promise.race([
      w.loadURL("https://sweetfox.st/#title/" + key),
      new Promise((_, reject) => setTimeout(reject, 9000)),
    ]);
    let result: Details | undefined;
    for (let n = 0; n < 12; n++) {
      await new Promise((r) => setTimeout(r, 380));
      if (!w.getURL().startsWith("https://sweetfox.st/#title/" + key)) break;
      result = (await w.executeJavaScript(`(()=>{
 const all=q=>Array.from(document.querySelectorAll(q)),text=q=>document.querySelector(q)?.textContent.trim()||''
 const main=document.querySelector('.kt-main');if(!main)return null
 const video=all('[data-youtube]').find(x=>/trailer/i.test(x.dataset.videoTitle))||document.querySelector('[data-youtube]')
 const count=Number((document.querySelector('.kt-meta')?.innerText||'').match(/([0-9]+) seasons?/i)?.[1]||0)
 const episodes=all('[data-episode-label]').filter(x=>!x.closest('.kep-later'))
 return {overview:text('.kt-over p').slice(0,2400),cast:all('.kt-starring a,.kino-person strong').map(el=>el.textContent.trim()).slice(0,10),rating:text('.kt-meta .kstar'),trailer:video?.dataset.youtube||document.querySelector('.kt iframe[src*="/embed/"]')?.src.split('/embed/')[1].split('?')[0]||'',seasons:Array.from({length:Math.min(count,150)},(_,i)=>i+1),episodeCount:Number(document.body.innerText.match(/([0-9]+) episodes/i)?.[1]||episodes.length)}
 })()`)) as Details;
      if (result?.overview && n > 4) break;
    }
    if (!result) throw Error("No details");
    result.key = key;
    result.cast = [...new Set(result.cast)];
    if (!/^[a-zA-Z0-9_-]{11}$/.test(result.trailer)) result.trailer = "";
    cache.set(key, { at: Date.now(), value: result });
    return result;
  } finally {
    if (!w.isDestroyed()) w.close();
  }
}
