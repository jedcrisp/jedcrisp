"use strict";

const liveUrl =
  "https://gist.githubusercontent.com/jedcrisp/df4ec2d6c1e7e45230418bc7454fc129/raw/baseline.json";
const cacheKey = "jedcrisp-social-v2";
const byId = (id) => document.getElementById(id);
const write = (id, text) => {
  byId(id).textContent = text;
};
const integer = new Intl.NumberFormat("en-US");
const compact = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 1,
});
const clock = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Chicago",
  hour: "numeric",
  minute: "2-digit",
});
const day = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Chicago",
  month: "short",
  day: "numeric",
});
const stamp = (at) =>
  day.format(new Date(at)) + " · " + clock.format(new Date(at)) + " CT";
const show = (count) =>
  typeof count === "string" ? count : integer.format(count);
const metrics = ["views", "likes", "reactions", "comments", "shares"];
const channels = [
  {
    key: "facebookProfile",
    mark: "fb",
    name: "Facebook",
    handle: "Jedidiah Crisp",
    url: "https://www.facebook.com/jedidiah.crisp.1/",
  },
  {
    key: "facebookPage",
    mark: "fb",
    name: "Facebook",
    handle: "The Jed Crisp · Music page",
    url: "https://www.facebook.com/thejedcrisp",
  },
  {
    key: "youtube",
    mark: "YT",
    name: "YouTube",
    handle: "@TheJedcrisp",
    url: "https://www.youtube.com/@TheJedcrisp",
    extra: ["views", "channel views"],
  },
  {
    key: "tiktok",
    mark: "TT",
    name: "TikTok",
    handle: "@jedcrisp",
    url: "https://www.tiktok.com/@jedcrisp",
    extra: ["likes", "profile likes"],
  },
  {
    key: "soundcloud",
    mark: "SC",
    name: "SoundCloud",
    handle: "Jed Crisp",
    url: "https://soundcloud.com/jed-crisp-912572442",
  },
  {
    key: "spotify",
    mark: "SP",
    name: "Spotify",
    handle: "Jed Crisp",
    url: "https://open.spotify.com/artist/1s4xfDiGsuQWcUnxCqL4oB",
    extra: ["listeners", "monthly listeners"],
  },
  {
    key: "suno",
    mark: "Su",
    name: "Suno",
    handle: "@jedidiahcrisp",
    url: "https://suno.com/@jedidiahcrisp",
    extra: ["likes", "profile likes"],
  },
];
let feed,
  loading = false,
  connection = "loading";

function knownCount(n) {
  return (
    (Number.isSafeInteger(n) && n >= 0) ||
    (typeof n === "string" && /^[1-9]\d{0,2}(\.\d{1,2})?[KMB]$/.test(n))
  );
}

function valid(data) {
  return (
    data?.version === 1 &&
    Number.isFinite(Date.parse(data.attempt?.at)) &&
    typeof data.attempt.ok === "boolean" &&
    Array.isArray(data.reel) &&
    data.reel.length > 0 &&
    data.reel.every(
      (r, i) =>
        r &&
        Number.isFinite(Date.parse(r.at)) &&
        (!i || r.at > data.reel[i - 1].at) &&
        metrics.every((m) => Number.isSafeInteger(r[m]) && r[m] >= 0),
    ) &&
    data.accounts &&
    Object.values(data.accounts).every(
      (a) =>
        a &&
        Number.isFinite(Date.parse(a.at)) &&
        Object.entries(a).every(([k, n]) => k === "at" || knownCount(n)),
    )
  );
}

function newest(data) {
  return Math.max(
    Date.parse(data.attempt.at),
    ...Object.values(data.accounts).map((a) => Date.parse(a.at)),
  );
}

