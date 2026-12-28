const $ = (id) => document.getElementById(id);
const api = window.libraryAPI;
const send = (action, data) => api.send(action, data);
const ns = "http://www.w3.org/2000/svg";
function node(tag, cls = "", text = "") {
  const e = document.createElement(tag);
  e.className = cls;
  e.textContent = text;
  return e;
}
function art(name, cls = "") {
  const svg = document.createElementNS(ns, "svg"),
    use = document.createElementNS(ns, "use");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("class", cls);
  use.setAttribute("href", "#" + name);
  svg.append(use);
  if (name === "landscape") {
    svg.setAttribute("viewBox", "0 0 1280 530");
    svg.setAttribute("preserveAspectRatio", "xMaxYMid slice");
  }
  return svg;
}
for (let i = 0; i < 124; i++) {
  const t = document.createElementNS(ns, "use"),
    right = i > 62;
  const x = right ? 1028 + (i - 63) * 4.4 : 479 + i * 5;
  const y = right ? 456 - (x - 1028) * 0.28 : 344 + (x - 479) * 0.31;
  const h =
    (right ? x - 1028 : 800 - x) *
      (0.21 + 0.56 * Math.pow(Math.sin(i * 13.4), 2)) +
    9;
  for (const [key, v] of Object.entries({
    href: "#pine",
    x: x - h * 0.15,
    y: y - h,
    width: h * 0.3,
    height: h,
  }))
    t.setAttribute(key, v);
  $("trees").append(t);
}
function btn(label, name, action, cls = "") {
  const b = node("button", cls, label);
  b.type = "button";
  b.prepend(art(name));
  b.onclick = action;
  return b;
}
function tool(label, name, action, cls = "") {
  const b = btn("", name, action, cls);
  b.title = label;
  b.setAttribute("aria-label", label);
  return b;
}
let items = [],
  tab = "home",
  editing = null,
  timer;
const episodeText = (x) =>
  x.kind === "tv" ? "S" + x.season + " E" + x.episode : "Movie";
const title = (x) => (x.kind === "tv" && x.show ? x.show : x.title);
const desc = (x) =>
  episodeText(x) + (x.kind === "tv" && x.show ? " · " + x.title : "");
const resume = (x) =>
  x.position > 0 && (!x.duration || x.position < x.duration);
