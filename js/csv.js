/**
 * Client-side CSV parser, ingestion, and filtered cohort CSV exporter.
 * Exposes `window.UberCsv`.
 */
(function (global) {
  "use strict";

  const { MONTHS } = global.UberData;

  function parseCsvLine(line) {
    const out = [];
    let cur = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') { cur += '"'; i++; }
        else inQuotes = !inQuotes;
      } else if (ch === "," && !inQuotes) {
        out.push(cur.trim());
        cur = "";
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  }

  function parseUploadedCsv(text) {
    const lines = text.split(/\r?\n/).filter(l => l.trim().length > 0);
    if (lines.length < 2) return null;

    const headers = parseCsvLine(lines[0]).map(h => h.toLowerCase().trim());
    const findCol = (...candidates) => headers.findIndex(h => candidates.some(c => h === c || h.includes(c)));

    const idx = {
      date: findCol("date"),
      time: findCol("time"),
      id: findCol("booking id", "booking_id"),
      status: findCol("booking status", "booking_status"),
      vehicle: findCol("vehicle type", "vehicle_type"),
      pickup: findCol("pickup location", "pickup"),
      drop: findCol("drop location", "drop"),
      vtat: findCol("avg vtat", "vtat"),
      ctat: findCol("avg ctat", "ctat"),
      val: findCol("booking value", "booking_value"),
      dist: findCol("ride distance", "ride_distance"),
      drvRat: findCol("driver ratings", "driver rating", "driver_rating"),
      custRat: findCol("customer rating", "customer_rating"),
      pay: findCol("payment method", "payment_method"),
      custReason: findCol("reason for cancelling by customer", "customer_cancel"),
      drvReason: findCol("driver cancellation reason", "driver_cancel")
    };

    const numOrNull = (val) => {
      if (val === undefined || val === "" || val.toLowerCase() === "null" || val.toLowerCase() === "nan") return null;
      const n = Number(val);
      return isNaN(n) ? null : n;
    };

    const rawRows = [];
    const cohortMap = new Map();

    for (let i = 1; i < lines.length; i++) {
      const cols = parseCsvLine(lines[i]);
      if (cols.length < 3) continue;

      const dateStr = idx.date >= 0 ? cols[idx.date] : "";
      let monthIdx = 0;
      if (dateStr) {
        const dt = new Date(dateStr);
        if (!isNaN(dt.getTime())) monthIdx = dt.getMonth();
        else {
          const mMatch = dateStr.match(/[-/](\d{1,2})[-/]/);
          if (mMatch) monthIdx = Math.max(0, Math.min(11, Number(mMatch[1]) - 1));
        }
      }

      let hour = null;
      const timeStr = idx.time >= 0 ? cols[idx.time] : "";
      if (timeStr) {
        const hm = timeStr.match(/^(\d{1,2})/);
        if (hm) hour = Math.max(0, Math.min(23, Number(hm[1])));
      }

      const vehicle = (idx.vehicle >= 0 && cols[idx.vehicle]) ? cols[idx.vehicle] : "Unknown";
      const status = (idx.status >= 0 && cols[idx.status]) ? cols[idx.status] : "Unknown";
      const payment = (idx.pay >= 0 && cols[idx.pay] && cols[idx.pay].toLowerCase() !== "null") ? cols[idx.pay] : "Not Recorded";

      const row = {
        bookingId: idx.id >= 0 ? cols[idx.id] : `ROW-${i}`,
        dateStr,
        monthIdx,
        hour,
        vehicle,
        status,
        pickup: idx.pickup >= 0 ? cols[idx.pickup] : "",
        drop: idx.drop >= 0 ? cols[idx.drop] : "",
        payment,
        value: idx.val >= 0 ? numOrNull(cols[idx.val]) : null,
        distance: idx.dist >= 0 ? numOrNull(cols[idx.dist]) : null,
        vtat: idx.vtat >= 0 ? numOrNull(cols[idx.vtat]) : null,
        ctat: idx.ctat >= 0 ? numOrNull(cols[idx.ctat]) : null,
        drvRating: idx.drvRat >= 0 ? numOrNull(cols[idx.drvRat]) : null,
        custRating: idx.custRat >= 0 ? numOrNull(cols[idx.custRat]) : null,
        custReason: idx.custReason >= 0 ? cols[idx.custReason] : "",
        drvReason: idx.drvReason >= 0 ? cols[idx.drvReason] : ""
      };
      rawRows.push(row);

      const cKey = `${monthIdx}|${vehicle}|${status}|${payment}`;
      if (!cohortMap.has(cKey)) {
        cohortMap.set(cKey, {
          monthIdx, vehicle, status, payment,
          count: 0, rawValueSum: 0,
          distSum: 0, distN: 0, vtatSum: 0, vtatN: 0, ctatSum: 0, ctatN: 0,
          drvSum: 0, drvN: 0, custSum: 0, custN: 0
        });
      }
      const c = cohortMap.get(cKey);
      c.count += 1;
      if (row.value !== null) c.rawValueSum += row.value;
      if (row.distance !== null) { c.distSum += row.distance; c.distN += 1; }
      if (row.vtat !== null) { c.vtatSum += row.vtat; c.vtatN += 1; }
      if (row.ctat !== null) { c.ctatSum += row.ctat; c.ctatN += 1; }
      if (row.drvRating !== null) { c.drvSum += row.drvRating; c.drvN += 1; }
      if (row.custRating !== null) { c.custSum += row.custRating; c.custN += 1; }
    }

    const cohorts = Array.from(cohortMap.values()).map(c => ({
      monthIdx: c.monthIdx,
      vehicle: c.vehicle,
      status: c.status,
      payment: c.payment,
      count: c.count,
      rawValueSum: c.rawValueSum,
      avgDist: c.distN ? c.distSum / c.distN : null,
      avgVtat: c.vtatN ? c.vtatSum / c.vtatN : null,
      avgCtat: c.ctatN ? c.ctatSum / c.ctatN : null,
      avgDrvRating: c.drvN ? c.drvSum / c.drvN : null,
      avgCustRating: c.custN ? c.custSum / c.custN : null
    }));

    return { rawRows, cohorts };
  }

  function exportFilteredCsv(filteredCohorts) {
    const header = ["Month", "Vehicle Type", "Booking Status", "Payment Method", "Bookings", "Ride Value (INR)", "Avg Distance"];
    const lines = [header.join(",")];
    filteredCohorts.forEach(c => {
      lines.push([
        `${MONTHS[c.monthIdx]} 2024`,
        `"${c.vehicle}"`,
        `"${c.status}"`,
        `"${c.payment}"`,
        c.count,
        Math.round(c.rawValueSum),
        c.avgDist !== null ? c.avgDist.toFixed(2) : ""
      ].join(","));
    });
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "uber_ride_analytics_filtered.csv";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  global.UberCsv = {
    parseUploadedCsv,
    exportFilteredCsv
  };
})(window);
