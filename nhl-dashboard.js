(()=>{'use strict';
const G=window.MARKET_GUARDS,$=s=>document.querySelector(s),PROPS=['goals','assists','points','shots','saves'];
const MARKET_OPTIONS=[['moneyline','Moneyline'],['spread','Puck Line'],['total','Game Total'],['goals','Goals'],['assists','Assists'],['points','Points'],['shots','Shots on Goal'],['saves','Goalie Saves']],PREF_KEY='nhlSelectedMarkets';
let selectedMarkets=new Set(MARKET_OPTIONS.map(([kind])=>kind));
try{const saved=JSON.parse(localStorage.getItem(PREF_KEY));if(Array.isArray(saved))selectedMarkets=new Set(saved.filter(kind=>MARKET_OPTIONS.some(([key])=>key===kind)))}catch{}
let lineMode='both',selectedDate=window.DASHBOARD_UI?.get('nhl','date','all')||'all';
try{const saved=localStorage.getItem('nhlLineMode');if(['standard','alt','both'].includes(saved))lineMode=saved}catch{}
let markets=[],context=null,propCoverage=null,legs=2,lastLoaded=0,lastStatus='',snapshotAt='',loadSequence=0,modelCache=new Map(),modelTick=0;
function dateKey(time){const d=new Date(time);return Number.isFinite(+d)?d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'):''}
function dateMatches(m){return window.SLATE_UI?window.SLATE_UI.matches('nhl',m):selectedDate==='all'||dateKey(m.game_time)===selectedDate}
function lineMatches(m){return window.NHL_ALT_LINES?.matches?.(m,lineMode)??(lineMode!=='alt')}
function enabled(m){return selectedMarkets.has(m.kind)&&dateMatches(m)&&lineMatches(m)}
function controls(){
 const host=$('#nhlMarketFilters');if(!host||!host.querySelectorAll)return;
 const active=window.__ACTIVE_SPORT==='nhl';host.hidden=!active;host.style.display=active?'':'none';
 for(const button of host.querySelectorAll('[data-nhl-market]')){
  const kind=button.dataset.nhlMarket,selected=selectedMarkets.has(kind),available=markets.some(m=>m.kind===kind&&dateMatches(m)&&lineMatches(m)&&m.game_status==='pre'&&G.pregame(m)&&G.quote(m)!==null);
  button.classList.toggle('active',selected);button.setAttribute('aria-pressed',String(selected));
  button.disabled=!!lastLoaded&&!available;
  button.title=button.disabled?'No current quotes for this market':kind==='saves'?'Goalie saves are market-only until starter and usage data are verified':'';
 }
 const note=host.querySelector('#nhlMarketNote');if(note)note.textContent=!selectedMarkets.size?'Select at least one market.':lastLoaded&&lineMode!=='standard'&&!G.fresh({updated_at:snapshotAt},.5)?'ALT picks paused: quotes are older than 30 minutes. Refresh markets.':'Unavailable markets are disabled. Saves remain market-only until starter data is verified.';
 const lines=host.querySelector('#nhlLinesSelect');if(lines)lines.value=lineMode;
 const dates=host.querySelector('#nhlDateSelect');if(dates){
  const keys=[...new Set(markets.filter(m=>m.game_status==='pre'&&G.pregame(m)).map(m=>dateKey(m.game_time)).filter(Boolean))].sort();
  if(selectedDate!=='all'&&!keys.includes(selectedDate))keys.push(selectedDate);keys.sort();
  const today=dateKey(Date.now()),html='<option value="all">All dates</option>'+keys.map(key=>{const d=new Date(key+'T12:00:00');return '<option value="'+key+'">'+(key===today?'Today · ':'')+G.esc(d.toLocaleDateString(undefined,{month:'short',day:'numeric'}))+'</option>'}).join('');
  if(dates.innerHTML!==html)dates.innerHTML=html;dates.value=selectedDate;
 }
}
function setLineMode(mode){if(!['standard','alt','both'].includes(mode))return;lineMode=mode;try{localStorage.setItem('nhlLineMode',mode)}catch{}render();window.COMPACT_UI?.refresh?.()}
function setDate(date){if(date!=='all'&&(!/^\d{4}-\d{2}-\d{2}$/.test(date)||dateKey(date+'T12:00:00')!==date))return;selectedDate=date;window.DASHBOARD_UI?.put('nhl','date',date);render();window.COMPACT_UI?.refresh?.()}
function setMarkets(kinds){selectedMarkets=new Set(Array.from(kinds||[]).filter(kind=>MARKET_OPTIONS.some(([key])=>key===kind)));try{localStorage.setItem(PREF_KEY,JSON.stringify([...selectedMarkets]))}catch{}controls();render();window.COMPACT_UI?.refresh?.()}
function mountControls(){const host=$('#nhlMarketFilters');if(!host?.addEventListener)return;const main=$('main'),pick=$('#pickOfDay');const panel=$('#parlayControls');if(panel?.prepend)panel.prepend(host);host.addEventListener('click',event=>{const button=event.target.closest?.('[data-nhl-market]');if(!button||button.disabled||window.__ACTIVE_SPORT!=='nhl')return;const next=new Set(selectedMarkets),kind=button.dataset.nhlMarket;next.has(kind)?next.delete(kind):next.add(kind);setMarkets(next)});host.addEventListener('change',event=>{if(window.__ACTIVE_SPORT!=='nhl')return;if(event.target.id==='nhlLinesSelect')setLineMode(event.target.value);if(event.target.id==='nhlDateSelect')setDate(event.target.value)});controls()}
function eligible(m,dataOnly=false){if(!dataOnly&&window.PICK_QUALITY&&!window.PICK_QUALITY.assess('nhl',m,model(m)||{}).pass)return false;const prop=PROPS.includes(m.kind),ask=G.quote(m);return ['moneyline','spread','total',...PROPS].includes(m.kind)&&(!prop||m.player_verified===true)&&m.game_status==='pre'&&G.pregame(m)&&!!m.game_id&&ask!==null&&(m.referenceOnly&&!prop||(Number.isFinite(m.yes_bid)&&m.yes_bid>0&&m.yes_bid<=ask&&Number.isFinite(m.spread)&&m.spread>=0&&m.spread<=(prop?.10:.08)&&Number(m.volume)>=(prop?25:100)))&&ask>=(prop?.10:.35)&&ask<=.85}
function quality(m){return Math.round(Math.max(0,Math.min(99,65+Math.min(20,Math.log10((+m.volume||0)+1)*4)-(+m.spread||0)*180)))}
function fresh(){return !!lastLoaded&&G.fresh({updated_at:snapshotAt},2)}
function model(m){const tick=Math.floor(Date.now()/30000);if(tick!==modelTick){modelTick=tick;modelCache.clear()}if(!modelCache.has(m))modelCache.set(m,window.NHL_MODEL?.estimate?.(m,context)||null);const f=modelCache.get(m);return f?(window.PICK_QUALITY?.forecast('nhl',m,f)||f):null}
function propValue(m,f){return f?.modelP!=null&&f.modelP>G.quote(m)}
function score(m){if(window.PICK_QUALITY)return window.PICK_QUALITY.assess('nhl',m,model(m)||{}).rank;const f=model(m),base=f?.modelP!=null?f.modelP*70+quality(m)*.3:quality(m)*.6;if(f?.modelP==null)return base;const coverage=Math.max(0,Math.min(1,Number.isFinite(f.coverage)?f.coverage:.5));return base+200*(f.modelP-G.quote(m))*coverage}
function ranked(rows){return rows.sort((a,b)=>score(b)-score(a)||(+b.volume||0)-(+a.volume||0)||String(a.selection_id).localeCompare(String(b.selection_id)))}
function altQualified(m,f){if(m.isAltLine&&!G.fresh({updated_at:snapshotAt},(window.NHL_ALT_LINES?.policy?.maxQuoteAgeMinutes||30)/60))return false;return window.NHL_ALT_LINES?.qualifies?.(m,f)??!m.isAltLine}
function emptyReason(games){
 if(lineMode==='alt'&&!G.fresh({updated_at:snapshotAt},(window.NHL_ALT_LINES?.policy?.maxQuoteAgeMinutes||30)/60))return 'ALT prices expired · Waiting for fresh NHL quotes. Refresh reloads the latest published prices.';
 if(games.length)return 'Only '+games.length+' of '+legs+' games qualify · '+(games.length===1?'Not enough distinct games for a parlay. The ML of the Day is evaluated separately.':'Try fewer legs.');
 const available=markets.some(m=>enabled(m)&&m.game_status==='pre'&&G.pregame(m));
 return lineMode==='alt'?(available?'No ALT lines meet quality checks for these markets and date · Pass.':'No ALT lines available for these markets and date · Pass.'):'No qualifying NHL picks in selected markets · Pass.';
}
function pool(){if(!fresh())return [];return ranked(markets.filter(m=>enabled(m)&&eligible(m)).filter(m=>{const f=model(m);return altQualified(m,f)&&(!f||f.modelP>=.4&&f.modelP<=.9&&(!PROPS.includes(m.kind)||propValue(m,f)))}))}
function propPool(){if(!fresh())return [];return ranked(markets.filter(m=>enabled(m)&&PROPS.includes(m.kind)&&eligible(m)).filter(m=>{const f=model(m);return altQualified(m,f)&&(!f||f.modelP>=.15&&f.modelP<=.9&&propValue(m,f))}))}
function media(m){return window.SPORT_MEDIA?.nhl?.(m)||''}
function note(m){const f=model(m);if(!f)return 'Market only · No independent estimate'+(m.kind==='saves'?' · Starter unconfirmed':'');const projection=f.projectedLine!=null?' · Proj. '+f.projectedLine.toFixed(1):f.projectedAway!=null?' · Proj. '+f.projectedAway.toFixed(1)+'–'+f.projectedHome.toFixed(1):'';return 'Experimental estimate '+Math.round(f.modelP*100)+'%'+projection+(m.player?' · If playing':' · Goalies unconfirmed')}
function row(m,i){return '<div class="leg sport-visual-leg" data-caesars-id="'+(window.CAESARS_COMPARE?.register('nhl',m)||'')+'" data-event-time="'+G.esc(m.game_time)+'" data-alt-line="'+(m.isAltLine?'true':'false')+'" data-matchup="'+G.esc(m.game_label)+'">'+media(m)+'<div class="sport-visual-copy"><div class="leg-title">'+(i!=null?(i+1)+'. ':'')+G.esc(m.label)+'</div><div class="leg-sub">'+G.esc(m.game_label)+' · '+G.esc(note(m))+(m.season_type===1?' · Preseason':'')+'</div></div><div class="leg-quote">'+(window.PICK_QUALITY?window.PICK_QUALITY.quoteLabel('nhl',m):'Kalshi '+Math.round(G.quote(m)*100)+'¢')+'</div></div>'}
function card(rows){const odds=window.PICK_QUALITY?window.PICK_QUALITY.estimateOdds('nhl',rows):G.estOdds(rows),fmt=o=>o>0?'+'+o:String(o),modeled=rows.filter(m=>model(m)),all=modeled.length===rows.length;return '<article class="parlay-card"><div class="parlay-top"><div><span class="grade">'+(modeled.length?'EXPERIMENTAL':'MARKET ONLY')+'</span><h3 class="parlay-name">NHL '+rows.length+'-Leg Parlay</h3></div><div class="odds-wrap"><span class="odds-label">Price est.</span><div class="odds">'+(odds===null?'—':fmt(odds))+'</div></div></div><p class="summary">'+(modeled.length?'Independent NHL stats projections; experimental and unvalidated. '+(all?'':'Some legs use market quotes only. '):'Market quotes only. No independent estimate. ')+'One leg per game. Price estimate combines displayed quotes, excludes fees and may differ from your book.'+(rows.some(m=>m.player)?' Confirm player participation.':'')+(rows.some(m=>m.season_type===1)?' Preseason: confirm lineups.':'')+'</p><p class="quality-market-row">'+window.MARKET_GUARDS.esc([...new Set(rows.flatMap(m=>window.PICK_QUALITY?.assess('nhl',m,model(m)||{}).warnings||[]))].join(' · '))+'</p><div class="legs">'+rows.map(row).join('')+'</div><div class="card-footer"><span>'+(modeled.length?'Experimental model · '+modeled.length+'/'+rows.length+' legs covered':'Quote quality '+Math.round(rows.reduce((v,m)=>v+quality(m),0)/rows.length)+'/100 · Not win chance')+'</span><span>Distinct matchups</span></div></article>'}
function propsCard(){const seen=new Set(),rows=propPool().filter(m=>{if(seen.has(m.player_id))return false;seen.add(m.player_id);return true}).slice(0,4);if(!rows.length)return '<div class="empty secondary-props-empty">'+G.esc(propCoverage?.status==='not_listed'?'The source has no open NHL player props. They will appear after the source lists them and verification passes.':propCoverage?.status==='unmatched'?'NHL props are listed, but player, schedule or contract verification is pending.':'No qualifying NHL player props in selected markets · Pass.')+'</div>';return '<article class="parlay-card player-props-card"><div class="parlay-top"><div><span class="grade">PLAYER PROPS</span><h3 class="parlay-name">NHL Props</h3></div></div><p class="summary">Experimental, unvalidated stats estimates. Ranked by conservative likelihood and model coverage, with bounded estimated return, not a forced over/under mix. Unmodeled props are market-only. Confirm participation and your book’s line; prices exclude fees.</p><p class="quality-market-row">'+window.MARKET_GUARDS.esc([...new Set(rows.flatMap(m=>window.PICK_QUALITY?.assess('nhl',m,model(m)||{}).warnings||[]))].join(' · '))+'</p><div class="legs">'+rows.map(m=>row(m,null)).join('')+'</div></article>'}
function render(){return window.STARTER_STATUS?.withCache?window.STARTER_STATUS.withCache(renderFresh):renderFresh()}
function renderFresh(){if(window.__ACTIVE_SPORT&&window.__ACTIVE_SPORT!=='nhl')return;window.EXTRA_PICKS?.clear?.();window.PICK_QUALITY?.prepare('nhl',markets,context,[],snapshotAt);legs=Math.max(2,Math.min(3,window.DASHBOARD_UI?.get('nhl','legs',legs)||legs));
 controls();
 if(window.__ACTIVE_SPORT!=='nhl')return;
 if(lastLoaded&&!fresh()){$('#dataStatus').textContent='NHL feed stale';window.PICK_OF_DAY?.show?.('nhl');$('#resultsTitle').textContent='NHL Recommendations';$('#results').innerHTML='<div class="empty">NHL feed stale · Refresh markets.</div>';window.PARLAY_GENERATOR?.syncLabel?.();return}
 window.SPORT_LEGS?.mount?.('nhl',legs,n=>{legs=n;render()});
 if(!selectedMarkets.size){$('#dataStatus').textContent='NHL · No markets selected';window.PICK_OF_DAY?.show?.('nhl');$('#resultsTitle').textContent='NHL Recommendations';$('#results').innerHTML='<div class="empty">Select at least one NHL market.</div>';window.PARLAY_GENERATOR?.syncLabel?.();return}
 const ranked=pool(),featured=markets.filter(m=>m.kind==='moneyline'&&enabled(m)&&eligible(m,true)&&altQualified(m,model(m))).filter(m=>!window.PICK_QUALITY||window.PICK_QUALITY.bestStraight||window.PICK_QUALITY.assess('nhl',m,model(m)||{},{featured:true}).pass),onDate=m=>window.SLATE_UI?window.SLATE_UI.matches('nhl',m):selectedDate!=='all'?dateKey(m.game_time)===selectedDate:window.PICK_OF_DAY?.today?.(m.game_time);
 const today=window.PICK_QUALITY?.bestStraight?window.PICK_QUALITY.bestStraight('nhl',featured.filter(onDate).map(m=>({market:m,forecast:model(m)||{}})))?.market:featured.sort((a,b)=>score(b)-score(a)).find(onDate);
 window.PICK_OF_DAY?.show?.('nhl',today&&{market:today,eventTime:today.game_time,label:today.label,event:today.game_label,media:media(today),note:note(today)+' · '+(window.PICK_QUALITY?.note('nhl',today,model(today)||{})||'')},{date:selectedDate});
 const games=G.unique(ranked,Infinity),covered=ranked.filter(m=>model(m)).length;
 lastStatus='NHL · '+games.length+' qualified games · '+(covered?'Experimental NHL model':'Market only');$('#dataStatus').textContent=lastStatus;
 const selected=G.bestBuild&&window.PICK_QUALITY?.assess?G.bestBuild(ranked,legs,m=>window.PICK_QUALITY.assess('nhl',m,model(m)||{},{parlay:true})):games.slice(0,legs);
 window.RECOMMENDATION_CAPTURE?.('nhl',{requestedLegs:legs,mode:'multi',profile:'balanced',legs:selected.length===legs&&G.independent(selected)?selected.map(m=>({market:m,forecast:model(m)||{}})):[]});
 $('#resultsTitle').textContent='NHL Recommendations';
 $('#results').innerHTML=(selected.length===legs&&G.independent(selected)?card(selected):'<div class="empty">'+G.esc(emptyReason(games))+'</div>')+(PROPS.some(kind=>selectedMarkets.has(kind))?propsCard():'');
 
 window.PARLAY_RISK?.attach($('#results')?.querySelector?.('.parlay-card'),'nhl',selected.map(m=>({market:m,forecast:model(m)||{}})));
 window.EXTRA_PICKS?.show('nhl',{rows:ranked.map(m=>({market:m,forecast:model(m)||{}})),selected:[...(selected.length===legs&&G.independent(selected)?selected:[]),today].filter(Boolean),media});
 window.PARLAY_GENERATOR?.syncLabel?.();
}
async function load(){const starterRequest=window.STARTER_STATUS?.load?.();const uiRequest=window.DASHBOARD_UI?.begin('nhl');
 const token=window.__SPORT_TOKEN,request=++loadSequence;
 window.DASHBOARD_UI?.placeholder('nhl');
 try{
  const contextRequest=fetch('data/nhl-context.json?ts='+Date.now(),{cache:'no-store'}).then(res=>res.ok?res.json():null).catch(()=>null);
  const res=await fetch('data/kalshi-nhl.json?ts='+Date.now(),{cache:'no-store'});if(!res.ok)throw Error('NHL feed unavailable');
  const data=await res.json(),ctx=await contextRequest;if(starterRequest)await starterRequest;
  if(data.status==='initializing')throw Error('NHL feed initializing');if(!G.fresh(data,2))throw Error('NHL feed stale');if(!Array.isArray(data.markets))throw Error('Invalid NHL feed');
  if(window.__ACTIVE_SPORT!=='nhl'||window.__SPORT_TOKEN!==token||request!==loadSequence)return;
  window.PUBLIC_SLATE?.set('nhl',data);markets=window.NHL_ALT_LINES?.classify?.(data.markets)||data.markets;context=ctx;propCoverage=data.prop_coverage||null;modelCache.clear();snapshotAt=data.updated_at;lastLoaded=Date.now();window.FEED_FRESHNESS?.set?.('nhl',snapshotAt);render();window.COMPACT_UI?.refresh?.();
 }catch(error){
  if(window.__ACTIVE_SPORT!=='nhl'||window.__SPORT_TOKEN!==token||request!==loadSequence)return;
  markets=[];context=null;lastLoaded=0;window.PICK_QUALITY?.prepare('nhl',[]);$('#dataStatus').textContent=String(error.message||'NHL feed unavailable');window.PICK_OF_DAY?.show?.('nhl');$('#resultsTitle').textContent='NHL Recommendations';$('#results').innerHTML='<div class="empty">'+G.esc(error.message||'NHL feed unavailable')+' · Refresh shortly.</div>';window.COMPACT_UI?.refresh?.();
 }
finally{window.DASHBOARD_UI?.end(uiRequest)}}
function showCached(){if(!lastLoaded||Date.now()-lastLoaded>60000||!fresh())return false;render();window.COMPACT_UI?.refresh?.();return true}
function historyPicks(){const today=window.PICK_OF_DAY?.today||((time)=>new Date(time).toDateString()===new Date().toDateString());const m=pool().find(m=>today(m.game_time));return m?[{market:m,forecast:model(m)||{}}]:[]}
window.setInterval?.(()=>{if(window.__ACTIVE_SPORT==='nhl'&&lastLoaded){render();window.COMPACT_UI?.refresh?.()}},30000);
document.readyState==='loading'?document.addEventListener('DOMContentLoaded',mountControls,{once:true}):mountControls();
window.NHL_DASHBOARD={refresh:render,load,render,showCached,eligible,quality,model,historyPicks,controls,setMarkets,setLineMode,setDate,dateKey,filters:()=>({lineMode,date:selectedDate}),selectedMarkets:()=>[...selectedMarkets],availableCount:()=>lastLoaded?G.unique(pool(),Infinity).length:null,setLegs:n=>{window.DASHBOARD_UI?.put('nhl','legs',Math.max(2,Math.min(3,Math.floor(Number(n))||2)));legs=Math.max(2,Math.min(3,Math.floor(Number(n))||2));render();window.COMPACT_UI?.refresh?.()}};
})();

