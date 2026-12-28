const cinema = document.createElement("button");
cinema.id = "cinema";
cinema.dataset.action = "cinema";
cinema.textContent = "Cinema";
$("pip").before(cinema);
let started = false,
  lastTimer = -1,
  stats = {},
  keyset = {},
  recording = "";
function finishIntro() {
  $("boot").hidden = true;
  send("endIntro");
}
$("dismiss").onclick = finishIntro;
$("switcher").onclick = () => send("profile", { id: $("profiles").value });
$("createProfile").onclick = () => {
  if ($("newName").value.trim())
    send("profile", { name: $("newName").value.trim() });
};
$("theme").onchange = () => send("prefs", { theme: $("theme").value });
$("timer").onchange = () => send("timer", +$("timer").value);
const actions = {
  play: "Play / pause",
  back10: "Back 10s",
  next10: "Forward 10s",
  pip: "Picture in picture",
  settings: "Settings",
  cinema: "Cinema",
};
function keys() {
  $("keyControls").replaceChildren();
  for (const [action, name] of Object.entries(actions)) {
    const b = document.createElement("button");
    b.textContent =
      recording === action
        ? "Press a key · Esc cancels"
        : name +
          "   ·   Ctrl + " +
          (keyset[action] === " " ? "Space" : keyset[action].toUpperCase());
    b.onclick = () => {
      recording = action;
      keys();
    };
    $("keyControls").append(b);
  }
}
document.addEventListener("keydown", (e) => {
  if (!$("boot").hidden) {
    e.preventDefault();
    finishIntro();
    return;
  }
  if (!recording) return;
  e.preventDefault();
  const k = e.key.toLowerCase();
  if (k === "escape") {
    recording = "";
    keys();
    return;
  }
  if (
    e.ctrlKey ||
    e.altKey ||
    e.metaKey ||
    e.shiftKey ||
    !/^([a-z0-9 ,.]|arrowleft|arrowright|arrowup|arrowdown)$/.test(k)
  )
    return;
  const duplicate = Object.keys(keyset).find((a) => keyset[a] === k);
  if (duplicate) keyset[duplicate] = keyset[recording];
  keyset[recording] = k;
  recording = "";
  keys();
  send("prefs", { keys: keyset });
});
function recap() {
  const data = Object.values(stats[$("year").value] || {}).sort(
    (a, b) => b.seconds - a.seconds,
  );
  const total = data.reduce((sum, row) => sum + row.seconds, 0);
  const duration = (sec) =>
    sec < 60
      ? Math.floor(sec) + "s"
      : Math.floor(sec / 3600) + "h " + Math.floor((sec / 60) % 60) + "m";
  $("totals").textContent = data.length
    ? duration(total) + " watched · " + data.length + " titles"
    : "Your year starts with the first play.";
  $("leaders").replaceChildren(
    ...data.slice(0, 5).map((row, i) => {
      const d = document.createElement("div");
      d.textContent =
        i + 1 + "   " + row.name + "  ·  " + duration(row.seconds);
      d.style.setProperty("--bar", (row.seconds / data[0].seconds) * 100 + "%");
      return d;
    }),
  );
}
$("year").onchange = recap;
desktop.listen((s) => {
  if (!started) {
    started = true;
    if (s.boot) {
      $("boot").hidden = false;
      setTimeout(
        finishIntro,
        matchMedia("(prefers-reduced-motion: reduce)").matches ? 400 : 2600,
      );
    }
    for (const [id, name] of Object.entries(s.profiles))
      $("profiles").add(new Option(name, id, false, id === s.profileID));
    keyset = { ...s.prefs.keys };
    keys();
  }
  if (!s.boot) $("boot").hidden = true;
  cinema.hidden = s.mode !== "player" && !s.watching;
  cinema.classList.toggle("on", s.cinema);
  if (!s.settings && recording) {
    recording = "";
    keys();
  }
  if (s.stats) {
    stats = s.stats;
    const year = String(new Date().getFullYear());
    for (const y of new Set([year, ...Object.keys(stats)]))
      if (![...$("year").options].some((o) => o.value === y))
        $("year").add(new Option(y, y));
    recap();
  }
  $("timerState").textContent = s.sleepUntil
    ? "Pausing in " +
      Math.max(0, Math.ceil((s.sleepUntil - Date.now()) / 60000)) +
      " min"
    : "Pause playback after a set time";
  if (lastTimer !== s.sleepUntil) {
    lastTimer = s.sleepUntil;
    if (!lastTimer) $("timer").value = 0;
  }
  $("theme").value = s.prefs.theme;
  document.body.style.background = {
    midnight: "#101014",
    plum: "#211128",
    forest: "#0d211e",
    ocean: "#0a1b2b",
  }[s.prefs.theme];
});
const skipAction = document.createElement("button");
skipAction.hidden = true;
$("status").before(skipAction);
$("introApply").onclick = () => {
  send("seriesIntro", +$("seriesIntro").value);
  $("introApply").textContent = "Saved";
  setTimeout(() => ($("introApply").textContent = "Save"), 1500);
};
let lastSeries = "";
desktop.listen((s) => {
  skipAction.hidden = !s.nextIn && !(s.sourceIssue && s.theater);
  skipAction.textContent = s.nextIn
    ? "Cancel next · " + s.nextIn + "s"
    : "Try another source";
  skipAction.onclick = () => send(s.nextIn ? "cancelNext" : "theater");
  $("introRow").hidden = !s.siteKey?.startsWith("tv/");
  if (lastSeries !== s.siteKey) {
    lastSeries = s.siteKey;
    $("seriesIntro").value = s.prefs.intros[lastSeries] || 0;
  }
});
