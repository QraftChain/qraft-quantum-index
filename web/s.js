// QRAFT Quantum Scanner page. Calls /api/qday/scan and renders the report.
'use strict';
const $=s=>document.querySelector(s),esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const usd=n=>n==null?'–':'$'+Number(n).toLocaleString('en-US',{maximumFractionDigits:n<100?2:0});
const pct=n=>(Math.round(n*10)/10).toLocaleString('en-US')+'%';
const short=a=>a?a.slice(0,4)+'…'+a.slice(-4):'';
const KIND={none:['Nobody','ok','Revoked'],key:['One Ed25519 key','bad',''],multisig:['Multisig','mid','Each signer is an Ed25519 key'],pda:['A program (PDA)','mid','Often a multisig; its signers use Ed25519 keys'],unknown:['Unknown','mid','']};
// A program whose upgrade chain ends at one Ed25519 key is shown as that key's risk.
const kindOf=k=>k.kind==='pda'&&k.controller==='key'?['A program one key can upgrade','bad','Its upgrade authority is one Ed25519 key']:k.kind==='pda'&&k.controller==='none'?['An immutable program','mid','Cannot be upgraded; follows its own rules']:k.kind==='pda'&&k.controller==='multisig'?['A program run by a multisig','mid','Upgradeable by a multisig; signers use Ed25519 keys']:(KIND[k.kind]||KIND.unknown);
function kind(el,k,naText){
 if(!k){el.className='sc-k ok';el.innerHTML=esc(naText||'None');return;}
 const [t,c,sub]=kindOf(k);el.className='sc-k '+c;
 el.innerHTML=esc(t)+'<small>'+esc(k.address?short(k.address)+(sub?' · '+sub:''):sub)+'</small>';
}
const tag=k=>{const [t,c]=kindOf(k);return `<span class="sc-tag ${c}">${esc(t)}</span>`;};
const msgs=['Reading the token mint…','Finding its pools…','Tracing LP holders and positions…','Checking who can upgrade each program…','Almost there…'];
async function run(addr){
 const btn=$('#go');btn.disabled=true;let i=0;btn.textContent='Scanning…';const note=$('.qd-note');note.style.color='';
 const tick=setInterval(()=>{note.textContent=msgs[Math.min(++i,msgs.length-1)];},4000);note.textContent=msgs[0];
 try{const r=await fetch('/api/qday/scan?mint='+encodeURIComponent(addr));const v=await r.json();if(!r.ok)throw Error(v.error||'Scan failed');
  $('#out').hidden=false;
  const g=$('#grade');g.textContent=v.grade;g.className='sc-grade g-'+v.grade;
  $('#name').textContent=(v.name&&v.name!==v.symbol?v.name+' · ':'')+v.symbol;$('#mint').textContent=v.mint+' · '+v.tokenProgram;
  $('#notes').innerHTML=v.notes.length?v.notes.map(n=>`<li>${esc(n)}</li>`).join(''):'<li>Nothing in this token hangs on a single key beyond the network itself.</li>';
  kind($('#k-mint'),v.mintAuthority);kind($('#k-freeze'),v.freezeAuthority);
  kind($('#k-pd'),v.permanentDelegate,v.tokenProgram==='Token-2022'?'None':'Not possible (SPL Token)');
  const L=v.liquidity;
  $('#bar').innerHTML=L.measuredUsd?`<i class="k" style="width:${L.keyShare}%"></i><i class="p" style="width:${L.programShare}%"></i><i class="l" style="width:${L.lockedShare}%"></i>`:'';
  $('#l-key').textContent=L.measuredUsd?pct(L.keyShare)+' · '+usd(L.keyUsd):'–';$('#l-prog').textContent=L.measuredUsd?pct(L.programShare):'–';$('#l-lock').textContent=L.measuredUsd?pct(L.lockedShare):'–';
  $('#liq-note').textContent=v.pools.length?`${usd(L.measuredUsd)} measured across the ${v.pools.length} largest pool${v.pools.length>1?'s':''} (${usd(L.totalUsd)} total).`:'No pools with liquidity found.';
  $('#pools').innerHTML=v.pools.map(p=>`<tr><td><b>${esc(p.dex)}</b><br><code>${esc(short(p.address))}</code></td><td>${usd(p.usd)}</td><td>${p.split?pct(p.split.key*100)+(p.split.approx?' <small class="muted">approx.</small>':''):'<span class="muted">not measured</span>'}</td><td>${tag(p.upgrade)}</td></tr>`).join('')||'<tr><td colspan="4" class="empty">No pools found.</td></tr>';
  $('#holders').innerHTML=v.holders?`The 10 largest holders that are plain wallets own <b>${pct(v.holders.top10WalletShare)}</b> of the supply, each behind one Ed25519 key. Across the top 20: <b>${pct(v.holders.top20WalletShare)}</b>.`:'Holder data was too slow to load for this token.';
  const text=`$${v.symbol} scored ${v.grade} on the QRAFT Quantum Scanner.\n\n${L.measuredUsd?pct(L.keyShare)+' of its liquidity can be pulled with one Ed25519 signature.\n\n':''}Scan any Solana token:`;
  $('#share').href='https://x.com/intent/tweet?text='+encodeURIComponent(text)+'&url='+encodeURIComponent('https://qraftchain.com/qday/scan?mint='+v.mint);
  history.replaceState(null,'','/qday/scan?mint='+encodeURIComponent(v.mint));
  note.textContent='Scanned '+new Date(v.scannedAt).toLocaleTimeString()+'. Public on-chain data only.';
  $('#out').scrollIntoView({behavior:'smooth',block:'start'});
 }catch(e){note.textContent=e.message;note.style.color='#ffb3c2';}
 finally{clearInterval(tick);btn.disabled=false;btn.textContent='Scan token';}
}
$('#f').addEventListener('submit',e=>{e.preventDefault();const a=$('#addr').value.trim();if(a)run(a);});
const pre=new URLSearchParams(location.search).get('mint');if(pre){$('#addr').value=pre;run(pre);}
