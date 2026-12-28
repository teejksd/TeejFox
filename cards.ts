import { BrowserWindow, dialog, net } from "electron";
import path from "node:path";
import fs from "node:fs/promises";

interface Card {
  title: string;
  genre: string;
  year: string;
  tv: boolean;
  logo: string;
  poster: string;
}
function clean(value: unknown, size: number) {
  return (
    typeof value === "string" || typeof value === "number" ? String(value) : ""
  )
    .replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, size);
}
async function posterData(value: unknown): Promise<string> {
  if (
    typeof value !== "string" ||
    !/^https:\/\/image\.tmdb\.org\/t\/p\/(?:original|w\d{2,4})\/[\w-]+\.(?:jpe?g|png|webp)$/i.test(
      value,
    )
  )
    return "";
  try {
    const url = value.replace(/\/t\/p\/(?:original|w\d+)\//, "/t/p/w500/");
    const response = await net.fetch(url, {
      redirect: "error",
      credentials: "omit",
      signal: AbortSignal.timeout(5500),
    });
    const mime = (response.headers.get("content-type") || "").split(";")[0];
    if (
      !response.ok ||
      !/^image\/(jpeg|png|webp)$/.test(mime) ||
      !response.body
    )
      return "";
    const stream = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { done, value } = await stream.read();
      if (done) break;
      size += value.length;
      if (size > 4000000) {
        await stream.cancel();
        return "";
      }
      chunks.push(value);
    }
    return (
      "data:" + mime + ";base64," + Buffer.concat(chunks).toString("base64")
    );
  } catch {
    return "";
  }
}

// Runs in a sandboxed document with no network access or preload.
async function drawCard(data: Card) {
  const canvas = document.createElement("canvas");
  canvas.width = 1200;
  canvas.height = 630;
  const g = canvas.getContext("2d")!;
  const image = async (url: string) => {
    if (!url) return null;
    const im = new Image();
    im.src = url;
    try {
      await im.decode();
      return im;
    } catch {
      return null;
    }
  };
  const [logo, poster] = await Promise.all([
    image(data.logo),
    image(data.poster),
  ]);
  const tint = "#ff965e";
  function cover(
    im: HTMLImageElement,
    x: number,
    y: number,
    w: number,
    h: number,
  ) {
    const scale = Math.max(w / im.naturalWidth, h / im.naturalHeight);
    const sw = w / scale,
      sh = h / scale;
    g.drawImage(
      im,
      (im.naturalWidth - sw) / 2,
      (im.naturalHeight - sh) / 2,
      sw,
      sh,
      x,
      y,
      w,
      h,
    );
  }
  function text(
    s: string,
    x: number,
    y: number,
    size: number,
    weight: number,
    color: string,
  ) {
    g.font = weight + " " + size + 'px "Segoe UI",sans-serif';
    g.fillStyle = color;
    g.fillText(s, x, y);
  }
  function panel(x: number, y: number, w: number, h: number, r: number) {
    g.beginPath();
    g.roundRect(x, y, w, h, r);
  }
  g.fillStyle = "#101014";
  g.fillRect(0, 0, 1200, 630);
  if (poster) {
    g.save();
    g.filter = "blur(34px)";
    g.globalAlpha = 0.65;
    cover(poster, -90, -90, 1380, 810);
    g.restore();
  }
  const shade = g.createLinearGradient(0, 0, 1170, 540);
  shade.addColorStop(0, "#101015");
  shade.addColorStop(0.55, "#101015ef");
  shade.addColorStop(1, "#10101522");
  g.fillStyle = shade;
  g.fillRect(0, 0, 1200, 630);
  const glow = g.createRadialGradient(1060, 405, 0, 1060, 405, 630);
  glow.addColorStop(0, "#ff773377");
  glow.addColorStop(1, "#ff553300");
  g.fillStyle = glow;
  g.fillRect(0, 0, 1200, 630);
  if (logo) g.drawImage(logo, 60, 51, 48, 48);
  text("Teej", 118, 85, 33, 750, "#fff");
  text("Fox", 118 + g.measureText("Teej").width, 85, 33, 750, tint);
  g.save();
  g.shadowColor = "#000a";
  g.shadowBlur = 45;
  g.shadowOffsetY = 14;
  panel(790, 51, 352, 528, 24);
  g.fillStyle = "#251828";
  g.fill();
  g.restore();
  g.save();
  panel(790, 51, 352, 528, 24);
  g.clip();
  if (poster) cover(poster, 790, 51, 352, 528);
  else {
    const bg = g.createLinearGradient(790, 51, 1142, 579);
    bg.addColorStop(0, "#772f2c");
    bg.addColorStop(0.55, "#331624");
    bg.addColorStop(1, "#150e19");
    g.fillStyle = bg;
    g.fillRect(790, 51, 352, 528);
    for (let i = 0; i < 17; i++) {
      g.strokeStyle = "rgba(255,167,106," + (0.31 - i * 0.012) + ")";
      g.lineWidth = 2;
      g.beginPath();
      g.arc(962, 321, 110 + 14 * i, 0, 2 * Math.PI);
      g.stroke();
    }
    if (logo) g.drawImage(logo, 850, 198, 232, 232);
  }
  g.restore();
  panel(790, 51, 352, 528, 24);
  g.strokeStyle = "#ffffff38";
  g.lineWidth = 2;
  g.stroke();
  const meta = [data.tv ? "TV SERIES" : "MOVIE", data.year]
    .filter(Boolean)
    .join("    /    ");
  let fontSize = 84,
    lines: string[] = [];
  for (; fontSize >= 42; fontSize -= 3) {
    g.font = "750 " + fontSize + 'px "Segoe UI",sans-serif';
    lines = [];
    let line = "";
    for (const word of data.title.split(" ")) {
      const test = line ? line + " " + word : word;
      if (g.measureText(test).width <= 650) {
        line = test;
        continue;
      }
      if (line) lines.push(line);
      line = "";
      for (const ch of word) {
        if (g.measureText(line + ch).width > 650) {
          lines.push(line);
          line = "";
        }
        line += ch;
      }
    }
    if (line) lines.push(line);
    if (lines.length <= 3) break;
  }
  if (lines.length > 3) {
    lines = lines.slice(0, 3);
    lines[2] = Array.from(lines[2]).slice(0, -2).join("") + "…";
  }
  const top = 311 - lines.length * fontSize * 0.55;
  text(meta, 65, top - 18, 21, 700, tint);
  lines.forEach((line, i) =>
    text(line, 60, top + (i + 1) * fontSize * 1.085, fontSize, 750, "#fffcf9"),
  );
  if (data.genre) {
    g.font = '500 25px "Segoe UI",sans-serif';
    const chars = Array.from(data.genre);
    while (chars.length && g.measureText(chars.join("")).width > 615)
      chars.pop();
    text(
      chars.join("") +
        (chars.length < Array.from(data.genre).length ? "…" : ""),
      65,
      top + lines.length * fontSize * 1.085 + 52,
      25,
      500,
      "#ddd8da",
    );
  }
  g.fillStyle = "#ffffff30";
  g.fillRect(65, 524, 636, 1);
  text("RECOMMENDED WATCH", 65, 568, 18, 650, "#c1bcc5");
  g.fillStyle = tint;
  g.beginPath();
  g.moveTo(680, 550);
  g.lineTo(699, 560);
  g.lineTo(680, 570);
  g.fill();
  return canvas.toDataURL("image/png");
}