function play(x) {
  function start(index) {
    send("play", { id: x.id, index });
  }
  if (x.sources.length === 1) return start(0);
  $("options").replaceChildren(
    ...x.sources.map((s, i) => {
      const b = btn(
        s.label || "Source " + (i + 1),
        "play",
        () => {
          $("choose").close();
          start(i);
        },
        "chooser",
      );
      b.append(art("arrow"));
      return b;
    }),
  );
  $("choose").showModal();
}
function card(x) {
  const c = node("article", "card");
  const cover = node("button", "cover c" + (x.title.charCodeAt(0) % 4));
  cover.title = "Play " + title(x) + " · " + desc(x);
  cover.setAttribute("aria-label", cover.title);
  cover.onclick = () => play(x);
  cover.append(art("landscape", "art"));
  if (x.poster && /^https:\/\//i.test(x.poster)) {
    const img = node("img");
    img.alt = "";
    img.loading = "lazy";
    img.onerror = () => img.remove();
    img.src = x.poster;
    cover.append(img);
  }
  cover.append(art("play", "play"), node("strong", "", title(x)));
  if (resume(x) && x.duration) {
    const p = node("progress");
    p.max = x.duration;
    p.value = x.position;
    cover.append(
      p,
      node("span", "", Math.ceil((x.duration - x.position) / 60) + " min left"),
    );
  }
  const fav = tool(
    x.favorite ? "Remove from favorites" : "Add to favorites",
    "heart",
    () => send("save", { ...x, favorite: !x.favorite }),
    "fav",
  );
  fav.setAttribute("aria-pressed", !!x.favorite);
  const meta = node("div", "meta"),
    info = node("div");
  info.append(node("strong", "", title(x)), node("small", "", desc(x)));
  info.title = title(x) + " · " + desc(x);
  meta.append(
    info,
    tool("Edit title and sources", "edit", () => edit(x)),
  );
  c.append(cover, fav, meta);
  return c;
}
function shelf(name, list) {
  if (!list.length) return;
  const s = node("section"),
    row = node("div", "grid"),
    heading = node("div", "heading"),
    h = node("h2", "", name);
  h.append(node("span", "", list.length));
  heading.append(h);
  row.append(...list.map(card));
  s.append(heading, row);
  $("catalog").append(s);
}
function pick() {
  send("pick");
}
function imports() {
  return [
    btn("Add files", "folder", pick, "primary"),
    btn("Add link", "link", () => edit(null)),
  ];
}
function render() {
  const query = $("search").value.trim().toLowerCase(),
    home = tab === "home" && !query;
  const history = items
    .filter((x) => x.lastPlayed)
    .sort((a, b) => b.lastPlayed - a.lastPlayed);
  const current = history.find(resume);
  $("add").hidden = home && !items.length;
  $("hero").hidden = !home || (!!items.length && !current);
  if (!$("hero").hidden) {
    $("heroTag").textContent = current
      ? "Continue watching"
      : "Personal library";
    $("heroTitle").textContent = current
      ? title(current)
      : "Start your library";
    $("heroText").textContent = current
      ? desc(current) +
        (current.duration
          ? " · " +
            Math.ceil((current.duration - current.position) / 60) +
            " min left"
          : "")
      : "Add movies and TV shows from your computer or a video link. Pick up where you left off.";
    $("heroActions").replaceChildren(
      ...(current
        ? [
            btn("Resume", "play", () => play(current), "primary"),
            btn("Edit", "edit", () => edit(current)),
          ]
        : [...imports(), btn("Try sample", "play", () => send("demo"))]),
    );
  }
  const root = $("catalog");
  root.replaceChildren();
  if (!items.length && home) return;
  const filtered = (tab === "history" ? history : items).filter(
    (x) =>
      (tab === "favorites"
        ? x.favorite
        : tab === "movie" || tab === "tv"
          ? x.kind === tab
          : true) &&
      [title(x), desc(x), x.title].join(" ").toLowerCase().includes(query),
  );
  if (tab !== "history")
    filtered.sort(
      (a, b) =>
        title(a).localeCompare(title(b), undefined, { numeric: true }) ||
        a.season - b.season ||
        a.episode - b.episode,
    );
  if (!filtered.length) {
    const blank = node("section", "blank");
    const copy = query
      ? ["No matches", "Try another title or clear your search."]
      : tab === "history"
        ? ["No history yet", "Videos you play will appear here."]
        : tab === "favorites"
          ? ["No favorites yet", "Use the heart on a title to save it here."]
          : [
              "No " + (tab === "tv" ? "TV shows" : "movies") + " yet",
              "Add a title and choose its type in the editor.",
            ];
    blank.append(node("h2", "", copy[0]), node("p", "", copy[1]));
    if (!query && (tab === "tv" || tab === "movie")) {
      const actions = node("div", "actions");
      actions.append(...imports());
      blank.append(actions);
    }
    root.append(blank);
    return;
  }
  if (tab === "history" || tab === "favorites")
    shelf(tab === "history" ? "Watch history" : "Favorites", filtered);
  else {
    if (home && current)
      shelf(
        "Continue watching",
        history.filter((x) => resume(x) && x.id !== current.id),
      );
    shelf(
      "Movies",
      filtered.filter((x) => x.kind === "movie"),
    );
    shelf(
      "TV shows",
      filtered.filter((x) => x.kind === "tv"),
    );
  }
}
function go(b) {
  tab = b.dataset.tab;
  for (const n of document.querySelectorAll("[data-tab]"))
    n.removeAttribute("aria-current");
  b.setAttribute("aria-current", "page");
  $("search").value = "";
  render();
  window.scrollTo(0, 0);
}
for (const b of document.querySelectorAll("[data-tab]"))
  b.onclick = () => go(b);
