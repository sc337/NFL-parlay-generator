const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const now=Date.parse('2026-10-25T12:00:00Z'),start='2026-10-26T00:00:00Z';
function setup(){const window={};class Clock extends Date{constructor(...a){super(...(a.length?a:[now]))}static now(){return now}}vm.runInNewContext(fs.readFileSync('nba-model.js','utf8'),{window,Date:Clock});return window.NBA_MODEL}
function fixture(){const games=Array.from({length:10},(_,i)=>({date:new Date(now-(12-i)*86400000).toISOString(),season_type:2,points:112,allowed:110,possessions:100}));const playerGames=games.map((r,i)=>({...r,team:'A',minutes:30+i%2,points:20+i%3,rebounds:7+i%2,assists:5+i%2,threes:i%3,steals:1,blocks:0}));return {m:{kind:'total',side:'yes',line:224.5,game_id:'g',game_time:start,game_status:'pre',probability:.5},ctx:{updated_at:new Date(now).toISOString(),games:{g:{start,away:'A',home:'H',season_type:2}},teams:{A:{games},H:{games}},players:{p:{id:'p',team:'A',games:playerGames}}}}}
test('NBA uses possessions and efficiency independent of offered prices',()=>{const api=setup(),{m,ctx}=fixture(),f=api.estimate(m,ctx);assert.ok(f);assert.ok(f.projectedTotal>200&&f.projectedTotal<250);assert.equal(f.experimental,true);assert.equal(f.betEV,null);assert.equal(api.estimate({...m,probability:.9},ctx).modelP,f.modelP);assert.ok(api.estimate({...m,line:234.5},ctx).modelP<f.modelP)});
test('NBA totals and spread YES/NO sides are complementary',()=>{const api=setup(),{m,ctx}=fixture();for(const market of [m,{...m,kind:'spread',team_code:'A',line:3.5}]){const a=api.estimate(market,ctx),b=api.estimate({...market,side:'no',team_code:market.kind==='spread'?'H':undefined},ctx);assert.ok(Math.abs(a.modelP+b.modelP-1)<1e-6)}});
test('NBA props use paired production and stable same-team minutes',()=>{const api=setup(),{m,ctx}=fixture();const p={...m,kind:'pra',player_id:'p',player_verified:true,team_code:'A',line:32.5};const f=api.estimate(p,ctx);assert.ok(f);assert.ok(f.projectedLine>30);assert.ok(f.roleStability>.6);assert.equal(f.conditionalOnPlaying,true);assert.ok(Math.abs(f.modelP+api.estimate({...p,side:'no'},ctx).modelP-1)<1e-6);assert.equal(api.estimate({...p,player_verified:false},ctx),null);ctx.players.p.team='H';assert.equal(api.estimate(p,ctx),null)});
test('double-double and triple-double estimates use verified five-category game history',()=>{const api=setup(),{m,ctx}=fixture();ctx.players.p.games.forEach((r,i)=>{r.rebounds=i<6?12:7;r.assists=i<2?10:5});const p={...m,kind:'double_double',player_id:'p',player_verified:true,team_code:'A',line:null,side:'yes'};let f=api.estimate(p,ctx);assert.ok(f);assert.equal(f.modelP,6.5/11);assert.equal(f.projectedLine,null);assert.equal(f.conditionalOnPlaying,true);assert.equal(api.estimate({...p,kind:'triple_double'},ctx).modelP,2.5/11);assert.ok(Math.abs(f.modelP+api.estimate({...p,side:'no'},ctx).modelP-1)<1e-6);ctx.players.p.games=ctx.players.p.games.slice(0,7);assert.equal(api.estimate(p,ctx),null);ctx.players.p.games=fixture().ctx.players.p.games;ctx.players.p.games.forEach(r=>r.blocks=null);assert.equal(api.estimate(p,ctx),null)});
test('low-count NBA props retain a discrete zero outcome',()=>{const api=setup(),{m,ctx}=fixture(),p={...m,kind:'threes',player_id:'p',player_verified:true,team_code:'A',line:.5};const f=api.estimate(p,ctx);assert.ok(f);assert.ok(f.modelP>0&&f.modelP<1);assert.ok(api.estimate({...p,line:2.5},ctx).modelP<f.modelP)});
test('NBA rejects preseason, stale/future context, started games and thin samples',()=>{const api=setup();for(const change of ['preseason','old','future','started','thin']){const {m,ctx}=fixture();if(change==='preseason')ctx.games.g.season_type=1;if(change==='old')ctx.updated_at=new Date(now-5*3600000).toISOString();if(change==='future')ctx.updated_at=new Date(now+3600000).toISOString();if(change==='started')m.game_status='in';if(change==='thin')ctx.teams.A.games=ctx.teams.A.games.slice(0,4);assert.equal(api.estimate(m,ctx),null,change)}});
test('NBA props reject uncertain availability and unstable/low minutes',()=>{const api=setup();for(const change of ['questionable','out','unstable','low']){const {m,ctx}=fixture(),p={...m,kind:'points',player_id:'p',player_verified:true,team_code:'A',line:20.5};if(['questionable','out'].includes(change))ctx.players.p.injury_status=change;else ctx.players.p.games.forEach((r,i)=>r.minutes=change==='low'?10:i%2?40:3);assert.equal(api.estimate(p,ctx),null,change)}});
test('postgame and preseason box scores cannot enter NBA team projections',()=>{const api=setup(),{m,ctx}=fixture();const base=api.estimate(m,ctx).modelP;ctx.teams.A.games.push({date:new Date(now+3600000).toISOString(),season_type:2,points:180,allowed:70,possessions:100},{date:new Date(now-1000).toISOString(),season_type:1,points:180,allowed:70,possessions:100});assert.equal(api.estimate(m,ctx).modelP,base)});
test('confirmed out player with both played and missed games permits a capped independent ML projection',()=>{
 const api=setup(),{m,ctx}=fixture(),market={...m,kind:'moneyline',team_code:'A',side:'yes'};
 ctx.players.p.name='Starter';ctx.players.p.injury_status='Out';
 ctx.players.p.games=ctx.players.p.games.slice(0,6);
 const estimate=api.estimate(market,ctx);
 assert.ok(estimate);assert.equal(estimate.marketAnchored,false);assert.ok(Number.isFinite(estimate.projectedMargin));
 assert.equal(estimate.injuryAdjustment.away.measured,1);assert.ok(Math.abs(estimate.injuryAdjustment.away.margin)<=4);
 assert.match(estimate.method,/with\/without-player/);
 assert.equal(api.estimate({...market,probability:.99,yes_ask:.99},ctx).modelP,estimate.modelP);
 const other=api.estimate({...market,team_code:'H'},ctx);assert.ok(Math.abs(estimate.modelP+other.modelP-1)<1e-8);
});
test('one missed game or uncertain injury status keeps the independent ML projection withheld',()=>{
 const api=setup(),{m,ctx}=fixture(),market={...m,kind:'moneyline',team_code:'A',side:'yes'};
 ctx.players.p.name='Starter';ctx.players.p.injury_status='Out';ctx.players.p.games=ctx.players.p.games.slice(0,9);
 assert.equal(api.estimate(market,ctx),null);
 ctx.players.p.games=ctx.players.p.games.slice(0,6);ctx.players.p.injury_status='Questionable';
 assert.equal(api.estimate(market,ctx),null);
});
test('PR PA and RA sum paired same-game production with complementary over/under probabilities',()=>{
 const api=setup(),{m,ctx}=fixture();for(const [kind,fields] of [['pr',['points','rebounds']],['pa',['points','assists']],['ra',['rebounds','assists']]]){
  const market={...m,kind,player:'Player',player_id:'p',player_verified:true,team_code:'A',line:20.5},f=api.estimate(market,ctx);
  const expected=ctx.players.p.games.reduce((sum,r)=>sum+fields.reduce((s,k)=>s+r[k],0),0)/ctx.players.p.games.reduce((sum,r)=>sum+r.minutes,0)*f.projectedMinutes*api.matchup(market,ctx).pace/100;
  assert.ok(Math.abs(f.projectedLine-expected)<1e-8,kind);assert.ok(Math.abs(f.modelP+api.estimate({...market,side:'no'},ctx).modelP-1)<1e-8);assert.ok(api.estimate({...market,line:30.5},ctx).modelP<f.modelP);
  const copy=JSON.parse(JSON.stringify(ctx));copy.players.p.games.forEach(r=>r[fields[1]]=null);assert.equal(api.estimate(market,copy),null,'missing combo inputs stay missing');
 }
});
test('steals and blocks retain discrete zero outcomes and reject missing history or unconfirmed availability',()=>{
 const api=setup();for(const kind of ['steals','blocks']){
  const {m,ctx}=fixture(),market={...m,kind,player:'Player',player_id:'p',player_verified:true,team_code:'A',line:.5};ctx.players.p.games.forEach((r,i)=>r[kind]=i%3);
  const f=api.estimate(market,ctx);assert.ok(f.modelP>0&&f.modelP<1);assert.ok(api.estimate({...market,line:1.5},ctx).modelP<f.modelP);assert.ok(Math.abs(f.modelP+api.estimate({...market,side:'no'},ctx).modelP-1)<1e-8);
  ctx.players.p.games.forEach(r=>r[kind]=0);assert.ok(api.estimate(market,ctx).modelP<.05);ctx.players.p.games.forEach(r=>r[kind]=null);assert.equal(api.estimate(market,ctx),null);
  ctx.players.p.games=fixture().ctx.players.p.games;ctx.players.p.injury_status='Questionable';assert.equal(api.estimate(market,ctx),null);
 }
});
