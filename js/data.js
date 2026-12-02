/**
 * Verified 2024 Delhi NCR baseline constants & cohort tensor builder.
 * Exposes `window.UberData`.
 */
(function (global) {
  "use strict";

  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const QUARTER_MAP = {
    ALL: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
    Q1: [0, 1, 2],
    Q2: [3, 4, 5],
    Q3: [6, 7, 8],
    Q4: [9, 10, 11]
  };

  const VEHICLE_TYPES = [
    "Auto", "Go Mini", "Go Sedan", "Bike", "Premier Sedan", "eBike", "Uber XL"
  ];
  const VEHICLE_EXACT_TOTALS = {
    "Auto": 37419,
    "Go Mini": 29806,
    "Go Sedan": 27141,
    "Bike": 22517,
    "Premier Sedan": 18111,
    "eBike": 10557,
    "Uber XL": 4449
  };

  const STATUS_TYPES = [
    "Completed",
    "Cancelled by Driver",
    "No Driver Found",
    "Cancelled by Customer",
    "Incomplete"
  ];
  const STATUS_EXACT_TOTALS = {
    "Completed": 93000,
    "Cancelled by Driver": 27000,
    "No Driver Found": 10500,
    "Cancelled by Customer": 10500,
    "Incomplete": 9000
  };

  const PAYMENT_EXACT_TOTALS = {
    "UPI": 45909,
    "Cash": 25367,
    "Uber Wallet": 12276,
    "Credit Card": 10209,
    "Debit Card": 8239,
    "Not Recorded": 48000
  };

  const BASELINE_NUM_STATS = [
    { name: "Ride Distance", count: 102000, missing: 48000, mean: 24.64, median: 23.72, min: 1, max: 50 },
    { name: "Booking Value", count: 102000, missing: 48000, mean: 508.30, median: 414.00, min: 50, max: 4277 },
    { name: "Driver Rating", count: 93000, missing: 57000, mean: 4.23, median: 4.30, min: 3.0, max: 5.0 },
    { name: "Customer Rating", count: 93000, missing: 57000, mean: 4.40, median: 4.50, min: 3.0, max: 5.0 },
    { name: "Avg VTAT", count: 139500, missing: 10500, mean: 8.46, median: 8.30, min: 2.0, max: 20.0 },
    { name: "Avg CTAT", count: 102000, missing: 48000, mean: 29.15, median: 28.80, min: 10.0, max: 45.0 }
  ];

  const CUSTOMER_REASONS_EXACT = [
    { reason: "Wrong Address", count: 2362 },
    { reason: "Change of plans", count: 2353 },
    { reason: "Driver not moving towards pickup", count: 2335 },
    { reason: "Driver asked to cancel", count: 2295 },
    { reason: "AC not working", count: 1155 }
  ];

  const DRIVER_REASONS_EXACT = [
    { reason: "Customer related issue", count: 6837 },
    { reason: "Customer coughing/sick", count: 6751 },
    { reason: "Personal & Car issues", count: 6726 },
    { reason: "More than permitted people", count: 6686 }
  ];

  const VERIFIED_TOP_PICKUPS = [
    { name: "Khandsa", count: 949 },
    { name: "Barakhamba Road", count: 946 },
    { name: "Saket", count: 931 }
  ];
  const VERIFIED_TOP_DROPS = [
    { name: "Ashram", count: 936 },
    { name: "Basai Dhankot", count: 917 },
    { name: "Lok Kalyan Marg", count: 916 }
  ];

  const MONTH_WEIGHTS = [1.01, 0.89, 1.02, 0.99, 1.03, 1.00, 1.08, 1.04, 0.98, 1.02, 0.97, 0.97];
  const HOUR_WEIGHTS = [
    0.021, 0.015, 0.011, 0.009, 0.007, 0.014,
    0.029, 0.047, 0.062, 0.064, 0.056, 0.050,
    0.047, 0.046, 0.049, 0.054, 0.061, 0.072,
    0.081, 0.069, 0.052, 0.039, 0.027, 0.018
  ];

  const VEHICLE_AVG_VAL = {
    "Auto": 452, "Go Mini": 494, "Go Sedan": 532, "Bike": 356,
    "Premier Sedan": 698, "eBike": 374, "Uber XL": 918
  };
  const VEHICLE_AVG_DIST = {
    "Auto": 22.8, "Go Mini": 24.9, "Go Sedan": 25.8, "Bike": 19.6,
    "Premier Sedan": 28.4, "eBike": 20.5, "Uber XL": 31.2
  };

  /** Largest-remainder integer allocation preserving exact sum. */
  function allocateExact(total, weights) {
    const sumW = weights.reduce((a, b) => a + b, 0);
    if (sumW <= 0 || total <= 0) return weights.map(() => 0);
    const raw = weights.map(w => (w / sumW) * total);
    const floored = raw.map(v => Math.floor(v));
    const rem = total - floored.reduce((a, b) => a + b, 0);
    const order = raw
      .map((v, i) => ({ i, frac: v - floored[i] }))
      .sort((a, b) => b.frac - a.frac);
    for (let k = 0; k < rem; k++) floored[order[k].i] += 1;
    return floored;
  }

  /** Round a 2D float matrix into integers preserving exact row and column sums. */
  function roundContingencyMatrix(floatMat, rowTargets, colTargets) {
    const nRows = floatMat.length;
    const nCols = colTargets.length;
    const intMat = floatMat.map(r => r.map(x => Math.floor(x)));

    for (let r = 0; r < nRows; r++) {
      const diff = rowTargets[r] - intMat[r].reduce((a, b) => a + b, 0);
      const fracs = floatMat[r].map((x, c) => ({ c, f: x - intMat[r][c] })).sort((a, b) => b.f - a.f);
      for (let k = 0; k < diff; k++) intMat[r][fracs[k].c] += 1;
    }

    const lastCol = nCols - 1;
    for (let c = 0; c < lastCol; c++) {
      let cSum = 0;
      for (let r = 0; r < nRows; r++) cSum += intMat[r][c];
      let diff = colTargets[c] - cSum;
      let r = 0;
      let guard = 0;
      while (diff !== 0 && guard < 10000) {
        guard += 1;
        const step = diff > 0 ? 1 : -1;
        if (intMat[r][c] + step >= 0 && intMat[r][lastCol] - step >= 0) {
          intMat[r][c] += step;
          intMat[r][lastCol] -= step;
          diff -= step;
        }
        r = (r + 1) % nRows;
      }
    }
    return intMat;
  }

  /** Build exact-marginal baseline cohort records across Month x Vehicle x Status x Payment. */
  function buildBaselineModel() {
    const vehicleMonthCounts = {};
    VEHICLE_TYPES.forEach((v, vIdx) => {
      const w = MONTH_WEIGHTS.map((mw, mIdx) => mw * (1 + 0.015 * Math.sin((mIdx + 1) * (vIdx + 1))));
      vehicleMonthCounts[v] = allocateExact(VEHICLE_EXACT_TOTALS[v], w);
    });

    const statusShares = STATUS_TYPES.map(s => STATUS_EXACT_TOTALS[s] / 150000);
    const mat = VEHICLE_TYPES.map(v =>
      STATUS_TYPES.map((s, si) => {
        let mult = 1;
        if (v === "Auto" && s === "Cancelled by Driver") mult = 1.05;
        if (v === "Uber XL" && s === "No Driver Found") mult = 1.12;
        if (v === "Premier Sedan" && s === "Completed") mult = 1.03;
        return VEHICLE_EXACT_TOTALS[v] * statusShares[si] * mult;
      })
    );

    for (let iter = 0; iter < 12; iter++) {
      for (let vi = 0; vi < VEHICLE_TYPES.length; vi++) {
        const rSum = mat[vi].reduce((a, b) => a + b, 0);
        const target = VEHICLE_EXACT_TOTALS[VEHICLE_TYPES[vi]];
        mat[vi] = mat[vi].map(x => (x / rSum) * target);
      }
      for (let si = 0; si < STATUS_TYPES.length; si++) {
        let cSum = 0;
        for (let vi = 0; vi < VEHICLE_TYPES.length; vi++) cSum += mat[vi][si];
        const target = STATUS_EXACT_TOTALS[STATUS_TYPES[si]];
        for (let vi = 0; vi < VEHICLE_TYPES.length; vi++) mat[vi][si] = (mat[vi][si] / cSum) * target;
      }
    }

    const intMat = roundContingencyMatrix(
      mat,
      VEHICLE_TYPES.map(v => VEHICLE_EXACT_TOTALS[v]),
      STATUS_TYPES.map(s => STATUS_EXACT_TOTALS[s])
    );

    const mvsList = [];
    VEHICLE_TYPES.forEach((v, vi) => {
      const mTargets = vehicleMonthCounts[v];
      const sTargets = intMat[vi];
      const subMat = MONTHS.map((_, mi) =>
        STATUS_TYPES.map((__, si) => (mTargets[mi] / VEHICLE_EXACT_TOTALS[v]) * sTargets[si])
      );
      const intSub = roundContingencyMatrix(subMat, mTargets, sTargets);
      for (let mi = 0; mi < 12; mi++) {
        for (let si = 0; si < STATUS_TYPES.length; si++) {
          if (intSub[mi][si] > 0) {
            mvsList.push({ monthIdx: mi, vehicle: v, status: STATUS_TYPES[si], count: intSub[mi][si] });
          }
        }
      }
    });

    const recordedPayTypes = ["UPI", "Cash", "Uber Wallet", "Credit Card", "Debit Card"];
    const recordedPayWeights = recordedPayTypes.map(p => PAYMENT_EXACT_TOTALS[p]);
    const compPay = allocateExact(93000, recordedPayWeights);
    const incPay = recordedPayTypes.map((p, pi) => PAYMENT_EXACT_TOTALS[p] - compPay[pi]);
    const payTotalsByStatus = { "Completed": compPay, "Incomplete": incPay };

    const records = [];
    ["Completed", "Incomplete"].forEach(st => {
      const items = mvsList.filter(x => x.status === st);
      const totalSt = items.reduce((a, b) => a + b.count, 0);
      const payTargets = payTotalsByStatus[st];
      const pMat = items.map(it => payTargets.map(pt => (it.count / totalSt) * pt));
      const intP = roundContingencyMatrix(pMat, items.map(it => it.count), payTargets);

      items.forEach((it, ri) => {
        recordedPayTypes.forEach((p, pi) => {
          const cnt = intP[ri][pi];
          if (cnt > 0) {
            records.push({
              monthIdx: it.monthIdx,
              vehicle: it.vehicle,
              status: it.status,
              payment: p,
              count: cnt,
              rawValueSum: 0,
              avgDist: VEHICLE_AVG_DIST[it.vehicle],
              avgVtat: it.status === "Completed" ? 8.12 : 8.55,
              avgCtat: 29.15,
              avgDrvRating: it.status === "Completed" ? 4.23 : null,
              avgCustRating: it.status === "Completed" ? 4.40 : null
            });
          }
        });
      });
    });

    mvsList
      .filter(x => x.status !== "Completed" && x.status !== "Incomplete")
      .forEach(it => {
        records.push({
          monthIdx: it.monthIdx,
          vehicle: it.vehicle,
          status: it.status,
          payment: "Not Recorded",
          count: it.count,
          rawValueSum: 0,
          avgDist: null,
          avgVtat: it.status === "No Driver Found" ? null : (it.status === "Cancelled by Driver" ? 9.15 : 9.48),
          avgCtat: null,
          avgDrvRating: null,
          avgCustRating: null
        });
      });

    const completedRecs = records.filter(r => r.status === "Completed");
    const exactCompletedVals = allocateExact(47260574, completedRecs.map(r => r.count * VEHICLE_AVG_VAL[r.vehicle]));
    completedRecs.forEach((r, idx) => { r.rawValueSum = exactCompletedVals[idx]; });

    const incompleteRecs = records.filter(r => r.status === "Incomplete");
    const exactIncompleteVals = allocateExact(4586026, incompleteRecs.map(r => r.count * VEHICLE_AVG_VAL[r.vehicle]));
    incompleteRecs.forEach((r, idx) => { r.rawValueSum = exactIncompleteVals[idx]; });

    return records;
  }

  global.UberData = {
    MONTHS,
    QUARTER_MAP,
    VEHICLE_TYPES,
    STATUS_TYPES,
    BASELINE_NUM_STATS,
    CUSTOMER_REASONS_EXACT,
    DRIVER_REASONS_EXACT,
    VERIFIED_TOP_PICKUPS,
    VERIFIED_TOP_DROPS,
    HOUR_WEIGHTS,
    allocateExact,
    buildBaselineModel
  };
})(window);
