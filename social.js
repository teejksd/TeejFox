(() => {
  "use strict";
  const root = document.getElementById("socialPanel");
  if (!root) return;
  root.innerHTML = `
    <h2>Watch together</h2>
    <section>
      <div class="tf-line"><b>Private room</b><span id="tf-state" role="status">Offline</span><button id="tf-leave" hidden>Disconnect</button></div>
      <div id="tf-start">
        <p>Connect to one friend on the same Wi-Fi or LAN. Each person plays their own copy. Only your profile name is shared at first.</p>
        <div class="tf-line"><button class="primary" id="tf-host">Create room</button><button id="tf-guest">Join with code</button></div>
      </div>
      <div id="tf-pair" hidden>
        <p id="tf-guide"></p>
        <div id="tf-output" hidden><textarea readonly spellcheck="false" id="tf-code" rows="2" aria-label="Your pairing code"></textarea><button id="tf-copy">Copy code</button></div>
        <div id="tf-input" hidden><textarea spellcheck="false" id="tf-paste" maxlength="24000" rows="2" aria-label="Friend’s pairing code"></textarea><button id="tf-connect" class="primary">Connect</button></div>
        <small>Codes expire in 5 minutes and may include local network addresses. Exchange them privately with someone you trust.</small>
      </div>
      <div id="tf-session" hidden>
        <p id="tf-who"></p>
        <div class="tf-line"><button id="tf-share" aria-pressed="false">Share playback</button><button id="tf-send">Send watchlist</button></div>
        <small>Shared playback includes titles, episodes and progress, even for local files. Media files and source URLs stay on your device.</small>
        <div class="tf-peer">
          <b id="tf-now"></b><p id="tf-time"></p>
          <div class="tf-line"><button id="tf-open" hidden>Open title</button><button id="tf-follow" aria-pressed="false" hidden>Follow host</button></div>
          <small id="tf-note"></small>
        </div>
        <div id="tf-list" hidden><b>Friend’s watchlist</b><ul id="tf-rows"></ul><button id="tf-import">Add to my watchlist</button></div>
      </div>
      <small role="status" id="tf-msg"></small>
    </section>`;
  const el = (id) => document.getElementById("tf-" + id);
  const show = (id, visible) => (el(id).hidden = !visible);
  const set = (id, value) => (el(id).textContent = value);
  const msg = (value) => set("msg", value);
  let state = {},
    peer,
    channel,
    timeout,
    host = false,
    sharing = false,
    following = false,
    incoming = null,
    received = [],
    lastSync = 0,
    lastSent = 0,
    lastMedia = "",
    lastSeen = 0;
  const text = (value, max = 160) =>
    typeof value === "string"
      ? value
          .replace(/[\x00-\x1f\u202A-\u202E\u2066-\u2069]/g, "")
          .trim()
          .slice(0, max)
      : "";
  const name = (s) => text(s, 40) || "Guest";
  const keyOK = (k) =>
    typeof k === "string" && /^(movie|tv)\/\d{1,12}$/.test(k);
  function titles(list) {
    const unique = new Map();
    for (const x of Array.isArray(list) ? list.slice(0, 50) : []) {
      if (!keyOK(x?.key) || !text(x.title)) continue;
      const poster =
        typeof x.poster === "string" &&
        x.poster.length <= 180 &&
        /^https:\/\/image\.tmdb\.org\/t\/p\/[a-z0-9]+\/[a-zA-Z0-9_.-]+$/.test(
          x.poster,
        )
          ? x.poster
          : "";
      unique.set(x.key, {
        key: x.key,
        kind: x.key.split("/")[0],
        title: text(x.title),
        year: text(x.year, 4),
        genre: text(x.genre, 40),
        poster,
      });
    }
    return [...unique.values()];
  }
  const validMedia = (x) =>
    x &&
    text(x.title) &&
    Number.isFinite(x.time) &&
    x.time >= 0 &&
    x.time <= 864000 &&
    typeof x.paused === "boolean";
  function activity(x, local = false) {
    if (!validMedia(x)) return null;
    const key = local
      ? /^https:\/\/sweetfox\.st\/#watch\/((?:tv|movie)\/\d{1,12})(?:\?|$)/.exec(
          x.url,
        )?.[1]
      : x.key;
    return {
      title: text(x.title),
      episode: text(x.episode, 40),
      time: Math.round(x.time * 10) / 10,
      paused: x.paused,
      key: keyOK(key) ? key : "",
    };
  }
  function stop(reason = "") {
    clearTimeout(timeout);
    const old = peer;
    channel = peer = null;
    old?.close();
    sharing = following = false;
    incoming = null;
    received = [];
    lastSent = lastSeen = lastSync = 0;
    lastMedia = "";
    el("code").value = el("paste").value = "";
    for (const id of ["pair", "leave", "session", "input", "output", "list"])
      show(id, false);
    el("rows").replaceChildren();
    show("start", true);
    set("state", "Offline");
    msg(reason);
    for (const id of ["who", "now", "time", "note"]) set(id, "");
  }
  function send(payload) {
    if (channel?.readyState !== "open" || channel.bufferedAmount > 120000)
      return false;
    try {
      channel.send(JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  }
  function broadcast(force = false) {
    if (!sharing && !force) return;
    const item = sharing ? activity(state.media, true) : null;
    const label = JSON.stringify([
      item?.title,
      item?.episode,
      item?.paused,
      sharing,
    ]);
    if (!force && label === lastMedia && Date.now() - lastSent < 1800) return;
    if (send({ type: "activity", item, sharing })) {
      lastSent = Date.now();
      lastMedia = label;
    }
  }
  const clock = (n) =>
    Math.floor(n / 60) + ":" + String(Math.floor(n % 60)).padStart(2, "0");
  function render() {
    if (channel?.readyState !== "open") return;
    set("share", sharing ? "Stop sharing" : "Share playback");
    el("share").setAttribute("aria-pressed", String(sharing));
    const count = titles(state.watchlist).length;
    set("send", "Send watchlist (" + count + ")");
    el("send").disabled = !count;
    const m = incoming;
    set(
      "now",
      m
        ? [m.title, m.episode].filter(Boolean).join(" · ")
        : "No shared playback",
    );
    set(
      "time",
      m ? (m.paused ? "Paused" : "Playing") + " · " + clock(m.time) : "",
    );
    show("open", Boolean(m?.key));
    show("follow", !host && (!!m || following));
    set("follow", following ? "Stop following" : "Follow host");
    el("follow").setAttribute("aria-pressed", String(following));
    const current = activity(state.media, true);
    const same =
      m &&
      current &&
      current.title === m.title &&
      current.episode === m.episode;
    set(
      "note",
      host
        ? "Guests can follow when you share playback."
        : following
          ? same
            ? "Syncing with host"
            : "Start the same episode to sync."
          : "Follow to match the host’s position and pauses on the same episode.",
    );
    if (
      following &&
      same &&
      Date.now() - lastSeen < 6500 &&
      Date.now() - lastSync >= 1500
    ) {
      const time = m.time + (m.paused ? 0 : (Date.now() - lastSeen) / 1000);
      if (m.paused !== current.paused || Math.abs(current.time - time) > 2) {
        lastSync = Date.now();
        desktop.send("sync", {
          title: m.title,
          episode: m.episode,
          time,
          paused: m.paused,
        });
      }
    }
  }
  function receive(raw) {
    if (typeof raw !== "string" || raw.length > 60000) return;
    let data;
    try {
      data = JSON.parse(raw);
    } catch {
      return;
    }
    if (data?.type === "name")
      set(
        "who",
        "Connected to " +
          name(data.value) +
          (host ? " · You’re hosting" : " · You’re a guest"),
      );
    if (data?.type === "activity") {
      incoming = data.sharing === true ? activity(data.item) : null;
      lastSeen = Date.now();
      if (!incoming) following = false;
      render();
    }
    if (data?.type === "list") {
      received = titles(data.items);
      el("rows").replaceChildren(
        ...received.map((x) => {
          const row = document.createElement("li"),
            open = document.createElement("button");
          open.textContent = x.title + (x.year ? " (" + x.year + ")" : "");
          open.onclick = () => desktop.send("watchKey", x.key);
          row.append(open);
          return row;
        }),
      );
      show("list", received.length > 0);
    }
  }
  // Restrict candidate pairs to host-only private addresses; no relay or STUN.
  function localAddress(value) {
    return /^(?:[a-z0-9-]+\.local|(?:10|127)\.\d+\.\d+\.\d+|(?:192\.168|169\.254|172\.(?:1[6-9]|2\d|3[01]))\.\d+\.\d+|(?:f[cd][\da-f]{2}|fe[89ab][\da-f]):[\da-f:]+|::1)$/i.test(
      value,
    );
  }
  function lan(sdp, remote = false) {
    if (
      typeof sdp !== "string" ||
      sdp.length > 16000 ||
      /[\x00-\x09\x0b\x0c\x0e-\x1f]/.test(sdp)
    )
      throw Error();
    const lines = sdp.split(/\r?\n/).filter(Boolean);
    const media = lines.filter((x) => x.startsWith("m="));
    if (
      media.length !== 1 ||
      !/^m=application \d+ UDP\/DTLS\/SCTP webrtc-datachannel$/.test(media[0])
    )
      throw Error();
    let count = 0;
    const safe = [];
    for (const line of lines) {
      if (/^a=candidate:/i.test(line)) {
        const c = line.split(" ");
        if (
          c[2]?.toLowerCase() !== "udp" ||
          c[6] !== "typ" ||
          c[7] !== "host" ||
          !localAddress(c[4])
        ) {
          if (remote) throw Error();
          continue;
        }
        count++;
      }
      if (line.startsWith("c=")) {
        safe.push("c=IN IP4 0.0.0.0");
        continue;
      }
      if (line.startsWith("a=remote-candidates:")) throw Error();
      safe.push(line);
    }
    if (!count) throw Error();
    return safe.join("\r\n") + "\r\n";
  }
  function decode(code, type) {
    const raw = code.replace(/\s/g, "");
    if (!raw.startsWith("TF1.") || raw.length > 24000) throw Error();
    const data = JSON.parse(atob(raw.slice(4)));
    if (
      data.type !== type ||
      !Number.isFinite(data.expires) ||
      data.expires < Date.now() ||
      data.expires > Date.now() + 360000
    )
      throw Error();
    return { type, sdp: lan(data.sdp, true) };
  }
  async function prepare(asHost, offer) {
    stop();
    host = asHost;
    show("start", false);
    show("pair", true);
    show("leave", true);
    set("leave", "Cancel");
    set("state", "Pairing");
    set("guide", "Preparing a local connection…");
    const pc = (peer = new RTCPeerConnection({ iceServers: [] }));
    const dc = (channel = pc.createDataChannel("teejfox-v1", {
      negotiated: true,
      id: 0,
    }));
    timeout = setTimeout(() => {
      if (peer === pc) stop("Pairing expired. Create a new room.");
    }, 300000);
    pc.onconnectionstatechange = () => {
      if (
        peer === pc &&
        ["failed", "closed", "disconnected"].includes(pc.connectionState)
      )
        stop("Connection lost. Reconnect on the same network.");
    };
    dc.onclose = () => {
      if (peer === pc) stop("Room closed.");
    };
    dc.onopen = () => {
      if (peer !== pc) return;
      clearTimeout(timeout);
      show("pair", false);
      show("session", true);
      set("state", "Connected");
      set("leave", "Disconnect");
      set("who", "Connected");
      el("code").value = el("paste").value = "";
      msg("");
      send({ type: "name", value: name(state.profile) });
      render();
    };
    let windowStart = Date.now(),
      messages = 0;
    dc.onmessage = (e) => {
      if (peer !== pc) return;
      if (Date.now() - windowStart > 1000) {
        windowStart = Date.now();
        messages = 0;
      }
      if (++messages > 15) {
        stop("Room closed due to excessive messages.");
        return;
      }
      receive(e.data);
    };
    try {
      if (offer) await pc.setRemoteDescription(offer);
      await pc.setLocalDescription(
        asHost ? await pc.createOffer() : await pc.createAnswer(),
      );
      if (pc.iceGatheringState !== "complete")
        await new Promise((resolve) => {
          const timer = setTimeout(resolve, 4500);
          pc.onicegatheringstatechange = () => {
            if (pc.iceGatheringState === "complete") {
              clearTimeout(timer);
              resolve();
            }
          };
        });
      if (peer !== pc || dc.readyState === "open") return;
      const { type, sdp } = pc.localDescription;
      el("code").value =
        "TF1." +
        btoa(
          JSON.stringify({ type, sdp: lan(sdp), expires: Date.now() + 300000 }),
        );
      show("output", true);
      show("input", host);
      set(
        "guide",
        host
          ? "Send this invite to your friend. Paste their reply below."
          : "Send this reply to the host. Keep this room open while they connect.",
      );
      el("paste").placeholder = "Paste reply code";
      set("connect", "Connect");
    } catch {
      if (peer === pc)
        stop("Pairing failed. Check the local network and try a new invite.");
    }
  }
  el("host").onclick = () =>
    prepare(true).catch(() => stop("WebRTC unavailable."));
  el("guest").onclick = () => {
    stop();
    host = false;
    show("start", false);
    show("pair", true);
    show("input", true);
    show("leave", true);
    set("state", "Joining");
    set("leave", "Cancel");
    set("guide", "Paste the invite from your host.");
    set("connect", "Create reply");
    el("paste").placeholder = "Paste invite code";
    el("paste").focus();
  };
  el("connect").onclick = async () => {
    const pc = peer;
    try {
      const desc = decode(el("paste").value, host ? "answer" : "offer");
      if (!host) {
        await prepare(false, desc);
        return;
      }
      await pc.setRemoteDescription(desc);
      if (peer === pc && channel.readyState !== "open") {
        show("input", false);
        show("output", false);
        set("guide", "Connecting on the local network…");
        msg("");
      }
    } catch {
      if (peer === pc)
        msg("Invalid or expired code. Ask your friend to send a fresh code.");
    }
  };
  el("copy").onclick = async () => {
    el("code").select();
    try {
      await navigator.clipboard.writeText(el("code").value);
      msg("Copied. Share privately.");
    } catch {
      msg("Press Ctrl+C to copy the selected code.");
    }
  };
  el("leave").onclick = () => stop();
  el("share").onclick = () => {
    sharing = !sharing;
    broadcast(true);
    render();
  };
  el("follow").onclick = () => {
    following = !following;
    lastSync = 0;
    render();
  };
  el("open").onclick = () => {
    if (!incoming?.key) return;
    const match = /^S(\d{1,4}) E(\d{1,4})$/i.exec(incoming.episode);
    desktop.send(
      "watchKey",
      incoming.key +
        (match && incoming.key.startsWith("tv/")
          ? "?s=" + match[1] + "&e=" + match[2]
          : ""),
    );
  };
  el("send").onclick = () => {
    const items = titles(state.watchlist);
    msg(
      send({ type: "list", items })
        ? "Sent " + items.length + " titles."
        : "Couldn’t send. Try again.",
    );
  };
  el("import").onclick = () => {
    if (received.length) desktop.send("importWatchlist", received);
  };
  desktop.listen((s) => {
    if (
      state.profile !== undefined &&
      s.profile !== state.profile &&
      (peer || !el("pair").hidden)
    )
      stop("Room closed after switching profiles.");
    state = s;
    if (channel?.readyState === "open") {
      broadcast();
      render();
    }
  });
})();
