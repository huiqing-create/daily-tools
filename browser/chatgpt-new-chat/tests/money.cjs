'use strict';
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(process.argv[2] || path.join(__dirname,'../extension'));
const core = vm.runInNewContext(fs.readFileSync(path.join(root,'balance-core.js'),'utf8')+'\nbalanceCore');
const badges=[[0,'0'],[1,'<1'],[99,'<1'],[100,'1'],[198,'1'],[999999,'9999'],[1000000,'9k+'],[-1,'欠费']];
for(const [cents,expected] of badges) assert.equal(core.badge(cents),expected);
for(const bad of [1.01, 1000000000000, -1000000000000, NaN, null, undefined, '4235', {}]) assert(!core.valid(bad));
for(const [amount,text] of [[0,'US$0.00'],[1,'US$0.01'],[-9,'-US$0.09'],[4235,'US$42.35']]){
  assert(core.valid(amount));
  assert.equal(core.money(amount),text);
}
const credit=vm.runInNewContext(fs.readFileSync(path.join(root,'credit-core.js'),'utf8')+'\ncreditCore');
const sample={object:'credit_summary',total_granted:70,total_used:27.6543211,total_paid_available:0,
  total_available:42.3456789,grants:{data:[{grant_amount:50,used_amount:7.6543211},{grant_amount:20,used_amount:20}]}};
assert.equal(credit.parse(sample).cents,4235);
assert.equal(credit.parse({...sample,total_available:0}).cents,0);
delete sample.total_available;
assert.equal(credit.parse(sample).error,'schema');
console.log('通过金额、角标、零余额和禁止从明细推算的检查。');
