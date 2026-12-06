// Offline tests: a fixed set of fake accounts stands in for the RPC, so results never depend on the network.
import test from "node:test";
import assert from "node:assert/strict";
import {Keypair,PublicKey} from "@solana/web3.js";
import {who,programAuth,grade} from "../src/index.mjs";

const UPGRADEABLE=new PublicKey("BPFLoaderUpgradeab1e11111111111111111111111");
const SYSTEM=new PublicKey("11111111111111111111111111111111");
const SQUADS=new PublicKey("SQDS4ep65T869zMMBKyuUq6aD6EgTu8psMjkvj52pCf");
const LOADER2=new PublicKey("BPFLoader2111111111111111111111111111111111");

function world(){
 const accounts=new Map(),calls={n:0};
 const put=(key,info)=>accounts.set(key.toBase58(),info);
 const rpc={async getAccountInfo(key,opts){calls.n++;const a=accounts.get(key.toBase58())||null;
  if(a&&opts?.dataSlice)return {...a,data:a.data.subarray(opts.dataSlice.offset,opts.dataSlice.offset+opts.dataSlice.length)};return a;}};
 // An upgradeable program; authority = null means frozen.
 const program=authority=>{const id=Keypair.generate().publicKey,pd=Keypair.generate().publicKey;
  const pdata=Buffer.alloc(45);if(authority){pdata[12]=1;authority.toBuffer().copy(pdata,13);}
  const acc=Buffer.alloc(36);acc.writeUInt32LE(2,0);pd.toBuffer().copy(acc,4);
  put(id,{owner:UPGRADEABLE,executable:true,data:acc});put(pd,{owner:UPGRADEABLE,executable:false,data:pdata});return id;};
 const pda=(owner,seed="x")=>{const k=PublicKey.findProgramAddressSync([Buffer.from(seed)],Keypair.generate().publicKey)[0];put(k,{owner,executable:false,data:Buffer.alloc(8)});return k;};
 return {rpc,put,program,pda,calls};
}

test("a wallet is one key",async()=>{
 const w=world(),k=Keypair.generate().publicKey;w.put(k,{owner:SYSTEM,executable:false,data:Buffer.alloc(0)});
 assert.deepEqual(await who(w.rpc,k),{kind:"key",address:k.toBase58()});
});
test("no authority is revoked",async()=>{assert.deepEqual(await who(world().rpc,null),{kind:"none"});});
test("a Squads account is a multisig",async()=>{
 const w=world(),m=w.pda(SQUADS);assert.equal((await who(w.rpc,m)).kind,"multisig");
});
test("a program upgradeable by one key resolves to that key",async()=>{
 const w=world(),owner=Keypair.generate().publicKey,prog=w.program(owner);
 const r=await who(w.rpc,prog);
 assert.equal(r.kind,"pda");assert.equal(r.controller,"key");assert.equal(r.via,prog.toBase58());
});
test("an account owned by such a program also resolves to the key",async()=>{
 const w=world(),prog=w.program(Keypair.generate().publicKey),state=w.pda(prog);
 const r=await who(w.rpc,state);assert.equal(r.controller,"key");assert.equal(r.via,prog.toBase58());
});
test("a frozen program is not a key",async()=>{
 const w=world(),prog=w.program(null);assert.equal((await who(w.rpc,prog)).controller,"none");
});
test("a non-upgradeable loader program is not a key",async()=>{
 const w=world(),id=Keypair.generate().publicKey;w.put(id,{owner:LOADER2,executable:true,data:Buffer.alloc(0)});
 assert.equal((await who(w.rpc,id)).controller,"none");
});
test("a program run by a multisig resolves to the multisig",async()=>{
 const w=world(),ms=w.pda(SQUADS),prog=w.program(ms);assert.equal((await who(w.rpc,prog)).controller,"multisig");
});
test("chains are followed through programs",async()=>{
 const w=world(),key=Keypair.generate().publicKey,inner=w.program(key),outer=w.program(w.pda(inner,"auth"));
 assert.equal((await who(w.rpc,outer)).controller,"key");
});
test("a system-owned PDA has no known controller",async()=>{
 const w=world(),k=w.pda(SYSTEM);const r=await who(w.rpc,k);assert.equal(r.kind,"pda");assert.equal(r.controller,undefined);
});
test("depth is bounded",async()=>{
 const w=world();let auth=Keypair.generate().publicKey;for(let i=0;i<8;i++)auth=w.program(w.pda(auth,"a"+i));
 const before=w.calls.n;await who(w.rpc,auth);assert.ok(w.calls.n-before<20,"stops after a few levels");
});
test("programAuth reads the upgrade authority",async()=>{
 const w=world(),key=Keypair.generate().publicKey;w.put(key,{owner:SYSTEM,executable:false,data:Buffer.alloc(0)});
 assert.equal((await programAuth(w.rpc,w.program(key).toBase58())).kind,"key");
 assert.equal((await programAuth(w.rpc,w.program(null).toBase58())).kind,"none");
});

const base=over=>({mintAuthority:{kind:"none"},freezeAuthority:{kind:"none"},permanentDelegate:null,transferHook:null,pools:[],liquidity:{keyShare:0},...over});
test("fully revoked token with no single-key liquidity grades A",()=>{assert.equal(grade(base()).grade,"A");});
test("a single-key chain is graded like a key",()=>{
 const direct=grade(base({mintAuthority:{kind:"key"}})),chain=grade(base({mintAuthority:{kind:"pda",controller:"key"}}));
 assert.equal(chain.points,direct.points);assert.match(chain.notes[0],/through a program that one Ed25519 key can upgrade/);
});
test("a program that is not a single-key chain stays lower risk",()=>{
 assert.ok(grade(base({mintAuthority:{kind:"pda",controller:"multisig"}})).points<grade(base({mintAuthority:{kind:"key"}})).points);
});
test("pool programs follow the same rule",()=>{
 const r=grade(base({pools:[{upgrade:{kind:"pda",controller:"key"}}]}));
 assert.ok(r.notes.some(n=>/rewritten by one Ed25519 key, directly or through another program/.test(n)));
});
test("liquidity one signature can pull raises the grade",()=>{
 assert.ok(grade(base({liquidity:{keyShare:60}})).points>grade(base({liquidity:{keyShare:0}})).points);
});
