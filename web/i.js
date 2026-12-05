// QRAFT Quantum Exposure Index page. Reads /api/qday/index (built once a day on the server).
'use strict';
const $=s=>document.querySelector(s),esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const big=n=>n>=1e9?'$'+(n/1e9).toFixed(2)+'B':n>=1e6?'$'+(n/1e6).toFixed(1)+'M':n>=1e3?'$'+(n/1e3).toFixed(0)+'K':'$'+Math.round(n);
const K={none:['Revoked','ok'],key:['1 key','bad'],multisig:['Multisig','mid'],pda:['Program','mid'],unknown:['?','mid']};
const kb=k=>{const [t,c]=K[k]||K.unknown;return `<span class="sc-tag ${c}">${t}</span>`;};
let data=null,filter='all';
function rows(){
 const list=data.rows.filter(r=>filter==='all'||r.cat===filter);
 $('#stable-note').hidden=filter!=='stable'&&filter!=='rwa';
 $('#rows').innerHTML=list.map((r,i)=>`<tr><td>${i+1}</td><td><b>${esc(r.symbol)}</b><br><small>${esc(r.name)}</small></td><td>${big(r.solanaValue)}</td><td><span class="qi-g g-${esc(r.grade)}">${esc(r.grade)}</span></td><td>${kb(r.mint_)} ${kb(r.freeze)}${r.delegate?' '+kb(r.delegate)+'<br><small>permanent delegate</small>':''}</td><td>${r.liqUsd?Math.round(r.keyShare)+'% <small>of '+big(r.liqUsd)+'</small>':'<small>no pools measured</small>'}</td><td><a class="qi-scan" href="/qday/scan?mint=${encodeURIComponent(r.mint)}">Scan →</a></td></tr>`).join('')||'<tr><td colspan="7" class="empty">No tokens in this group.</td></tr>';
}
function trend(h){
 if(h.length<2){$('#trend').innerHTML='<p class="muted">Day 1 of the index. The trend appears from tomorrow.</p>';return;}
 const W=1000,H=120,xs=i=>20+i*(W-40)/(h.length-1),val=x=>(x.ex||x).liquidityKeyShare,max=Math.max(...h.map(val),1);
 const pts=h.map((x,i)=>`${xs(i)},${H-15-(val(x)/max)*(H-35)}`).join(' ');
 $('#trend').innerHTML=`<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><polyline points="${pts}" fill="none" stroke="#ff5d7a" stroke-width="3" vector-effect="non-scaling-stroke"/></svg><p class="muted">Share of liquidity one signature can pull, ${esc(h[0].date)} → ${esc(h[h.length-1].date)}: ${val(h[0])}% → ${val(h[h.length-1])}%.</p>`;
}
async function load(){
 try{const r=await fetch('/api/qday/index');const v=await r.json();if(!r.ok)throw Error(v.error||'Index unavailable');data=v;
  const s=v.summary;$('#out').hidden=false;
  $('#status').textContent=`${s.tokens} tokens · updated ${new Date(v.updatedAt).toLocaleString()} · Data by CoinGecko API`;
  const x=s.ex||s;
  $('#h-value').textContent=big(x.singleKeyValue);
  $('#h-value-note').textContent=`${x.singleKeyTokens} of ${x.tokens} crypto-native tokens (${big(x.singleKeyValue)} of ${big(x.solanaValue)} on Solana) can be minted, frozen or seized by one Ed25519 key.`+(s.stable?` Stablecoins and tokenized assets add ${big(s.stable.singleKeyValue)}, controlled by their issuers by design.`:'');
  $('#h-liq').textContent=x.liquidityKeyShare+'%';
  $('#h-liq-note').textContent=`${big(x.liquidityKeyUsd)} of ${big(x.liquidityUsd)} measured liquidity of crypto-native tokens can be withdrawn with a single Ed25519 signature.`;
  $('#grades').innerHTML=['A','B','C','D','E','F'].map(g=>`<span class="qi-g g-${g}" style="width:auto">${g}<small>${s.grades[g]||0}</small></span>`).join('');
  $('#h-count').textContent=`${s.tokens} tokens graded A (nothing on one key) to F.`;
  trend(v.history||[]);rows();
 }catch(e){$('#status').textContent=e.message;setTimeout(load,60000);}
}
$('#filter').addEventListener('click',e=>{const a=e.target.closest('a[data-f]');if(!a)return;filter=a.dataset.f;for(const x of document.querySelectorAll('#filter a'))x.classList.toggle('on',x===a);rows();});
load();
