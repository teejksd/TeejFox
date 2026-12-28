const assert = require("node:assert/strict"),
  net = require("node:net"),
  { Presence, activity } = require("./dist/discord");
const m = {
  title: "Example Show",
  episode: "S2 E4",
  time: 120,
  duration: 1800,
  paused: false,
  url: "https://sweetfox.st/#watch/tv/1?s=2&e=4",
};
assert.equal(activity({ ...m, paused: true }, false).timestamps, undefined);
const pipe = "\\\\?\\pipe\\sweetfox-test-" + process.pid;
const create = net.createConnection;
net.createConnection = () => create(pipe);
const rpc = new Presence(),
  id = "1586970790375591956";
let n = 0;
const server = net
  .createServer((s) => {
    s.on("data", (b) => {
      const msg = JSON.parse(b.subarray(8));
      if (!n++) {
        assert.equal(msg.client_id, id);
        const ready = Buffer.from('{"evt":"READY"}'),
          h = Buffer.alloc(8);
        h.writeUInt32LE(1);
        h.writeUInt32LE(ready.length, 4);
        s.write(Buffer.concat([h, ready]));
        return;
      }
      const a = msg.args.activity;
      if (n === 2) {
        assert.equal(a.details, m.title);
        assert.equal(a.timestamps.end - a.timestamps.start, 1800);
        rpc.update(id, { ...m, time: 400 }, false);
      } else if (n === 3) {
        assert.ok(Math.abs(a.timestamps.start - Date.now() / 1000 + 400) < 2);
        rpc.update(id, m, true);
      } else if (n === 4) {
        assert.deepEqual(a, { type: 3, details: "Watching on TeejFox" });
        rpc.update(id, null, true);
      } else {
        assert.equal(a, null);
        clearInterval(t);
        clearTimeout(timeout);
        rpc.update("", null, false);
        server.close();
        console.log("RPC checks passed");
      }
    });
  })
  .listen(pipe);
const t = setInterval(() => {
  if (n <= 1) rpc.update(id, m, false);
}, 30);
const timeout = setTimeout(() => {
  throw Error("RPC timeout");
}, 4000);

const { isAd, filterAds } = require("./dist/ads");
assert(isAd("https://sweetfox.st/fx.js?v=cd4"));
assert(!isAd("https://sweetfox.st/kino.js"));
assert(!isAd("https://media.example/video.m3u8"));
assert(isAd("https://ads.doubleclick.net/ad"));
let enabled = true,
  handler;
const count = filterAds(
  {
    session: {
      webRequest: {
        onBeforeRequest(_, f) {
          handler = f;
        },
      },
    },
    on() {},
  },
  () => enabled,
);
function check(expected) {
  handler(
    { url: "https://sweetfox.st/fx.js", resourceType: "script" },
    ({ cancel }) => assert.equal(cancel, expected),
  );
}
check(true);
enabled = false;
check(false);
assert.equal(count(), 1);
console.log("Ad filtering and opt-out passed");
