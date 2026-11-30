const {test}=require('node:test');
const assert=require('node:assert/strict');
const {match,inputs,simulate}=require('../nfl-matchup-simulation.js');
const quote=overrides=>({price:-110,source:'Kalshi',quotedAt:new Date().toISOString(),...overrides});
const game={id:'game-1',away:'Away',home:'Home',commence_time:new Date(Date.now()+3600000).toISOString(),game_status:'pre',markets:[quote({type:'totals',side:'over',point:43.5,prob:.51}),quote({type:'spreads',team:'Home',point:-3.5,prob:.5,source:'Polymarket'})]};
const intel={startAt:game.commence_time,teams:[{name:'Away',side:'away'},{name:'Home',side:'home'}]};
test('matches exact matchup and current exchange lines',()=>{
 assert.equal(match([game],intel),game);
 assert.equal(match([game],{...intel,teams:[{name:'Other',side:'away'},{name:'Home',side:'home'}]}),undefined);
 assert.equal(inputs(game).source,'Kalshi + Polymarket');
 assert.equal(inputs({...game,markets:game.markets.map(x=>({...x,quotedAt:new Date(Date.now()-3600000).toISOString()}))}),null);
 assert.equal(inputs({...game,markets:game.markets.map(x=>({...x,source:'FanDuel'}))}),null);
});
test('2000 outcomes account for wins, covers, totals, ties and pushes',()=>{
 const args=[game,inputs(game),{games:5,total:44,homeMargin:4}];const r=simulate(...args);
 assert.equal(r.homeWins+r.awayWins+r.ties,2000);
 assert.equal(r.homeCovers+r.awayCovers+r.spreadPush,2000);
 assert.equal(r.overs+r.unders+r.totalPush,2000);
 assert.deepEqual(simulate(...args),r);
});
