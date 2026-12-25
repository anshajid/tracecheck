const test = require("node:test");
const assert = require("node:assert/strict");
const C = require("../live/chain.js");

const address = n => "0x"+n.repeat(40);
const word = n => "0x"+n.repeat(64);
const A = address("a"), B = address("b"), D = address("d"), tx = word("1");
const ref = {hash:tx,from:{hash:A},to:{hash:B},block_number:10,block_hash:word("2"),position:3,
  value:"1000000000000000000",status:"ok"};
const token = {from:{hash:A},to:{hash:B},transaction_hash:tx,log_index:7,block_number:10,
  token:{address_hash:D,type:"ERC-20",symbol:"EX"},total:{decimals:"6",value:"900719925474099312345"}};
const signal = () => new AbortController().signal;
const reply = data => new Response(JSON.stringify(data));
const mock = (t,fn) => t.mock.method(globalThis,"fetch",fn);

test("accept only exact address or hash inputs", () => {
  assert.equal(C.identify("  "+A+" "),A);
  assert.equal(C.identify(tx),tx);
  for(const x of ["", A+"g", tx.slice(1), "ethereum:"+A, "test.eth", "https://example.org"]) {
    assert.equal(C.identify(x),null);
  }
});
test("exact unit conversion keeps arbitrary precision and unknown decimals", () => {
  const e=C.transfer(token,true);
  assert.equal(C.decimal(e.value,e.decimals),"900719925474099.312345");
  assert.equal(C.decimal("1",18),"0.000000000000000001");
  assert.equal(C.decimal("10000",null),"10000");
  assert.equal(C.transfer({...token,total:{value:1.25}},true),null);
  assert.equal(C.transfer({...token,token:{...token.token,type:"ERC-721"}},true),null);
});
test("no failed, zero, mint, burn or pending path steps", () => {
  for(const change of [{status:"error"},{block_number:null},{value:"0"},{from:C.ZERO},{to:C.ZERO}]) {
    assert.equal(C.eligible(C.transfer({...ref,...change},false)),false);
  }
});
test("follow requires the same contract, recipient and strict event ordering", () => {
  const a=C.transfer(token,true), b={...a,from:B,to:D,index:8};
  assert.ok(C.later(a,b));
  for(const change of [{contract:A},{from:A},{index:7},{index:null},{block:9},{value:"0"}]) {
    assert.equal(C.later(a,{...b,...change}),false);
  }
  assert.ok(C.later(a,{...b,index:null,block:11}));
  assert.equal(C.unique([a,a,b]).length,2);
});
test("a lookup sends only a read request and filters unrelated rows",async t=>{
  mock(t,async (url,opts)=>{
    assert.equal(opts.credentials,"omit");
    assert.equal(opts.referrerPolicy,"no-referrer");
    if(url.includes("token-transfers")) return reply({items:[token,{...token,from:D}]});
    if(url.includes("transactions")) return reply({items:[ref],next_page_params:{index:42,block_number:10}});
    return reply({hash:A,coin_balance:"4444"});
  });
  const data=await C.lookup(A,signal());
  assert.equal(data.rows.length,2);
  assert.equal(data.balance,"4444");
  assert.equal(data.more.length,1);
  assert.match(data.notes[0],/skipped/);
});
test("failed history stream remains visible as partial, never an empty success",async t=>{
  mock(t,async url=>{
    if(url.includes("/transactions")) return reply({items:[ref]});
    throw new Error("unavailable");
  });
  const data=await C.lookup(A,signal());
  assert.equal(data.rows.length,1);
  assert.match(data.notes[0],/unavailable/);
});
test("transaction hash lookup preserves token events and native call separately",async t=>{
  mock(t,async url=>reply(url.includes("token-transfers")?{items:[token]}:ref));
  const data=await C.lookup(tx,signal());
  assert.deepEqual(data.rows.map(e=>e.contract),["eth",D]);
});
test("RPC fallback binds receipt and token logs to the requested transaction",async t=>{
  const topic=v=>"0x"+"0".repeat(24)+v.slice(2);
  const common={blockNumber:"0xa",blockHash:word("2"),transactionIndex:"0x3"};
  const log={...common,address:D,transactionHash:tx,logIndex:"0x7",data:word("f"),topics:[
    "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef",topic(A),topic(B)]};
  mock(t,async (url,options)=>{
    if(!options.body) throw new Error("unavailable");
    const method=JSON.parse(options.body).method;
    return reply({id:1,result:method==="eth_getTransactionByHash"?
      {...common,hash:tx,value:"0x0",from:A,to:B}:
      {...common,transactionHash:tx,status:"0x1",logs:[log,{...log,transactionHash:word("4")}]}
    });
  });
  const data=await C.lookup(tx,signal());
  assert.equal(data.rows.length,2);
  assert.equal(data.rows[1].value,(2n**256n-1n).toString());
  assert.equal(data.rows[1].decimals,null);
  assert.match(data.notes.join(" "),/malformed/);
});
test("an unknown hash cannot generate sample activity",async t=>{
  mock(t,async (url,opts)=>opts.body?reply({id:1,result:null}):new Response("",{status:404}));
  await assert.rejects(C.lookup(tx,signal()),/not found/);
});
