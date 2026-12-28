const assert = require("node:assert/strict");
const fs = require("node:fs"),
  path = require("node:path");
const { fileURLToPath } = require("node:url");
const { Catalog } = require("./dist/catalog");
const tmp = fs.mkdtempSync(path.join(__dirname, "catalog-test-"));
try {
  const c = new Catalog(tmp);
  const remote = {
    title: "Sky",
    kind: "movie",
    poster: "https://example.org/poster.jpg",
    sources: [{ url: "https://example.org/sky.mp4" }],
  };
  for (const url of [
    "file:///C:/secret.mp4",
    "javascript:alert(1)",
    "http://example.org",
    "https://user:pass@example.org",
    "data:text/html,a",
  ]) {
    assert.throws(() => c.save({ ...remote, sources: [{ url }] }));
    assert.throws(() => c.save({ ...remote, poster: url }));
  }
  assert.throws(() => c.save({ ...remote, id: "unknown" }));
  assert.throws(() => c.save({ ...remote, title: " " }));
  assert.throws(() => c.save({ ...remote, sources: [] }));
  const movie = c.save(remote);
  assert.equal(c.next(movie.id), null);
  const paths = [
    "Fox.S01E01.Pilot #1.mp4",
    "Fox - 2x01 - Start.webm",
    "Fox Season 1 Episode 02.mp4",
    "Other.S01E02.mp4",
  ].map((f) => path.join(tmp, f));
  const [pilot, season2, second] = c.pick(paths);
  assert.equal(pilot.show, "Fox");
  assert.equal(pilot.title, "Pilot #1");
  assert.equal(fileURLToPath(pilot.sources[0].url), paths[0]);
  assert.equal(c.next(pilot.id).id, second.id);
  assert.equal(c.next(second.id).id, season2.id);
  assert.equal(c.next(season2.id), null);
  assert.throws(() => c.save({ ...movie, sources: pilot.sources }));
  assert.throws(() => c.save({ ...pilot, sources: second.sources }));
  assert.throws(() => c.pick([path.join(tmp, "bad.html")]));
  c.pick(paths);
  assert.equal(c.items.length, 5);
  c.pick([path.join(tmp, "new.mov")], pilot.id);
  c.progress(pilot.id, 23.5, 900, false);
  const edited = c.save({ id: pilot.id, favorite: true, title: "Edited" });
  assert.equal(edited.sources.length, 2);
  assert.equal(edited.position, 23.5);
  const restored = new Catalog(tmp);
  assert.deepEqual(
    restored.items,
    JSON.parse(JSON.stringify(c.items)).map((x) => ({ ...x, show: x.show })),
  );
  restored.progress(pilot.id, 900, 900, true);
  assert.equal(restored.items.find((x) => x.id === pilot.id).position, 0);
  restored.remove(pilot.id);
  assert.equal(new Catalog(tmp).items.length, 4);
  fs.writeFileSync(path.join(tmp, "library.json"), "{invalid");
  assert.equal(new Catalog(tmp).items.length, 0);
  assert(fs.readdirSync(tmp).some((f) => f.endsWith(".bak")));
  console.log("Catalog checks passed.");
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
