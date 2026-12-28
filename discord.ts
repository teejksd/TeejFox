import net from "node:net";
import { randomUUID } from "node:crypto";
export type Media = {
  title: string;
  episode: string;
  paused: boolean;
  time: number;
  duration: number;
  url: string;
  poster?: string;
  episodeName?: string;
};
export function activity(m: Media | null, hidden: boolean) {
  if (!m) return null;
  if (hidden) return { type: 3, details: "Watching on TeejFox" };
  const start = Math.floor(Date.now() / 1000 - m.time);
  return {
    type: 3,
    details: m.title,
    assets: m.poster?.startsWith("https://image.tmdb.org/t/p/")
      ? { large_image: m.poster, large_text: m.title }
      : undefined,
    state: [
      m.episode,
      m.episodeName?.slice(0, 64),
      m.paused ? "Paused" : "Playing",
    ]
      .filter(Boolean)
      .join(" · "),
    timestamps:
      m.paused || !m.duration
        ? undefined
        : { start, end: start + Math.ceil(m.duration) },
    buttons: m.url ? [{ label: "Watch on TeejFox", url: m.url }] : undefined,
  };
}
export class Presence {
  socket?: net.Socket;
  id = "";
  status = "Off";
  ready = false;
  last = "";
  retry = 0;
  packet(op: number, data: any) {
    const b = Buffer.from(JSON.stringify(data)),
      h = Buffer.alloc(8);
    h.writeUInt32LE(op);
    h.writeUInt32LE(b.length, 4);
    this.socket?.write(Buffer.concat([h, b]));
  }
  update(id: string, m: Media | null, hidden: boolean) {
    if (id !== this.id) {
      this.socket?.destroy();
      this.socket = undefined;
      this.id = id;
      this.ready = false;
      this.retry = 0;
      this.last = "";
      this.status = id ? "Connecting…" : "Off";
    }
    if (!id) return;
    if (!this.socket && Date.now() > this.retry) this.connect(0);
    if (!this.ready || (m && Date.now() < this.retry)) return;
    const a = activity(m, hidden);
    const key = JSON.stringify({ ...a, timestamps: undefined });
    if (
      this.last === key &&
      (!a?.timestamps || Math.abs(a.timestamps.start - this.start) < 3)
    )
      return;
    this.start = a?.timestamps?.start || 0;
    this.last = key;
    this.pending = randomUUID();
    this.status = a ? "Sending…" : "Clearing…";
    this.packet(1, {
      cmd: "SET_ACTIVITY",
      args: { pid: process.pid, activity: a },
      nonce: this.pending,
    });
  }
  pending = "";
  start = 0;
  connect(index: number) {
    const s = (this.socket = net.createConnection(
      "\\\\?\\pipe\\discord-ipc-" + index,
    ));
    let buffer = Buffer.alloc(0),
      opened = false;
    s.setTimeout(6000, () => s.destroy());
    s.on("connect", () => {
      opened = true;
      this.packet(0, { v: 1, client_id: this.id });
    });
    s.on("error", () => {});
    s.on("close", () => {
      if (s !== this.socket) return;
      this.socket = undefined;
      this.ready = false;
      this.last = "";
      if (!opened && index < 9) return this.connect(index + 1);
      this.status = opened
        ? "Disconnected · check application ID"
        : "Waiting for Discord";
      this.retry = Date.now() + 12000;
    });
    s.on("data", (b) => {
      if (s !== this.socket) return;
      buffer = Buffer.concat([buffer, b]);
      while (buffer.length >= 8) {
        const op = buffer.readUInt32LE(),
          len = buffer.readUInt32LE(4);
        if (len > 1048576) return s.destroy();
        if (buffer.length < 8 + len) return;
        try {
          const msg = JSON.parse(buffer.subarray(8, 8 + len).toString());
          buffer = buffer.subarray(8 + len);
          if (op === 2) return s.destroy();
          if (op === 3) this.packet(4, msg);
          if (msg.evt === "READY") {
            s.setTimeout(0);
            this.ready = true;
            this.status = "Connected";
          }
          if (msg.nonce && msg.nonce !== this.pending) continue;
          if (msg.evt === "ERROR") {
            this.status =
              "Activity rejected · " + (msg.data?.code || "check Discord");
            this.retry = Date.now() + 15000;
            this.last = "";
          } else if (msg.cmd === "SET_ACTIVITY")
            this.status =
              this.last === "{}" ? "Waiting for video" : "Activity accepted";
        } catch {
          return s.destroy();
        }
      }
    });
  }
}
