import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export type Item = {
  id: string;
  title: string;
  show?: string;
  kind: "movie" | "tv";
  season: number;
  episode: number;
  poster: string;
  favorite: boolean;
  position: number;
  duration: number;
  lastPlayed: number;
  sources: { label: string; url: string }[];
};

function record(x: unknown): Record<string, unknown> {
  if (!x || typeof x !== "object" || Array.isArray(x))
    throw Error("Invalid library entry.");
  return x as Record<string, unknown>;
}

function clean(value: unknown, length = 300) {
  if (value == null) return "";
  if (typeof value !== "string" || value.trim().length > length)
    throw Error("Check the text and URL lengths.");
  return value.trim();
}

function number(value: unknown, fallback = 0) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value
    : fallback;
}

function ordinal(value: unknown) {
  const n = Number(value ?? 1);
  if (!Number.isInteger(n) || n < 0 || n > 9999)
    throw Error("Check the season and episode numbers.");
  return n;
}

function remote(value: string) {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw Error("Enter a valid HTTPS address.");
  }
  if (url.protocol !== "https:" || url.username || url.password)
    throw Error("Use HTTPS URLs without embedded credentials.");
  return url.href;
}

function local(file: string) {
  if (
    !path.isAbsolute(file) ||
    !/\.(?:mp4|webm|m4v|mkv|mov|ogv|ogg|avi|mpeg|mpg|m2ts|ts|flv|wmv|3gp|av1|mp3|m4a|wav|flac|aac|opus)$/i.test(
      file,
    )
  )
    throw Error("Select a local media file.");
  return pathToFileURL(file).href;
}

