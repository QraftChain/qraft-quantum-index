// QRAFT Quantum Exposure Index: scanner + daily index.
// Reads public data only: Solana mainnet RPC and the CoinGecko API. Nothing is signed.
import {PublicKey} from '@solana/web3.js';
import {CpAmm,derivePositionNftAccount} from '@meteora-ag/cp-amm-sdk';
import nodeFs from 'node:fs';import nodePath from 'node:path';
const TOKEN='TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',TOKEN22='TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb',SOL='So11111111111111111111111111111111111111112';
const j=async(u)=>{const r=await fetch(u,{signal:AbortSignal.timeout(6000)});if(!r.ok)throw Error('http '+r.status);return r.json();};

// Quantum Scanner: read-only structural report for any Solana token.
// Who can still mint, freeze or move it, who can rewrite the programs its pools run on,
// and how much of its liquidity one Ed25519 signature can withdraw. Pools come from DexScreener.
const PROG={
 pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA:{name:'PumpSwap',lp:107,counter:203},
 '675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8':{name:'Raydium AMM v4',lp:464,counter:720},
 CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C:{name:'Raydium CPMM',lp:136,counter:333},
 Eo7WjKq67rjJQSZxS6z3YkapzY3eMj6Xy8X5EQVn5UaB:{name:'Meteora DAMM v1',lp:8},
 cpamdpZCGKUy5JxQXB4dcpGPiikHawvSWAd6mEn1sGG:{name:'Meteora DAMM v2',damm2:true},
 '6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P':{name:'pump.fun bonding curve',curve:true},
 CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK:{name:'Raydium CLMM',pos:{size:281,pool:41,nft:9,liq:81}},
 whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc:{name:'Orca Whirlpool',pos:{size:216,pool:8,nft:40,liq:72}},
 LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo:{name:'Meteora DLMM',dlmm:true},
 dbcij3LWUppWqq96dh6gJWwBifmcGfLSB5D4DuSMaqN:{name:'Meteora DBC bonding curve',curve:true},
 LanMV9sAd7wArD4vJFi2qDdfnVhFxYSUg6eADduJ3uj:{name:'Raydium LaunchLab',curve:true}};