function accept(data) {
  if (!valid(data)) throw new Error("Unreadable dashboard feed");
  if (!feed || newest(data) >= newest(feed)) feed = data;
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function numericCount(count) {
  if (typeof count !== "string") return count;
  return Math.round(
    parseFloat(count) * { K: 1e3, M: 1e6, B: 1e9 }[count.slice(-1)],
  );
}

function renderPlays(last) {
  const accounts = feed.accounts;
  const other = accounts.facebookMusicReels;
  const tiktok = accounts.tiktokVideos;
  const sources = [
    {
      label: "Facebook",
      count: last.views + (other?.views ?? 0),
      rounded: other?.rounded,
      scope: other ? other.posts + 1 + " music reels" : "Featured music reel",
      at: last.at,
    },
    {
      label: "YouTube",
      count: accounts.youtube?.views,
      scope: "Channel views",
      at: accounts.youtube?.at,
    },
    {
      label: "TikTok",
      count: tiktok?.views,
      rounded: tiktok?.rounded,
      scope: tiktok ? tiktok.posts + " public videos" : "Video views",
      at: tiktok?.at,
    },
    {
      label: "SoundCloud",
      count: accounts.soundcloudLifetime?.plays,
      scope: "All-time plays",
      at: accounts.soundcloudLifetime?.at,
    },
    {
      label: "Spotify",
      count: accounts.spotifyStreams?.streams,
      scope: "Catalog streams",
      at: accounts.spotifyStreams?.at,
    },
    {
      label: "Suno",
      count: accounts.suno?.plays,
      scope: "Profile plays",
      at: accounts.suno?.at,
    },
    {
      label: "Apple Music",
      count: accounts.appleMusicPlays?.plays,
      scope: "Catalog plays",
      at: accounts.appleMusicPlays?.at,
    },
  ];
  const rows = document.createDocumentFragment();
  let total = 0,
    included = 0,
    approximate = false;
  for (const source of sources) {
    const row = element("li");
    const available = knownCount(source.count);
    const rounded = source.rounded || typeof source.count === "string";
    const value = available ? numericCount(source.count) : 0;
    let detail = available
      ? source.scope + " · " + stamp(source.at)
      : "Awaiting verified lifetime plays";
    if (source.label === "Facebook" && other) {
      detail =
        source.scope +
        " · Featured reel " +
        stamp(last.at) +
        " · Other reels " +
        stamp(other.at);
    }
    if (available) {
      included++;
      total += value;
      approximate ||= Boolean(rounded);
    }
    row.append(
      element("span", "", source.label),
      element(
        "b",
        "",
        available ? (rounded ? "≈" + compact.format(value) : show(value)) : "—",
      ),
      element("small", "", detail),
    );
    rows.append(row);
  }
  write(
    "plays-total",
    approximate ? "≈" + show(Math.round(total / 100) * 100) : show(total),
  );
  write("plays-toggle", included + " platforms · Breakdown");
  byId("plays-sources").replaceChildren(rows);
}

function renderAccounts() {
  const rows = document.createDocumentFragment();
  let total = 0,
    accounts = 0,
    rounded = false;
  for (const channel of channels) {
    const record = feed.accounts[channel.key];
    const followers = record?.followers ?? record?.subscribers;
    const row = element("li", "account");
    const mark = element("span", "platform-mark", channel.mark);
    mark.setAttribute("aria-hidden", "true");
    const identity = element("div", "identity");
    const link = element("a", "", channel.name);
    link.href = channel.url;
    link.setAttribute("aria-label", channel.name + " · " + channel.handle);
    identity.append(link, element("small", "", channel.handle));
    const amount = element("div", "account-value");
    amount.append(
      element("b", "", knownCount(followers) ? show(followers) : "—"),
      element(
        "small",
        "",
        channel.key === "youtube" ? "subscribers" : "followers",
      ),
    );
    row.append(mark, identity, amount);
    const meta = [];
    if (record && channel.extra && knownCount(record[channel.extra[0]])) {
      const [key, label] = channel.extra;
      meta.push(
        show(record[key]) +
          " " +
          (record[key] === 1 ? label.replace(/s$/, "") : label),
      );
    }
    if (record) meta.push(stamp(record.at));
    row.append(
      element(
        "span",
        "account-meta",
        meta.join(" · ") || "Awaiting first check",
      ),
    );
    const plays = feed.accounts.soundcloudPlays;
    if (channel.key === "soundcloud" && plays && knownCount(plays.plays)) {
      row.append(
        element(
          "span",
          "account-meta",
          show(plays.plays) + " plays in 7 days · " + stamp(plays.at),
        ),
      );
    }
    rows.append(row);
    if (knownCount(followers)) {
      accounts++;
      if (typeof followers === "string") {
        rounded = true;
        total += numericCount(followers);
      } else total += followers;
    }
  }
  byId("accounts").replaceChildren(rows);
  write(
    "audience-total",
    accounts ? (rounded ? "≈" + compact.format(total) : show(total)) : "—",
  );
  write(
    "audience-scope",
    "Across " + accounts + " " + (accounts === 1 ? "account" : "accounts"),
  );
}

function draw() {
  if (!feed) return;
  const last = feed.reel[feed.reel.length - 1];
  const end = Date.parse(last.at);
  const start = end - Number(byId("period").value) * 3600000;
  const points = feed.reel.filter((r) => Date.parse(r.at) >= start);
  const first = points[0];
  const gain = last.views - first.views;
  const chart = byId("chart");
  const width = chart.clientWidth,
    height = chart.clientHeight;
  const ratio = window.devicePixelRatio || 1;
  chart.width = Math.round(width * ratio);
  chart.height = Math.round(height * ratio);
  write(
    "growth",
    points.length === 1
      ? "First verified observation"
      : (gain >= 0 ? "+" : "") +
          show(gain) +
          " views across " +
          show(points.length) +
          " checks",
  );
  write("chart-start", stamp(first.at).replace(" CT", ""));
  write("chart-end", stamp(last.at).replace(" CT", ""));
  chart.setAttribute(
    "aria-label",
    "Reel views from " +
      show(first.views) +
      " at " +
      stamp(first.at) +
      " to " +
      show(last.views) +
      " at " +
      stamp(last.at),
  );
  const ctx = chart.getContext("2d");
  if (!ctx || !width || !height) return;
  ctx.scale(ratio, ratio);
  const values = points.map((r) => r.views);
  const low = Math.min(...values),
    high = Math.max(...values);
  const begin = Date.parse(first.at),
    pad = 5;
  const x = (r) =>
    pad +
    ((Date.parse(r.at) - begin) / Math.max(1, end - begin)) * (width - pad * 2);
  const y = (r) =>
    high === low
      ? height / 2
      : height - pad - ((r.views - low) / (high - low)) * (height - pad * 2);
  ctx.strokeStyle = "#dce3d9";
  ctx.lineWidth = 1;
  for (const step of [0, 0.5, 1]) {
    const yy = pad + step * (height - pad * 2);
    ctx.beginPath();
    ctx.moveTo(0, yy);
    ctx.lineTo(width, yy);
    ctx.stroke();
  }
  ctx.beginPath();
  points.forEach((r, i) => {
    if (!i) ctx.moveTo(x(r), y(r));
    else ctx.lineTo(x(r), y(r));
  });
  ctx.lineJoin = "round";
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = "#39805b";
  ctx.stroke();
  ctx.lineTo(x(last), height);
  ctx.lineTo(x(first), height);
  ctx.closePath();
  const fill = ctx.createLinearGradient(0, 0, 0, height);
  fill.addColorStop(0, "rgba(92,158,97,.28)");
  fill.addColorStop(1, "rgba(92,158,97,.02)");
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x(last), y(last), 3.5, 0, Math.PI * 2);
  ctx.fillStyle = "#246346";
  ctx.fill();
}