export async function saveCard(win: BrowserWindow, v: any) {
  const title = clean(v?.title, 160) || "Untitled";
  const name = title
    .replace(/[<>:"/\\|?*]/g, "-")
    .slice(0, 90)
    .replace(/[. ]+$/, "");
  const result = await dialog.showSaveDialog(win, {
    title: "Save TeejFox card",
    defaultPath: "TeejFox - " + name + ".png",
    filters: [{ name: "PNG image", extensions: ["png"] }],
  });
  if (result.canceled || !result.filePath) return false;
  if (!/\.png$/i.test(result.filePath)) throw Error("Choose a .png file name.");
  const data: Card = {
    title,
    genre: clean(Array.isArray(v?.genre) ? v.genre.join(" · ") : v?.genre, 85),
    year: clean(v?.year, 12),
    tv: /^(tv|series)/i.test(clean(v?.key, 40)),
    logo:
      "data:image/png;base64," +
      (await fs.readFile(path.join(__dirname, "../icon.png"))).toString(
        "base64",
      ),
    poster: await posterData(v?.poster),
  };
  const page = new BrowserWindow({
    show: false,
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      partition: "teejfox-card",
    },
  });
  try {
    page.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    await page.loadURL(
      "data:text/html;charset=utf-8," +
        encodeURIComponent(
          `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:"><title>TeejFox card</title>`,
        ),
    );
    const png = await page.webContents.executeJavaScript(
      "(" + drawCard.toString() + ")(" + JSON.stringify(data) + ")",
    );
    if (typeof png !== "string" || !png.startsWith("data:image/png;base64,"))
      throw Error("Could not render this card.");
    await fs.writeFile(result.filePath, Buffer.from(png.slice(22), "base64"));
    return true;
  } finally {
    if (!page.isDestroyed()) page.destroy();
  }
}