const PUMP='6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P';
const UPGRADEABLE='BPFLoaderUpgradeab1e11111111111111111111111';
const SQUADS=new Set(['SQDS4ep65T869zMMBKyuUq6aD6EgTu8psMjkvj52pCf','SMPLecH534NA9acpos4G6x7uf3LWbCAwZQE9e8ZekMu']);
const scanCache=new Map(),progCache=new Map();let scanning=0;
const short=k=>k.slice(0,4)+'…'+k.slice(-4);
const timeout=(p,ms)=>Promise.race([p,new Promise((_,r)=>setTimeout(()=>r(Error('timeout')),ms))]);
// An authority that is not a wallet is followed down to whoever can change it:
// a program is resolved to its upgrade authority, a program-owned account to its owner program's
// upgrade authority, up to 3 levels. `controller` is the effective end of that chain.
async function who(rpc,key,depth=0){
 if(!key)return {kind:'none'};const k=key.toBase58();
 const a=await rpc.getAccountInfo(key).catch(()=>null);
 // Program IDs are regular keypair addresses: an executable account is a program, not a wallet.
 if(PublicKey.isOnCurve(key.toBytes())&&!a?.executable)return {kind:'key',address:k};
 if(a&&SQUADS.has(a.owner.toBase58()))return {kind:'multisig',address:k};
 const v={kind:'pda',address:k};
 if(a&&depth<3){const owner=a.owner.toBase58();let via=null;
  if(a.executable)via=k;else if(owner!=='11111111111111111111111111111111')via=owner;
  if(via){const up=await programAuth(rpc,via,depth+1).catch(()=>({kind:'unknown'}));v.via=via;v.controller=up.kind==='pda'?(up.controller||'pda'):up.kind;}}
 return v;
}
async function programAuth(rpc,id,depth=0){
 const hit=progCache.get(id);if(hit&&Date.now()-hit.at<3600_000)return hit.v;
 const a=await rpc.getAccountInfo(new PublicKey(id));let v;
 if(!a)v={kind:'unknown'};else if(a.owner.toBase58()!==UPGRADEABLE)v={kind:'none'};
 else{const pd=await rpc.getAccountInfo(new PublicKey(a.data.subarray(4,36)),{dataSlice:{offset:0,length:45}});v=pd.data[12]===1?await who(rpc,new PublicKey(pd.data.subarray(13,45)),depth):{kind:'none'};}
 progCache.set(id,{at:Date.now(),v});return v;
}
// A program or PDA whose chain ends at one Ed25519 key is graded like that key.
const eff=x=>x&&x.kind==='pda'&&x.controller==='key'?'key':x?.kind;
const chainNote=x=>x&&x.kind==='pda'&&x.controller==='key'?' (through a program that one Ed25519 key can upgrade)':'';
// Split one LP-token pool between wallets (Ed25519 keys), programs and burned liquidity.
async function lpSplit(rpc,data,cfg){
 const lp=new PublicKey(data.subarray(cfg.lp,cfg.lp+32));
 const supply=BigInt((await rpc.getTokenSupply(lp)).value.amount);
 const counter=cfg.counter?data.readBigUInt64LE(cfg.counter):supply,total=counter>supply?counter:supply;
 if(total===0n)return null;
 const big=(await rpc.getTokenLargestAccounts(lp)).value.filter(b=>BigInt(b.amount)>0n);
 const acc=await rpc.getMultipleParsedAccounts(big.map(b=>new PublicKey(b.address)));
 let key=0n,prog=0n,seen=0n;
 big.forEach((b,i)=>{const o=acc.value[i]?.data?.parsed?.info?.owner;const amt=BigInt(b.amount);seen+=amt;
  if(o&&PublicKey.isOnCurve(new PublicKey(o).toBytes()))key+=amt;else prog+=amt;});
 key+=supply>seen?supply-seen:0n; // holders beyond the top 20: counted as wallets
 const f=x=>Number(x*1000000n/total)/1e6;
 return {key:f(key),program:f(prog),locked:f(total-supply)};
}
async function damm2Split(rpc,pool){
 const amm=new CpAmm(rpc),st=await amm.fetchPoolState(pool),L=BigInt(st.liquidity.toString());if(L===0n)return null;
 const all=await amm.getAllPositionsByPool(pool);
 const nft=all.map(x=>derivePositionNftAccount(x.account.nftMint)),infos=[];
 for(let i=0;i<nft.length;i+=100)infos.push(...await rpc.getMultipleAccountsInfo(nft.slice(i,i+100)));
 let key=0n,prog=0n,locked=0n;
 all.forEach((x,i)=>{const a=x.account;locked+=BigInt(a.permanentLockedLiquidity.toString());
  const free=BigInt(a.unlockedLiquidity.toString())+BigInt(a.vestedLiquidity.toString());const d=infos[i]?.data;if(!d||free===0n)return;
  if(PublicKey.isOnCurve(d.subarray(32,64)))key+=free;else prog+=free;});
 const f=x=>Number(x*1000000n/L)/1e6;return {key:f(key),program:f(prog),locked:f(locked)};
}
// Concentrated-liquidity pools: positions weighted by their liquidity (an approximation of value).
// The 30 largest positions are resolved to their owner; the rest follow the same split.
const u128=(b,o)=>b.readBigUInt64LE(o)+(b.readBigUInt64LE(o+8)<<64n);
function finish(rows,total){
 rows.sort((a,b)=>a.liq<b.liq?1:-1);const top=rows.slice(0,30);let key=0n,prog=0n,seen=0n;
 for(const r of top){if(!r.owner)continue;seen+=r.liq;if(r.owner&&PublicKey.isOnCurve(r.owner.toBytes()))key+=r.liq;else prog+=r.liq;}
 if(seen===0n||total===0n)return null;const f=x=>Number(x*1000000n/seen)/1e6;
 return {key:f(key),program:f(prog),locked:0,approx:true,positions:rows.length};
}
async function clmmSplit(rpc,prog,pool,c){
 const list=await rpc.getProgramAccounts(new PublicKey(prog),{filters:[{dataSize:c.size},{memcmp:{offset:c.pool,bytes:pool.toBase58()}}],dataSlice:{offset:0,length:c.liq+16}});
 const rows=list.map(x=>({nft:new PublicKey(x.account.data.subarray(c.nft,c.nft+32)),liq:u128(x.account.data,c.liq)})).filter(r=>r.liq>0n);
 rows.sort((a,b)=>a.liq<b.liq?1:-1);const top=rows.slice(0,30);
 const holders=await Promise.all(top.map(r=>rpc.getTokenLargestAccounts(r.nft).then(v=>v.value.find(x=>x.amount==='1')?.address).catch(()=>null)));
 const acc=await rpc.getMultipleParsedAccounts(holders.map(h=>h||PublicKey.default));
 top.forEach((r,i)=>{const o=holders[i]&&acc.value[i]?.data?.parsed?.info?.owner;r.owner=o?new PublicKey(o):null;});
 return finish(rows,rows.reduce((s,r)=>s+r.liq,0n));
}
async function dlmmSplit(rpc,prog,pool){
 const list=await rpc.getProgramAccounts(new PublicKey(prog),{filters:[{dataSize:8120},{memcmp:{offset:8,bytes:pool.toBase58()}}],dataSlice:{offset:40,length:32+70*16}});
 const rows=list.map(x=>{const d=x.account.data;let liq=0n;for(let i=0;i<70;i++)liq+=u128(d,32+i*16);return {owner:new PublicKey(d.subarray(0,32)),liq};}).filter(r=>r.liq>0n);
 return finish(rows,rows.reduce((s,r)=>s+r.liq,0n));
}
async function holders(rpc,mint,supply){
 const big=(await rpc.getTokenLargestAccounts(mint)).value.filter(b=>BigInt(b.amount)>0n).slice(0,20);
 const acc=await rpc.getMultipleParsedAccounts(big.map(b=>new PublicKey(b.address)));
 let key=0n,top10=0n;big.forEach((b,i)=>{const o=acc.value[i]?.data?.parsed?.info?.owner;if(o&&PublicKey.isOnCurve(new PublicKey(o).toBytes())){key+=BigInt(b.amount);if(i<10)top10+=BigInt(b.amount);}});
 const f=x=>supply?Number(x*10000n/supply)/100:0;return {top20WalletShare:f(key),top10WalletShare:f(top10)};
}
function grade(r){
 const pts={key:3,pda:1,multisig:1,none:0,unknown:1};const notes=[];let p=0;
 const add=(n,why)=>{if(n>0){p+=n;notes.push(why);}};
 add({key:3,pda:1,multisig:1}[eff(r.mintAuthority)]||0,eff(r.mintAuthority)==='key'?'One Ed25519 key can still mint unlimited new tokens'+chainNote(r.mintAuthority)+'.':'New tokens can still be minted by a program or multisig.');
 add({key:2,pda:1,multisig:1}[eff(r.freezeAuthority)]||0,eff(r.freezeAuthority)==='key'?'One Ed25519 key can freeze any holder'+chainNote(r.freezeAuthority)+'.':'A program or multisig can still freeze holders.');
 if(r.permanentDelegate)add(eff(r.permanentDelegate)==='key'?3:2,'A permanent delegate can move tokens out of any wallet'+chainNote(r.permanentDelegate)+'.');
 if(r.transferHook)add(1,'Every transfer runs a hook program.');
 const worst=r.pools.reduce((m,x)=>Math.max(m,pts[eff(x.upgrade)]??1),0);
 add(worst,worst>=3?'A pool program can be rewritten by one Ed25519 key'+(r.pools.some(x=>x.upgrade.kind!=='key'&&eff(x.upgrade)==='key')?', directly or through another program':'')+'.':'Pool programs are upgradeable by a multisig or program, whose signers use Ed25519 keys.');
 const k=r.liquidity.keyShare;add(k>=50?3:k>=20?2:k>1?1:0,`${k}% of measured liquidity can be withdrawn with a single Ed25519 signature.`);
 const g=p<=1?'A':p<=3?'B':p<=5?'C':p<=7?'D':p<=9?'E':'F';return {grade:g,points:p,notes};
}
export async function scan(rpc,address){
 let mint;try{mint=new PublicKey(address);}catch{throw Object.assign(Error('Not a valid Solana address.'),{status:400});}
 const id=mint.toBase58(),hit=scanCache.get(id);if(hit&&Date.now()-hit.at<180_000)return hit.v;
 if(scanning>=3)throw Object.assign(Error('Scanner busy. Try again in a few seconds.'),{status:503});
 scanning++;try{
 const acc=await rpc.getAccountInfo(mint);const owner=acc?.owner?.toBase58();
 if(!acc||(owner!==TOKEN&&owner!==TOKEN22)||acc.data.length<82)throw Object.assign(Error('This address is not a token mint. Paste a token address (CA).'),{status:400});
 const d=acc.data,opt=o=>d.readUInt32LE(o)===1?new PublicKey(d.subarray(o+4,o+36)):null,supply=d.readBigUInt64LE(36),decimals=d[44];
 let permanentDelegate=null,transferHook=null;
 if(owner===TOKEN22&&d.length>166){for(let o=166;o+4<=d.length;){const t=d.readUInt16LE(o),l=d.readUInt16LE(o+2),v=d.subarray(o+4,o+4+l);
  if(t===12&&l>=32&&!v.subarray(0,32).equals(Buffer.alloc(32)))permanentDelegate=new PublicKey(v.subarray(0,32));
  if(t===14&&l>=64&&!v.subarray(32,64).equals(Buffer.alloc(32)))transferHook=new PublicKey(v.subarray(32,64)).toBase58();o+=4+l;}}
 let meta={};try{const m=await j('https://lite-api.jup.ag/tokens/v2/search?query='+id);meta=m?.[0]||{};}catch{}
 let pairs=[];try{pairs=(await j('https://api.dexscreener.com/token-pairs/v1/solana/'+id))||[];}catch{}
 // a pump.fun token still on its bonding curve
 const [bc]=PublicKey.findProgramAddressSync([Buffer.from('bonding-curve'),mint.toBuffer()],new PublicKey(PUMP));
 const bca=await rpc.getAccountInfo(bc).catch(()=>null);let solUsd=null;
 if(bca&&bca.data.length>=49&&bca.data[48]===0&&!pairs.some(p=>p.pairAddress===bc.toBase58())){
  try{solUsd=(await j('https://lite-api.jup.ag/price/v3?ids='+SOL))[SOL]?.usdPrice;}catch{}
  pairs.push({pairAddress:bc.toBase58(),liquidity:{usd:solUsd?Number(bca.data.readBigUInt64LE(32))/1e9*solUsd:0}});}
 pairs=pairs.filter(p=>(p.liquidity?.usd||0)>0).sort((a,b)=>b.liquidity.usd-a.liquidity.usd).slice(0,6);
 const pools=[];
 for(const p of pairs){
  const pk=new PublicKey(p.pairAddress),a=await rpc.getAccountInfo(pk).catch(()=>null);if(!a)continue;
  const prog=a.owner.toBase58(),cfg=PROG[prog]||{name:p.dexId||'Unknown DEX'},usd=p.liquidity.usd;
  let split=null,method='not measured';
  try{if(cfg.curve){split={key:0,program:1,locked:0};method='held by the program';}
   else if(cfg.lp!=null){split=await timeout(lpSplit(rpc,a.data,cfg),12000);method='LP token holders';}
   else if(cfg.damm2){split=await timeout(damm2Split(rpc,pk),15000);method='position owners';}
   else if(cfg.pos){split=await timeout(clmmSplit(rpc,prog,pk,cfg.pos),15000);method='largest positions (approx.)';}
   else if(cfg.dlmm){split=await timeout(dlmmSplit(rpc,prog,pk),15000);method='largest positions (approx.)';}}catch{split=null;method='not measured';}
  pools.push({dex:cfg.name,address:p.pairAddress,program:prog,usd,upgrade:await programAuth(rpc,prog).catch(()=>({kind:'unknown'})),split,method});
 }
 const measured=pools.filter(x=>x.split),mUsd=measured.reduce((s,x)=>s+x.usd,0),sum=k=>measured.reduce((s,x)=>s+x.usd*x.split[k],0);
 const pct=x=>mUsd?Math.round(x/mUsd*1000)/10:0;
 const r={mint:id,name:meta.name||null,symbol:meta.symbol||short(id),icon:meta.icon||null,tokenProgram:owner===TOKEN22?'Token-2022':'SPL Token',
  supply:(Number(supply)/10**decimals),decimals,
  mintAuthority:await who(rpc,opt(0)),freezeAuthority:await who(rpc,opt(46)),
  permanentDelegate:permanentDelegate?await who(rpc,permanentDelegate):null,transferHook,
  pools,liquidity:{totalUsd:pools.reduce((s,x)=>s+x.usd,0),measuredUsd:mUsd,keyUsd:sum('key'),keyShare:pct(sum('key')),programShare:pct(sum('program')),lockedShare:pct(sum('locked'))},
  holders:await timeout(holders(rpc,mint,supply),10000).catch(()=>null),scannedAt:new Date().toISOString()};
 Object.assign(r,grade(r));
 scanCache.set(id,{at:Date.now(),v:r});if(scanCache.size>2000)scanCache.delete(scanCache.keys().next().value);
 return r;}finally{scanning--;}
}

