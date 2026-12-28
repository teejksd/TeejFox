"use strict";

// Run in a disposable checkout before packaging. Never read or persist tokens.
const fs = require("node:fs");
const path = require("node:path");

function configure(pkg, env) {
  const tag = env.GITHUB_REF_NAME;
  if (
    typeof pkg.version !== "string" ||
    !/^\d+\.\d+\.\d+(?:-[0-9a-zA-Z.-]+)?(?:\+[0-9a-zA-Z.-]+)?$/.test(
      pkg.version,
    ) ||
    tag !== "v" + pkg.version ||
    (env.GITHUB_REF_TYPE && env.GITHUB_REF_TYPE !== "tag")
  ) {
    throw new Error(
      "Expected release tag v" + pkg.version + " matching package.json.",
    );
  }
  const repository = env.GITHUB_REPOSITORY || "";
  if (
    !/^[a-zA-Z0-9][a-zA-Z0-9-]{0,38}\/[a-zA-Z0-9_.-]{1,100}$/.test(
      repository,
    ) ||
    /\/\.{1,2}$/.test(repository)
  ) {
    throw new Error("Set GITHUB_REPOSITORY to owner/repository.");
  }
  const [owner, repo] = repository.split("/");
  const feed = { owner, repo };
  pkg.build.publish = { provider: "github", ...feed };
  return feed;
}

if (require.main === module) {
  const manifest = path.join(__dirname, "package.json");
  const pkg = JSON.parse(fs.readFileSync(manifest, "utf8"));
  const feed = configure(pkg, process.env);
  fs.writeFileSync(manifest, JSON.stringify(pkg, null, 2) + "\n");
  fs.writeFileSync(
    path.join(__dirname, "feed.json"),
    JSON.stringify(feed, null, 2) + "\n",
  );
  console.log("Update feed configured for " + feed.owner + "/" + feed.repo);
}

module.exports = { configure };
