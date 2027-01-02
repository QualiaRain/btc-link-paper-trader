// A date-range replay that ends in the last minutes, against a stand-in for the exchange's shared cache: the plain URL is
// answered with a copy that another program got while the last minute asked for was still running.
import test from 'node:test';
import assert from 'node:assert/strict';
import {fetchHistoricalRange} from './replay.js';
const M=60000,START=Date.UTC(2027,0,2,8),END=START+600*M;
const price=(t,finished)=>100+t/M%37*.25+(finished?0:5);
async function replay(t,now,{start=START,end=END}={}){
  const realTimeout=globalThis.setTimeout,realFetch=globalThis.fetch,realNow=Date.now,urls=[],waits=[];
  t.after(()=>{globalThis.setTimeout=realTimeout;globalThis.fetch=realFetch;Date.now=realNow;});
  let clock=now;Date.now=()=>clock;
  globalThis.setTimeout=(fn,ms,...args)=>{if(ms>=15000)return realTimeout(fn,ms,...args);waits.push(ms);return realTimeout(()=>{clock+=ms;fn(...args);},0);};
  globalThis.fetch=async url=>{
    const q=new URL(url).searchParams,from=Date.parse(q.get('start')),to=Date.parse(q.get('end'));urls.push(q);
    const copy=to+M/2,made=!q.has('client')&&clock-copy<5*M?Math.min(copy,clock):clock,rows=[];
    for(let b=from;b<=to&&b<=made;b+=M){const p=price(b,b+M<=made);rows.push([b/1000,p-1,p+1,p,p,1]);}
    return {ok:true,status:200,headers:new Headers(),text:async()=>JSON.stringify(rows)};
  };
  const result=await fetchHistoricalRange({start,end,warmupMinutes:10,requiredHistory:8});
  return {result,urls,waits};
}
const right=result=>{for(const f of result.frames)for(const a of ['BTC','LINK'])assert.equal(f.quotes[a].mid,price(f.time-M,true),new Date(f.time).toISOString());};

test('a range that ends at the newest minute uses final prices, whatever its length',async t=>{
  // Lengths around the 299-minute batch: the second batch then starts inside the last minutes, and overlaps the first.
  for(const minutes of [60,287,288,289,290,291,600])for(const late of [0,1000,5000,59999]){
    const {result}=await replay(t,END+late,{start:END-minutes*M});
    assert.equal(result.frames.length,minutes+1);right(result);
  }
});
test('a range that ended up to fifteen minutes ago uses final prices',async t=>{
  for(let ago=0;ago<=15;ago++)for(const minutes of [60,288,290])right((await replay(t,END+ago*M+5000,{start:END-minutes*M})).result);
});
test('recent batches are labelled and never ask for an unfinished minute; older ones keep the plain URL',async t=>{
  for(const [late,labelled] of [[5000,[false,false,true]],[9*M+59999,[false,false,true]],[11*M,[false,false,false]]]){
    const {urls}=await replay(t,END+late);
    assert.deepEqual(urls.map(q=>q.get('client')),[...labelled,...labelled].map(x=>x?'paper-trail':null));
    for(const q of urls)if(q.has('client'))assert.ok(Date.parse(q.get('end'))+M<=END);
    assert.equal(Date.parse(urls[2].get('end')),labelled[2]?END-M:END);
  }
});
test('an end that is just over waits until the minute is settled',async t=>{
  for(const [late,waits] of [[0,[1000]],[400,[600]],[1000,[]]])assert.deepEqual((await replay(t,END+late,{start:END-60*M})).waits,[...waits,350]);
});
