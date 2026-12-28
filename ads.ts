import fs from "node:fs";
import path from "node:path";
import type { WebContents } from "electron";
const domains = new Set<string>(["ads.doubleclick.net","googleads.g.doubleclick.net","pagead2.googlesyndication.com","adservice.google.com"]);
for (const line of fs
  .readFileSync(path.join(__dirname, "../easylist.txt"), "utf8")
  .split(/\r?\n/)) {
  const match = /^\|\|([a-z0-9.-]+)\^$/i.exec(line);
  if (match) domains.add(match[1].toLowerCase());
}
export function isAd(url: string) {
  try {
    const u = new URL(url);
    let host = u.hostname.toLowerCase().replace(/\.$/, "");
    if (host === "sweetfox.st") return u.pathname === "/fx.js";
    while (host.includes(".")) {
      if (domains.has(host)) return true;
      host = host.slice(host.indexOf(".") + 1);
    }
  } catch {}
  return false;
}
export function filterAds(w: WebContents, enabled: () => boolean) {
  let blocked = 0;
  w.session.webRequest.onBeforeRequest(
    { urls: ["https://*/*", "http://*/*"] },
    (d, cb) => {
      const cancel = enabled() && d.resourceType !== "mainFrame" && isAd(d.url);
      if (cancel) blocked++;
      cb({ cancel });
    },
  );
  const css =
    '.adsbygoogle,[data-ad-slot],.ad-overlay,.ad-banner,.ad-container,#ad-overlay,.video-ads,.popup-ad,iframe[id^="google_ads_iframe"]{display:none!important;pointer-events:none!important}';
  w.on("dom-ready", () => {
    if (enabled()) w.insertCSS(css, { cssOrigin: "user" }).catch(() => {});
  });
  w.on("frame-created", (_, { frame }) => {
    if (!frame) return;
    frame.on("dom-ready", () => {
      if (enabled() && !frame.detached && frame.parent)
        frame
          .executeJavaScript(
            '(()=>{const style=document.createElement("style");style.textContent=' +
              JSON.stringify(css) +
              ";document.documentElement.append(style)})()",
          )
          .catch(() => {});
    });
  });
  return () => blocked;
}

