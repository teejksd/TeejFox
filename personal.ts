import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { Media } from "./discord";
import type { Listing } from "./listings";
export const validKey = (s: unknown): s is string =>
  typeof s === "string" && /^(tv|movie)\/\d{1,12}$/.test(s);
type History = {
  key: string;
  title: string;
  time: number;
  duration: number;
  season: number;
  episode: number;
  at: number;
};
export class Personal {
  private base: string;
  dir: string;
  id = "main";
  names: Record<string, string> = { main: "Main" };
  data = {
    history: [] as History[],
    titles: {} as Record<string, Listing>,
    watchlist: [] as string[],
    stats: {} as Record<
      string,
      Record<string, { name: string; seconds: number }>
    >,
    episodes: {} as Record<string, number>,
  };
  last = 0;
  dirty = false;
  constructor(base: string) {
    this.base = base;
    try {
      const saved = JSON.parse(
        fs.readFileSync(path.join(base, "profiles.json"), "utf8"),
      );
      if (/^[a-z0-9-]+$/.test(saved.id) && saved.names[saved.id]) {
        this.names = saved.names;
        this.id = saved.id;
      }
    } catch {}
    this.dir = this.id === "main" ? base : path.join(base, "profiles", this.id);
    fs.mkdirSync(this.dir, { recursive: true });
    try {
      Object.assign(
        this.data,
        JSON.parse(
          fs.readFileSync(path.join(this.dir, "viewing.json"), "utf8"),
        ),
      );
    } catch {}
  }
  change(id: string, name: string) {
    if (!id) {
      name = name.trim().slice(0, 28);
      if (!name) return false;
      id = randomUUID();
      this.names[id] = name;
    }
    if (!Object.hasOwn(this.names, id) || id === this.id) return false;
    fs.writeFileSync(
      path.join(this.base, "profiles.json"),
      JSON.stringify({ id, names: this.names }),
    );
    return true;
  }
  save() {
    if (!this.dirty) return;
    const p = path.join(this.dir, "viewing.json");
    fs.writeFileSync(p + ".tmp", JSON.stringify(this.data));
    fs.renameSync(p + ".tmp", p);
    this.dirty = false;
  }
  remember(entries: Listing[]) {
    for (const x of entries) if (validKey(x?.key)) this.data.titles[x.key] = x;
    this.dirty = true;
  }
  track(key: string, m: Media, season = 0, episode = 0) {
    const now = Date.now(),
      seconds = Math.max(0, Math.min(3, (now - this.last) / 1000));
    const year = String(new Date().getFullYear());
    if (!m.paused && this.last && seconds < 3) {
      const stats = (this.data.stats[year] ??= {});
      const row = (stats[key] ??= { name: m.title, seconds: 0 });
      row.seconds += seconds;
    }
    this.last = now;
    if (validKey(key) && m.time > 0) {
      const h = this.data.history.filter((x) => x.key !== key);
      if (!m.duration || m.time < m.duration - 3)
        h.unshift({
          key,
          title: m.title,
          time: m.time,
          duration: m.duration,
          season,
          episode,
          at: now,
        });
      this.data.history = h.slice(0, 200);
    }
    this.dirty = true;
  }
  get watchlist() {
    return this.data.watchlist.map((k) => this.data.titles[k]).filter(Boolean);
  }
}
