/**
 * محرك التحليلات الكمية وتتبع الأحداث التشغيلية
 * يجمع بين:
 * 1. Event Instrumentation (سجل الأحداث التفاعلية كما في data-driven-feature)
 * 2. Quantitative Inventory Analytics (تحليل ABC، نقطة إعادة الطلب، أيام التغطية، معدل الدوران)
 */
(function (global) {
  'use strict';

  function daysUntil(dateStr) {
    if (!dateStr) return Infinity;
    const target = new Date(dateStr);
    if (Number.isNaN(target.getTime())) return Infinity;
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    target.setHours(0, 0, 0, 0);
    return Math.round((target - now) / (1000 * 60 * 60 * 24));
  }

  function getItemStatus(item) {
    const qty = Number(item.qty || 0);
    const minQty = Number(item.minQty || 0);
    const expDays = daysUntil(item.expiryDate);
    const nearDays = (global.APP_CONFIG && global.APP_CONFIG.thresholds.nearExpiryDays) || 60;

    if (expDays < 0) return { code: 'expired', label: 'منتهي الصلاحية', badge: 'badge-danger', priority: 1 };
    if (qty <= 0) return { code: 'out', label: 'نفد من المخزن', badge: 'badge-danger', priority: 2 };
    if (expDays <= nearDays) return { code: 'expiring', label: `قارب الانتهاء (${expDays} يوم)`, badge: 'badge-warning', priority: 3 };
    if (qty <= minQty) return { code: 'low', label: 'حد إعادة الطلب', badge: 'badge-warning', priority: 4 };
    return { code: 'ok', label: 'متوفر', badge: 'badge-success', priority: 5 };
  }

  function trackEvent(action, entity, details) {
    try {
      const key = global.APP_CONFIG.storageKeys.events;
      const raw = global.localStorage.getItem(key);
      const events = raw ? JSON.parse(raw) : [];
      const user = global.AuthService ? global.AuthService.getCurrentUser() : null;
      events.unshift({
        id: 'EVT-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
        timestamp: new Date().toISOString(),
        action,
        entity,
        details: details || '',
        actor: user ? user.name : 'زائر',
      });
      global.localStorage.setItem(key, JSON.stringify(events.slice(0, 120)));
    } catch (err) {
      console.warn('Analytics event skipped:', err);
    }
  }

  function getEvents(limit = 15) {
    try {
      const key = global.APP_CONFIG.storageKeys.events;
      const raw = global.localStorage.getItem(key);
      const events = raw ? JSON.parse(raw) : [];
      return events.slice(0, limit);
    } catch {
      return [];
    }
  }

  /**
   * حساب المؤشرات الكمية الشاملة للمخزون
   */
  function computeMetrics(items, inbound, outbound) {
    const totalItems = items.length;
    let totalUnits = 0;
    let totalValue = 0;
    let lowStockCount = 0;
    let outOfStockCount = 0;
    let expiringCount = 0;
    let expiredCount = 0;

    const categoryTotals = {};
    const deptTotals = {};
    const itemOutMap = {};

    outbound.forEach((m) => {
      const qty = Number(m.qty || 0);
      const dept = m.department || 'غير محدد';
      deptTotals[dept] = (deptTotals[dept] || 0) + qty;
      itemOutMap[m.itemId] = (itemOutMap[m.itemId] || 0) + qty;
    });

    const totalInboundUnits = inbound.reduce((acc, m) => acc + Number(m.qty || 0), 0);
    const totalInboundValue = inbound.reduce((acc, m) => acc + Number(m.qty || 0) * Number(m.unitPrice || 0), 0);
    const totalOutboundUnits = outbound.reduce((acc, m) => acc + Number(m.qty || 0), 0);

    const valuedItems = items.map((item) => {
      const qty = Number(item.qty || 0);
      const price = Number(item.unitPrice || 0);
      const value = qty * price;
      const status = getItemStatus(item);
      const outQty = itemOutMap[item.id] || 0;

      totalUnits += qty;
      totalValue += value;
      if (status.code === 'low') lowStockCount++;
      if (status.code === 'out') outOfStockCount++;
      if (status.code === 'expiring') expiringCount++;
      if (status.code === 'expired') expiredCount++;

      const cat = item.category || 'أخرى';
      if (!categoryTotals[cat]) {
        categoryTotals[cat] = { count: 0, units: 0, value: 0 };
      }
      categoryTotals[cat].count += 1;
      categoryTotals[cat].units += qty;
      categoryTotals[cat].value += value;

      // تقدير أيام التغطية بناءً على معدل الصرف المسجل (افتراض فترة 30 يوماً)
      const dailyRate = outQty > 0 ? outQty / 30 : 0;
      const daysOfSupply = dailyRate > 0 ? Math.round(qty / dailyRate) : null;
      const safetyStock = Math.ceil(Number(item.minQty || 0) * 0.5);
      const reorderPoint = Number(item.minQty || 0);

      return {
        ...item,
        stockValue: value,
        status,
        outQty,
        dailyRate: Number(dailyRate.toFixed(2)),
        daysOfSupply,
        safetyStock,
        reorderPoint,
      };
    });

    // تصنيف باريتو / ABC حسب القيمة المالية
    const sortedByValue = [...valuedItems].sort((a, b) => b.stockValue - a.stockValue);
    let cumulative = 0;
    const abcCounts = { A: 0, B: 0, C: 0 };
    const abcItems = sortedByValue.map((item) => {
      cumulative += item.stockValue;
      const ratio = totalValue > 0 ? (cumulative / totalValue) * 100 : 100;
      const cls = ratio <= 70 ? 'A' : ratio <= 90 ? 'B' : 'C';
      abcCounts[cls] += 1;
      return { ...item, abcClass: cls, valueShare: totalValue > 0 ? (item.stockValue / totalValue) * 100 : 0 };
    });

    const healthyCount = Math.max(0, totalItems - (lowStockCount + outOfStockCount + expiredCount));
    const healthScore = totalItems > 0 ? Math.round((healthyCount / totalItems) * 100) : 100;
    const turnoverRate = totalUnits > 0 ? Number((totalOutboundUnits / totalUnits).toFixed(2)) : 0;

    return {
      totalItems,
      totalUnits,
      totalValue,
      lowStockCount,
      outOfStockCount,
      expiringCount,
      expiredCount,
      alertCount: lowStockCount + outOfStockCount + expiringCount + expiredCount,
      totalInboundUnits,
      totalInboundValue,
      totalOutboundUnits,
      healthScore,
      turnoverRate,
      categoryTotals,
      deptTotals,
      abcCounts,
      abcItems,
      alerts: valuedItems
        .filter((i) => i.status.code !== 'ok')
        .sort((a, b) => a.status.priority - b.status.priority),
    };
  }

  global.AnalyticsService = {
    daysUntil,
    getItemStatus,
    trackEvent,
    getEvents,
    computeMetrics,
  };
})(window);
