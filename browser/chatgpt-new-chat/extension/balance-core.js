'use strict';
// 金额格式与工具栏角标。只接收已经校验过的整数美分。
const balanceCore = (() => {
  function valid(value) {
    return Number.isSafeInteger(value) && Math.abs(value) <= 999999999999;
  }
  function badge(cents) {
    if (cents < 0) return '欠费';
    if (cents > 0 && cents < 100) return '<1';
    return cents >= 1000000 ? '9k+' : String(Math.floor(cents / 100));
  }
  function money(cents) {
    return (cents < 0 ? '-' : '') + 'US$' + (Math.abs(cents) / 100).toFixed(2);
  }
  return {valid, money, badge};
})();
