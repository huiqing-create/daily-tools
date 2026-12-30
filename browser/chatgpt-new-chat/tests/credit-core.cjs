'use strict';
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(process.argv[2] || path.join(__dirname, '../extension'));
const source = fs.readFileSync(path.join(root, 'credit-core.js'), 'utf8');
const core = vm.runInNewContext(source + '\ncreditCore');
assert.deepEqual(Object.keys(core), ['parse']);
const org = 'org-example-a';
let count = 0;
function check(body, expected) {
  assert.deepEqual({...core.parse(body, org)}, expected, '第 ' + (++count) + ' 项');
}

for (const [value, cents] of [
  [0, 0], [-0, 0], ['-0.00', 0], [12, 1200], ['+2.1', 210], [' 9.03 ', 903],
  [-0.29, -29], [0.1 + 0.2, 30], [1.005, 101], [-1.005, -101], [1e-9, 0],
  ['-0.00499999999999999999', 0], ['0.005', 1], ['-0.005', -1], ['-9.99999', -1000],
  ['7.99499999999999999999', 799], ['7.995', 800], ['9999999999.994', 999999999999],
  ['-9999999999.99', -999999999999]
]) check({total_available:value}, {ok:true, cents});

const schema = {error:'schema'};
const organization = {error:'organization'};
for (const value of [
  undefined, null, true, false, {}, [], [1], Infinity, -Infinity, NaN, '', ' ', 'NaN', 'Infinity',
  '1e2', '0x10', '1,200', '$1.00', '1.2.3', '1 USD', '--1', '.', '3.', '01.20', '0.' + '1'.repeat(47),
  10000000000, '-9999999999.995', '9999999999.995'
]) check({total_available:value}, schema);

const details = {
  total_granted:80, total_used:40,
  grants:{data:[{amount:50}, {amount:30}], has_more:true}
};
for (const body of [
  null, undefined, [], 0, '12', {}, details, {data:{total_available:4}},
  Object.create({total_available:3}), {total_available:1, error:{message:'虚构错误文本'}},
  {total_available:1, currency:'EUR'}, {total_available:1, currency:'USD', currency_code:'CNY'},
  {total_available:1, currency:[]}
]) check(body, schema);

check({...details, total_available:'12.34', currency:'usd', organization_id:org, organization:{id:org}},
  {ok:true, cents:1234});
check({...details, total_available:0, currency_code:'USD'}, {ok:true, cents:0});
check({total_available:1, organization_id:'org-example-b'}, organization);
check({total_available:1, organization:{id:'org-example-b'}}, organization);
check({total_available:1, organization_id:org, organization:{id:'org-example-b'}}, organization);
console.log('通过 ' + count + ' 项赠金余额离线检查，覆盖总额取值、正负数舍入、组织与币种。');
