const test=require("node:test");
const assert=require("node:assert/strict");
const C=require("../live/chain.js");
const H=require("../live/history.js");
const wallet="0x"+"a".repeat(40), other="0x"+"b".repeat(40);
const tx="0x"+"c".repeat(64);
const sample={blockNumber:"100",transactionIndex:"2",hash:tx,from:wallet,to:other,timeStamp:"12345678",isError:"0",value:"99"};
const range={start:0,end:100,page:1,size:200};
const signal=()=>new AbortController().signal;
const mock=(t,fn)=>t.mock.method(globalThis,"fetch",fn);
const options={endpoint:"http://127.0.0.1:8787/api/history"};
const json=x=>new Response(JSON.stringify(x));

test("window pagination preserves transfers sharing a block, including repeated identical logs",()=>{
  const blocks=[100,97,97,97,96,94,91,91,91,91,91,91,89,88,88,2,0];
  const source=blocks.map(blockNumber=>({blockNumber}));
  for (const size of [1,2,3,5,6,7,10,20]) {
    const queue=[{...range,size}],out=[];
    while (queue.length) {
      const r=queue.shift();
      const response=source.filter(x=>x.blockNumber>=r.start && x.blockNumber<=r.end)
        .slice((r.page-1)*size,r.page*size);
      const {pending,accepted}=H.consume(response,r);
      out.push(...accepted);
      queue.unshift(...pending);
    }
    assert.deepEqual(out,source);
  }
});
test("never advance on reversed pages, mismatched ranges or an overflowing single block",()=>{
  for (const page of [[{blockNumber:101}],[{blockNumber:2},{blockNumber:4}],[{}]]) {
    assert.throws(()=>H.consume(page,range));
  }
  assert.throws(()=>H.consume(Array(200).fill(sample),{...range,page:50}),/ceiling/);
  assert.deepEqual(H.split({...range,size:25}).map(r=>[r.start,r.end]),[[51,100],[0,50]]);
});
test("timeout splits retain the complete original scope",async t=>{
  mock(t,async()=>new Response("",{status:504}));
  const scan=H.create(wallet,8453,100,"Etherscan");
  const part=await H.step(scan,options,signal());
  assert.equal(scan.feeds[0].pending[0].size,200);
  assert.deepEqual(part.scan.feeds[0].pending,[{...range,size:100}]);
  assert.equal(part.scan.pages,0);
  assert.equal(H.finished(part.scan),false);
});
test("missing Base data and throttling cannot be mistaken for an empty feed",async t=>{
  const scan=H.create(wallet,8453,100,"Etherscan");
  let count=0;
  mock(t,async()=>count++===0?new Response("",{status:429,headers:{"Retry-After":"13"}}):json({error:"missing data"}));
  const waits=[];
  await assert.rejects(H.retry(()=>H.step(scan,options,signal()),signal(),()=>{},async ms=>waits.push(ms)),/Unexpected/);
  assert.deepEqual(waits,[13000]);
  assert.equal(scan.pages,0);
  assert.ok(scan.feeds.every(f=>f.pending.length));
});
test("zero records are complete only after all five Base feeds terminate",async t=>{
  mock(t,async()=>json({items:[]}));
  let scan=H.create(wallet,8453,100,"Etherscan");
  for(let i=0;i<5;i++){
    assert.equal(H.finished(scan),false);
    scan=(await H.step(scan,options,signal())).scan;
  }
  assert.ok(H.finished(scan));
});
test("preserve ERC-1155 quantities, token IDs and trace paths while filtering out unrelated records",()=>{
  const value=(2n**256n-1n).toString();
  const e=H.normalize({...sample,contractAddress:other,tokenID:value,tokenValue:"2"},"erc1155",wallet);
  assert.equal(e.value,"2");
  assert.equal(e.tokenId,value);
  assert.equal(e.index,null);
  assert.equal(C.unique([e,e]).length,2);
  const call={...sample,type:"call",traceId:"0_1_2"};
  assert.deepEqual(H.normalize(call,"internal",wallet).tracePath,[0,1,2]);
  assert.equal(H.normalize({...call,isError:"1"},"internal",wallet),false);
  assert.equal(H.normalize({...sample,from:other},"tx",wallet),null);
});
test("Blockscout cursor cycles stop the scan and never silently switch indexes",async t=>{
  mock(t,async url=>{
    assert.match(url,/eth.blockscout.com/);
    return json({items:[{...sample,block_number:100,status:"ok"}],next_page_params:{block_number:100,index:1}});
  });
  const {scan}=await H.step(H.create(wallet,1,100,"Blockscout"),{},signal());
  scan.next=0;
  await assert.rejects(H.step(scan,{},signal()),/cursor stalled/);
  assert.equal(scan.pages,1);
  assert.equal(H.finished(scan),false);
});
test("API keys are sent to Etherscan only and never enter checkpoints",async t=>{
  const apiKey="test-placeholder";
  mock(t,async url=>{
    assert.equal(new URL(url).hostname,"api.etherscan.io");
    assert.equal(new URL(url).searchParams.get("apikey"),apiKey);
    return json({status:"1",result:[sample]});
  });
  const part=await H.step(H.create(wallet,8453,100,"Etherscan API"),{apiKey},signal());
  assert.ok(!JSON.stringify(part).includes(apiKey));
});
test("read-only helper pins chain and validates every range before querying",async()=>{
  const {argumentsFor,decode}=await import("../api/history.mjs");
  const good={...range,feed:"erc20",address:wallet};
  assert.equal(argumentsFor(good).arguments.chainid,"8453");
  for (const bad of [{address:tx},{feed:"__proto__"},{size:300},{page:51},{end:-1},{start:101}]) {
    assert.equal(argumentsFor({...good,...bad}),null);
  }
  const event=data=>"event: message\ndata: "+JSON.stringify({result:{content:[{type:"text",text:JSON.stringify(data)}]}});
  assert.equal(decode(event({ok:false,error:"Rate limit reached"})).status,429);
  assert.equal(decode(event({ok:true,status:"0",message:"not available",result:[]})).status,502);
  assert.deepEqual(decode(event({ok:true,status:"1",result:[{...sample,input:"0x1234"}]})).items,[sample]);
});
test("abort cancels exponential backoff",async()=>{
  const controller=new AbortController();
  await assert.rejects(H.retry(async()=>{throw Object.assign(Error(),{status:429});},
    controller.signal,()=>controller.abort()),{name:"AbortError"});
});