function render() {
  const label = byId("status");
  if (!feed) {
    label.textContent =
      connection === "error"
        ? "Couldn’t load counts. Tap Refresh to try again."
        : "Loading the latest counts…";
    return;
  }
  const last = feed.reel[feed.reel.length - 1],
    prior = feed.reel[feed.reel.length - 2];
  metrics.forEach((m) => write(m, show(last[m])));
  if (prior) {
    const diff = last.views - prior.views;
    write(
      "view-change",
      (diff >= 0 ? "+" : "") + show(diff) + " since the previous check",
    );
  }
  const goal = Math.floor(last.views / 500) * 500 + 500;
  write("goal", show(goal) + " views");
  write("remaining", show(goal - last.views) + " views to go");
  byId("progress").value = last.views % 500;
  write("reel-stamp", "Facebook Insights · Verified " + stamp(last.at));
  const late = Date.now() - Date.parse(feed.attempt.at) > 40 * 60000;
  label.dataset.state =
    connection === "error" || !feed.attempt.ok || late ? "warn" : "ok";
  const source =
    connection === "error"
      ? "Feed unavailable · Saved counts"
      : !feed.attempt.ok
        ? "Facebook check unavailable"
        : late
          ? "Reel check overdue"
          : "Last reel check";
  label.textContent = source + " · " + stamp(feed.attempt.at);
  renderPlays(last);
  renderAccounts();
  draw();
}

async function fetchData(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const result = await fetch(url, {
      cache: "no-store",
      credentials: "omit",
      signal: controller.signal,
    });
    if (!result.ok) throw new Error("Feed unavailable");
    return await result.json();
  } finally {
    clearTimeout(timer);
  }
}

async function refresh() {
  if (loading) return;
  loading = true;
  const button = byId("refresh");
  button.disabled = true;
  button.textContent = "Checking…";
  try {
    accept(
      await fetchData(liveUrl + "?minute=" + Math.floor(Date.now() / 60000)),
    );
    connection = "live";
    try {
      localStorage.setItem(cacheKey, JSON.stringify(feed));
    } catch {
      /* Storage is optional. */
    }
  } catch {
    connection = "error";
  } finally {
    loading = false;
    button.disabled = false;
    button.textContent = "Refresh";
    render();
  }
}

try {
  const cached = localStorage.getItem(cacheKey);
  if (cached) {
    accept(JSON.parse(cached));
    render();
  }
} catch {
  /* A malformed or unavailable cache is replaced after a successful fetch. */
}
if (!feed)
  fetchData("/status/baseline.json")
    .then((data) => {
      if (!feed) {
        accept(data);
        render();
      }
    })
    .catch(() => {});
byId("plays-toggle").addEventListener("click", () => {
  const details = byId("plays-details");
  details.hidden = !details.hidden;
  byId("plays-toggle").setAttribute("aria-expanded", String(!details.hidden));
});
byId("refresh").addEventListener("click", refresh);
byId("period").addEventListener("change", draw);
window.addEventListener("resize", draw);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) refresh();
});
setInterval(() => {
  if (!document.hidden) refresh();
}, 60000);
refresh();
