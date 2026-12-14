/* metrics-chart.js — "CHART" tab on metrics.html (no libraries).

   Shows the UE standard share price against the Bitcoin price, both in NZD
   and both indexed to 1.00 on the first day of the Bitcoin Standard Era
   (4 Sep 2025, share price NZ$1.00).

   Data: ONE tab of the company's Google Sheet, "PriceHistory" (columns A:G,
   one row per day from the BSE start to today, rows are added by the sheet):
     A Date · B BTC held · C Shares issued · D BPS · E BTC/NZD close ·
     F Margin · G Standard price NZD
   The standard share price is BPS x BTC/NZD x (1 + margin), the same price
   the metrics page shows as "share-price" (in US$). The sheet calculates it
   live, so the last point is today's real-time price. Both lines come from
   this tab, so the chart needs no other price service.

   If the sheet cannot be read (no access, offline), metrics-chart-data.json,
   a dated copy of the same tab, is used and a note says so.

   SHEET_ID: the sheet that holds PriceHistory. scripts.js has its own
   `sheetId` for the key metrics; when the company switches to the new sheet
   both must name it. The tab must be readable with the site's API key
   (link sharing: anyone with the link can view), like the current sheet. */
(function () {
  const SHEET_ID = "1dFELL8R7z-BgC7JxZHQZmido3EAtyKytKU2hO1cGHxE";
  const SHEET_RANGE = "PriceHistory!A2:G2000";
  const TIMEOUT_MS = 10000;
  const NS = "http://www.w3.org/2000/svg";

  const host = document.getElementById("price-btc-chart");
  if (!host) return;
  // the Sheets API key is the one already defined at the top of scripts.js
  const sheetKey = typeof apiKey !== "undefined" ? apiKey : "";

  let data = null;        // { pts:[{t, price, nzd}] }
  let note = "";

  // ── helpers ────────────────────────────────────────────────
  const DAY = 86400000;
  const toT = (iso) => Date.parse(iso + "T00:00:00Z");
  const toISO = (t) => new Date(t).toISOString().slice(0, 10);
  const fmtDate = (t) => new Date(t).toLocaleDateString("en-NZ", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const fmtNZD = (v, dp) => "NZ$" + v.toLocaleString("en-NZ", { minimumFractionDigits: dp, maximumFractionDigits: dp });
  // Sheets serial day number -> ISO date
  const serialToISO = (n) => toISO(Date.UTC(1899, 11, 30) + Math.round(n) * DAY);

  async function getJSON(url, opts) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(url, Object.assign({ signal: ctl.signal }, opts));
      if (!res.ok) throw new Error(url.split("?")[0] + " " + res.status);
      return await res.json();
    } finally { clearTimeout(timer); }
  }

  // ── data ───────────────────────────────────────────────────
  async function liveRows() {
    if (!sheetKey) throw new Error("no api key");
    const url = `https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}/values/${encodeURIComponent(SHEET_RANGE)}?valueRenderOption=UNFORMATTED_VALUE&key=${sheetKey}`;
    const { values } = await getJSON(url);
    const rows = (values || [])
      .filter((r) => typeof r[0] === "number" && typeof r[4] === "number" && typeof r[6] === "number" && r[4] > 0 && r[6] > 0)
      .map((r) => [serialToISO(r[0]), r[6], r[4]]);
    if (rows.length < 30) throw new Error("too few PriceHistory rows");
    return { rows, asOf: null };
  }

  async function loadData() {
    let src;
    try { src = await liveRows(); }
    catch (e) {
      console.warn("Chart: live PriceHistory unavailable, using saved copy", e);
      src = await getJSON("metrics-chart-data.json", { cache: "no-cache" });
      note = src.asOf;
    }
    data = { pts: src.rows.map((r) => ({ t: toT(r[0]), price: r[1], nzd: r[2] })) };
  }

  // ── chart ──────────────────────────────────────────────────
  const el = (name, attrs, parent) => {
    const n = document.createElementNS(NS, name);
    Object.keys(attrs || {}).forEach((k) => n.setAttribute(k, attrs[k]));
    if (parent) parent.appendChild(n);
    return n;
  };

  function render() {
    if (!data) return;
    if (!host.clientWidth) return;       // hidden tab: re-rendered when shown
    const W = Math.max(260, Math.floor(host.clientWidth));
    const small = W < 520;
    const H = small ? 280 : 360;
    const m = { l: small ? 38 : 46, r: small ? 14 : 20, t: 14, b: 30 };
    const pts = data.pts, first = pts[0], last = pts[pts.length - 1];
    const t0 = first.t, t1 = last.t;
    const sIdx = (p) => p / first.price, bIdx = (v) => v / first.nzd;   // index: 1.00 at the start

    const maxV = Math.max(...pts.map((d) => Math.max(bIdx(d.nzd), sIdx(d.price))), 1);
    const step = maxV > 1.6 ? 0.5 : 0.25;
    const yMax = Math.ceil((maxV * 1.05) / step) * step;
    const x = (t) => m.l + ((t - t0) / (t1 - t0)) * (W - m.l - m.r);
    const y = (v) => H - m.b - (v / yMax) * (H - m.t - m.b);

    host.querySelectorAll("svg").forEach((n) => n.remove());
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, width: W, height: H, class: "pc-svg", role: "img",
      "aria-label": "Line chart: UE standard share price and Bitcoin price in NZD, both indexed to 1.00 at the start of the Bitcoin Standard Era" });
    host.insertBefore(svg, host.firstChild);

    for (let k = 0; k * step <= yMax + 1e-9; k++) {
      const v = k * step;                                   // k * step avoids float drift
      el("line", { x1: m.l, x2: W - m.r, y1: y(v), y2: y(v), class: Math.abs(v - 1) < 1e-9 ? "pc-base" : "pc-grid" }, svg);
      const lab = el("text", { x: m.l - 6, y: y(v) + 4, class: "pc-tick", "text-anchor": "end" }, svg);
      lab.textContent = v.toFixed(2);
    }
    // x ticks: first of the month, every 2 or 3 months depending on width
    const every = small ? 3 : 2;
    const d0 = new Date(t0); let mo = new Date(Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth() + 1, 1));
    for (let i = 0; mo.getTime() <= t1; i++) {
      if (i % every === 0 && x(mo.getTime()) > m.l + 18 && x(mo.getTime()) < W - m.r - 14) {
        const lab = el("text", { x: x(mo.getTime()), y: H - 9, class: "pc-tick", "text-anchor": "middle" }, svg);
        lab.textContent = mo.toLocaleDateString("en-NZ", { month: "short", year: "2-digit", timeZone: "UTC" });
        el("line", { x1: x(mo.getTime()), x2: x(mo.getTime()), y1: H - m.b, y2: H - m.b + 4, class: "pc-grid" }, svg);
      }
      mo = new Date(Date.UTC(mo.getUTCFullYear(), mo.getUTCMonth() + 1, 1));
    }

    const path = (val) => pts.map((d, i) => (i ? "L" : "M") + x(d.t).toFixed(1) + " " + y(val(d)).toFixed(1)).join("");
    el("path", { d: path((d) => bIdx(d.nzd)), class: "pc-btc" }, svg);
    el("path", { d: path((d) => sIdx(d.price)), class: "pc-share" }, svg);
    el("circle", { cx: x(last.t), cy: y(sIdx(last.price)), r: 3.5, class: "pc-dot" }, svg);

    // hover / touch marker
    const mark = el("g", { class: "pc-mark", visibility: "hidden" }, svg);
    el("line", { y1: m.t, y2: H - m.b, class: "pc-cross" }, mark);
    el("circle", { r: 4, class: "pc-mdot pc-mdot-btc" }, mark);
    el("circle", { r: 4, class: "pc-mdot pc-mdot-share" }, mark);
    const tip = host.querySelector(".pc-tip");
    const overlay = el("rect", { x: m.l, y: m.t, width: W - m.l - m.r, height: H - m.t - m.b, fill: "transparent", style: "touch-action:pan-y" }, svg);
    const show = (clientX) => {
      const r = svg.getBoundingClientRect();
      const px = Math.min(Math.max(clientX - r.left, m.l), W - m.r);
      const t = t0 + ((px - m.l) / (W - m.l - m.r)) * (t1 - t0);
      const i = Math.min(pts.length - 1, Math.max(0, Math.round((t - t0) / DAY)));
      let best = pts[i];
      if (Math.abs(best.t - t) > DAY) pts.forEach((b) => { if (Math.abs(b.t - t) < Math.abs(best.t - t)) best = b; });
      mark.setAttribute("visibility", "visible");
      mark.querySelector("line").setAttribute("x1", x(best.t)); mark.querySelector("line").setAttribute("x2", x(best.t));
      mark.querySelector(".pc-mdot-btc").setAttribute("cx", x(best.t)); mark.querySelector(".pc-mdot-btc").setAttribute("cy", y(bIdx(best.nzd)));
      mark.querySelector(".pc-mdot-share").setAttribute("cx", x(best.t)); mark.querySelector(".pc-mdot-share").setAttribute("cy", y(sIdx(best.price)));
      tip.innerHTML = `<strong>${fmtDate(best.t)}</strong>` +
        `<span class="pc-k pc-k-share">UE Standard Share price</span> ${fmtNZD(best.price, 2)} <em>(${sIdx(best.price).toFixed(2)})</em>` +
        `<span class="pc-k pc-k-btc">Bitcoin</span> ${fmtNZD(best.nzd, 0)} <em>(${bIdx(best.nzd).toFixed(2)})</em>`;
      tip.hidden = false;
      const hw = host.clientWidth, tw = tip.offsetWidth;
      let left = x(best.t) + 12; if (left + tw > hw - 4) left = x(best.t) - tw - 12;
      tip.style.left = Math.max(4, left) + "px";
    };
    const hide = () => { mark.setAttribute("visibility", "hidden"); tip.hidden = true; };
    overlay.addEventListener("pointermove", (e) => show(e.clientX));
    overlay.addEventListener("pointerdown", (e) => show(e.clientX));
    overlay.addEventListener("pointerleave", hide);

    // summary under the chart
    const pct = (a, b) => { const v = (a / b - 1) * 100; return (v >= 0 ? "+" : "−") + Math.abs(v).toFixed(1) + "%"; };
    host.querySelector(".pc-summary").innerHTML =
      `Since ${fmtDate(t0)}: UE share price ${pct(last.price, first.price)} (${fmtNZD(first.price, 2)} → ${fmtNZD(last.price, 2)}), ` +
      `Bitcoin ${pct(last.nzd, first.nzd)} (${fmtNZD(first.nzd, 0)} → ${fmtNZD(last.nzd, 0)}). Latest data ${fmtDate(t1)}.` +
      (note ? ` <em>Live sheet data unavailable, showing the saved copy from ${note}.</em>` : "");
  }

  // ── start ──────────────────────────────────────────────────
  host.innerHTML = '<p class="pc-status">Loading chart…</p>';
  loadData().then(() => {
    host.innerHTML =
      '<div class="pc-legend"><span class="pc-k pc-k-share">UE Standard Share price</span>' +
      '<span class="pc-k pc-k-btc">Bitcoin price</span></div>' +
      '<div class="pc-tip" hidden></div><p class="pc-summary"></p>';
    render();
    if (window.ResizeObserver) new ResizeObserver(() => render()).observe(host);
    else window.addEventListener("resize", render);
  }).catch((err) => {
    console.error("Chart error:", err);
    host.innerHTML = '<p class="pc-status">The price chart is unavailable right now.</p>';
  });
})();