// Quantum Exposure Index: the largest Solana tokens on CoinGecko, each run through the scanner once a day.
// Market data: CoinGecko public API. Value on Solana = on-chain supply x CoinGecko price (not the multi-chain market cap).
// With COINGECKO_API_KEY set the Analyst (pro) API is used; otherwise the public API. The key is never logged or served.
const CGKEY=process.env.COINGECKO_API_KEY||null;
const CG=CGKEY?'https://pro-api.coingecko.com/api/v3/':'https://api.coingecko.com/api/v3/';
const cg=async p=>{for(let i=0;i<4;i++){const r=await fetch(CG+p,{headers:CGKEY?{accept:'application/json','x-cg-pro-api-key':CGKEY}:{accept:'application/json'},signal:AbortSignal.timeout(60000)});if(r.ok)return r.json();await new Promise(z=>setTimeout(z,20000*(i+1)));}throw Error('coingecko '+p);};
const SKIP=new Set(['So11111111111111111111111111111111111111112']);
let IDX=null,idxRunning=false;
export function indexData(){return IDX;}
async function buildIndex(rpc,dir,size){
 const list=await cg('coins/list?include_platform=true');const addr=new Map(list.filter(c=>c.platforms?.solana).map(c=>[c.id,c.platforms.solana]));
 const eco=[];for(let page=1;page<=2;page++){eco.push(...await cg(`coins/markets?vs_currency=usd&category=solana-ecosystem&order=market_cap_desc&per_page=250&page=${page}`));await new Promise(z=>setTimeout(z,8000));}
 const cat=async c=>new Set((await cg(`coins/markets?vs_currency=usd&category=${c}&order=market_cap_desc&per_page=250&page=1`)).map(x=>x.id));
 const memes=await cat('solana-meme-coins');await new Promise(z=>setTimeout(z,8000));const stables=await cat('stablecoins');
 const rwa=new Set();for(const c of ['real-world-assets-rwa','xstocks-ecosystem','tokenized-products']){await new Promise(z=>setTimeout(z,3000));try{for(const id of await cat(c))rwa.add(id);}catch{}}
 // Rank by value on Solana (on-chain supply x price), not by multi-chain market cap.
 const cands=eco.filter(c=>addr.has(c.id)&&!SKIP.has(addr.get(c.id))&&c.current_price>0);
 const keys=cands.map(c=>{try{return new PublicKey(addr.get(c.id));}catch{return null;}});
 for(let i=0;i<cands.length;i+=100){const part=keys.slice(i,i+100);const infos=await rpc.getMultipleAccountsInfo(part.map(k=>k||PublicKey.default),{dataSlice:{offset:36,length:9}});
  infos.forEach((a,j)=>{const c=cands[i+j];const v=a&&part[j]&&a.data.length===9?Number(a.data.readBigUInt64LE(0))/10**a.data[8]*c.current_price:0;c._v=c.market_cap>0?Math.min(v,c.market_cap):v;});}
 const picks=cands.filter(c=>c._v>0).sort((x,y)=>y._v-x._v).slice(0,size);
 const rows=[];
 for(const c of picks){
  let r=null;for(let t=0;t<6&&!r;t++){try{r=await scan(rpc,addr.get(c.id));}catch(e){if(e.status===400)break;await new Promise(z=>setTimeout(z,5000));}}
  if(!r)continue;
  rows.push({id:c.id,name:c.name,symbol:(c.symbol||'').toUpperCase(),mint:r.mint,price:c.current_price,mcapRank:c.market_cap_rank,
   solanaValue:c.market_cap>0?Math.min(r.supply*c.current_price,c.market_cap):r.supply*c.current_price,cat:stables.has(c.id)?'stable':rwa.has(c.id)?'rwa':memes.has(c.id)?'meme':'other',
   grade:r.grade,points:r.points,mint_:eff(r.mintAuthority),freeze:eff(r.freezeAuthority),delegate:eff(r.permanentDelegate)||null,
   liqUsd:r.liquidity.measuredUsd,keyUsd:r.liquidity.keyUsd,keyShare:r.liquidity.keyShare});
  await new Promise(z=>setTimeout(z,1500));
 }
 rows.sort((a,b)=>b.solanaValue-a.solanaValue);
 const single=x=>x.mint_==='key'||x.freeze==='key'||x.delegate==='key';
 const sum=(a,f)=>a.reduce((s,x)=>s+f(x),0),grades={};for(const x of rows)grades[x.grade]=(grades[x.grade]||0)+1;
 const liq=sum(rows,x=>x.liqUsd),key=sum(rows,x=>x.keyUsd);
 const ns=rows.filter(x=>x.cat!=='stable'&&x.cat!=='rwa'),st=rows.filter(x=>x.cat==='stable'||x.cat==='rwa'),nsLiq=sum(ns,x=>x.liqUsd),nsKey=sum(ns,x=>x.keyUsd);
 const summary={date:new Date().toISOString().slice(0,10),tokens:rows.length,solanaValue:sum(rows,x=>x.solanaValue),
  singleKeyValue:sum(rows.filter(single),x=>x.solanaValue),singleKeyTokens:rows.filter(single).length,
  liquidityUsd:liq,liquidityKeyUsd:key,liquidityKeyShare:liq?Math.round(key/liq*1000)/10:0,grades,
  ex:{tokens:ns.length,solanaValue:sum(ns,x=>x.solanaValue),singleKeyValue:sum(ns.filter(single),x=>x.solanaValue),singleKeyTokens:ns.filter(single).length,liquidityUsd:nsLiq,liquidityKeyUsd:nsKey,liquidityKeyShare:nsLiq?Math.round(nsKey/nsLiq*1000)/10:0},
  stable:{tokens:st.length,solanaValue:sum(st,x=>x.solanaValue),singleKeyValue:sum(st.filter(single),x=>x.solanaValue)}};
 const histFile=nodePath.join(dir,'qindex-history.json');let history=[];try{history=JSON.parse(nodeFs.readFileSync(histFile,'utf8'));}catch{}
 history=history.filter(h=>h.date!==summary.date);history.push(summary);history=history.slice(-365);
 const out={updatedAt:new Date().toISOString(),source:'CoinGecko API + Solana mainnet',summary,history,rows};
 nodeFs.writeFileSync(nodePath.join(dir,'qindex.json.tmp'),JSON.stringify(out));nodeFs.renameSync(nodePath.join(dir,'qindex.json.tmp'),nodePath.join(dir,'qindex.json'));
 nodeFs.writeFileSync(histFile,JSON.stringify(history));
 return out;
}
export function startIndex(rpc,dir,size=100){
 try{IDX=JSON.parse(nodeFs.readFileSync(nodePath.join(dir,'qindex.json'),'utf8'));}catch{}
 const due=()=>!IDX||Date.now()-Date.parse(IDX.updatedAt)>23*3600_000;
 const tick=async()=>{if(idxRunning||!due())return;idxRunning=true;const t=Date.now();
  try{IDX=await buildIndex(rpc,dir,size);console.log('qindex',IDX.rows.length,'tokens in',Math.round((Date.now()-t)/1000),'s');}catch(e){console.error('qindex',e.message);}finally{idxRunning=false;}};
 setTimeout(tick,30_000);setInterval(tick,3600_000);
}

// Exported for tests.
export {who,programAuth,grade};
