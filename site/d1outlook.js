/* d1outlook.js -- "D1 outlook" tab on playerview.html (BETA / temporary home for the D1 probability model).
   Data: d1prob.json (built by topshelf-data/tools/d1_model.py). rows = [pk,name,birthYr,pos,asofAge,centre,committedType,college,tier,
   tierProbs(1-4 | D1),drivers[],club,gradYr,scale,lo,hi,info,infoNote,factors[[group,sign,strength,text,short,certainty]],bandWhy,
   sortKey,campSort,[mhrRank,majorPipeline],clubTpe[quartile,level,season,gp]|null,exNewha[centre,lo,hi,scale,newhaShare]]. US only.
   NEWHA schools are left out by default (odds, words, ranges, tier and projected positions); "Include NEWHA schools" puts them back.
   Shown as a band on a 0-100 scale with a label (no single percentage); the band is wider when the evidence is thinner (e.g. U15 only).
   Tier is shown as a band across Tier 1-4. Visuals first, then the factors that explain them.
   D1Outlook.init(el,{url}) */
(function(){
  'use strict';
  var D=null, el=null, S={gr:'2029',pos:'',q:'',sk:'lik',sd:-1,pk:'',off:{},fy:null,nw:false};
  var SC={'Near-certain':['#0b2e6b','#fff'],'Very likely':['#1d4ed8','#fff'],'Likely':['#5b8def','#fff'],'In the mix':['#e8c85a','#4b3b00'],'Wide open':['#e8c85a','#4b3b00'],'Still in play':['#e8c85a','#4b3b00'],'Possible':['#f2e2ae','#4b3b00'],'Unlikely':['#e8a477','#4a2200'],'Long shot':['#d5d9de','#374151']};
  var ZONES=[['Long shot',0,15],['Unlikely',15,35],['In the mix',35,55],['Likely',55,75],['Very likely',75,100]];
  // the row as shown: without NEWHA the odds, range, word and tier come from r[24]. List order is the same either way.
  function view(r){
    if(S.nw||!r[24]) return r;
    var e=r[24],x=r.slice(),t=r[9].slice();
    x[5]=e[0];x[14]=e[1];x[15]=e[2];x[13]=e[3];x.share=e[4];x.p0=r[5];x.lo0=r[14];   // p0, lo0: for ordering
    t[3]=Math.max(0,t[3]-e[4]);var sum=t[0]+t[1]+t[2]+t[3];   // every NEWHA school is Tier 4
    x[9]=sum?t.map(function(v){return v/sum}):r[9];
    return x;
  }
  function rng(r){var a=Math.round(r[14]*20)*5,b=Math.min(100,Math.round(r[15]*20)*5);return a===b?a+'%':a+'\u2013'+b+'%'}
  function badge(sc){var c=SC[sc]||SC['In the mix'];return'<span class="d1o-badge" style="background:'+c[0]+';color:'+c[1]+'">'+esc(sc)+'</span>'}
  function esc(s){return String(s==null?'':s).replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
  function pct(x){return Math.round(x*100)}
  var CSS='.d1o-note{font-size:12.5px;color:var(--muted);margin:0 2px 14px}'
   +'.d1o-card{background:var(--card);border:1px solid var(--line);border-radius:var(--radius);box-shadow:var(--shadow);padding:18px 20px;margin-bottom:16px}'
   +'.d1o-card h2{font-size:15px;margin:0 0 12px;font-weight:700}'
   +'.d1o-name{font-size:18px;font-weight:700;letter-spacing:-.01em}.d1o-sub{font-size:13px;color:var(--muted);margin-top:2px}'
   +'.d1o-big{font-size:38px;font-weight:800;letter-spacing:-.03em;color:var(--accent);line-height:1.1;margin:14px 0 2px}'
   +'.d1o-big small{font-size:14px;font-weight:600;color:var(--muted);letter-spacing:0}'
   +'.d1o-bar{display:flex;height:22px;border-radius:6px;overflow:hidden;background:#eef0f3;margin:8px 0 6px}'
   +'.d1o-bar span{display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:700;color:#fff;white-space:nowrap;overflow:hidden}'
   +'.d1o-leg{display:flex;flex-wrap:wrap;gap:4px 14px;font-size:12px;color:var(--muted)}.d1o-leg i{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:5px;vertical-align:-1px}'
   +'.d1o-why{margin:14px 0 0;padding:0;list-style:none;font-size:13.5px}.d1o-why li{display:flex;align-items:center;gap:10px;padding:5px 0;border-top:1px solid var(--line-soft)}'
   +'.d1o-why .lbl{flex:1}.d1o-why .mag{width:110px;height:8px;background:#eef0f3;border-radius:4px;position:relative}'
   +'.d1o-why .mag b{position:absolute;top:0;height:8px;border-radius:4px}.d1o-why .mag b.up{left:50%;background:#3f8f5f}.d1o-why .mag b.dn{right:50%;background:#c1503f}'
   +'.d1o-why .mag:after{content:"";position:absolute;left:50%;top:-2px;width:1px;height:12px;background:#9aa1ab}'
   +'.d1o-tag{display:inline-block;font-size:11.5px;font-weight:700;padding:2px 8px;border-radius:999px;background:var(--accent-soft);color:var(--accent);margin-left:6px}'
   +'.d1o-tag.c{background:#e9f2e6;color:#3a7a5a}.d1o-conf{font-size:12.5px;color:var(--muted);margin-top:2px}'
   +'.d1o-ctl{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 12px}.d1o-ctl select{font:inherit;font-size:13px;padding:6px 8px;border:1px solid var(--line);border-radius:8px;background:#fff}'
   +'.d1o-yrs{display:flex;flex-wrap:wrap;align-items:center;gap:12px;margin-left:8px;font-size:13px}.d1o-yrs .l{color:var(--muted)}.d1o-yrs label{display:inline-flex;align-items:center;gap:4px;cursor:pointer}'
   +'.d1o-top{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-start;gap:8px 16px;margin:0 0 12px}.d1o-top .d1o-ctl{margin:0}'
   +'.d1o-nw{display:flex;align-items:center;gap:6px;margin:0 0 2px;cursor:pointer}.d1o-nw input{margin:0}'
   +'.d1o-spots{margin-left:auto;border:1px solid var(--line);border-radius:8px;padding:6px 12px;font-size:12.5px;line-height:1.6;min-width:240px}'
   +'.d1o-fy{display:flex;align-items:center;gap:8px;white-space:nowrap;border-bottom:1px solid var(--line-soft);padding-bottom:4px;margin-bottom:4px}.d1o-fy input{flex:1;min-width:90px;margin:0}.d1o-fy b{min-width:24px;text-align:right;font-size:14px;font-variant-numeric:tabular-nums}'
   +'.d1o-open{position:relative;cursor:help}'
   +'.d1o-open .row{display:flex;justify-content:space-between;gap:14px;white-space:nowrap}.d1o-open .row b{font-size:14px;font-variant-numeric:tabular-nums}.d1o-open .q{color:var(--muted);margin-left:2px}'
   +'.d1o-tip{display:none;position:absolute;right:0;top:calc(100% + 6px);z-index:30;width:290px;max-width:80vw;background:#1f2937;color:#fff;border-radius:8px;padding:9px 12px;font-size:12px;line-height:1.45;box-shadow:0 6px 18px rgba(0,0,0,.22)}.d1o-tip p{margin:0}.d1o-tip p+p{margin-top:6px}'
   +'.d1o-open:hover .d1o-tip,.d1o-open:focus .d1o-tip{display:block}'
   +'table.d1o-t td.mk{width:1%;padding:2px 2px 2px 10px;font-size:10.5px;color:#9aa1ab;line-height:1.2}table.d1o-t td.mk.up{vertical-align:bottom}table.d1o-t td.mk.dn{vertical-align:top}'
   +'.d1o-tw{overflow-x:auto}table.d1o-t{border-collapse:collapse;width:100%;font-size:13px}table.d1o-t th{font-size:11.5px;text-align:left;color:var(--muted);font-weight:700;padding:6px 8px;border-bottom:1px solid var(--line);white-space:nowrap}'
   +'table.d1o-t td{padding:6px 8px;border-bottom:1px solid var(--line-soft);white-space:nowrap}table.d1o-t td.p{font-weight:700;color:var(--accent)}table.d1o-t td.cmp{line-height:1.4;font-size:12.5px}.d1o-sm{font-size:11.5px;color:var(--muted)}.d1o-na{color:#9aa1ab}'
   +'.d1o-mini.low .d1o-tr{height:15px;border-radius:8px}.d1o-mini.low .d1o-bd{top:0;height:15px;border:1px solid #9ca3af;box-shadow:none}.d1o-li{position:absolute;top:0;line-height:15px;font-size:10px;font-weight:700;color:#4b5563;white-space:nowrap}'
   +'table.d1o-t a{text-decoration:none}table.d1o-t a:hover{text-decoration:underline;color:var(--accent)}table.d1o-t tr.m25 td{border-bottom:2.5px solid #6b7280}'
   +'.d1o-badge{display:inline-block;font-weight:700;border-radius:999px;padding:3px 11px;font-size:12.5px;white-space:nowrap}'
   +'.d1o-hero{display:flex;align-items:center;flex-wrap:wrap;gap:6px 14px;margin:14px 0 4px}.d1o-hero .d1o-badge{font-size:20px;padding:6px 18px}.d1o-hero .rg{font-size:15px;font-weight:700}.d1o-hero .rg small{font-weight:500;color:var(--muted)}'
   +'.d1o-mt{position:relative;margin:12px 0 22px}.d1o-mz{display:flex;height:16px;border-radius:5px;overflow:hidden}.d1o-mz span{opacity:.35}.d1o-mr{position:absolute;top:-3px;height:22px;border:2px solid #1f2937;border-radius:6px;background:rgba(31,41,55,.12);box-sizing:border-box}'
   +'.d1o-ml{display:flex;font-size:10.5px;color:var(--muted);margin-top:3px}.d1o-ml span{text-align:center;overflow:hidden;white-space:nowrap}'
   +'.d1o-info{font-size:12.5px;color:var(--muted);margin:2px 0}.d1o-info b{color:var(--text,#111)}'
   +'.d1o-fl{margin:8px 0 0;padding:0;list-style:none;font-size:13.5px}.d1o-fl li{display:flex;gap:10px;padding:7px 0;border-top:1px solid var(--line-soft);align-items:flex-start}'
   +'.d1o-fl .g{width:128px;flex:none;font-weight:600}.d1o-fl .ic{width:22px;flex:none;text-align:center;font-weight:800}.d1o-fl .ic.p{color:#3f8f5f}.d1o-fl .ic.n{color:#c1503f}.d1o-fl .ic.z{color:#9aa1ab}'
   +'.d1o-fl .st{width:34px;flex:none;color:#6b7280;letter-spacing:1px;font-size:11px;padding-top:2px}.d1o-fl .tx{flex:1}'
   +'.d1o-sc{position:relative;margin:34px 4px 4px}.d1o-sl{position:absolute;top:-24px;transform:translateX(-50%);font-weight:800;font-size:14px;white-space:nowrap}'
   +'.d1o-tr{position:relative;height:18px;border-radius:9px;background:linear-gradient(90deg,#f1ddd2,#f4eccd 50%,#d6e4fb)}.d1o-tr i{position:absolute;top:0;bottom:0;width:1px;background:rgba(0,0,0,.12)}'
   +'.d1o-bd{position:absolute;top:-4px;height:26px;border-radius:13px;border:2px solid #fff;box-shadow:0 0 0 1.5px #1f2937;box-sizing:border-box}'
   +'.d1o-tk{position:relative;height:16px;font-size:11px;color:var(--muted);margin-top:4px}.d1o-tk span{position:absolute;transform:translateX(-50%)}'
   +'.d1o-rt{font-size:13px;margin:2px 4px 0;color:var(--muted)}.d1o-rt b{color:var(--text,#111)}'
   +'.d1o-tier{display:flex;gap:3px;margin:6px 4px 2px}.d1o-tier span{flex:1;text-align:center;font-size:11.5px;font-weight:700;padding:5px 0;border-radius:6px;background:#eef0f3;color:#9aa1ab}.d1o-tier span.on{background:#1d4ed8;color:#fff}'
   +'.d1o-sec{font-size:12px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:var(--muted);margin:18px 4px 2px}'
   +'.d1o-why2{font-size:13px;margin:10px 4px 0;padding:9px 12px;background:var(--accent-soft);border-radius:8px;color:#1f2937}'
   +'.d1o-fl .dv{width:92px;flex:none;height:10px;margin-top:5px;background:#eef0f3;border-radius:5px;position:relative}.d1o-fl .dv b{position:absolute;top:0;height:10px;border-radius:5px}.d1o-fl .dv b.p{left:50%;background:#3f8f5f}.d1o-fl .dv b.n{right:50%;background:#c1503f}.d1o-fl .dv:after{content:"";position:absolute;left:50%;top:-2px;width:1px;height:14px;background:#9aa1ab}'
   +'.d1o-ct{display:inline-block;font-size:10.5px;font-weight:700;padding:1px 7px;border-radius:999px;margin-left:6px;vertical-align:1px}.d1o-ct.Solid{background:#e1f0e6;color:#2f6a4a}.d1o-ct.Moderate{background:#fdf0cf;color:#7a5a00}.d1o-ct.Thin{background:#f6dcd6;color:#8a3324}'
   +'.d1o-mini{display:inline-block;width:150px;vertical-align:middle}.d1o-mini .d1o-tr{height:9px}.d1o-mini .d1o-bd{top:-3px;height:15px;border-width:1.5px}.d1o-mt2{font-size:12px;margin-top:5px;white-space:nowrap}'
   +'table.d1o-t th.srt{cursor:pointer;user-select:none}table.d1o-t th.srt:hover{color:var(--accent)}table.d1o-t th .ar{font-size:9px;margin-left:3px}'
   +'.d1o-inf{display:inline-block;font-size:11.5px;font-weight:700;padding:2px 10px;border-radius:999px}.d1o-inf.High{background:#2f8f8a;color:#fff}.d1o-inf.Medium{background:#d3ebe9;color:#245f5b}.d1o-inf.Low{background:#eceef1;color:#6b7280}'
   +'table.d1o-t th:nth-child(-n+4):nth-child(n+2),table.d1o-t td:nth-child(-n+4):nth-child(n+2){padding-left:clamp(8px,1.3vw,18px);padding-right:clamp(8px,1.3vw,18px)}'
   +'table.d1o-t th:nth-child(4),table.d1o-t td:nth-child(4){width:1%}table.d1o-t td:nth-child(4) .d1o-mini{width:clamp(150px,16vw,220px)}'
   +'table.d1o-t th:nth-child(n+6):nth-child(-n+8),table.d1o-t td:nth-child(n+6):nth-child(-n+8){padding-left:5px;padding-right:5px}'
   +'table.d1o-t td:nth-child(n+6):nth-child(-n+8),table.d1o-t td:nth-child(n+6):nth-child(-n+8) .d1o-sm{font-size:11.5px}table.d1o-t td:nth-child(n+7):nth-child(-n+8) .d1o-sm{font-size:10.5px}'
   +'table.d1o-t th:nth-child(4):nth-child(4),table.d1o-t td:nth-child(4):nth-child(4){padding-right:clamp(20px,3.2vw,44px)}'
   +'.d1o-pb{display:inline-block;width:60px;height:7px;background:#eef0f3;border-radius:4px;margin-left:8px;vertical-align:1px}.d1o-pb b{display:block;height:7px;border-radius:4px;background:var(--accent)}';
  // class of 2027 is left out of the class list: 5th-year decisions are still changing its open positions (lookup still finds those players)
  var FIRST_CLASS=2028;
  function gradOpts(){var c={};D.rows.forEach(function(r){if(!r[6]&&r[12]>=FIRST_CLASS)c[r[12]]=1});var ys=Object.keys(c).sort();if(ys.indexOf(S.gr)<0&&ys.length)S.gr=ys.indexOf('2029')<0?ys[0]:'2029';return ys.map(function(y){return'<option value="'+y+'">Class of '+y+'</option>'}).join('')}
  function findRows(q){q=q.toLowerCase().trim();if(q.length<2)return[];var out=[];for(var i=0;i<D.rows.length&&out.length<12;i++){if(D.rows[i][1].toLowerCase().indexOf(q)>=0)out.push(D.rows[i])}return out}
  function lblColor(sc){return (SC[sc]||SC['In the mix'])[0]}
  function bandColor(r){return r[16]==='Low'?'#e5e7eb':lblColor(r[13])}   // low-information players get a pale grey band
  function bandStyle(r){var lo=r[14]*100,hi=r[15]*100;if(hi-lo<2.5){var c=(lo+hi)/2;lo=c-1.25;hi=c+1.25}return{lo:Math.max(0,lo),w:Math.min(100,hi)-Math.max(0,lo)}}
  function scaleVis(r){
    var b=bandStyle(r),mid=Math.min(92,Math.max(8,b.lo+b.w/2)),h='<div class="d1o-sc"><div class="d1o-sl" style="left:'+mid.toFixed(1)+'%;color:#1f2937">'+esc(r[13])+'</div><div class="d1o-tr">';
    [25,50,75].forEach(function(t){h+='<i style="left:'+t+'%"></i>'});
    h+='<div class="d1o-bd" style="left:'+b.lo.toFixed(1)+'%;width:'+b.w.toFixed(1)+'%;background:'+bandColor(r)+'"></div></div><div class="d1o-tk">';
    [0,25,50,75,100].forEach(function(t){h+='<span style="left:'+t+'%">'+t+'</span>'});
    return h+'</div></div><div class="d1o-rt">Likelihood of playing D1'+(S.nw?'':' outside NEWHA')+', 0–100. Plausible range <b>'+rng(r)+'</b></div>';
  }
  // low-information players carry the words on the bar itself: inside the band when it is wide enough, otherwise beside it
  function miniVis(r){
    var b=bandStyle(r),low=r[16]==='Low',tag='';
    if(low){
      var at=b.w>=34?'left:'+(b.lo+b.w/2).toFixed(1)+'%;transform:translateX(-50%)':(b.lo+b.w<60?'left:'+(b.lo+b.w+3).toFixed(1)+'%':'right:'+(103-b.lo).toFixed(1)+'%');
      tag='<span class="d1o-li" style="'+at+'">Low info</span>';
    }
    return'<div class="d1o-mini'+(low?' low':'')+'"><div class="d1o-tr"><div class="d1o-bd" style="left:'+b.lo.toFixed(1)+'%;width:'+b.w.toFixed(1)+'%;background:'+bandColor(r)+'"></div>'+tag+'</div></div><div class="d1o-mt2"><b>'+esc(r[13])+'</b> · '+rng(r)+'</div>';
  }
  function tierBand(r){ // smallest contiguous run of tiers holding >=70% of the tier probability
    var tp=r[9],best=null;for(var i=0;i<4;i++){var m=0;for(var j=i;j<4;j++){m+=tp[j];if(m>=0.7){if(!best||(j-i)<(best[1]-best[0])||((j-i)===(best[1]-best[0])&&m>best[2]))best=[i,j,m];break}}}
    var mode=tp.indexOf(Math.max.apply(null,tp));return best?{a:best[0]+1,b:best[1]+1,mode:mode+1}:{a:1,b:4,mode:mode+1}}
  function tierVis(r){var t=tierBand(r),h='<div class="d1o-tier">';for(var i=1;i<=4;i++)h+='<span class="'+(i>=t.a&&i<=t.b?'on':'')+'">Tier '+i+'</span>';
    return h+'</div><div class="d1o-rt">If D1'+(S.nw?'':' outside NEWHA')+': most likely <b>Tier '+t.mode+'</b>; plausible '+(t.a===t.b?'<b>Tier '+t.a+'</b>':'<b>Tiers '+t.a+'–'+t.b+'</b>')+' (tier is hard to predict, so this band stays wide)</div>'}
  function tierMini(r){var t=tierBand(r);return t.a===t.b?'Tier '+t.a:'Tiers '+t.a+'–'+t.b}
  function backtest(r){
    var all=S.nw?D.meta.backtest:D.meta.backtestX,bt=all&&all[String(r[4])]; if(!bt||!bt[r[13]]) return '';
    var v=bt[r[13]]; if(v[0]<20) return '';
    return 'Check on past players: of '+v[0]+' who would have rated “'+r[13]+'” at age '+r[4]+', '+pct(v[1]/v[0])+'% went D1'+(S.nw?'':' outside NEWHA')+'.';
  }
  function factorList(r){
    var f=r[18]||[]; if(!f.length) return '';
    var h='<ul class="d1o-fl">';
    f.forEach(function(a){var cls=a[1]==='+'?'p':(a[1]==='-'?'n':''),w=Math.min(50,[0,18,34,50][a[2]||0]),ct=a[5]?'<span class="d1o-ct '+esc(a[5])+'" title="How reliable this evidence is">'+esc(a[5])+' evidence</span>':'';
      h+='<li><span class="dv" title="'+(a[1]==='+'?'raises':(a[1]==='-'?'lowers':'neutral / no data'))+'">'+(cls?'<b class="'+cls+'" style="width:'+w+'%"></b>':'')+'</span><span class="g">'+esc(a[0])+ct+'</span><span class="tx">'+esc(a[3])+'</span></li>'});
    return h+'</ul>';
  }
  // "why this band" text; without NEWHA, say what was taken out and drop a "held at Likely" line that no longer applies
  function why(r){
    var t=r[19]||''; if(S.nw||r.share===undefined) return t;
    if(r[5]<.75) t=t.replace(/ Held at \u201cLikely\u201d until there is a U16\/17 result\./,'');
    var sh=Math.round(r.share*20)*5;
    return t.replace(/went D1\./,'went D1 (any conference).')+' Excluding NEWHA: '+(sh?'about '+sh+'%':'under 5%')+' of past D1 players rated about the same went to a NEWHA school, and that share is taken out.';
  }
  function card(r){
    r=view(r);
    var bt=backtest(r),atNewha=!S.nw&&r[6]&&D.meta.newha&&D.meta.newha.schools.indexOf(r[7])>=0;
    return '<div class="d1o-card"><div class="d1o-name">'+esc(r[1])+(r[6]?'<span class="d1o-tag c">Committed: '+esc(r[7])+(r[8]?' (D1 Tier '+r[8]+')':'')+'</span>':'')+'</div>'
      +'<div class="d1o-sub">'+esc(r[3])+' · Class of '+r[12]+' · born '+r[2]+(r[11]?' · '+esc(r[11]):'')+'</div>'
      +'<div class="d1o-sec">D1 outlook'+(S.nw?'':' (excl. NEWHA)')+'</div>'+scaleVis(r)
      +'<div class="d1o-sec">Tier if D1</div>'+tierVis(r)
      +'<div class="d1o-why2"><b>Why this band:</b> '+esc(why(r))+' <span class="d1o-inf '+esc(r[16])+'">'+esc(r[16])+' info</span> '+esc(r[17])+(bt?' '+esc(bt):'')+(r[6]?' (Estimated as if the commitment were not known.)':'')+(atNewha?' This commitment is to a NEWHA school, which these odds leave out.':'')+'</div>'
      +'<div class="d1o-sec">Key factors <span style="text-transform:none;letter-spacing:0;font-weight:500">— bar shows push up (green) or down (red); tag shows how reliable the evidence is</span></div>'+factorList(r)+'</div>';
  }
  var KEYS=['name','by','pos','lik','tier','camp','club','tpe'];
  // Refresh-proof: the tab, class, position, sort and looked-up player live in the URL hash (#outlook?gr=2029&pos=D&sk=lik&sd=-1&pk=...)
  function saveState(){
    if(!document.querySelector('.tab[data-tab="outlook"].active')) return;
    var q=new URLSearchParams({gr:S.gr,pos:S.pos,sk:S.sk,sd:String(S.sd)}); if(S.pk) q.set('pk',S.pk); var xo=Object.keys(S.off); if(xo.length) q.set('xby',xo.join(',')); if(S.fy!==null&&D&&S.fy!==D.meta.fifth) q.set('fy',String(S.fy)); if(S.nw) q.set('nw','1');
    try{history.replaceState(null,'',location.pathname+location.search+'#outlook?'+q.toString())}catch(e){}
  }
  function loadState(){
    var h=location.hash.slice(1); if(h.split('?')[0]!=='outlook') return;
    var q=new URLSearchParams(h.split('?')[1]||'');
    if(q.get('gr')) S.gr=q.get('gr'); S.pos=['F','D','G'].indexOf(q.get('pos'))>=0?q.get('pos'):'';
    S.nw=q.get('nw')==='1';
    var fy=q.get('fy'); S.fy=/^\d{1,3}$/.test(fy||'')?Math.min(100,+fy):null;
    if(KEYS.indexOf(q.get('sk'))>=0) S.sk=q.get('sk'); S.sd=q.get('sd')==='1'?1:-1; S.pk=q.get('pk')||''; S.off={}; (q.get('xby')||'').split(',').forEach(function(y){if(/^\d{4}$/.test(y))S.off[y]=1});
  }
  var COLS=[['name','Name'],['by','Born'],['pos','Pos'],['lik','D1 likelihood'],['tier','If D1'],['camp','Camps'],['club','Team'],['tpe','TPE (club games)']];
  function sortVal(r,k){
    switch(k){
      case 'name':return r[1].toLowerCase();
      case 'by':return r[2];
      case 'pos':return r[3];
      case 'club':return (r[11]||'\uffff').toLowerCase();   // no club listed sorts last
      case 'lik':return (r.length>20?r[20]:r[5])*1e7+(r.lo0===undefined?r[14]:r.lo0);
      case 'tier':return r[9][0]+2*r[9][1]+3*r[9][2]+4*r[9][3];   // expected tier (lower = better)
      case 'camp':return r[21]||0;                                // highest camp level reached, then quartile
      case 'tpe':return r[23]?5-r[23][0]:0;
    }return 0;
  }
  function campCell(r){return String((r[10]||[])[0]||'').split(', ').map(function(t){return'<div>'+esc(t.charAt(0).toUpperCase()+t.slice(1))+'</div>'}).join('')}
  function teamCell(r){
    var t=r[22]||[],tags=[];if(t[1])tags.push('major pipeline');if(t[0])tags.push('MHR #'+t[0]);
    return'<div>'+esc(r[11]||'—')+'</div>'+(tags.length?'<div class="d1o-sm">'+esc(tags.join(' · '))+'</div>':'');
  }
  var QN=['','Top quartile','2nd quartile','3rd quartile','Bottom quartile'];
  function tpeCell(r){
    var t=r[23];if(!t)return'<span class="d1o-na" title="No season with 5 or more tracked games">—</span>';
    var how=(r[3]==='G'?'Save %':'Key tracked metrics')+' vs players at the same level, position and season. '+t[3]+' games.';
    return'<div title="'+esc(how)+'"><div>'+QN[t[0]]+(r[3]==='G'?' <span class="d1o-sm">save %</span>':'')+'</div><div class="d1o-sm">'+esc(t[1])+' · '+esc(t[2])+(t[3]<10?' · few games':'')+'</div></div>';
  }
  // birth years present among the selected class's uncommitted players (all checked unless switched off)
  function yearBoxes(){
    var c={};D.rows.forEach(function(r){if(!r[6]&&String(r[12])===S.gr)c[r[2]]=1});
    return '<span class="l">Birth year</span>'+Object.keys(c).sort().map(function(y){return'<label><input type="checkbox" value="'+y+'"'+(S.off[y]?'':' checked')+'>'+y+'</label>'}).join('');
  }
  // Projected spots = seniors graduating the spring before the class arrives, minus the assumed 5th years (slider). The 5th years are
  // shared across positions in proportion to seniors (largest remainder, so F + D + G add up); US = each position's past US share.
  function fifth(){return S.fy===null?D.meta.fifth:S.fy}
  function spots(){
    var all=D.meta.positions&&D.meta.positions[S.gr]; if(!all) return null;
    // without NEWHA: its seniors, commits and past US share come out, and so does its share (by seniors) of the assumed 5th years
    var excl=!S.nw&&!!all.x,p=excl?Object.assign({},all,all.x,{later:all.x.later}):all;
    var u=D.meta.usShare; if(excl&&u&&u.x) u=Object.assign({},u,{byPos:u.x});
    var fy=excl&&all.seniors?Math.round(fifth()*p.seniors/all.seniors):fifth();
    var total=Math.max(0,p.seniors-fy),keys=['F','D','G',''],c={},part={},raw={},us={},sum=0,usAll=0;
    keys.forEach(function(k){c[k]=k?p.byPos[k]:p.seniors-p.byPos.F-p.byPos.D-p.byPos.G;raw[k]=p.seniors?c[k]*total/p.seniors:0;part[k]=Math.floor(raw[k]);sum+=part[k]});
    keys.slice().sort(function(a,b){return(part[a]-raw[a])-(part[b]-raw[b])}).slice(0,total-sum).forEach(function(k){part[k]++});
    ['F','D','G'].forEach(function(k){var b=u&&u.byPos[k];us[k]=b&&b.commits?Math.round(part[k]*b.us/b.commits):0;usAll+=us[k]});
    var v=S.pos?{p:p,seniors:c[S.pos],open:part[S.pos],us:us[S.pos]}:{p:p,seniors:p.seniors,open:total,us:usAll};
    v.u=u;v.fy=fy;v.excl=excl;
    // still open = projected minus commits listed so far, position by position (extra commits at one position do not use up another's)
    var cm=p.committed;
    if(cm){
      var ks=S.pos?[S.pos]:['F','D','G'],other=S.pos?{n:0,us:0}:cm[''];
      v.taken=other.n;v.takenUS=other.us;v.left=0;v.leftUS=0;
      ks.forEach(function(k){v.taken+=cm[k].n;v.takenUS+=cm[k].us;v.left+=Math.max(0,part[k]-cm[k].n);v.leftUS+=Math.max(0,us[k]-cm[k].us)});
      v.left=Math.max(0,v.left-other.n);v.leftUS=Math.max(0,v.leftUS-other.us);
    }
    return v;
  }
  // the explanation sits in a tooltip (hover, tap or keyboard focus)
  function openHTML(){
    var v=spots(); if(!v) return '';
    var p=v.p,u=v.u,fy=v.fy,out=v.excl?' outside NEWHA':'';
    var now={Sr:'seniors',Jr:'juniors',So:'sophomores',Fr:'freshmen'}[p.now];
    var who={F:'forwards',D:'defenders',G:'goalies'}[S.pos];
    var note5=v.excl?' ('+fifth()+' across all D1, less NEWHA\u2019s share by seniors)':'';
    var why=v.seniors+(who?' senior '+who:' seniors')+out+' graduating in spring '+esc(S.gr)+' ('+now+' on '+esc(p.season)+' rosters), minus '+(v.seniors-v.open)
      +(who?' (the '+who+'\u2019 share of the '+fy+' players assumed to stay for a 5th year'+note5+'). '+who.charAt(0).toUpperCase()+who.slice(1)+' only.':' players assumed to stay for a 5th year'+note5+'. All positions.');
    function share(k){var b=u.byPos[k];return b.commits?Math.round(100*b.us/b.commits)+'%':'n/a'}
    var us='';
    if(u){
      var cls='D1 commits'+out+' arriving in fall '+u.first+(u.last>u.first?(u.last===u.first+1?' and ':'\u2013')+u.last:'');
      us=who?'US: '+share(S.pos)+' of '+who.replace(/s$/,'')+' '+cls+' were American ('+u.byPos[S.pos].us+' of '+u.byPos[S.pos].commits+'), applied to '+v.open+'.'
        :'US: share of Americans among '+cls+' (forwards '+share('F')+', defense '+share('D')+', goalies '+share('G')+'), applied to each position and added up.';
    }
    var still='',note='';
    if(p.committed&&p.now==='Jr'){   // juniors only: earlier classes have barely started committing
      var over=!v.left&&v.taken>v.open?'<span class="q">'+(v.taken-v.open)+' over </span>':'';
      still='<div class="row"><span>Still open '+(S.pos?S.pos+' ':'')+'positions (US):</span><span>'+over+'<b>'+v.left+' ('+v.leftUS+')</b></span></div>';
      var kind={F:' forward',D:' defense',G:' goalie'}[S.pos]||'',day=String(D.meta.built).split('-');
      note='Still open: projected minus the '+v.taken+' D1'+kind+' commits'+out+' listed for this class as of '+(+day[1])+'/'+(+day[2])+'/'+day[0]+' ('+v.takenUS+' American).';
      var l=p.later,more=l?Math.round(l[S.pos||'all']/5)*5:0;
      if(l&&more>v.left) note+=' At this same point in their cycle, the classes that arrived in fall '+l.classes.join(' and ')+' still had about '+more+kind+' commits to come on average, so this figure may be low.';
    }
    return '<div class="row"><span>Total '+(S.pos?S.pos+' ':'')+'projected positions:</span><b>'+v.open+'</b></div>'
      +(u?'<div class="row"><span>Projected US '+(S.pos?S.pos+' ':'')+'positions<span class="q"> \u24d8</span>:</span><b>'+v.us+'</b></div>':'')
      +still
      +'<div class="d1o-tip" role="tooltip"><p>'+why+'</p>'+(us?'<p>'+us+'</p>':'')+(note?'<p>'+note+'</p>':'')+'</div>';
  }
  function tableHTML(){
    var rows=D.rows.filter(function(r){return !r[6]&&String(r[12])===S.gr&&(!S.pos||r[3]===S.pos)&&!S.off[r[2]]}).map(view);
    var k=S.sk,d=S.sd;
    rows.sort(function(a,b){var x=sortVal(a,k),y=sortVal(b,k);if(x<y)return -d;if(x>y)return d;return (b.p0===undefined?b[5]-a[5]:b.p0-a.p0)||(a[1]<b[1]?-1:1)});
    var total=rows.length;rows=rows.slice(0,500);
    var h='<div class="d1o-tw"><table class="d1o-t"><thead><tr>';
    COLS.forEach(function(c){var lbl=c[0]!=='lik'?c[1]:S.nw?'D1 likelihood':'D1 likelihood (excl. NEWHA)';h+='<th class="srt" data-k="'+c[0]+'" title="Sort by '+esc(lbl)+'">'+esc(lbl)+(S.sk===c[0]?'<span class="ar">'+(S.sd<0?'▼':'▲')+'</span>':'')+'</th>'});
    h+='<th aria-label="Count markers"></th></tr></thead><tbody>';
    var n=rows.length;
    function span(a){var b=Math.min(a+24,n);return a===b?String(a):a+'\u2013'+b}
    // quiet count markers either side of each heavier line: the block ending above it and the block starting below it
    function mark(i){
      if((i+1)%25===0&&i+1<n) return '<td class="mk up">'+span(i-23)+' \u2191</td>';
      if(i&&i%25===0) return '<td class="mk dn">'+span(i+1)+' \u2193</td>';
      return '<td class="mk"></td>';
    }
    rows.forEach(function(r,i){h+='<tr'+((i+1)%25===0&&i+1<n?' class="m25"':'')+'><td><a href="playerview.html?pk='+encodeURIComponent(r[0])+'">'+esc(r[1])+'</a></td><td>'+r[2]+'</td><td>'+esc(r[3])+'</td><td>'+miniVis(r)+'</td><td>'+tierMini(r)+'</td><td class="cmp">'+campCell(r)+'</td><td>'+teamCell(r)+'</td><td>'+tpeCell(r)+'</td>'+mark(i)+'</tr>'});
    return h+'</tbody></table></div>'+(total?'<p class="d1o-note" style="margin-top:8px">'+total+' uncommitted players'+(total>500?' (showing the first 500)':'')+'. Click a column heading to sort. A heavier line marks every 25 players. A pale band marked “Low info” means no U16–17 result is possible yet.</p>':'<p class="d1o-note">No uncommitted players in this group.</p>');
  }
  function render(){
    el.innerHTML='<div class="d1o-card"><h2>Look up a player</h2><div class="searchwrap"><input id="d1oq" class="search" type="search" autocomplete="off" placeholder="Search for a player by name…"><div id="d1os" class="suggest"></div></div><div id="d1ores" style="margin-top:14px"></div></div>'
      +'<div class="d1o-card"><h2>Uncommitted prospects, strongest outlook first</h2><div class="d1o-top"><div class="d1o-ctl"><select id="d1oby">'+gradOpts()+'</select><select id="d1opos"><option value="">All positions</option><option value="F">Forwards</option><option value="D">Defense</option><option value="G">Goalies</option></select><span class="d1o-yrs" id="d1oyrs"></span></div><div class="d1o-spots"><label class="d1o-nw"><input type="checkbox" id="d1onw">Include NEWHA schools</label><label class="d1o-fy">Assumed total 5th years<input type="range" id="d1ofy" min="0" max="100" step="1"><b id="d1ofyv"></b></label><div class="d1o-open" id="d1oopen" tabindex="0"></div></div></div><div id="d1ot"></div></div>';
    var by=el.querySelector('#d1oby'),pos=el.querySelector('#d1opos'),q=el.querySelector('#d1oq'),sg=el.querySelector('#d1os'),res=el.querySelector('#d1ores'),tb=el.querySelector('#d1ot');
    by.value=S.gr;pos.value=S.pos;
    function t(){tb.innerHTML=tableHTML();saveState();Array.prototype.forEach.call(tb.querySelectorAll('th.srt'),function(th){th.onclick=function(){var k=th.getAttribute('data-k');if(S.sk===k)S.sd=-S.sd;else{S.sk=k;S.sd=(k==='lik'||k==='camp'||k==='tpe')?-1:1}t()}})}
    var yrs=el.querySelector('#d1oyrs'),op=el.querySelector('#d1oopen');
    function head(){yrs.innerHTML=yearBoxes();op.innerHTML=openHTML();Array.prototype.forEach.call(yrs.querySelectorAll('input'),function(c){c.onchange=function(){if(c.checked)delete S.off[c.value];else S.off[c.value]=1;t()}})}
    head();
    var fy=el.querySelector('#d1ofy'),fyv=el.querySelector('#d1ofyv');
    fy.value=fifth();fyv.textContent=fifth();
    fy.oninput=function(){S.fy=+fy.value;fyv.textContent=fy.value;op.innerHTML=openHTML()};
    fy.onchange=function(){fy.oninput();saveState()};
    var nw=el.querySelector('#d1onw');nw.checked=S.nw;
    nw.onchange=function(){S.nw=nw.checked;if(res.innerHTML&&S.pk){var pr=D.rows.filter(function(r){return r[0]===S.pk})[0];if(pr)res.innerHTML=card(pr)}head();t()};
    by.onchange=function(){S.gr=by.value;S.off={};head();t()};pos.onchange=function(){S.pos=pos.value;head();t()};
    q.oninput=function(){var m=findRows(q.value);sg.innerHTML=m.map(function(r,i){return'<div class="sugg-item" data-i="'+i+'">'+esc(r[1])+' <span style="color:var(--muted);font-size:12px">'+esc(r[3])+' · Class of '+r[12]+'</span></div>'}).join('');sg.classList.toggle('open',m.length>0);
      Array.prototype.forEach.call(sg.querySelectorAll('.sugg-item'),function(n){n.onclick=function(){var r=m[+n.dataset.i];q.value=r[1];sg.classList.remove('open');res.innerHTML=card(r);S.pk=r[0];saveState()}})};
    document.addEventListener('click',function(e){if(!e.target.closest('#d1oq,#d1os'))sg.classList.remove('open')});
    t();
    if(S.pk){var pr=D.rows.filter(function(r){return r[0]===S.pk})[0];if(pr){q.value=pr[1];res.innerHTML=card(pr)}}
  }
  function start(opt){
    var st=document.createElement('style');st.textContent=CSS;document.head.appendChild(st);
    el.innerHTML='<p class="d1o-note">Loading\u2026</p>';
    fetch(opt.url,{cache:'no-store',credentials:'same-origin'}).then(function(r){return r.ok?r.json():Promise.reject(r.status)}).then(function(j){D=j;render()})
      .catch(function(e){el.innerHTML='<p class="d1o-note">Couldn\u2019t load the D1 outlook data ('+esc(e)+').</p>'});
  }
  // Signed-in users: nothing is shown or fetched unless Cloudflare Access reports a signed-in email.
  window.D1Outlook={sync:function(){saveState()},init:function(node,opt){
    el=node; loadState();   // read the saved view from the URL hash before anything can overwrite it
    fetch('/cdn-cgi/access/get-identity',{credentials:'same-origin'}).then(function(r){return r.ok?r.json():Promise.reject()}).then(function(id){
      if(!(id&&id.email)) return;
      var tab=document.querySelector('.tab[data-tab="outlook"]'); if(tab) tab.style.display=''; if(/^#outlook/.test(location.hash)&&window.pvGoToTab) window.pvGoToTab('outlook');
      start(opt);
    }).catch(function(){});
  }};
})();
