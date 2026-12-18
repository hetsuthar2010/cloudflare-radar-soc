const $ = (id) => document.getElementById(id);
const REFRESH_MS = 5 * 60 * 1000;
let map, mapLayers = [];
const centers = {
  US:[39.8,-98.6],CA:[56,-106],MX:[23,-102],BR:[-10,-52],AR:[-34,-64],GB:[55,-3],FR:[46,2],DE:[51,10],NL:[52,5],BE:[50.5,4.5],
  RU:[60,100],CN:[35,103],IN:[22,79],JP:[36,138],KR:[36,128],SG:[1.35,103.8],ID:[-2,118],AU:[-25,134],NZ:[-41,174],ZA:[-29,24],
  NG:[9,8],EG:[26,30],TR:[39,35],UA:[49,32],PL:[52,19],IT:[42.5,12.5],ES:[40,-4],SE:[62,15],CH:[47,8],IE:[53,-8],
  VN:[16,108],TH:[15,101],PH:[13,122],PK:[30,70],BD:[24,90],SA:[24,45],AE:[24,54],IL:[31,35],CO:[4,-72],CL:[-30,-71],PE:[-9,-75]
};
function initMap(){
  map = L.map("world-map",{zoomControl:true,scrollWheelZoom:false,worldCopyJump:true}).setView([20,5],2);
  L.tileLayer("https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png",{
    attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>',
    subdomains:"abcd",maxZoom:8
  }).addTo(map);
}
function clearMap(){mapLayers.forEach(layer=>map.removeLayer(layer));mapLayers=[];}
function addRoutes(rows,color,weight){
  rows.forEach(row=>{
    const a=centers[row.originCode], b=centers[row.targetCode];
    if(!a||!b)return;
    const line=L.polyline([a,b],{color,weight,opacity:.72,dashArray:"5 7"}).addTo(map);
    const start=L.circleMarker(a,{radius:4,color,weight:1,fillOpacity:.9}).bindTooltip(`${escapeHtml(row.origin)} → ${escapeHtml(row.target)} · ${row.value.toFixed(2)}%`).addTo(map);
    const end=L.circleMarker(b,{radius:3,color,weight:1,fillOpacity:.8}).addTo(map);
    mapLayers.push(line,start,end);
  });
}
function escapeHtml(value){return String(value).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function renderTable(id,rows){
  const el=$(id);
  if(!rows?.length){el.innerHTML='<tr><td colspan="4" class="empty">No rows returned for this window.</td></tr>';return;}
  el.innerHTML=rows.slice(0,10).map((r,i)=>`<tr><td>${String(r.rank||i+1).padStart(2,"0")}</td><td><span class="country"><span class="flag">${flag(r.originCode)}</span>${escapeHtml(r.origin)}</span></td><td><span class="country"><span class="flag">${flag(r.targetCode)}</span>${escapeHtml(r.target)}</span></td><td class="share">${Number(r.value).toFixed(2)}%</td></tr>`).join("");
}
function flag(code){return /^[A-Z]{2}$/.test(code||"")?String.fromCodePoint(...[...code].map(c=>127397+c.charCodeAt(0))):"◌";}
function renderBars(id,items,purple=false){
  const el=$(id);
  if(!items?.length){el.innerHTML='<div class="empty">No distribution data returned.</div>';return;}
  const max=Math.max(...items.map(x=>x.value),0.0001);
  el.innerHTML=items.slice(0,7).map(x=>`<div class="bar-row"><span>${escapeHtml(x.name.replaceAll("_"," "))}</span><div class="bar-track"><div class="bar-fill ${purple?"purple-fill":""}" style="width:${Math.max(1,x.value/max*100)}%"></div></div><span class="bar-num">${x.value.toFixed(1)}%</span></div>`).join("");
}
function formatTime(value){
  if(!value)return "Provider timestamp unavailable";
  const date=new Date(value);
  return Number.isNaN(date.getTime())?"Provider timestamp unavailable":date.toLocaleString();
}
function setStatus(data){
  const state=data.status==="healthy"?"ONLINE":data.status==="partial"?"PARTIAL":"ERROR";
  $("feed-status").textContent=state;
  $("feed-status").style.color=data.status==="healthy"?"var(--green)":data.status==="partial"?"#f2bd62":"#ff7373";
  $("source-state").textContent=state;
  $("updated-at").textContent=data.lastUpdated?`Provider updated ${formatTime(data.lastUpdated)}`:"Provider timestamp unavailable";
  $("last-check").textContent=`Last check ${new Date().toLocaleTimeString()}`;
}
async function refresh(){
  const btn=$("refresh");btn.disabled=true;btn.innerHTML="↻ <span>Updating…</span>";
  try{
    const response=await fetch("/api/dashboard",{cache:"no-store"});
    const data=await response.json();
    if(!response.ok)throw new Error(data.message||"Dashboard API request failed");
    $("l3-count").textContent=data.attacks.layer3.length;
    $("l7-count").textContent=data.attacks.layer7.length;
    $("protocol-count").textContent=data.protocols.length;
    setStatus(data);
    renderTable("l3-table",data.attacks.layer3);
    renderTable("l7-table",data.attacks.layer7);
    renderBars("protocol-chart",data.protocols,false);
    renderBars("mitigation-chart",data.mitigations,true);
    clearMap();addRoutes(data.attacks.layer3,"#35c6e8",2);addRoutes(data.attacks.layer7,"#a78bfa",2);
    if(data.errors&&Object.keys(data.errors).length){
      const details=Object.entries(data.errors).map(([k,v])=>`${k}: ${v}`).join(" | ");
      $("feed-status").title=details;
    }
  }catch(error){
    $("feed-status").textContent="UNAVAILABLE";$("feed-status").style.color="#ff7373";
    $("source-state").textContent="ERROR";
    $("updated-at").textContent=error.message;
    $("last-check").textContent=`Last check ${new Date().toLocaleTimeString()}`;
    console.error(error);
  }finally{
    btn.disabled=false;btn.innerHTML="↻ <span>Refresh</span>";
  }
}
initMap();
$("refresh").addEventListener("click",refresh);
refresh();
setInterval(refresh,REFRESH_MS);
window.addEventListener("resize",()=>map.invalidateSize());
