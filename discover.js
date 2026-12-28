"use strict";
const api = window.libraryAPI,
  $ = (id) => document.getElementById(id);
const tabs = ["all", "movie", "tv", "saved"],
  reduced = matchMedia("(prefers-reduced-motion: reduce)");
const valid = (o) =>
  o && /^(tv|movie)\/[0-9]{1,12}$/.test(o.key) && typeof o.title === "string";
function read(key) {
  try {
    const value = JSON.parse(localStorage.getItem(key));
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}
function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}
function node(tag, cls = "", text = "") {
  const e = document.createElement(tag);
  e.className = cls;
  e.textContent = text;
  return e;
}
function icon(name) {
  const ns = "http://www.w3.org/2000/svg",
    svg = document.createElementNS(ns, "svg"),
    use = document.createElementNS(ns, "use");
  svg.setAttribute("aria-hidden", "true");
  use.setAttribute("href", "#" + name);
  svg.append(use);
  return svg;
}
function label(button, text) {
  button.title = text;
  button.setAttribute("aria-label", text);
}
function button(name, text, click, cls = "", show = false) {
  const b = node("button", cls);
  b.type = "button";
  if (name) b.append(icon(name));
  if (show) b.append(text);
  label(b, text);
  b.onclick = click;
  return b;
}
function image(x, eager = false) {
  if (
    !/^https:\/\/image\.tmdb\.org\/t\/p\/[a-z0-9]+\/[a-zA-Z0-9_.-]+$/.test(
      x.poster,
    )
  )
    return null;
  const img = new Image();
  img.alt = "";
  img.loading = eager ? "eager" : "lazy";
  img.decoding = "async";
  img.onerror = () => img.remove();
  img.src = x.poster;
  return img;
}
function rating(x) {
  const r = Number(facts.get(x.key)?.rating || x.rating);
  return r > 0 && r <= 10 ? "★ " + r.toFixed(1) : "";
}
function meta(x) {
  return [x.kind === "tv" ? "TV show" : "Movie", x.year, x.genre]
    .filter(Boolean)
    .join("  ·  ");
}
function stamp(el, x) {
  el.replaceChildren(meta(x));
  if (rating(x)) el.append(node("span", "rating", rating(x)));
}
function merge(list) {
  return [...new Map(list.map((x) => [x.key, x])).values()];
}
let rows = read("listings").filter(valid),
  saved = new Set(read("watchlist")),
  tab = sessionStorage.getItem("browseTab") || "all",
  token = 0,
  query = "",
  hits = [],
  pending = false,
  init = false,
  historyRows = [],
  pool = [],
  slides = [],
  index = 0,
  paused = reduced.matches,
  opened = null,
  hover = null,
  timer,
  rotator;
if (!tabs.includes(tab)) tab = "all";
const facts = new Map(),
  requested = new Map();
