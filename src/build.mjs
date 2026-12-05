// Build the index once and write out/qindex.json.  Usage: SOLANA_RPC=https://... node src/build.mjs [size]
import {Connection} from '@solana/web3.js';import fs from 'node:fs';import {startIndex,indexData} from './index.mjs';
const rpc=new Connection(process.env.SOLANA_RPC||'https://api.mainnet-beta.solana.com','confirmed');
fs.mkdirSync('out',{recursive:true});startIndex(rpc,'out',Number(process.argv[2]||100));
const t=setInterval(()=>{const v=indexData();if(v){console.log(JSON.stringify(v.summary,null,1));clearInterval(t);process.exit(0);}},5000);
