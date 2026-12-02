/**
 * Formatters, theme palette reader, tooltip, and SVG/Canvas chart renderers.
 * Exposes `window.UberCharts`.
 */
(function (global) {
  "use strict";

  const fmtInt = (n) => Math.round(n).toLocaleString("en-IN");
  const fmtDec = (n, d = 2) => Number(n).toLocaleString("en-IN", { minimumFractionDigits: d, maximumFractionDigits: d });
  const fmtINR = (n) => "₹" + Math.round(n).toLocaleString("en-IN");
  const fmtCompactINR = (n) => {
    if (n >= 1e7) return "₹" + (n / 1e7).toFixed(2) + " Cr";
    if (n >= 1e5) return "₹" + (n / 1e5).toFixed(2) + " L";
    return fmtINR(n);
  };

  function getThemeColors() {
    const cs = getComputedStyle(document.documentElement);
    const pick = (name, fb) => cs.getPropertyValue(name).trim() || fb;
    return {
      fg: pick("--foreground", "#f8fafc"),
      muted: pick("--muted-foreground", "#94a3b8"),
      border: pick("--border", "#1e293b"),
      cardBorder: pick("--card-border", "#1f2937"),
      card: pick("--card", "#111827"),
      bg: pick("--background", "#0b1120"),
      primary: pick("--primary", "#2563eb"),
      success: pick("--success", "#16a34a"),
      warning: pick("--warning", "#d97706"),
      error: pick("--error", "#dc2626"),
      charts: [
        pick("--chart-1", "#2563eb"),
        pick("--chart-2", "#0d9488"),
        pick("--chart-3", "#d97706"),
        pick("--chart-4", "#7c3aed"),
        pick("--chart-5", "#dc2626"),
        pick("--chart-6", "#0891b2")
      ]
    };
  }

  function showTooltip(e, html) {
    const tooltipEl = document.getElementById("tooltip");
    if (!tooltipEl) return;
    tooltipEl.innerHTML = html;
    tooltipEl.classList.add("visible");
    const pad = 12;
    const rect = tooltipEl.getBoundingClientRect();
    let x = e.clientX + pad;
    let y = e.clientY + pad;
    if (x + rect.width > window.innerWidth - 10) x = e.clientX - rect.width - pad;
    if (y + rect.height > window.innerHeight - 10) y = e.clientY - rect.height - pad;
    tooltipEl.style.left = x + "px";
    tooltipEl.style.top = y + "px";
  }

  function hideTooltip() {
    const tooltipEl = document.getElementById("tooltip");
    if (tooltipEl) tooltipEl.classList.remove("visible");
  }

  function renderMonthlyTrend(agg, trendMetric, onSelectMonth) {
    const container = document.getElementById("chart-monthly-trend");
    const colors = getThemeColors();
    const data = agg.byMonth;
    const isVal = trendMetric === "value";
    const vals = data.map(d => (isVal ? d.value : d.bookings));
    const maxVal = Math.max(...vals, 1);
    const minVal = Math.min(...vals.filter(v => v > 0), 0);

    const W = 720, H = 235, padL = 56, padR = 18, padT = 22, padB = 34;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const yTop = maxVal * 1.1;
    const yBot = minVal > 0 ? Math.max(0, minVal * 0.72) : 0;
    const ySpan = Math.max(yTop - yBot, 1);

    const xFor = (i) => padL + (i / 11) * plotW;
    const yFor = (v) => padT + plotH - ((v - yBot) / ySpan) * plotH;
    const lineColor = isVal ? colors.charts[2] : colors.charts[0];

    let gridHtml = "";
    for (let g = 0; g <= 4; g++) {
      const gv = yBot + (ySpan * g) / 4;
      const gy = yFor(gv);
      const lbl = isVal ? fmtCompactINR(gv) : (gv >= 1000 ? (gv / 1000).toFixed(1) + "k" : Math.round(gv));
      gridHtml += `<line x1="${padL}" y1="${gy}" x2="${W - padR}" y2="${gy}" stroke="${colors.cardBorder}" stroke-dasharray="3 3" />`;
      gridHtml += `<text x="${padL - 8}" y="${gy + 4}" text-anchor="end" fill="${colors.muted}" font-size="12">${lbl}</text>`;
    }

    const pts = data.map((_, i) => [xFor(i), yFor(vals[i])]);
    const linePath = pts.map((p, i) => `${i === 0 ? "M" : "L"} ${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(" ");
    const areaPath = `${linePath} L ${pts[pts.length - 1][0].toFixed(1)} ${padT + plotH} L ${pts[0][0].toFixed(1)} ${padT + plotH} Z`;

    let maxIdx = -1, minIdx = -1;
    vals.forEach((v, i) => {
      if (v > 0) {
        if (maxIdx === -1 || v > vals[maxIdx]) maxIdx = i;
        if (minIdx === -1 || v < vals[minIdx]) minIdx = i;
      }
    });

    let pointsHtml = "";
    data.forEach((d, i) => {
      const [cx, cy] = pts[i];
      const isPeak = i === maxIdx && vals[i] > 0;
      const isTrough = i === minIdx && vals[i] > 0 && minIdx !== maxIdx;
      const r = (isPeak || isTrough) ? 5 : 3.5;
      const fill = isPeak ? colors.success : (isTrough ? colors.warning : lineColor);
      pointsHtml += `
        <text x="${cx}" y="${H - 10}" text-anchor="middle" fill="${colors.muted}" font-size="12">${d.month}</text>
        <circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}" stroke="${colors.card}" stroke-width="2" />
        <rect class="month-hit" data-idx="${i}" x="${cx - plotW / 24}" y="${padT}" width="${plotW / 12}" height="${plotH}" fill="transparent" style="cursor:pointer" />
      `;
    });

    container.innerHTML = `
      <svg viewBox="0 0 ${W} ${H}" class="w-full h-auto">
        <defs>
          <linearGradient id="trendGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="${lineColor}" stop-opacity="0.28"/>
            <stop offset="100%" stop-color="${lineColor}" stop-opacity="0.02"/>
          </linearGradient>
        </defs>
        ${gridHtml}
        <path d="${areaPath}" fill="url(#trendGrad)" />
        <path d="${linePath}" fill="none" stroke="${lineColor}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" />
        ${pointsHtml}
      </svg>
    `;

    container.querySelectorAll(".month-hit").forEach(el => {
      const idx = Number(el.dataset.idx);
      const d = data[idx];
      el.addEventListener("mousemove", (e) => {
        showTooltip(e, `
          <div class="font-semibold mb-1">${d.month} 2024</div>
          <div class="flex justify-between gap-4"><span>Bookings:</span><span class="font-mono font-medium">${fmtInt(d.bookings)}</span></div>
          <div class="flex justify-between gap-4"><span>Completed:</span><span class="font-mono font-medium">${fmtInt(d.completed)}</span></div>
          <div class="flex justify-between gap-4"><span>Cancelled:</span><span class="font-mono font-medium">${fmtInt(d.cancelled)}</span></div>
          <div class="flex justify-between gap-4"><span>Ride Value:</span><span class="font-mono font-medium">${fmtINR(d.value)}</span></div>
          <div class="text-[var(--muted-foreground)] mt-1">Click to filter month</div>
        `);
      });
      el.addEventListener("mouseleave", hideTooltip);
      el.addEventListener("click", () => onSelectMonth(idx));
    });
  }

  function renderDonutChart(containerId, items, totalCount, centerTop, centerBot, activeVal, onToggle) {
    const container = document.getElementById(containerId);
    if (!totalCount) {
      container.innerHTML = `<div class="py-12 text-center text-xs text-[var(--muted-foreground)]">No matching records for current filter.</div>`;
      return;
    }
    const colors = getThemeColors();
    const size = 180, cx = 90, cy = 90, r = 64, strokeW = 24;
    const circ = 2 * Math.PI * r;
    let offset = 0;

    const segs = items.filter(it => it.value > 0).map((it, idx) => {
      const frac = it.value / totalCount;
      const dash = frac * circ;
      const segColor = it.color || colors.charts[idx % colors.charts.length];
      const isDim = activeVal !== "ALL" && activeVal !== it.key;
      const el = `<circle class="donut-seg cursor-pointer transition-opacity" data-key="${it.key}"
        cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${segColor}" stroke-width="${strokeW}"
        stroke-dasharray="${dash.toFixed(2)} ${(circ - dash).toFixed(2)}"
        stroke-dashoffset="${(-offset).toFixed(2)}"
        opacity="${isDim ? 0.35 : 1}"
        transform="rotate(-90 ${cx} ${cy})" />`;
      offset += dash;
      return { el, ...it, frac, segColor };
    });

    const legendHtml = segs.map(s => {
      const isActive = activeVal === s.key;
      return `
        <button type="button" data-key="${s.key}" class="donut-leg w-full flex items-center justify-between gap-2 px-2 py-1 rounded-md text-xs transition-colors ${isActive ? "bg-[var(--secondary)] font-semibold" : "hover:bg-[var(--background)]"}">
          <span class="flex items-center gap-2 min-w-0">
            <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background:${s.segColor}"></span>
            <span class="truncate text-[var(--foreground)]">${s.label}</span>
          </span>
          <span class="tabular-nums text-[var(--muted-foreground)] shrink-0">${fmtInt(s.value)} (${fmtDec(s.frac * 100, 1)}%)</span>
        </button>
      `;
    }).join("");

    container.innerHTML = `
      <div class="flex items-center justify-center">
        <svg viewBox="0 0 ${size} ${size}" class="w-44 h-44">
          ${segs.map(s => s.el).join("")}
          <text x="${cx}" y="${cy - 2}" text-anchor="middle" fill="${colors.fg}" font-size="16" font-weight="700">${centerTop}</text>
          <text x="${cx}" y="${cy + 16}" text-anchor="middle" fill="${colors.muted}" font-size="12">${centerBot}</text>
        </svg>
      </div>
      <div class="space-y-1">${legendHtml}</div>
    `;

    container.querySelectorAll(".donut-seg, .donut-leg").forEach(el => {
      const key = el.dataset.key;
      const item = segs.find(s => s.key === key);
      if (el.classList.contains("donut-seg") && item) {
        el.addEventListener("mousemove", (e) => {
          showTooltip(e, `
            <div class="font-semibold">${item.label}</div>
            <div class="tabular-nums">${fmtInt(item.value)} records (${fmtDec(item.frac * 100, 2)}%)</div>
          `);
        });
        el.addEventListener("mouseleave", hideTooltip);
      }
      el.addEventListener("click", () => onToggle(key));
    });
  }

  function renderVehicleBars(agg, activeVehicle, onSelectVehicle) {
    const container = document.getElementById("chart-vehicle-bars");
    if (!agg.byVehicle.length) {
      container.innerHTML = `<div class="py-10 text-center text-xs text-[var(--muted-foreground)]">No vehicle records match current filters.</div>`;
      return;
    }
    const maxTotal = Math.max(...agg.byVehicle.map(v => v.total), 1);
    const colors = getThemeColors();

    container.innerHTML = agg.byVehicle.map((v, idx) => {
      const pct = agg.total > 0 ? (v.total / agg.total) * 100 : 0;
      const barW = (v.total / maxTotal) * 100;
      const compPct = v.total > 0 ? (v.completed / v.total) * 100 : 0;
      const isActive = activeVehicle === v.vehicle;
      const isDim = activeVehicle !== "ALL" && !isActive;
      const col = colors.charts[idx % colors.charts.length];

      return `
        <button type="button" data-vehicle="${v.vehicle}" class="veh-bar w-full text-left p-2 rounded-lg border transition-all ${isActive ? "border-[var(--primary)] bg-[var(--secondary)]/60" : "border-transparent hover:bg-[var(--background)]"} ${isDim ? "opacity-45" : ""}">
          <div class="flex items-center justify-between text-xs mb-1 gap-2">
            <span class="font-medium text-[var(--foreground)]">${idx + 1}. ${v.vehicle}</span>
            <span class="tabular-nums text-[var(--muted-foreground)]">
              <strong class="text-[var(--foreground)]">${fmtInt(v.total)}</strong> (${fmtDec(pct, 1)}%) • ${fmtDec(compPct, 1)}% completed
            </span>
          </div>
          <div class="w-full h-2.5 rounded-full bg-[var(--background)] border border-[var(--card-border)] overflow-hidden">
            <div class="h-full rounded-full transition-all duration-300" style="width:${barW.toFixed(1)}%; background:${col}"></div>
          </div>
        </button>
      `;
    }).join("");

    container.querySelectorAll(".veh-bar").forEach(btn => {
      btn.addEventListener("click", () => onSelectVehicle(btn.dataset.vehicle));
    });
  }

  /** Shared bar-chart canvas renderer used for 24-hour curve and histograms. */
  function drawBarCanvas(canvasId, bins, labels, options) {
    const canvas = document.getElementById(canvasId);
    if (!canvas || !canvas.offsetParent) return;
    const rect = canvas.parentElement.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(260, Math.floor(rect.width * dpr));
    canvas.height = Math.max(160, Math.floor(rect.height * dpr));
    const ctx = canvas.getContext("2d");
    ctx.scale(dpr, dpr);

    const W = rect.width, H = rect.height;
    const colors = getThemeColors();
    ctx.clearRect(0, 0, W, H);

    const maxV = Math.max(...bins, 1);
    const padL = options.padL || 44;
    const padR = 12, padT = 16, padB = 28;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    ctx.font = "12px system-ui, -apple-system, sans-serif";
    ctx.strokeStyle = colors.cardBorder;
    ctx.lineWidth = 1;

    for (let g = 0; g <= 3; g++) {
      const val = (maxV * g) / 3;
      const y = padT + plotH - (val / maxV) * plotH;
      ctx.beginPath();
      ctx.setLineDash([3, 3]);
      ctx.moveTo(padL, y);
      ctx.lineTo(W - padR, y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = colors.muted;
      ctx.textAlign = "right";
      const lbl = val >= 1000 ? (val / 1000).toFixed(1) + "k" : Math.round(val);
      ctx.fillText(String(lbl), padL - 6, y + 4);
    }

    const peakIdx = options.highlightExtrema ? bins.indexOf(Math.max(...bins)) : -1;
    const minIdx = options.highlightExtrema ? bins.indexOf(Math.min(...bins)) : -1;
    const step = plotW / bins.length;
    const barW = Math.max(4, step * (options.widthRatio || 0.7));

    bins.forEach((v, i) => {
      const bh = (v / maxV) * plotH;
      const x = padL + i * step + (step - barW) / 2;
      const y = padT + plotH - bh;
      let fill = options.color || colors.charts[0];
      if (i === peakIdx) fill = colors.success;
      else if (i === minIdx) fill = colors.warning;

      ctx.fillStyle = fill;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(x, y, barW, bh, [3, 3, 0, 0]);
      else ctx.rect(x, y, barW, bh);
      ctx.fill();

      if (labels[i]) {
        ctx.fillStyle = colors.muted;
        ctx.textAlign = "center";
        ctx.fillText(labels[i], x + barW / 2, H - 8);
      }
    });
  }

  function renderHorizontalProgressBars(containerId, items, barColor, emptyText, valueFormatter) {
    const container = document.getElementById(containerId);
    const total = items.reduce((a, b) => a + b.count, 0);
    const maxV = Math.max(...items.map(i => i.count), 1);
    if (!total) {
      container.innerHTML = `<div class="py-8 text-center text-xs text-[var(--muted-foreground)]">${emptyText}</div>`;
      return;
    }
    container.innerHTML = items.map((it, idx) => {
      const w = (it.count / maxV) * 100;
      return `
        <div>
          <div class="flex items-center justify-between text-xs mb-1 gap-2">
            <span class="text-[var(--foreground)] font-medium">${it.prefix ? `${idx + 1}. ` : ""}${it.label}</span>
            <span class="tabular-nums text-[var(--muted-foreground)]">${valueFormatter(it, total)}</span>
          </div>
          <div class="w-full h-2.5 rounded-full bg-[var(--background)] border border-[var(--card-border)] overflow-hidden">
            <div class="h-full rounded-full" style="width:${w.toFixed(1)}%; background:${barColor}"></div>
          </div>
        </div>
      `;
    }).join("");
  }

  global.UberCharts = {
    fmtInt,
    fmtDec,
    fmtINR,
    getThemeColors,
    renderMonthlyTrend,
    renderDonutChart,
    renderVehicleBars,
    drawBarCanvas,
    renderHorizontalProgressBars
  };
})(window);