function watch(x) {
  api.send("watch", x.key);
}
function ask(x) {
  if (facts.has(x.key) || Date.now() - (requested.get(x.key) || 0) < 16000)
    return;
  requested.set(x.key, Date.now());
  api.send("details", x.key);
}
function syncSaved(b, x) {
  const on = saved.has(x.key);
  b.dataset.save = x.key;
  b.setAttribute("aria-pressed", String(on));
  label(b, on ? "Remove from watchlist" : "Add to watchlist");
  b.replaceChildren(icon(on ? "check" : "add"));
  b.onclick = () => {
    if (saved.has(x.key)) saved.delete(x.key);
    else saved.add(x.key);
    write("watchlist", [...saved]);
    api.send("watchlist", [...saved]);
    for (const el of document.querySelectorAll("[data-save]"))
      if (el.dataset.save === x.key) syncSaved(el, x);
    if (tab === "saved" && !query) render();
  };
}
function trailer(x) {
  const t = facts.get(x.key)?.trailer || x.trailer;
  return typeof t === "string" && /^[a-zA-Z0-9_-]{11}$/.test(t) ? t : "";
}
function clearHover() {
  clearTimeout(timer);
  hover?.b.querySelector("iframe")?.remove();
  hover = null;
}
function preview() {
  if (!hover || !$("previews").checked || document.hidden || $("details").open)
    return;
  const { x, b } = hover,
    id = trailer(x);
  if (!b.isConnected || b.querySelector("iframe") || !b.matches(":hover"))
    return;
  if (!id) {
    ask(x);
    return;
  }
  const frame = node("iframe");
  frame.src =
    "https://www.youtube-nocookie.com/embed/" +
    id +
    "?autoplay=1&mute=1&controls=0&playsinline=1&rel=0";
  frame.allow = "autoplay; encrypted-media";
  frame.sandbox = "allow-scripts allow-same-origin allow-presentation";
  frame.title = "Muted trailer";
  frame.tabIndex = -1;
  b.append(frame);
}
$("previews").checked = localStorage.getItem("previews") === "true";
$("previews").onchange = () => {
  clearHover();
  write("previews", $("previews").checked);
};
document.addEventListener("visibilitychange", clearHover);
window.addEventListener("scroll", clearHover, { passive: true });
function updateDetails() {
  const x = opened;
  if (!x) return;
  const d = facts.get(x.key),
    id = trailer(x);
  stamp($("meta"), x);
  $("plot").textContent = d
    ? d.overview || "No synopsis available."
    : "Loading details…";
  $("cast").textContent =
    Array.isArray(d?.cast) && d.cast.length
      ? "Cast · " + d.cast.join(", ")
      : "";
  $("trailer").replaceChildren(
    icon(id ? "start" : "find"),
    id ? "Trailer" : "Find trailer",
  );
  label($("trailer"), id ? "Watch trailer" : "Search for a trailer");
  $("trailer").onclick = () =>
    id ? api.send("trailer", id) : api.send("trailerSearch", x.title);
  $("seasons").replaceChildren();
  for (const s of Array.isArray(d?.seasons) ? d.seasons : []) {
    const o = node("option");
    o.value = String(s);
    $("seasons").append(o);
  }
}
function details(x) {
  clearHover();
  opened = x;
  const poster = image(x, true),
    h = historyRows.find((a) => a.key === x.key);
  $("art").replaceChildren(...(poster ? [poster] : []));
  $("title").textContent = x.title;
  const play = button(
    "start",
    h?.time > 0 ? "Resume" : "Watch now",
    () => watch(x),
    "primary",
    true,
  );
  const save = button("add", "Watchlist", () => {});
  syncSaved(save, x);
  const clip = button("find", "Find trailer", () => {}, "", true);
  clip.id = "trailer";
  const card = button(
    "down",
    "Save card",
    () =>
      api.send("card", {
        title: x.title,
        poster: x.poster || "",
        key: x.key,
        year: x.year || "",
        genre: x.genre || "",
      }),
    "",
    true,
  );
  $("commands").replaceChildren(play, clip, save, card);
  $("episodes").hidden = x.kind !== "tv";
  $("season").value = h?.season || 1;
  $("episode").value = h?.episode || 1;
  updateDetails();
  $("details").showModal();
  $("details").scrollTop = 0;
  ask(x);
  setTimeout(() => {
    if (opened === x && !facts.has(x.key))
      $("plot").textContent = "Could not load additional details.";
  }, 14000);
}
$("episodes").onsubmit = (e) => {
  e.preventDefault();
  if (opened?.kind === "tv")
    api.send("watch", {
      key: opened.key,
      season: Number($("season").value),
      episode: Number($("episode").value),
    });
};
$("close").onclick = () => $("details").close();
$("details").onclose = () => {
  opened = null;
};
$("random").onclick = () => {
  if (pool.length) details(pool[Math.floor(Math.random() * pool.length)]);
};
$("settings").onclick = () => api.send("settings");
function tile(x, h) {
  const c = node("article", "tile"),
    b = button("start", "Watch " + x.title, () => watch(x), "cover"),
    img = image(x);
  if (img) b.prepend(img);
  const save = button("add", "Watchlist", () => {}, "heart");
  syncSaved(save, x);
  const caption = button(
    null,
    "Details for " + x.title,
    () => details(x),
    "caption",
  );
  const text = node("div"),
    title = node("span", "", x.title);
  const info = h
    ? [
        x.kind === "tv"
          ? "S" + (h.season || 1) + " E" + (h.episode || 1)
          : "Movie",
        h.duration > h.time
          ? Math.ceil((h.duration - h.time) / 60) + " min left"
          : "",
      ]
        .filter(Boolean)
        .join(" · ")
    : [rating(x), x.year, x.genre || (x.kind === "tv" ? "TV show" : "Movie")]
        .filter(Boolean)
        .join(" · ");
  text.append(title, node("small", "", info));
  caption.append(text, icon("info"));
  if (h && h.duration > 0) {
    const p = node("progress");
    p.max = h.duration;
    p.value = h.time;
    b.append(p);
  }
  b.onpointerenter = () => {
    if (!$("previews").checked) return;
    clearHover();
    timer = setTimeout(() => {
      hover = { x, b };
      preview();
    }, 1100);
  };
  b.onpointerleave = clearHover;
  c.append(b, save, caption);
  return c;
}
function shelf(name, list, grid = false, recent = false) {
  if (!list.length) return;
  const section = node("section", "shelf"),
    heading = node("div", "heading"),
    strip = node("div", grid ? "tiles" : "strip");
  heading.append(node("h2", "", name));
  if (!grid) {
    const slide = (direction) =>
      strip.scrollBy({
        left: direction * (strip.clientWidth * 0.89),
        behavior: reduced.matches ? "instant" : "smooth",
      });
    const previous = button("prev", "Previous titles in " + name, () =>
        slide(-1),
      ),
      next = button("next", "Next titles in " + name, () => slide(1));
    heading.append(previous, next);
    const sync = () => {
      previous.disabled = strip.scrollLeft < 2;
      next.disabled =
        strip.scrollLeft + strip.clientWidth >= strip.scrollWidth - 2;
      previous.hidden = next.hidden =
        strip.scrollWidth <= strip.clientWidth + 1;
    };
    strip.onscroll = () => {
      clearHover();
      sync();
    };
    observer.observe(strip);
    strip.adjust = sync;
  }
  strip.append(...list.map((x) => tile(x, recent ? x.h : null)));
  section.append(heading, strip);
  $("results").append(section);
}
const observer = new ResizeObserver((entries) =>
  entries.forEach((e) => e.target.adjust?.()),
);
function show(i) {
  const x = slides[i];
  if (!x) return;
  index = i;
  const img = image(x, true);
  if (img) {
    const prev = $("images").lastElementChild;
    $("images").replaceChildren(...(prev ? [prev, img] : [img]));
    if (prev) setTimeout(() => prev.remove(), 1000);
  }
  $("name").textContent = x.title;
  stamp($("type"), x);
  $("headline").textContent =
    tab === "saved" ? "From your watchlist" : "Spotlight";
  $("play").onclick = () => watch(x);
  $("read").onclick = () => details(x);
  syncSaved($("save"), x);
  Array.from($("dots").children).forEach((dot, j) =>
    j === index
      ? dot.setAttribute("aria-current", "true")
      : dot.removeAttribute("aria-current"),
  );
  if (!reduced.matches)
    $("copy").animate(
      [
        { opacity: 0.1, transform: "translateY(10px)" },
        { opacity: 1, transform: "none" },
      ],
      { duration: 420 },
    );
}
function updateRotation() {
  clearInterval(rotator);
  $("spin").replaceChildren(icon(paused ? "start" : "pause"));
  label($("spin"), paused ? "Start slideshow" : "Pause slideshow");
  if (!paused && slides.length > 1)
    rotator = setInterval(() => {
      if (
        !document.hidden &&
        !opened &&
        !$("feature").matches(":hover,:focus-within") &&
        $("feature").getBoundingClientRect().bottom > 0
      )
        show((index + 1) % slides.length);
    }, 9300);
}
$("spin").onclick = () => {
  paused = !paused;
  updateRotation();
};
function render() {
  clearHover();
  observer.disconnect();
  for (const id of tabs) {
    if (id === tab && !query) $(id).setAttribute("aria-current", "page");
    else $(id).removeAttribute("aria-current");
  }
  const map = new Map(rows.map((x) => [x.key, x]));
  const list = query
    ? hits
    : tab === "saved"
      ? [...saved]
          .reverse()
          .map(
            (key) =>
              map.get(key) || {
                key,
                title:
                  "Saved " +
                  (key.startsWith("movie/") ? "movie" : "show") +
                  " · " +
                  key.split("/")[1],
                kind: key.split("/")[0],
              },
          )
          .filter(valid)
      : rows.filter((x) => tab === "all" || x.kind === tab);
  pool = list;
  $("random").disabled = !list.length;
  const unplayed = new Set(historyRows.map((x) => x.key));
  const recent = historyRows
    .filter((h) => h.time > 0 && (!h.duration || h.time < h.duration - 2))
    .map((h) => ({
      key: h.key,
      title: h.title,
      kind: h.key.split("/")[0],
      ...map.get(h.key),
      h,
    }));
  const ledgers = new Map();
  function interest(key, w) {
    const g = map.get(key)?.genre;
    if (g) ledgers.set(g, (ledgers.get(g) || 0) + w);
  }
  historyRows.slice(0, 18).forEach((x, i) => interest(x.key, 3 - i * 0.1));
  saved.forEach((k) => interest(k, 2));
  const suggested = list
    .filter(
      (x) => ledgers.has(x.genre) && !unplayed.has(x.key) && !saved.has(x.key),
    )
    .sort((a, b) => ledgers.get(b.genre) - ledgers.get(a.genre))
    .slice(0, 18);
  const byKind = (k) => list.filter((x) => x.kind === k);
  const movies = byKind("movie"),
    tv = byKind("tv");
  const featured =
    tab === "all"
      ? merge([
          ...movies.slice(0, 5).flatMap((x, i) => [x, tv[i]].filter(Boolean)),
          ...list,
        ])
      : list;
  slides = query ? [] : featured.filter((x) => x.poster).slice(0, 5);
  $("feature").hidden = !slides.length;
  $("pager").hidden = slides.length < 2;
  $("images").replaceChildren();
  $("dots").replaceChildren(
    ...slides.map((x, i) => button(null, "Show " + x.title, () => show(i))),
  );
  show(0);
  updateRotation();
  const root = $("results");
  root.replaceChildren();
  if (!query && tab === "all") {
    shelf("Continue watching", recent, false, true);
    shelf("Picked for you", suggested);
    shelf("Movies", movies);
    shelf("TV shows", tv);
    shelf(
      "In your watchlist",
      list.filter((x) => saved.has(x.key)),
    );
  } else
    shelf(
      query ? "Results for “" + query + "”" : $(tab).textContent,
      list,
      true,
    );
  if (saved.size === 0 && tab === "saved" && !query)
    root.append(
      node(
        "p",
        "blank",
        "Use the plus button on a title to add it to your watchlist.",
      ),
    );
  if (!root.childElementCount && pending) root.append(node("div", "skeleton"));
  if (!reduced.matches)
    root.animate([{ opacity: 0.2 }, { opacity: 1 }], { duration: 260 });
}
function fetchList() {
  pending = true;
  $("message").textContent = query
    ? "Searching SweetFox…"
    : "Refreshing movies and shows…";
  $("refresh").disabled = true;
  const current = ++token;
  api.send("discover", { query, token });
  setTimeout(() => {
    if (current === token && pending) {
      pending = false;
      $("refresh").disabled = false;
      $("message").textContent =
        "Listings are taking longer than expected. Refresh to try again.";
      render();
    }
  }, 40000);
}
for (const id of tabs)
  $(id).onclick = () => {
    tab = id;
    sessionStorage.setItem("browseTab", tab);
    query = "";
    $("q").value = "";
    $("message").textContent = "";
    if (!rows.length && !pending && tab !== "saved") fetchList();
    render();
  };
