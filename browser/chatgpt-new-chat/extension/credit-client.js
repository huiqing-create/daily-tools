'use strict';
// 仅接受本人手填的两项。绝不读取网页登录态、Cookie、剪贴板或浏览器请求头。
const creditClient = (() => {
  const url = 'https://api.openai.com/v1/dashboard/billing/credit_grants';
  const maxBody = 1024 * 1024;
  function normalize(token, org) {
    if (typeof token !== 'string'|| typeof org !== 'string' || token.length>4104 || org.length>140) return null;
    token=token.trim().replace(/^Bearer[ \t]+/i,'');
    org=org.trim();
    if (!/^sess-[A-Za-z0-9_.~+\/-]{16,4089}={0,2}$/.test(token) || !/^org-[a-zA-Z0-9_-]{6,124}$/.test(org)) return null;
    return {token,org};
  }
  // 请求指定组织 ID，响应的同名头不保证原样回显。非 ID 值不作为身份凭据。
  // Fetch 会合并重复的响应头，必须逐项核对，任何显式 ID 冲突都停止。
  function conflictsWithOrg(value, expected) {
    if(!value) return false;
    return value.split(',').some(part=>{
      const item=part.trim().replace(/^"([^"]*)"$/, '$1').trim();
      return /^org-/i.test(item) && item!==expected;
    });
  }
  function retry(response) {
    const raw=response.headers.get('retry-after');
    if (!raw) return 0;
    const seconds=/^\d+$/.test(raw)?Number(raw):Math.ceil((Date.parse(raw)-Date.now())/1000);
    return Number.isFinite(seconds)?Math.max(0,Math.min(86400,seconds)):0;
  }
  async function readJson(response) {
    if(!/^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type')||'') ||
       Number(response.headers.get('content-length'))>maxBody || !response.body) return null;
    const reader=response.body.getReader();
    let text='', bytes=0;
    const decoder=new TextDecoder('utf-8',{fatal:true});
    try {
      while (true) {
        const {done,value}=await reader.read();
        if(done) break;
        bytes+=value.byteLength;
        if(bytes>maxBody) {await reader.cancel();return null;}
        try {text+=decoder.decode(value,{stream:true});} catch {return null;}
      }
      try {return JSON.parse(text+decoder.decode());} catch {return null;}
    } finally {reader.releaseLock();}
  }
  async function request(pair, signal) {
    const keys=normalize(pair?.token,pair?.org);
    if(!keys)return {error:'session'};
    try {
      const response=await fetch(url,{
        method:'GET',redirect:'error',credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',signal,
        headers:{Accept:'application/json',Authorization:'Bearer '+keys.token,'OpenAI-Organization':keys.org}
      });
      if(response.status===401)return {error:'expiredSession'};
      if(response.status===403)return {error:'forbidden'};
      if(response.status===429)return {error:'limited',retry:retry(response)};
      if(response.status===408||response.status>=500)return {error:'network',retry:retry(response)};
      if(response.status!==200)return {error:'schema'};
      if(conflictsWithOrg(response.headers.get('openai-organization'),keys.org))return {error:'organization'};
      const body=await readJson(response);
      if(signal.aborted)return {error:'timeout'};
      return creditCore.parse(body,keys.org);
    } catch {return {error:signal.aborted?'timeout':'network'};}
  }
  return {normalize,request};
})();
