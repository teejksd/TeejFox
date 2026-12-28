const $ = (id) => document.getElementById(id),
  send = desktop.send;
const icons = {
  back: ["Back", "M15 5l-7 7 7 7"],
  forward: ["Forward", "M9 5l7 7-7 7"],
  reload: ["Reload", "M20 10a8 8 0 1 0 0 5M20 4v6h-6"],
  home: ["Home", "M3 10l9-7 9 7v10h-6v-7H9v7H3Z"],
  pip: ["Picture in picture · Ctrl P", "M3 4h18v16H3ZM12 12h7v6h-7Z"],
  settings: [
    "Settings · Ctrl ,",
    "M3 7h5m4 0h9M3 17h10m4 0h4M8 5h4v4H8ZM13 15h4v4h-4Z",
  ],
  min: ["Minimize", "M5 12h14"],
  max: ["Maximize or restore", "M5 5h14v14H5Z"],
  close: ["Quit", "M6 6l12 12M6 18L18 6"],
};
for (const [id, [title, d]] of Object.entries(icons)) {
  const b = document.createElement("button");
  b.id = id;
  b.dataset.action = id;
  b.title = title;
  b.setAttribute("aria-label", title);
  b.innerHTML = '<svg viewBox="0 0 24 24"><path d="' + d + '"/></svg>';
  if (id === "min") $("status").parentNode.append(document.createElement("i"));
  if (["back", "forward", "reload", "home"].includes(id)) $("status").before(b);
  else $("status").parentNode.append(b);
}
for (const [id, text] of [
  ["discover", "Discover"],
  ["library", "Library"],
  ["site", "SweetFox"],
  ["theater", "Theater"],
]) {
  const b = document.createElement("button");
  b.id = id;
  b.textContent = text;
  b.dataset.action = id;
  b.style.fontWeight = "600";
  $("back").before(b);
}
document.onclick = (e) => {
  const a = e.target.closest("[data-action]");
  if (a) send(a.dataset.action);
};
for (const [name, color] of Object.entries({
  Tangerine: "#ff8646",
  Rose: "#ff7998",
  Lavender: "#b39aff",
  Ocean: "#6bbdff",
  Mint: "#55dcb5",
})) {
  const b = document.createElement("button");
  b.title = name;
  b.dataset.color = color;
  b.style.background = color;
  b.onclick = () => send("prefs", { accent: color });
  $("colors").append(b);
}
for (const i of document.querySelectorAll("input[type=checkbox]"))
  i.onchange = () => send("prefs", { [i.id]: i.checked });
$("id").oninput = () => {
  let id = $("id").value.trim();
  send("prefs", /^\d{17,20}$/.test(id) ? { id } : { id: "", share: false });
};
desktop.listen((s) => {
  const p = s.prefs;
  for (const id of ["back", "home", "forward", "reload"])
    $(id).hidden = s.mode !== "site";
  const active = s.discover ? "discover" : s.mode;
  for (const id of ["discover", "library", "site"]) {
    $(id).style.color = id === active ? p.accent : "";
    $(id).disabled = id === active && !s.settings;
  }
  $("theater").hidden = !s.watching;
  $("theater").textContent = s.theater ? "Episodes & sources" : "Theater";
  if (s.theater)
    for (const id of ["back", "home", "forward"]) $(id).hidden = true;
  $("pip").hidden = s.mode === "library";
  $("count").textContent = p.adBlock
    ? " · " + s.blocked + " requests blocked this session"
    : "";
  document.body.style.setProperty("--a", p.accent);
  document.querySelector("article").hidden = !s.settings;
  $("empty").hidden = s.settings;
  $("message").textContent = s.error
    ? "Could not open TeejFox · " + s.error
    : "Opening TeejFox…";
  $("settings").classList.toggle("active", s.settings);
  $("status").textContent = p.share
    ? "Discord · " +
      (s.status === "Activity accepted" && s.media && !p.private
        ? "Sharing " + s.media.title + " " + s.media.episode
        : s.status)
    : s.media
      ? s.media.paused
        ? "Paused"
        : "Playing"
      : "";
  for (const i of document.querySelectorAll("input[type=checkbox]"))
    i.checked = p[i.id];
  if (document.activeElement !== $("id")) $("id").value = p.id;
  $("shareLibrary").disabled = !p.share;
  if (s.mode !== "site" && p.share && !p.shareLibrary)
    $("status").textContent = "Discord · Library sharing off";
  $("share").disabled = !p.id;
  $("hint").textContent = p.id
    ? "Discord · " +
      (s.status === "Activity accepted" && s.media && !p.private
        ? "Sharing " + s.media.title + " " + s.media.episode
        : s.status)
    : "Paste the public ID from your Discord app.";
  $("updates").disabled = s.update.startsWith("No release");
  if ($("updates").disabled) $("updates").checked = false;
  $("update").textContent = s.update;
  for (const b of $("colors").children)
    b.classList.toggle("selected", p.accent === b.dataset.color);
  document.querySelector("footer").textContent =
    "TeejFox  ·  v" + s.version + "  ·  Unofficial client";
});
send("init");