function metadata(file: string) {
  const name = path
    .parse(file)
    .name.replace(/[._]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const match =
    /^(.*?)(?:\bs(?:eason)?\s*(\d{1,3})[ -]*e(?:pisode)?\s*(\d{1,4})|\b(\d{1,2})x(\d{1,3}))\b(.*)$/i.exec(
      name,
    );
  if (!match)
    return {
      title: name || "Untitled",
      kind: "movie" as const,
      season: 1,
      episode: 1,
    };
  const season = Number(match[2] ?? match[4]),
    episode = Number(match[3] ?? match[5]);
  const show =
    match[1].replace(/[ -]+$/, "") || path.basename(path.dirname(file));
  const title = match[6].replace(/^[ -]+/, "") || "Episode " + episode;
  return { title, kind: "tv" as const, show, season, episode };
}

// Only the native picker can grant a new local URL. The editor may keep or
// remove an existing one on the same item, never change its path.
function normalize(raw: unknown, old?: Item, fromDisk = false): Item {
  const x = { ...old, ...record(raw) };
  const id = old?.id ?? (fromDisk ? clean(x.id, 64) : randomUUID());
  const title = clean(x.title);
  if (!id || !title) throw Error("Enter a title.");
  const kind = x.kind ?? "movie";
  if (kind !== "movie" && kind !== "tv") throw Error("Choose Movie or TV.");
  const poster = clean(x.poster, 8192);
  if (!Array.isArray(x.sources) || !x.sources.length)
    throw Error("Add a video source.");
  const sources = x.sources.map((entry, i) => {
    const source = record(entry),
      label = clean(source.label) || "Source " + (i + 1);
    const value = clean(source.url, 32768);
    if (fromDisk && value.startsWith("file:"))
      return { label, url: local(fileURLToPath(value)) };
    if (old?.sources.some((s) => s.url === value && value.startsWith("file:")))
      return { label, url: value };
    return { label, url: remote(value) };
  });
  const history = fromDisk ? x : old;
  return {
    id,
    title,
    kind,
    show: kind === "tv" ? clean(x.show) : undefined,
    season: ordinal(x.season),
    episode: ordinal(x.episode),
    poster: poster ? remote(poster) : "",
    favorite: x.favorite === true,
    position: number(history?.position),
    duration: number(history?.duration),
    lastPlayed: number(history?.lastPlayed),
    sources,
  };
}

export class Catalog {
  private file: string;
  private rows: Item[] = [];
  get items() {
    return this.rows;
  }
  constructor(dir: string) {
    fs.mkdirSync(dir, { recursive: true });
    this.file = path.join(dir, "library.json");
    if (!fs.existsSync(this.file)) return;
    const json = fs.readFileSync(this.file, "utf8");
    try {
      const data: unknown = JSON.parse(json);
      if (!Array.isArray(data)) throw Error("Invalid library");
      this.rows = data.map((entry) => normalize(entry, undefined, true));
    } catch {
      // Preserve a damaged file for recovery before accepting new imports.
      fs.renameSync(this.file, this.file + "." + randomUUID() + ".bak");
    }
  }
  private commit(rows: Item[]) {
    const temp = this.file + "." + randomUUID() + ".tmp";
    try {
      fs.writeFileSync(temp, JSON.stringify(rows), {
        flag: "wx",
        mode: 0o600,
        flush: true,
      });
      fs.renameSync(temp, this.file);
      this.rows = rows;
    } finally {
      fs.rmSync(temp, { force: true });
    }
  }
  private get(id: string) {
    const item = this.rows.find((x) => x.id === id);
    if (!item) throw Error("This title is no longer in the library.");
    return item;
  }
  save(raw: unknown) {
    const id = clean(record(raw).id, 64);
    const item = normalize(raw, id ? this.get(id) : undefined);
    this.commit(
      id
        ? this.rows.map((x) => (x.id === id ? item : x))
        : [item, ...this.rows],
    );
    return item;
  }
  remove(id: string) {
    this.get(id);
    this.commit(this.rows.filter((x) => x.id !== id));
  }
  pick(paths: string[], id?: string): Item[] {
    if (!paths.length) return [];
    const selected = new Map(paths.map((file) => [local(file), file]));
    if (id) {
      const old = this.get(id);
      const sources = old.sources.slice();
      for (const [url, file] of selected)
        if (!sources.some((x) => x.url === url))
          sources.push({ label: path.basename(file), url });
      const item = { ...old, sources };
      this.commit(this.rows.map((x) => (x.id === id ? item : x)));
      return [item];
    }
    const previous = new Map(
      this.rows.flatMap((x) => x.sources.map((s) => [s.url, x] as const)),
    );
    const results: Item[] = [],
      added: Item[] = [];
    for (const [url, file] of selected) {
      const known = previous.get(url);
      if (known) {
        results.push(known);
        continue;
      }
      const item = {
        id: randomUUID(),
        ...metadata(file),
        poster: "",
        favorite: false,
        position: 0,
        duration: 0,
        lastPlayed: 0,
        sources: [{ label: path.basename(file), url }],
      };
      results.push(item);
      added.push(item);
    }
    if (added.length) this.commit([...added, ...this.rows]);
    return results;
  }
  progress(id: string, time: number, duration: number, ended: boolean) {
    const old = this.rows.find((x) => x.id === id);
    if (!old) return;
    const length = number(duration) || old.duration;
    const position = ended ? 0 : Math.min(number(time), length || Infinity);
    const updated = {
      ...old,
      duration: length,
      position,
      lastPlayed: Date.now(),
    };
    this.commit(this.rows.map((x) => (x.id === id ? updated : x)));
  }
  next(id: string) {
    const old = this.rows.find((x) => x.id === id);
    if (!old || old.kind !== "tv") return null;
    const key = (x: Item) => (x.show || x.title).trim().toLowerCase();
    return (
      this.rows
        .filter(
          (x) =>
            x.kind === "tv" &&
            key(x) === key(old) &&
            (x.season > old.season ||
              (x.season === old.season && x.episode > old.episode)),
        )
        .sort((a, b) => a.season - b.season || a.episode - b.episode)[0] ?? null
    );
  }
}
