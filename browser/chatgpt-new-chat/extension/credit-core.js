'use strict';
const creditCore = (() => {
  function dollarsToCents(value) {
    if (typeof value === 'number') {
      if (!Number.isFinite(value)) return null;
      // 极小的数字转字符串时会用科学计数法，绝对值不足半分可直接归零。
      if (Math.abs(value) < 0.005) return 0;
      value = String(value);
    }
    if (typeof value !== 'string' || value.length > 48) return null;
    const match = /^([+-]?)(0|[1-9]\d{0,9})(?:\.(\d+))?$/.exec(value.trim());
    if (!match) return null;

    // 按总额的小数第三位四舍五入，避免 1.005 * 100 的浮点误差。
    const fraction = (match[3] || '').padEnd(3, '0');
    const cents = Number(match[2]) * 100 + Number(fraction.slice(0, 2)) + (fraction[2] >= '5' ? 1 : 0);
    if (cents > 999999999999) return null; // 与 balanceCore.valid 的显示范围一致。
    return cents && match[1] === '-' ? -cents : cents;
  }

  function parse(body, org) {
    if (!body || typeof body !== 'object' || Array.isArray(body) || Object.hasOwn(body, 'error')) {
      return {error:'schema'};
    }
    for (const field of ['currency', 'currency_code']) {
      if (Object.hasOwn(body, field) && (typeof body[field] !== 'string' || body[field].toUpperCase() !== 'USD')) {
        return {error:'schema'};
      }
    }
    for (const id of [body.organization_id, body.organization?.id]) {
      if (id != null && id !== org) return {error:'organization'};
    }
    // 明细可能分页或包含已过期赠金，只采信顶层可用余额。
    if (!Object.hasOwn(body, 'total_available')) return {error:'schema'};
    const cents = dollarsToCents(body.total_available);
    return cents === null ? {error:'schema'} : {ok:true, cents};
  }

  return {parse};
})();