$("search").oninput = render;
$("settings").onclick = () => send("settings");
$("site").onclick = () => send("site");
$("add").onclick = () => $("addDialog").showModal();
$("pick").onclick = () => {
  $("addDialog").close();
  pick();
};
$("linkVideo").onclick = () => {
  $("addDialog").close();
  edit(null);
};
for (const b of document.querySelectorAll("[data-close]"))
  b.onclick = () => b.closest("dialog").close();
function source(src) {
  const line = node("div", "source"),
    label = node("input"),
    url = node("input");
  label.value = src?.label || "";
  label.placeholder = "Source name";
  label.setAttribute("aria-label", "Source name");
  label.maxLength = 80;
  const local = src && !/^https:\/\//i.test(src.url);
  if (local) {
    url.value = "Local video file";
    url.readOnly = true;
    line.localSource = src.url;
  } else {
    url.type = "url";
    url.placeholder = "https://…";
    url.pattern = "https://.+";
    url.value = src?.url || "";
    url.required = true;
    url.maxLength = 4096;
  }
  url.setAttribute("aria-label", "Source URL");
  line.append(
    label,
    url,
    tool("Remove source", "x", () => {
      if ($("sources").childElementCount === 1) return;
      line.remove();
      syncButtons();
    }),
  );
  $("sources").append(line);
  syncButtons();
}
function syncButtons() {
  for (const b of $("sources").querySelectorAll("button"))
    b.hidden = $("sources").childElementCount === 1;
}
function changeKind() {
  const tv = $("kind").value === "tv";
  $("details").hidden = !tv;
  $("titleLabel").textContent = tv ? "Episode title" : "Title";
  for (const input of $("details").querySelectorAll("input"))
    input.disabled = !tv;
}
$("kind").onchange = changeKind;
function edit(x) {
  editing = x;
  $("editorTitle").textContent = x ? "Edit title" : "Add a video link";
  $("kind").value = x?.kind || (tab === "tv" ? "tv" : "movie");
  $("title").value = x?.title || "";
  $("series").value = x?.show || "";
  $("season").value = x?.season ?? 1;
  $("episode").value = x?.episode ?? 1;
  $("poster").value = x?.poster || "";
  $("remove").hidden = $("attach").hidden = !x;
  $("sources").replaceChildren();
  if (x) x.sources.forEach(source);
  else source();
  changeKind();
  $("editor").showModal();
  $("title").focus();
}
$("append").onclick = () => source();
$("attach").onclick = () => {
  if ($("metadata").reportValidity()) save(true);
};
$("remove").onclick = () => $("confirm").showModal();
$("delete").onclick = () => {
  $("confirm").close();
  $("editor").close();
  send("remove", editing.id);
};
$("metadata").onsubmit = (e) => {
  e.preventDefault();
  save(false);
};
$("title").oninput = () => $("title").setCustomValidity("");
function save(attach) {
  const name = $("title").value.trim();
  if (!name) {
    $("title").setCustomValidity("Enter a title");
    $("title").reportValidity();
    return;
  }
  const sources = [...$("sources").children].map((row, i) => ({
    label: row.children[0].value.trim() || "Source " + (i + 1),
    url: row.localSource || row.children[1].value.trim(),
  }));
  const x = {
    ...editing,
    title: name,
    kind: $("kind").value,
    show: $("series").value.trim(),
    season: Number($("season").value || 1),
    episode: Number($("episode").value || 1),
    poster: $("poster").value.trim(),
    sources,
  };
  $("editor").close();
  send("save", x);
  if (attach) send("pick", x.id);
}
api.listen((s) => {
  if (["midnight", "plum", "ocean", "forest"].includes(s.theme))
    document.documentElement.dataset.theme = s.theme;
  if (s.error) {
    clearTimeout(timer);
    $("toast").textContent = s.error;
    $("toast").hidden = false;
    timer = setTimeout(() => ($("toast").hidden = true), 6500);
  }
  if (/^#[0-9a-f]{6}$/i.test(s.accent))
    document.documentElement.style.setProperty("--accent", s.accent);
  if (Array.isArray(s.items)) {
    const added = s.items.length > items.length;
    items = s.items;
    if ((added && tab !== "home") || (added && $("search").value))
      go(document.querySelector("[data-tab=home]"));
    else render();
  }
});
send("ready");