$("form").onsubmit = (e) => {
  e.preventDefault();
  query = $("q").value.trim();
  hits = [];
  if (query) fetchList();
  else $("message").textContent = "";
  render();
};
$("q").onsearch = () => {
  if (!$("q").value) $(tab).click();
};
$("refresh").onclick = fetchList;
$("more").onclick = () => api.send("site");
api.listen((s) => {
  if (/^#[a-f0-9]{6}$/i.test(s.accent))
    document.documentElement.style.setProperty("--accent", s.accent);
  if (["midnight", "plum", "ocean", "forest"].includes(s.theme))
    document.documentElement.dataset.theme = s.theme;
  if (s.details?.key) {
    facts.set(s.details.key, s.details);
    requested.delete(s.details.key);
    if (opened?.key === s.details.key) updateDetails();
    if (hover?.x.key === s.details.key) preview();
  }
  let changed = false;
  if (Array.isArray(s.history)) {
    historyRows = merge(s.history.filter(valid).sort((a, b) => b.at - a.at));
    changed = true;
  }
  if (s.sharedRows?.length) {
    rows = merge([...rows, ...s.sharedRows.filter(valid)]);
    write("listings", rows);
  }
  if (Array.isArray(s.watchlist)) {
    saved = new Set(
      s.watchlist.filter(
        (k) => typeof k === "string" && /^(tv|movie)\/[0-9]{1,12}$/.test(k),
      ),
    );
    write("watchlist", [...saved]);
    changed = true;
  }
  if (s.items && !init) {
    init = true;
    changed = true;
    if (
      !rows.length ||
      Date.now() - Number(localStorage.getItem("sync") || 0) > 3600000
    )
      fetchList();
  }
  if (Array.isArray(s.listings) && s.token === token) {
    pending = false;
    $("refresh").disabled = false;
    const entries = s.listings.filter(valid);
    if (s.query === query) hits = entries;
    rows = merge([...rows, ...entries]);
    write("listings", rows);
    if (
      !s.query &&
      entries.some((e) => e.kind === "movie") &&
      entries.some((e) => e.kind === "tv")
    )
      write("sync", Date.now());
    $("message").textContent =
      entries.length || s.query !== query
        ? ""
        : s.query
          ? "No titles returned. Try a different search."
          : "No new listings available. Refresh to try again.";
    changed = true;
  }
  if (changed) render();
});
api.send("hydrate", { saved: [...saved], rows: rows.slice(0, 2000) });
api.send("ready");
