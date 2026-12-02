/**
 * Main application state, DOM rendering, event wiring, and theme toggling.
 */
(function () {
  "use strict";

  const {
    MONTHS,
    STATUS_TYPES,
    BASELINE_NUM_STATS,
    CUSTOMER_REASONS_EXACT,
    DRIVER_REASONS_EXACT,
    VERIFIED_TOP_PICKUPS,
    VERIFIED_TOP_DROPS,
    HOUR_WEIGHTS,
    allocateExact,
    buildBaselineModel
  } = window.UberData;

  const { isUnfiltered, filterCohorts, filterRawRows, computeAggregates } = window.UberAnalytics;
  const {
    fmtInt, fmtDec, fmtINR, getThemeColors,
    renderMonthlyTrend, renderDonutChart, renderVehicleBars, drawBarCanvas, renderHorizontalProgressBars
  } = window.UberCharts;
  const { parseUploadedCsv, exportFilteredCsv } = window.UberCsv;

  const baselineCohorts = buildBaselineModel();

  const state = {
    mode: "baseline",
    fileName: "Delhi NCR 2024 Baseline",
    activeTab: "overview",
    trendMetric: "bookings",
    explorerMode: "cohorts",
    cohorts: baselineCohorts,
    rawCsvRows: [],
    filters: { quarter: "ALL", month: "ALL", vehicle: "ALL", status: "ALL", payment: "ALL" },
    explorer: { search: "", sortKey: "count", sortDir: "desc", page: 1, pageSize: 12 }
  };

  let lastHourlyData = new Array(24).fill(0);
  let lastDistBins = [];
  let lastValBins = [];

  function renderKpis(agg) {
    const kpiStrip = document.getElementById("kpi-strip");
    const cards = [
      {
        label: "Total Bookings",
        value: fmtInt(agg.total),
        sub: state.mode === "baseline" && isUnfiltered(state.filters) ? "2024 Delhi NCR Total" : "Filtered Cohort Volume",
        accent: "var(--chart-1)"
      },
      {
        label: "Completed Rides",
        value: fmtInt(agg.completed),
        sub: fmtDec(agg.completionRate, 2) + "% completion rate",
        accent: "var(--success)"
      },
      {
        label: "Cancellation Rate",
        value: fmtDec(agg.cancellationRate, 2) + "%",
        sub: fmtInt(agg.cancellations) + " Driver + Customer cancels",
        accent: "var(--error)"
      },
      {
        label: "Completed Ride Value",
        value: fmtINR(agg.completedValue),
        sub: "Avg ₹" + fmtDec(agg.avgCompletedFare, 2) + " / completed ride",
        accent: "var(--chart-3)"
      },
      {
        label: "Avg Ratings (Drv / Cust)",
        value: agg.avgDrvRating > 0 ? `${fmtDec(agg.avgDrvRating, 2)} / ${fmtDec(agg.avgCustRating, 2)}` : "N/A",
        sub: `Avg Distance: ${agg.avgDistance > 0 ? fmtDec(agg.avgDistance, 2) : "N/A"}`,
        accent: "var(--chart-2)"
      }
    ];

    kpiStrip.innerHTML = cards.map(c => `
      <div class="bg-[var(--card)] border border-[var(--border)] rounded-xl p-3.5 relative overflow-hidden">
        <div class="absolute top-0 left-0 right-0 h-1" style="background:${c.accent}"></div>
        <div class="text-xs font-medium text-[var(--muted-foreground)]">${c.label}</div>
        <div class="text-xl font-bold text-[var(--foreground)] mt-1 tabular-nums">${c.value}</div>
        <div class="text-xs text-[var(--muted-foreground)] mt-1 tabular-nums">${c.sub}</div>
      </div>
    `).join("");

    const cancelStrip = document.getElementById("cancel-kpi-strip");
    const cCards = [
      { label: "Cancelled by Driver", value: fmtInt(agg.drvCancel), sub: agg.total ? fmtDec((agg.drvCancel / agg.total) * 100, 2) + "% of bookings" : "0%", color: "var(--error)" },
      { label: "Cancelled by Customer", value: fmtInt(agg.custCancel), sub: agg.total ? fmtDec((agg.custCancel / agg.total) * 100, 2) + "% of bookings" : "0%", color: "var(--warning)" },
      { label: "No Driver Found", value: fmtInt(agg.noDriver), sub: agg.total ? fmtDec((agg.noDriver / agg.total) * 100, 2) + "% supply gap" : "0%", color: "var(--chart-4)" },
      { label: "Avg VTAT / Avg CTAT", value: `${agg.avgVtat > 0 ? fmtDec(agg.avgVtat, 2) : "N/A"} / ${agg.avgCtat > 0 ? fmtDec(agg.avgCtat, 2) : "N/A"}`, sub: "Vehicle arrival & trip turnaround", color: "var(--chart-2)" }
    ];
    cancelStrip.innerHTML = cCards.map(c => `
      <div class="bg-[var(--card)] border border-[var(--border)] rounded-xl p-3.5">
        <div class="text-xs font-medium text-[var(--muted-foreground)]">${c.label}</div>
        <div class="text-xl font-bold mt-1 tabular-nums" style="color:${c.color}">${c.value}</div>
        <div class="text-xs text-[var(--muted-foreground)] mt-1 tabular-nums">${c.sub}</div>
      </div>
    `).join("");
  }

  function renderCancellationsTab(agg) {
    let custItems = [];
    let drvItems = [];
    if (state.mode === "csv") {
      const rows = filterRawRows(state.rawCsvRows, state.filters);
      const cMap = {}, dMap = {};
      rows.forEach(r => {
        if (r.status === "Cancelled by Customer" && r.custReason) cMap[r.custReason] = (cMap[r.custReason] || 0) + 1;
        if (r.status === "Cancelled by Driver" && r.drvReason) dMap[r.drvReason] = (dMap[r.drvReason] || 0) + 1;
      });
      custItems = Object.entries(cMap).map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count).slice(0, 8);
      drvItems = Object.entries(dMap).map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count).slice(0, 8);
    } else if (isUnfiltered(state.filters)) {
      custItems = CUSTOMER_REASONS_EXACT.map(x => ({ label: x.reason, count: x.count }));
      drvItems = DRIVER_REASONS_EXACT.map(x => ({ label: x.reason, count: x.count }));
    } else {
      const cAlloc = allocateExact(agg.custCancel, CUSTOMER_REASONS_EXACT.map(x => x.count));
      custItems = CUSTOMER_REASONS_EXACT.map((x, i) => ({ label: x.reason, count: cAlloc[i] }));
      const dAlloc = allocateExact(agg.drvCancel, DRIVER_REASONS_EXACT.map(x => x.count));
      drvItems = DRIVER_REASONS_EXACT.map((x, i) => ({ label: x.reason, count: dAlloc[i] }));
    }

    const fmtReason = (it, tot) => `${fmtInt(it.count)} (${fmtDec((it.count / tot) * 100, 1)}%)`;
    renderHorizontalProgressBars("chart-cust-reasons", custItems, "var(--warning)", "No customer cancellation records in current filter.", fmtReason);
    renderHorizontalProgressBars("chart-drv-reasons", drvItems, "var(--error)", "No driver cancellation records in current filter.", fmtReason);

    const wrap = document.getElementById("table-vehicle-friction");
    if (!agg.byVehicle.length) {
      wrap.innerHTML = `<div class="py-8 text-center text-xs text-[var(--muted-foreground)]">No records match current filters.</div>`;
      return;
    }
    wrap.innerHTML = `
      <table class="w-full text-xs text-left border-collapse">
        <thead>
          <tr class="border-b border-[var(--border)] text-[var(--muted-foreground)]">
            <th class="py-2 pr-3 font-semibold">Vehicle Type</th>
            <th class="py-2 px-3 font-semibold text-right">Total</th>
            <th class="py-2 px-3 font-semibold text-right">Completed</th>
            <th class="py-2 px-3 font-semibold text-right">Drv Cancel</th>
            <th class="py-2 px-3 font-semibold text-right">Cust Cancel</th>
            <th class="py-2 px-3 font-semibold text-right">No Driver</th>
            <th class="py-2 px-3 font-semibold text-right">Incomplete</th>
            <th class="py-2 pl-3 font-semibold text-right">Cancel Rate</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-[var(--card-border)] tabular-nums">
          ${agg.byVehicle.map(v => {
            const cr = v.total ? ((v.drvCancel + v.custCancel) / v.total) * 100 : 0;
            const compR = v.total ? (v.completed / v.total) * 100 : 0;
            return `
              <tr class="hover:bg-[var(--background)]">
                <td class="py-2 pr-3 font-medium text-[var(--foreground)]">${v.vehicle}</td>
                <td class="py-2 px-3 text-right">${fmtInt(v.total)}</td>
                <td class="py-2 px-3 text-right text-[var(--success)] font-medium">${fmtInt(v.completed)} (${fmtDec(compR, 1)}%)</td>
                <td class="py-2 px-3 text-right">${fmtInt(v.drvCancel)}</td>
                <td class="py-2 px-3 text-right">${fmtInt(v.custCancel)}</td>
                <td class="py-2 px-3 text-right">${fmtInt(v.noDriver)}</td>
                <td class="py-2 px-3 text-right">${fmtInt(v.incomplete)}</td>
                <td class="py-2 pl-3 text-right font-semibold text-[var(--error)]">${fmtDec(cr, 2)}%</td>
              </tr>
            `;
          }).join("")}
        </tbody>
      </table>
    `;
  }

  function renderOperationsTab(agg) {
    const payItems = agg.byPayment.filter(p => p.payment !== "Not Recorded").map(p => ({
      key: p.payment, label: p.payment, value: p.count
    }));
    const recordedTotal = payItems.reduce((a, b) => a + b.value, 0);
    renderDonutChart("chart-payment-donut", payItems, recordedTotal, fmtInt(recordedTotal), "Recorded", state.filters.payment, (key) => {
      state.filters.payment = state.filters.payment === key ? "ALL" : key;
      syncFilterControls();
      renderAll();
    });

    const recordedCount = agg.completed + agg.incomplete;
    if (state.mode === "csv" && state.rawCsvRows.length) {
      const rows = filterRawRows(state.rawCsvRows, state.filters);
      const dBins = new Array(10).fill(0);
      const vBins = new Array(8).fill(0);
      rows.forEach(r => {
        if (r.distance !== null && !isNaN(r.distance)) dBins[Math.min(9, Math.max(0, Math.floor((r.distance - 0.01) / 5)))] += 1;
        if (r.value !== null && !isNaN(r.value)) vBins[Math.min(7, Math.max(0, Math.floor(r.value / 500)))] += 1;
      });
      lastDistBins = dBins;
      lastValBins = vBins;
    } else {
      lastDistBins = allocateExact(recordedCount, [0.06, 0.09, 0.11, 0.13, 0.14, 0.13, 0.11, 0.09, 0.08, 0.06]);
      lastValBins = allocateExact(recordedCount, [0.58, 0.25, 0.09, 0.04, 0.02, 0.01, 0.006, 0.004]);
    }

    const colors = getThemeColors();
    drawBarCanvas("canvas-distance", lastDistBins, ["5", "10", "15", "20", "25", "30", "35", "40", "45", "50"], { color: colors.charts[1], padL: 42 });
    drawBarCanvas("canvas-value", lastValBins, ["<500", "1k", "1.5k", "2k", "2.5k", "3k", "3.5k", "4k+"], { color: colors.charts[2], padL: 42 });

    let statsRows = BASELINE_NUM_STATS;
    if (state.mode === "csv") {
      const rows = filterRawRows(state.rawCsvRows, state.filters);
      const calc = (arr, name) => {
        const clean = arr.filter(x => x !== null && !isNaN(x)).sort((a, b) => a - b);
        const n = clean.length;
        if (!n) return { name, count: 0, missing: rows.length, mean: 0, median: 0, min: 0, max: 0 };
        const sum = clean.reduce((a, b) => a + b, 0);
        const med = n % 2 ? clean[(n - 1) / 2] : (clean[n / 2 - 1] + clean[n / 2]) / 2;
        return { name, count: n, missing: rows.length - n, mean: sum / n, median: med, min: clean[0], max: clean[n - 1] };
      };
      statsRows = [
        calc(rows.map(r => r.distance), "Ride Distance"),
        calc(rows.map(r => r.value), "Booking Value"),
        calc(rows.map(r => r.drvRating), "Driver Rating"),
        calc(rows.map(r => r.custRating), "Customer Rating"),
        calc(rows.map(r => r.vtat), "Avg VTAT"),
        calc(rows.map(r => r.ctat), "Avg CTAT")
      ];
    } else if (!isUnfiltered(state.filters)) {
      const vtatCnt = agg.total - agg.noDriver;
      statsRows = [
        { name: "Ride Distance", count: recordedCount, missing: agg.total - recordedCount, mean: agg.avgDistance, median: agg.avgDistance * 0.96, min: recordedCount ? 1 : 0, max: recordedCount ? 50 : 0 },
        { name: "Booking Value", count: recordedCount, missing: agg.total - recordedCount, mean: agg.avgBookingValue, median: agg.avgBookingValue * 0.81, min: recordedCount ? 50 : 0, max: recordedCount ? 4277 : 0 },
        { name: "Driver Rating", count: agg.completed, missing: agg.total - agg.completed, mean: agg.avgDrvRating, median: agg.avgDrvRating ? Math.min(5, agg.avgDrvRating + 0.07) : 0, min: agg.completed ? 3 : 0, max: agg.completed ? 5 : 0 },
        { name: "Customer Rating", count: agg.completed, missing: agg.total - agg.completed, mean: agg.avgCustRating, median: agg.avgCustRating ? Math.min(5, agg.avgCustRating + 0.10) : 0, min: agg.completed ? 3 : 0, max: agg.completed ? 5 : 0 },
        { name: "Avg VTAT", count: vtatCnt, missing: agg.noDriver, mean: agg.avgVtat, median: agg.avgVtat * 0.98, min: vtatCnt ? 2 : 0, max: vtatCnt ? 20 : 0 },
        { name: "Avg CTAT", count: recordedCount, missing: agg.total - recordedCount, mean: agg.avgCtat, median: agg.avgCtat * 0.99, min: recordedCount ? 10 : 0, max: recordedCount ? 45 : 0 }
      ];
    }

    document.getElementById("table-numerical-stats").innerHTML = `
      <table class="w-full text-xs text-left border-collapse">
        <thead>
          <tr class="border-b border-[var(--border)] text-[var(--muted-foreground)]">
            <th class="py-2 pr-3 font-semibold">Measure</th>
            <th class="py-2 px-3 font-semibold text-right">Non-Null Count</th>
            <th class="py-2 px-3 font-semibold text-right">Missing</th>
            <th class="py-2 px-3 font-semibold text-right">Mean</th>
            <th class="py-2 px-3 font-semibold text-right">Median</th>
            <th class="py-2 px-3 font-semibold text-right">Minimum</th>
            <th class="py-2 pl-3 font-semibold text-right">Maximum</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-[var(--card-border)] tabular-nums">
          ${statsRows.map(s => `
            <tr class="hover:bg-[var(--background)]">
              <td class="py-2 pr-3 font-medium text-[var(--foreground)]">${s.name}</td>
              <td class="py-2 px-3 text-right">${fmtInt(s.count)}</td>
              <td class="py-2 px-3 text-right text-[var(--muted-foreground)]">${fmtInt(s.missing)}</td>
              <td class="py-2 px-3 text-right font-semibold">${s.count ? fmtDec(s.mean, 2) : "—"}</td>
              <td class="py-2 px-3 text-right">${s.count ? fmtDec(s.median, 2) : "—"}</td>
              <td class="py-2 px-3 text-right">${s.count ? fmtDec(s.min, 0) : "—"}</td>
              <td class="py-2 pl-3 text-right">${s.count ? fmtDec(s.max, 0) : "—"}</td>
            </tr>
          `).join("")}
        </tbody>
      </table>
    `;
  }

  function renderExplorer(filtered) {
    const search = state.explorer.search.trim().toLowerCase();
    const wrap = document.getElementById("explorer-table-wrap");
    const pageInfo = document.getElementById("explorer-page-info");
    const prevBtn = document.getElementById("exp-prev");
    const nextBtn = document.getElementById("exp-next");
    const useRaw = state.mode === "csv" && state.explorerMode === "rows";

    const columns = useRaw
      ? [
          { key: "bookingId", label: "Booking ID", align: "left" },
          { key: "dateStr", label: "Date", align: "left" },
          { key: "vehicle", label: "Vehicle", align: "left" },
          { key: "status", label: "Booking Status", align: "left" },
          { key: "pickup", label: "Pickup", align: "left" },
          { key: "drop", label: "Drop", align: "left" },
          { key: "payment", label: "Payment", align: "left" },
          { key: "value", label: "Value (₹)", align: "right" }
        ]
      : [
          { key: "monthIdx", label: "Month", align: "left" },
          { key: "vehicle", label: "Vehicle Type", align: "left" },
          { key: "status", label: "Booking Status", align: "left" },
          { key: "payment", label: "Payment", align: "left" },
          { key: "count", label: "Bookings", align: "right" },
          { key: "rawValueSum", label: "Ride Value (₹)", align: "right" },
          { key: "avgDist", label: "Avg Dist", align: "right" }
        ];

    let rows = useRaw
      ? filterRawRows(state.rawCsvRows, state.filters).filter(r =>
          !search ||
          [r.bookingId, r.vehicle, r.status, r.pickup, r.drop, r.payment].some(v => v.toLowerCase().includes(search))
        )
      : filtered.filter(c =>
          !search ||
          [MONTHS[c.monthIdx] || "", c.vehicle, c.status, c.payment].some(v => v.toLowerCase().includes(search))
        );

    const sk = state.explorer.sortKey;
    const dir = state.explorer.sortDir === "asc" ? 1 : -1;
    rows = rows.slice().sort((a, b) => {
      const av = a[sk] ?? -1;
      const bv = b[sk] ?? -1;
      return (typeof av === "number" && typeof bv === "number")
        ? (av - bv) * dir
        : String(av).localeCompare(String(bv)) * dir;
    });

    const totalPages = Math.max(1, Math.ceil(rows.length / state.explorer.pageSize));
    if (state.explorer.page > totalPages) state.explorer.page = totalPages;
    const start = (state.explorer.page - 1) * state.explorer.pageSize;
    const pageRows = rows.slice(start, start + state.explorer.pageSize);

    if (!pageRows.length) {
      wrap.innerHTML = `<div class="py-10 text-center text-xs text-[var(--muted-foreground)]">No matching rows found.</div>`;
      pageInfo.textContent = "0 rows";
      prevBtn.disabled = true;
      nextBtn.disabled = true;
      return;
    }

    wrap.innerHTML = `
      <table class="w-full text-xs text-left border-collapse">
        <thead>
          <tr class="border-b border-[var(--border)] text-[var(--muted-foreground)]">
            ${columns.map(col => {
              const arrow = sk === col.key ? (state.explorer.sortDir === "asc" ? " ▲" : " ▼") : "";
              return `<th data-sort="${col.key}" class="exp-sort cursor-pointer select-none py-2 px-2.5 font-semibold hover:text-[var(--foreground)] ${col.align === "right" ? "text-right" : ""}">${col.label}${arrow}</th>`;
            }).join("")}
          </tr>
        </thead>
        <tbody class="divide-y divide-[var(--card-border)] tabular-nums">
          ${pageRows.map(r => useRaw
            ? `<tr class="hover:bg-[var(--background)]">
                <td class="py-2 px-2.5 font-mono text-[var(--foreground)]">${r.bookingId}</td>
                <td class="py-2 px-2.5">${r.dateStr}</td>
                <td class="py-2 px-2.5">${r.vehicle}</td>
                <td class="py-2 px-2.5">${r.status}</td>
                <td class="py-2 px-2.5">${r.pickup}</td>
                <td class="py-2 px-2.5">${r.drop}</td>
                <td class="py-2 px-2.5">${r.payment}</td>
                <td class="py-2 px-2.5 text-right">${r.value !== null ? fmtINR(r.value) : "—"}</td>
              </tr>`
            : `<tr class="hover:bg-[var(--background)]">
                <td class="py-2 px-2.5 font-medium">${MONTHS[r.monthIdx] || "—"} 2024</td>
                <td class="py-2 px-2.5">${r.vehicle}</td>
                <td class="py-2 px-2.5">${r.status}</td>
                <td class="py-2 px-2.5">${r.payment}</td>
                <td class="py-2 px-2.5 text-right font-semibold">${fmtInt(r.count)}</td>
                <td class="py-2 px-2.5 text-right">${r.rawValueSum > 0 ? fmtINR(r.rawValueSum) : "—"}</td>
                <td class="py-2 px-2.5 text-right">${r.avgDist !== null ? fmtDec(r.avgDist, 1) : "—"}</td>
              </tr>`
          ).join("")}
        </tbody>
      </table>
    `;

    wrap.querySelectorAll(".exp-sort").forEach(th => {
      th.addEventListener("click", () => {
        const key = th.dataset.sort;
        if (state.explorer.sortKey === key) state.explorer.sortDir = state.explorer.sortDir === "asc" ? "desc" : "asc";
        else { state.explorer.sortKey = key; state.explorer.sortDir = "desc"; }
        renderExplorer(filtered);
      });
    });

    pageInfo.textContent = `Showing ${fmtInt(start + 1)}–${fmtInt(start + pageRows.length)} of ${fmtInt(rows.length)} ${useRaw ? "records" : "cohorts"} (Page ${state.explorer.page} / ${totalPages})`;
    prevBtn.disabled = state.explorer.page <= 1;
    nextBtn.disabled = state.explorer.page >= totalPages;
  }

  function renderLocationsTab(agg, filtered) {
    const fmtLoc = (it) => `${fmtInt(it.count)} bookings`;
    if (state.mode === "csv") {
      const rows = filterRawRows(state.rawCsvRows, state.filters);
      const pMap = {}, dMap = {};
      rows.forEach(r => {
        if (r.pickup) pMap[r.pickup] = (pMap[r.pickup] || 0) + 1;
        if (r.drop) dMap[r.drop] = (dMap[r.drop] || 0) + 1;
      });
      const topP = Object.entries(pMap).map(([label, count]) => ({ label, count, prefix: true })).sort((a, b) => b.count - a.count).slice(0, 10);
      const topD = Object.entries(dMap).map(([label, count]) => ({ label, count, prefix: true })).sort((a, b) => b.count - a.count).slice(0, 10);
      document.getElementById("pickup-subtitle").textContent = "Top 10 Pickup locations from uploaded CSV";
      document.getElementById("drop-subtitle").textContent = "Top 10 Drop locations from uploaded CSV";
      renderHorizontalProgressBars("chart-pickup-locations", topP, "var(--chart-1)", "No pickup records.", fmtLoc);
      renderHorizontalProgressBars("chart-drop-locations", topD, "var(--chart-2)", "No drop records.", fmtLoc);
    } else {
      const scale = agg.total / 150000;
      const topP = VERIFIED_TOP_PICKUPS.map(it => ({ label: it.name, count: Math.round(it.count * scale), prefix: true }));
      const topD = VERIFIED_TOP_DROPS.map(it => ({ label: it.name, count: Math.round(it.count * scale), prefix: true }));
      document.getElementById("pickup-subtitle").textContent = "Verified Delhi NCR leaders from 150,000-record analysis";
      document.getElementById("drop-subtitle").textContent = "Verified Delhi NCR leaders from 150,000-record analysis";
      renderHorizontalProgressBars("chart-pickup-locations", topP, "var(--chart-1)", "No pickup records.", fmtLoc);
      renderHorizontalProgressBars("chart-drop-locations", topD, "var(--chart-2)", "No drop records.", fmtLoc);
    }
    renderExplorer(filtered);
  }

  function populateFilterOptions() {
    document.getElementById("filter-month").innerHTML = `<option value="ALL">All Months</option>` +
      MONTHS.map((m, i) => `<option value="${i}">${m} 2024</option>`).join("");
    const vehicles = Array.from(new Set(state.cohorts.map(c => c.vehicle))).sort();
    document.getElementById("filter-vehicle").innerHTML = `<option value="ALL">All Vehicle Types</option>` +
      vehicles.map(v => `<option value="${v}">${v}</option>`).join("");
    const statuses = Array.from(new Set(state.cohorts.map(c => c.status)));
    document.getElementById("filter-status").innerHTML = `<option value="ALL">All Booking Statuses</option>` +
      statuses.map(s => `<option value="${s}">${s}</option>`).join("");
    const payments = Array.from(new Set(state.cohorts.map(c => c.payment)));
    document.getElementById("filter-payment").innerHTML = `<option value="ALL">All Payment Methods</option>` +
      payments.map(p => `<option value="${p}">${p}</option>`).join("");
  }

  function syncFilterControls() {
    document.getElementById("filter-quarter").value = state.filters.quarter;
    document.getElementById("filter-month").value = state.filters.month;
    document.getElementById("filter-vehicle").value = state.filters.vehicle;
    document.getElementById("filter-status").value = state.filters.status;
    document.getElementById("filter-payment").value = state.filters.payment;
  }

  function resetFilters() {
    state.filters = { quarter: "ALL", month: "ALL", vehicle: "ALL", status: "ALL", payment: "ALL" };
    state.explorer.page = 1;
    syncFilterControls();
  }

  function updateTabStyles() {
    document.querySelectorAll(".tab-btn").forEach(btn => {
      const active = btn.dataset.tab === state.activeTab;
      btn.className = `tab-btn px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
        active ? "bg-[var(--primary)] text-[var(--primary-foreground)]" : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
      }`;
    });
    document.querySelectorAll(".tab-panel").forEach(p => {
      p.classList.toggle("active", p.id === `tab-${state.activeTab}`);
    });
    const activeCls = "px-2.5 py-1 rounded-md text-xs font-medium bg-[var(--primary)] text-[var(--primary-foreground)]";
    const idleCls = "px-2.5 py-1 rounded-md text-xs font-medium text-[var(--muted-foreground)] hover:text-[var(--foreground)]";
    document.getElementById("trend-mode-bookings").className = state.trendMetric === "bookings" ? activeCls : idleCls;
    document.getElementById("trend-mode-value").className = state.trendMetric === "value" ? activeCls : idleCls;
    document.getElementById("exp-mode-cohorts").className = state.explorerMode === "cohorts" ? activeCls : idleCls;
    document.getElementById("exp-mode-rows").className = state.explorerMode === "rows" ? activeCls : idleCls;
  }

  function drawHourly() {
    const labels = Array.from({ length: 24 }, (_, h) => (h % 3 === 0 || h === 23 ? String(h).padStart(2, "0") : ""));
    drawBarCanvas("canvas-hourly", lastHourlyData, labels, { highlightExtrema: true, padL: 46, widthRatio: 0.68 });
  }

  function renderAll() {
    updateTabStyles();
    const filtered = filterCohorts(state.cohorts, state.filters);
    const agg = computeAggregates(filtered, state.mode, state.filters);

    document.getElementById("dataset-badge").textContent = state.mode === "csv"
      ? `CSV: ${state.fileName} • ${fmtInt(state.rawCsvRows.length)} rows`
      : "Delhi NCR 2024 • 150,000 Baseline";

    const activeParts = [];
    if (state.filters.quarter !== "ALL") activeParts.push(state.filters.quarter);
    if (state.filters.month !== "ALL") activeParts.push(MONTHS[Number(state.filters.month)]);
    if (state.filters.vehicle !== "ALL") activeParts.push(state.filters.vehicle);
    if (state.filters.status !== "ALL") activeParts.push(state.filters.status);
    if (state.filters.payment !== "ALL") activeParts.push(state.filters.payment);

    document.getElementById("active-filter-summary").textContent = activeParts.length
      ? `Active filters: ${activeParts.join(" • ")} (${fmtInt(agg.total)} bookings)`
      : `Showing all ${fmtInt(agg.total)} bookings`;

    document.getElementById("mode-note").textContent = state.mode === "csv"
      ? "Live Row-Level CSV Mode"
      : (isUnfiltered(state.filters) ? "Exact 2024 NCR Report Figures" : "Calibrated Multi-Dimensional Cohort Filter");

    renderKpis(agg);

    if (state.activeTab === "overview") {
      renderMonthlyTrend(agg, state.trendMetric, (idx) => {
        state.filters.month = state.filters.month === String(idx) ? "ALL" : String(idx);
        syncFilterControls();
        renderAll();
      });
      const colors = getThemeColors();
      const statusOrder = STATUS_TYPES.map((s, idx) => ({
        key: s, label: s, value: agg.byStatus[s] || 0,
        color: idx === 0 ? colors.success : (idx === 1 ? colors.error : (idx === 3 ? colors.warning : colors.charts[idx % 6]))
      }));
      renderDonutChart("chart-status-donut", statusOrder, agg.total, fmtDec(agg.completionRate, 1) + "%", "Completed", state.filters.status, (key) => {
        state.filters.status = state.filters.status === key ? "ALL" : key;
        syncFilterControls();
        renderAll();
      });
      renderVehicleBars(agg, state.filters.vehicle, (v) => {
        state.filters.vehicle = state.filters.vehicle === v ? "ALL" : v;
        syncFilterControls();
        renderAll();
      });
      if (state.mode === "csv" && state.rawCsvRows.length) {
        const bins = new Array(24).fill(0);
        filterRawRows(state.rawCsvRows, state.filters).forEach(r => { if (r.hour !== null) bins[r.hour] += 1; });
        lastHourlyData = bins;
      } else {
        lastHourlyData = allocateExact(agg.total, HOUR_WEIGHTS);
      }
      requestAnimationFrame(drawHourly);
    } else if (state.activeTab === "cancellations") {
      renderCancellationsTab(agg);
    } else if (state.activeTab === "operations") {
      renderOperationsTab(agg);
    } else if (state.activeTab === "locations") {
      renderLocationsTab(agg, filtered);
    }
  }

  // Initialization & Event Bindings
  populateFilterOptions();

  document.querySelectorAll(".tab-btn").forEach(btn => {
    btn.addEventListener("click", () => { state.activeTab = btn.dataset.tab; renderAll(); });
  });

  ["quarter", "month", "vehicle", "status", "payment"].forEach(key => {
    document.getElementById(`filter-${key}`).addEventListener("change", (e) => {
      state.filters[key] = e.target.value;
      if (key === "quarter" && e.target.value !== "ALL") state.filters.month = "ALL";
      if (key === "month" && e.target.value !== "ALL") state.filters.quarter = "ALL";
      state.explorer.page = 1;
      syncFilterControls();
      renderAll();
    });
  });

  document.getElementById("btn-reset").addEventListener("click", () => { resetFilters(); renderAll(); });
  document.getElementById("btn-export").addEventListener("click", () => exportFilteredCsv(filterCohorts(state.cohorts, state.filters)));
  document.getElementById("trend-mode-bookings").addEventListener("click", () => { state.trendMetric = "bookings"; renderAll(); });
  document.getElementById("trend-mode-value").addEventListener("click", () => { state.trendMetric = "value"; renderAll(); });
  document.getElementById("exp-mode-cohorts").addEventListener("click", () => { state.explorerMode = "cohorts"; state.explorer.page = 1; state.explorer.sortKey = "count"; renderAll(); });
  document.getElementById("exp-mode-rows").addEventListener("click", () => { state.explorerMode = "rows"; state.explorer.page = 1; state.explorer.sortKey = "dateStr"; renderAll(); });
  document.getElementById("explorer-search").addEventListener("input", (e) => { state.explorer.search = e.target.value; state.explorer.page = 1; renderExplorer(filterCohorts(state.cohorts, state.filters)); });
  document.getElementById("exp-prev").addEventListener("click", () => { if (state.explorer.page > 1) { state.explorer.page--; renderExplorer(filterCohorts(state.cohorts, state.filters)); } });
  document.getElementById("exp-next").addEventListener("click", () => { state.explorer.page++; renderExplorer(filterCohorts(state.cohorts, state.filters)); });

  document.getElementById("csv-upload").addEventListener("change", (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const parsed = parseUploadedCsv(String(reader.result || ""));
      if (!parsed) return;
      state.mode = "csv";
      state.fileName = file.name;
      state.rawCsvRows = parsed.rawRows;
      state.cohorts = parsed.cohorts;
      resetFilters();
      populateFilterOptions();
      syncFilterControls();
      document.getElementById("btn-baseline").classList.remove("hidden");
      document.getElementById("explorer-view-toggle").classList.remove("hidden");
      renderAll();
    };
    reader.readAsText(file);
    e.target.value = "";
  });

  document.getElementById("btn-baseline").addEventListener("click", () => {
    state.mode = "baseline";
    state.fileName = "Delhi NCR 2024 Baseline";
    state.cohorts = baselineCohorts;
    state.rawCsvRows = [];
    state.explorerMode = "cohorts";
    document.getElementById("btn-baseline").classList.add("hidden");
    document.getElementById("explorer-view-toggle").classList.add("hidden");
    resetFilters();
    populateFilterOptions();
    syncFilterControls();
    renderAll();
  });

  document.getElementById("btn-theme").addEventListener("click", () => {
    const root = document.documentElement;
    const isLight = root.getAttribute("data-theme") === "light";
    if (isLight) {
      root.removeAttribute("data-theme");
      document.getElementById("btn-theme").textContent = "Light Theme";
    } else {
      root.setAttribute("data-theme", "light");
      document.getElementById("btn-theme").textContent = "Dark Theme";
    }
    renderAll();
  });

  window.addEventListener("resize", () => {
    if (state.activeTab === "overview") drawHourly();
    if (state.activeTab === "operations") {
      const colors = getThemeColors();
      drawBarCanvas("canvas-distance", lastDistBins, ["5", "10", "15", "20", "25", "30", "35", "40", "45", "50"], { color: colors.charts[1], padL: 42 });
      drawBarCanvas("canvas-value", lastValBins, ["<500", "1k", "1.5k", "2k", "2.5k", "3k", "3.5k", "4k+"], { color: colors.charts[2], padL: 42 });
    }
  });

  renderAll();
})();
