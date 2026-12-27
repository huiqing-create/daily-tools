// 在测试用的本地预览页执行，所有测试只使用模拟数据。
(async () => {
  const checks = [];
  const test = (yes, name) => { if (!yes) throw Error('失败 ' + name); checks.push(name); };
  const step = async () => { await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))); };
  const sel = 'text[data-ncn-quota]';
  const center = '[viewBox="0 0 28 28"]';
  const wide=document.getElementById('wide'), fold=document.getElementById('fold');
  const root=document.getElementById('scratch');
  const plan = document.querySelector('.truncate.text-secondary');
  const first = wide.firstElementChild;
  const toggle = document.getElementById('theme');
  const native = first.querySelector('.arc').outerHTML;
  const attr='aria-description';
  const desc=n=>'每周用量：剩余 '+n+'%';
  const show=(b,v)=>v===null?!b.querySelector(sel) && getComputedStyle(b.querySelector(center+' > g')).visibility==='visible':b.querySelectorAll(sel).length===1 && b.querySelector(sel).textContent === String(v) && getComputedStyle(b.querySelector(center+' > g')).visibility==='hidden';
  const read=async (s,v,reason)=>{ if(s===null)first.removeAttribute(attr); else first.setAttribute(attr,s);await step();test(show(first,v),reason);};
  try {
    for(const dark of [false,true]){
      document.documentElement.classList.toggle('dark',dark);
      for (const value of [0,9,10,91,100]) {
        for(const box of [wide,fold]) box.firstElementChild.setAttribute(attr,desc(value));
        await step();
        for(const box of [wide,fold]) {
          const b=box.firstElementChild, t=b.querySelector(sel);
          test(show(b,value),'双布局和深浅色 '+value);
          const s=getComputedStyle(t),r=t.getBoundingClientRect(),a=t.ownerSVGElement.getBoundingClientRect();
          test(s.pointerEvents==='none' && t.getAttribute('aria-hidden')==='true' && s.fill===getComputedStyle(box).color && Math.abs((r.x+r.width/2)-(a.x+a.width/2))<0.6 && Math.abs((r.y+r.height/2)-(a.y+a.height/2))<0.6 && r.width < 18,'字形、居中、穿透 '+value);
        }
      }
    }
    test(first.querySelector('.arc').outerHTML===native,'外圈未改');
    await read('每週使用量：剩餘 49.5％',50,'繁体');
    await read('Weekly usage: 28.40% remaining.',28,'英文');
    await read('5 小时用量：剩余 0%',0,'零值');
    await read('5-hour usage: 100% left',100,'100');
    await read('每周用量：剩余 45%。每周用量：剩余 45.00%。',45,'同周期相同值');
    for (const str of ['每周用量：已用 71%','每周用量：剩余 101%','每周用量：剩余 -8%','每周用量：剩余 3.7.0%','每周用量：剩余 100.5%','额度：剩余 13%','Weekly usage: 71% used','每周用量：剩余 1% 余额 20','每周用量：剩余 91%。每周用量：剩余 92%。','',null]){
      await read(str,null,'无效值回退 '+str);
    }
    const dual='5 小时用量：剩余 13%。每周用量：剩余 92%。';
    await read(dual,92,'双周期 Pro');
    plan.textContent='Plus';await step();test(show(first,13),'双周期 Plus');
    first.setAttribute('data-plan-type','Pro');await step();test(show(first,null),'冲突套餐');
    first.removeAttribute('data-plan-type');plan.firstChild.nodeValue='Pro';await step();test(show(first,92),'套餐更新');
    fold.firstElementChild.setAttribute(attr,dual);await step();test(show(fold.firstElementChild,92),'无套餐周优先');
    await read('每周用量 · 剩余 91%',91,'中点分隔用量和读数');
    await read('每周用量：剩余 91% · 5 小时用量：剩余 13%',91,'中点分隔双周期');
    await read('每周用量：剩余 91%\n5 小时用量：剩余 13%',91,'两行周期');
    plan.textContent='';plan.setAttribute('data-plan-type','Plus');await step();test(show(first,13),'切换套餐属性');
    plan.removeAttribute('data-plan-type');await step();test(show(first,91),'删除套餐提示');
    const host=document.getElementById('app-shell-sidebar'),row=host.firstElementChild;
    plan.textContent='Plus';await step();test(show(first,13),'展开双周期显示五小时');
    const rail=document.createElement('nav'),slot=document.createElement('div'),child=document.getElementById('structure').content.firstElementChild.cloneNode(true);
    child.setAttribute(attr,dual);slot.append(child);rail.append(slot);host.replaceChildren(rail);await step();
    test(show(child,13),'同一侧栏收起保留五小时');
    host.replaceChildren(row);plan.textContent='Pro';await step();test(show(first,91),'切回展开模式更新套餐');
    await read(desc(91),91,'恢复合法值');
    first.setAttribute('aria-label','上下文用量');await step();test(show(first,null),'按钮改为上下文时撤下');
    first.setAttribute('aria-label','Usage');await step();test(show(first,91),'按钮名英文');
    const diamond=first.querySelector(center+' > g');
    diamond.setAttribute('transform','translate(7 8)');await step();test(!first.querySelector(sel),'菱形变更及时恢复');
    diamond.setAttribute('transform','translate(8, 8)');await step();test(show(first,91),'菱形恢复后重新附加');
    const copy=document.getElementById('structure').content.firstElementChild;
    for(const box of ['article','section','div','nav']){
      const host=document.createElement(box);
      const n=copy.cloneNode(true);host.append(n);root.append(host);
      if(box==='nav')n.setAttribute('aria-label','上下文用量');
      await step();test(!n.querySelector(sel),'其他控件忽略 '+box);
      host.remove();
    }
    for(let i=0;i<6;i++){
      const old=wide.firstElementChild;
      const b=copy.cloneNode(true);
      b.setAttribute(attr,desc(i+1));
      wide.replaceChildren(b);
      await step();
      test(show(b,i+1)&&!old.querySelector(sel)&&document.querySelectorAll(sel).length===2,'重建'+i);
    }
    const button=wide.firstElementChild;
    let clicks=0;button.addEventListener('click',()=>clicks++,{once:true});button.click();
    test(clicks===1,'按钮原事件');
    const r=button.getBoundingClientRect();test(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2).closest('button')===button,'圆心命中原按钮');
    button.querySelector(sel).remove();await step();test(show(button,6),'重建标签');
    const log=[];const mo=new MutationObserver(rec=>log.push(rec.length));mo.observe(document.body,{subtree:true,childList:true,attributes:true});
    await step();await step();mo.disconnect();test(log.length===0,'无自激循环');
    button.remove();await step();test(!button.querySelector(sel),'离开时清除');
    return {pass:checks.length,ok:true};
  } catch (error) {return {pass:checks.length,ok:false,reason:String(error)};}
})().then(console.log);
