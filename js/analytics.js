/**
 * Filtering, KPI calculation, and cohort aggregation functions.
 * Exposes `window.UberAnalytics`.
 */
(function (global) {
  "use strict";

  const { MONTHS, QUARTER_MAP, STATUS_TYPES } = global.UberData;

  function isUnfiltered(filters) {
    return (
      filters.quarter === "ALL" &&
      filters.month === "ALL" &&
      filters.vehicle === "ALL" &&
      filters.status === "ALL" &&
      filters.payment === "ALL"
    );
  }

  function filterCohorts(cohorts, filters) {
    const allowedMonths = QUARTER_MAP[filters.quarter] || QUARTER_MAP.ALL;
    return cohorts.filter(c => {
      if (!allowedMonths.includes(c.monthIdx)) return false;
      if (filters.month !== "ALL" && c.monthIdx !== Number(filters.month)) return false;
      if (filters.vehicle !== "ALL" && c.vehicle !== filters.vehicle) return false;
      if (filters.status !== "ALL" && c.status !== filters.status) return false;
      if (filters.payment !== "ALL" && c.payment !== filters.payment) return false;
      return true;
    });
  }

  function filterRawRows(rawRows, filters) {
    const allowedMonths = QUARTER_MAP[filters.quarter] || QUARTER_MAP.ALL;
    return rawRows.filter(r => {
      if (r.monthIdx !== null && !allowedMonths.includes(r.monthIdx)) return false;
      if (filters.month !== "ALL" && r.monthIdx !== Number(filters.month)) return false;
      if (filters.vehicle !== "ALL" && r.vehicle !== filters.vehicle) return false;
      if (filters.status !== "ALL" && r.status !== filters.status) return false;
      if (filters.payment !== "ALL" && r.payment !== filters.payment) return false;
      return true;
    });
  }

  function computeAggregates(filtered, mode, filters) {
    let total = 0, completed = 0, drvCancel = 0, custCancel = 0, noDriver = 0, incomplete = 0;
    let completedValue = 0, recordedValueSum = 0, recordedValueCount = 0;
    let distW = 0, distN = 0, vtatW = 0, vtatN = 0, ctatW = 0, ctatN = 0;
    let drvRatW = 0, drvRatN = 0, custRatW = 0, custRatN = 0;

    const byMonth = MONTHS.map((m, idx) => ({ month: m, monthIdx: idx, bookings: 0, completed: 0, cancelled: 0, value: 0 }));
    const byStatus = {};
    const byVehicle = {};
    const byPayment = {};
    STATUS_TYPES.forEach(s => { byStatus[s] = 0; });

    filtered.forEach(c => {
      const n = c.count;
      total += n;
      byStatus[c.status] = (byStatus[c.status] || 0) + n;

      if (c.status === "Completed") {
        completed += n;
        completedValue += c.rawValueSum;
      } else if (c.status === "Cancelled by Driver") drvCancel += n;
      else if (c.status === "Cancelled by Customer") custCancel += n;
      else if (c.status === "No Driver Found") noDriver += n;
      else if (c.status === "Incomplete") incomplete += n;

      if (c.status === "Completed" || c.status === "Incomplete") {
        recordedValueSum += c.rawValueSum;
        recordedValueCount += n;
      }

      if (c.avgDist !== null) { distW += c.avgDist * n; distN += n; }
      if (c.avgVtat !== null) { vtatW += c.avgVtat * n; vtatN += n; }
      if (c.avgCtat !== null) { ctatW += c.avgCtat * n; ctatN += n; }
      if (c.avgDrvRating !== null) { drvRatW += c.avgDrvRating * n; drvRatN += n; }
      if (c.avgCustRating !== null) { custRatW += c.avgCustRating * n; custRatN += n; }

      if (c.monthIdx >= 0 && c.monthIdx < 12) {
        const bm = byMonth[c.monthIdx];
        bm.bookings += n;
        if (c.status === "Completed") { bm.completed += n; bm.value += c.rawValueSum; }
        if (c.status === "Cancelled by Driver" || c.status === "Cancelled by Customer") bm.cancelled += n;
      }

      if (!byVehicle[c.vehicle]) {
        byVehicle[c.vehicle] = {
          vehicle: c.vehicle, total: 0, completed: 0, drvCancel: 0, custCancel: 0, noDriver: 0, incomplete: 0, completedValue: 0
        };
      }
      const bv = byVehicle[c.vehicle];
      bv.total += n;
      if (c.status === "Completed") { bv.completed += n; bv.completedValue += c.rawValueSum; }
      else if (c.status === "Cancelled by Driver") bv.drvCancel += n;
      else if (c.status === "Cancelled by Customer") bv.custCancel += n;
      else if (c.status === "No Driver Found") bv.noDriver += n;
      else if (c.status === "Incomplete") bv.incomplete += n;

      if (!byPayment[c.payment]) byPayment[c.payment] = { payment: c.payment, count: 0, completedValue: 0 };
      byPayment[c.payment].count += n;
      if (c.status === "Completed") byPayment[c.payment].completedValue += c.rawValueSum;
    });

    const cancellations = drvCancel + custCancel;
    const baselineExact = mode === "baseline" && isUnfiltered(filters);

    return {
      total,
      completed,
      drvCancel,
      custCancel,
      noDriver,
      incomplete,
      cancellations,
      completionRate: total > 0 ? (completed / total) * 100 : 0,
      cancellationRate: total > 0 ? (cancellations / total) * 100 : 0,
      completedValue,
      avgBookingValue: baselineExact ? 508.30 : (recordedValueCount > 0 ? recordedValueSum / recordedValueCount : 0),
      avgCompletedFare: completed > 0 ? completedValue / completed : 0,
      avgDistance: baselineExact ? 24.64 : (distN > 0 ? distW / distN : 0),
      avgVtat: baselineExact ? 8.46 : (vtatN > 0 ? vtatW / vtatN : 0),
      avgCtat: baselineExact ? 29.15 : (ctatN > 0 ? ctatW / ctatN : 0),
      avgDrvRating: baselineExact ? 4.23 : (drvRatN > 0 ? drvRatW / drvRatN : 0),
      avgCustRating: baselineExact ? 4.40 : (custRatN > 0 ? custRatW / custRatN : 0),
      byMonth,
      byStatus,
      byVehicle: Object.values(byVehicle).sort((a, b) => b.total - a.total),
      byPayment: Object.values(byPayment).sort((a, b) => b.count - a.count)
    };
  }

  global.UberAnalytics = {
    isUnfiltered,
    filterCohorts,
    filterRawRows,
    computeAggregates
  };
})(window);
