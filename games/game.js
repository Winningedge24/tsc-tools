(function () {
  "use strict";

  var route = new URLSearchParams(location.search).get("mode");
  var swings = route === "swings";
  if (!swings && route !== "standard" && route !== "historical") return;
  var historical = swings || route === "historical";
  document.getElementById("games-library").hidden = true;
  document.getElementById("games-player").hidden = false;
  document.getElementById("historical-setup").hidden = !historical;
  var roundCard = document.getElementById("game-round");
  roundCard.hidden = historical;
  if (historical) {
    document.getElementById("game-title").textContent = "Historical Price Action";
    document.title = "Historical Price Action · TSC Tools";
  } else {
    document.title = "Price Action Drill · TSC Tools";
  }

  var model = window.PriceActionPatterns;
  var progressKey = "tsc-price-action-level";
  var unlocked = 0;
  try { unlocked = Math.max(0, Math.min(model.levels.length - 1, Math.floor(Number(localStorage.getItem(progressKey))) || 0)); }
  catch (error) { /* keep progression for this visit */ }

  var canvas = document.getElementById("chart");
  if (!canvas) return;
  var context = canvas.getContext("2d");
  var roundLabel = document.getElementById("round");
  var scoreLabel = document.getElementById("score");
  var streakLabel = document.getElementById("streak");
  var choices = [];
  var answers = document.getElementById("answers");
  var levelSelect = document.getElementById("level");
  var level;
  var history = window.PriceActionHistory;
  var realData = null;
  var realMode = false;
  var playbookMode = false;
  var drill = new URLSearchParams(location.search).get("drill");
  var entryMode = drill==="trend-breakout"?"breakout":"pullback";
  var structureMode = route==="historical" && ["structure","pullback","trend-breakout"].includes(drill);
  function structureTitle(){return "Noise or trend? · "+(entryMode==="breakout"?"Breakout":"Pullback");}
  if (structureMode) { document.getElementById("game-title").textContent=structureTitle(); document.title=structureTitle()+" · TSC Tools"; }
  var playbookRules = document.getElementById('playbook-rules');
  var fileInput = document.getElementById("history-file");
  var importStatus = document.getElementById("history-status");
  var modeButton = document.getElementById("history-mode");
  var levelControls = roundCard.querySelector(".drill-level");
  var rules = document.getElementById("history-rules");
  var chartSource = document.getElementById("chart-source");
  var skipReveal = document.createElement("button");
  var reads;
  var feedback = document.getElementById("feedback");
  var next = document.getElementById("next");
  var table = document.getElementById("candle-data");
  var deck, round, correct, streak, answered, chart;
  var priceFormat = new Intl.NumberFormat(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  // Freeze levels at the decision close. Process the reveal chronologically.
  function swingLesson(read){
    if(read.answer!=="up" && read.answer!=="down")return null;
    const up=read.answer==="up", sign=up?1:-1;
    const [prior,next]=read.marks.filter(m=>m.above===up);
    const turn=read.marks.filter(m=>m.above!==up)[1];
    const known=Math.max(turn.bar+2,turn.confirm);
    const level=priceFormat.format(prior.price);
    const edge=up?"high":"low", side=up?"above":"below";
    const crosses=b=>sign*(b.close-prior.price)>0;
    const closes=read.candles.slice(prior.bar+1).filter(crosses).length;
    const move=priceFormat.format(Math.abs(next.price-prior.price));
    const timing="Bar "+(turn.bar+1)+" marks the "+(up?"higher low":"lower high")+". We could only confirm it after bar "+(known+1)+" closed. The "+(up?"yellow":"blue")+" dot shows the turn, not an entry.";
    const test="The drill needs two closes in a row "+side+" bar "+(prior.bar+1)+"’s "+edge+" ("+level+"). ";
    const missing=closes===0?"No candle closed there.":closes===1?"Only one candle closed there.":"The closes there weren’t consecutive.";
    const wick="Bar "+(next.bar+1)+" reached "+move+" points "+side+" bar "+(prior.bar+1)+"’s "+edge+". "+(crosses(read.candles[next.bar])?"One close alone isn’t enough.":"Its wick crossed the level, but its close didn’t.");
    return {prior,turn,known,timing,wick,block:test+missing,label:(up?"Above ":"Below ")+level};
  }

  function tradeBlock(read){
    if(read.state==="Broken structure")return read.condition;
    if(read.state==="Weakening")return read.condition+" Wait for a fresh push and a pullback that holds.";
    if(read.answer==="mixed")return "The swings didn’t establish a trend by bar 36. A later breakout is new information. Wait for a new pair of highs and lows to agree.";
    if(read.answer==="impulse")return "One fast push doesn’t establish a trend. Wait for a pullback and a second push that confirm the direction.";
    if(read.confirmed!==true){
      if(read.answer==="flag"||read.answer==="pennant")return "You can recognize the shape without trading it. We couldn’t confirm an intact trend in the same direction before and through the pause.";
      return (read.swingGuide || swingLesson(read)).block;
    }
    return "";
  }

  function replayEntry(read,direct){
    const bars=read.candles, future=read.future, end=bars[bars.length-1].close;
    const kind=read.answer, range=kind==="mixed", impulse=kind==="impulse";
    let up=kind==="up", high,low;
    if(kind==="up" || kind==="down"){
      high=read.marks.filter(m=>m.above).slice(-1)[0].price;
      low=read.marks.filter(m=>!m.above).slice(-1)[0].price;
    }else{
      const start=range?read.focusIndex:impulse?read.readStart:read.poleEnd+1;
      const section=bars.slice(start);
      high=Math.max(...section.map(b=>b.high));
      low=Math.min(...section.map(b=>b.low));
      if(!range)up=(impulse?end:bars[read.poleEnd].close)>bars[read.readStart].close;
    }
    const plan={high,low,side:range?0:up?1:-1};
    const blocked=tradeBlock(read);
    if(blocked)return {...plan,blocked};
    const pass=(reason,eventBar)=>Object.assign(plan,{reason,eventBar});
    if(!(high>low))return pass("unclear");
    let broken=!range && (up?end>high:end<low);
    // Avoid chasing a large gap or a weak breakout close.
    function breakout(bar,candle){
      const span=candle.high-candle.low;
      if(span<=0 || plan.side*(candle.close-candle.open)<=0 ||
         (plan.side>0?candle.high-candle.close:candle.close-candle.low)>span*0.4)
        return pass("weakClose",bar);
      const next=future[bar-36];
      const level=plan.side>0?high:low;
      plan.breakBar=bar;
      if(!next)return pass("lastBreak",bar);
      if(plan.side*(next.open-candle.close)>read.average*0.5)return pass("chase",bar+1);
      if(plan.side*(next.open-level)<=0)return pass("lostBreak",bar+1);
      const stop=plan.side>0?candle.low:candle.high;
      if(plan.side*(next.open-stop)<=0)return pass("badStop",bar+1);
      return Object.assign(plan,{entry:next.open,stop,target:2*next.open-stop,bar:bar+1});
    }
    if(broken){
      plan.breakBar=36;
      if(direct)return breakout(36,bars[35]);
    }
    // A trend bounce can qualify before a breakout. Evaluate each close
    // with frozen swing references and inspect only the next open for a fill.
    if(!direct && !broken && (kind==="up"||kind==="down")){
      for(let k=0;k<=future.length;k++){
        const visible=bars.concat(future.slice(0,k));
        const last=visible[visible.length-1], sign=plan.side, level=up?high:low;
        if(sign*(last.close-level)>0 || sign*(last.close-(up?low:high))<0)break;
        const test=setupLesson(visible,read.marks,kind,read.focusIndex,read.readStart,read.poleEnd,read.alignment,read.confirmed);
        if(!test.bounce)continue;
        const next=future[k];
        if(!next){plan.bounceMiss="The bounce came on the last bar. No next open was available.";break;}
        const entry=next.open,stop=test.bounce.stop;
        const risk=sign*(entry-stop),room=sign*(level-entry);
        if(risk<=0 || room<risk || sign*(entry-last.close)>read.average*0.5 || sign*(entry-test.bounce.trigger)<=0){
          plan.bounceMiss="The next open lost the bounce level or left too little room.";
          continue;
        }
        return Object.assign(plan,{entry,stop,target:2*entry-stop,bar:37+k,bounce:test.bounce});
      }
    }
    for(let i=0;i<future.length;i++){
      const b=future[i];
      const s=plan.side, level=s>0?high:low;
      if(s*(b.close-(s>0?low:high))<0)return pass("invalid",37+i);
      if(!broken){
        if(s*(b.close-level)>0){broken=true;plan.breakBar=37+i;if(direct)return breakout(37+i,b);}
        continue;
      }
      if(s*(b.close-level)<=0)return pass("failed",37+i);
      const stop=s>0?b.low:b.high;
      if(s*(stop-level)>0)continue;
      if(i+1>=future.length)return pass("late",37+i);
      const entry=future[i+1].open;
      if(s*(entry-b.close)>read.average*0.5)return pass("chase",38+i);
      if(s*(entry-level)<=0)return pass("gap",38+i);
      return Object.assign(plan,{entry,stop,target:entry+(entry-stop),bar:38+i});
    }
    return pass(broken?"untested":"inside");
  }

  function replayLesson(read,p,fmt,direct){
    const long=p.side>0, level=fmt(long?p.high:p.low);
    const side=long?"long":"short", beyond=long?"above ":"below ";
    if(p.bounce)return "See bar "+(p.bar-1)+" close "+beyond+fmt(p.bounce.trigger)+"? The pullback held. The simulated "+side+" starts at the next open, before the prior swing breaks.";
    if(p.reason==="weakClose")return "The break lacked a strong finish. This drill needs a candle moving with the break and closing in the outer 40% of its range.";
    if(p.reason==="chase")return "The next open ran more than half an average candle beyond the signal. The drill skips that late entry.";
    if(p.reason==="unclear")return "The levels overlap. I’d wait for a clearer setup.";
    if(!p.side)return "Price stayed inside the range on closing prices. Neither edge triggered.";
    const start=p.breakBar?"Bar "+p.breakBar+" closed "+beyond+level+". ":"";
    if(p.bar)return start+(direct?"The next open held that level. This entry takes the break without waiting for a retest.":"Bar "+(p.bar-1)+" touched that level and closed "+beyond+"it. That’s the retest I was waiting for.");
    const n=p.eventBar;
    if(p.reason==="invalid")return start+"Bar "+n+" closed past "+fmt(long?p.low:p.high)+", canceling the "+side+".";
    if(p.reason==="failed")return start+"Bar "+n+" closed back through "+level+". The retest failed.";
    if(p.reason==="late"||p.reason==="lastBreak")return start+"The replay ended before the next entry open.";
    if(p.reason==="gap"||p.reason==="lostBreak")return start+"Bar "+n+" opened back on the wrong side of "+level+".";
    if(p.reason==="badStop")return start+"The next open left no valid stop distance.";
    if(p.reason==="untested")return start+(p.breakBar===48?"There was no time for a retest.":"Price never returned to test "+level+".");
    if(!direct && (read.answer==="up"||read.answer==="down"))return p.bounceMiss||"No pullback met the bounce and risk rules. Price also never closed "+beyond+level+" for a retest.";
    return "No candle closed "+beyond+level+". "+(direct?"The break never happened.":"There was no broken level to retest.");
  }

  const replayBox=document.getElementById("entry-replay");
  // Review the highlighted turn after grading. Recompute eligibility at
  // each close from its own prefix. Only the following open can fill it.
  function reviewTurn(read){
    const bars=read.candles, up=read.answer==="up", side=up?1:-1;
    const turn=read.swingGuide.turn, n=turn.bar+1;
    const prior=read.marks.filter(m=>m.above===up).at(-1);
    if(prior.bar>=turn.bar)return null;
    let reason="There was no confirmed turn with room to enter before bar 36.";
    for(let i=turn.bar+2;i<bars.length-1;i++){
      const snapshot=history.structure(bars.slice(0,i+1),true);
      if(snapshot.answer!==read.answer || snapshot.state!=="Active" || !snapshot.confirmed)continue;
      const pivot=snapshot.marks.filter(m=>m.above!==up).at(-1);
      const edge=snapshot.marks.filter(m=>m.above===up).at(-1);
      if(pivot.bar!==turn.bar || edge.bar>=pivot.bar)continue;
      if(snapshot.alignment!=="aligned"){reason="The wider move didn’t support the turn.";continue;}
      const level=up?bars[i-1].high:bars[i-1].low;
      if(side*(bars[i].close-level)<=0){reason="Price didn’t close "+(up?"above the previous high.":"below the previous low.");continue;}
      const entry=bars[i+1].open,stop=pivot.price,risk=side*(entry-stop);
      const room=side*(edge.price-entry);
      if(side*(entry-level)<=0 || risk<=0){reason="The next open lost the signal.";break;}
      if(side*(entry-bars[i].close)>snapshot.average*0.5){reason="The next open ran too far past the signal.";break;}
      if(room<risk){reason="At bar "+(i+2)+", "+(room<=0?"price had already reached the old extreme.":"only "+priceFormat.format(room)+" points remained to the old "+(up?"high":"low")+" against "+priceFormat.format(risk)+" points of risk.");break;}
      return {bar:i+2,side,entry,stop,target:entry+side*risk,inside:true,
        lesson:"Bar "+n+" was the pullback. Bar "+(i+1)+" closed "+(up?"above the previous high":"below the previous low")+" at "+priceFormat.format(bars[i].close)+". The simulated "+(up?"long":"short")+" starts at the next open. The stop sits at the turn."};
    }
    return {miss:"Bar "+n+" pullback skipped. "+reason};
  }
  // Replay the latest marked leg. Only a prefix can establish the trend.
  // A rejection order lives for one candle. Do not rank trades by outcome.
  function earlyPullback(read){
    const blocked=tradeBlock(read);
    if(blocked)return {blocked};
    if(!read.swingGuide)return {blocked:"Early needs a trend pullback. Use Confirmed to review the pattern retest."};
    const bars=read.candles.concat(read.future), up=read.answer==="up", side=up?1:-1;
    const fmt=n=>priceFormat.format(n);
    const anchor=read.marks.filter(m=>m.above===up).at(-1);
    const opposite=up?"low":"high", extreme=up?"high":"low";
    let miss="No rejection candle closed back with the trend after the pullback.";
    for(let j=anchor.bar+2;j<bars.length-1;j++){
      const b=bars[j], prev=bars[j-1], span=b.high-b.low;
      if(j>=36 && side*(b.close-read.swingGuide.turn.price)<0){
        miss+=" Bar "+(j+1)+" then broke the original swing.";
        break;
      }
      if(side*(b.close-b.open)<=0 || side*(prev.close-prev.open)>=0 ||
         side*(b.close-prev.close)<=0 || side*(b.close-(b.high+b.low)/2)<=0 || span<=0)continue;
      const snap=history.structure(bars.slice(0,j+1),true);
      if(snap.answer!==read.answer || snap.state!=="Active" || !snap.confirmed || snap.alignment!=="aligned"){
        miss="Bar "+(j+1)+" turned, but the trend and wider move didn’t both qualify at that close.";
        continue;
      }
      const edge=snap.marks.filter(m=>m.above===up).at(-1);
      if(edge.bar<anchor.bar || edge.bar>=j-1)continue;
      const pull=bars.slice(edge.bar+1,j+1);
      const stop=up?Math.min(...pull.map(x=>x.low)):Math.max(...pull.map(x=>x.high));
      const trigger=b[extreme], next=bars[j+1];
      const reason="Bar "+(j+1)+" rejected the pullback. ";
      if(side*(next[extreme]-trigger)<=0){
        miss=reason+"The next candle didn’t cross "+fmt(trigger)+".";
        continue;
      }
      const gap=side*(next.open-trigger)>0;
      const entry=gap?next.open:trigger, risk=side*(entry-stop), room=side*(edge.price-entry);
      if(risk<=0 || side*(next.open-stop)<=0)return {blocked:reason+"The next open invalidated the stop."};
      if(side*(entry-trigger)>snap.average*0.5)return {blocked:reason+"The next open jumped too far past the trigger."};
      if(room<risk)return {blocked:reason+(room<=0?"Price had already reached the prior "+extreme+".":fmt(room)+" points to the prior "+extreme+" versus "+fmt(risk)+" points of risk. This drill requires at least 1R.")};
      if(!gap && side*(next[opposite]-stop)<=0)return {blocked:reason+"The next bar crossed both trigger and stop. Candle data can’t show which came first."};
      return {early:true,trigger,gap,bar:j+2,side,entry,stop,target:entry+side*risk,
        lesson:"Gold ring · "+reason+"Bar "+(j+2)+(gap?" opened past ":" crossed ")+fmt(trigger)+". The stop is at the pullback "+opposite+". "+fmt(room)+" points to the prior "+extreme+" versus "+fmt(risk)+" at risk."};
    }
    return {blocked:miss};
  }
  function showReplay(){
    let p=replayEntry(chart,entryMode==="breakout");
    if(entryMode==="pullback" && chart.swingGuide && !p.blocked){
      const earlier=reviewTurn(chart);
      if(earlier?.inside)p=earlier;
      else if(earlier)p.earlierMiss=earlier.miss;
    }
    if(entryMode==="pullback")chart.early=earlyPullback(chart);
    chart.plan=chart[entryMode]=p;
  }
  function tradeResult(future,p){
    for(let i=p.bar-1;i<future.length;i++){
      const b=future[i],long=p.side>0;
      const stop=long?b.low<=p.stop:b.high>=p.stop;
      const target=long?b.high>=p.target:b.low<=p.target;
      if(p.side*(b.open-p.stop)<=0)return "Stop reached at bar "+(1+i)+" open.";
      if(p.side*(b.open-p.target)>=0)return "Target reached at bar "+(1+i)+" open.";
      if(stop && target)return "Bar "+(1+i)+" touched both levels. Order unknown.";
      if(stop||target)return (stop?"Stop":"Target")+" reached first on bar "+(1+i)+".";
    }
    return "Neither level was reached by bar 48.";
  }
  function displayPlan(name){
    const p=chart.plan=chart[name];
    const fmt=n=>priceFormat.format(n);
    if(!p.early)p.lesson=p.blocked || (p.inside?p.lesson:(p.earlierMiss?p.earlierMiss+" Later replay · ":"")+replayLesson(chart,p,fmt,name==="breakout"));
    replayBox.hidden=false;
    replayBox.replaceChildren();
    const title=document.createElement("strong");
    const label=name==="pullback"?"Confirmed":name==="early"?"Early":"Breakout";
    title.textContent=label+(p.bar?" · Simulated "+(p.side>0?"long":"short")+" · bar "+p.bar+(p.early&&!p.gap?" at ":" open at ")+fmt(p.entry):" · No entry");
    replayBox.appendChild(title);

    if(p.bar){
      const levels=document.createElement("div");
      levels.textContent="Stop "+fmt(p.stop)+" · Target "+fmt(p.target)+" (1R)";
      replayBox.appendChild(levels);
      const result=document.createElement("div");
      result.textContent=tradeResult(chart.candles.concat(chart.future),p);
      replayBox.appendChild(result);
    }
  }

  function drawReplay(p,ctx,x,y,right,ink,bg,upColor,downColor){
    ctx.save();
    ctx.font="bold 10px system-ui";
    ctx.textAlign="right";
    ctx.textBaseline="middle";
    const edge=p.bar?x(p.bar-1):x(35)+(x(36)-x(35))/2;
    if(p.early){
      const px=x(p.bar-2),py=y(p.trigger);
      ctx.beginPath();ctx.arc(px,py,5,0,Math.PI*2);
      ctx.strokeStyle="#e4aa40";ctx.lineWidth=2;ctx.stroke();
    }
    function line(value,label,color,start,offset){
      const py=y(value);
      ctx.strokeStyle=color;
      ctx.lineWidth=1.5;
      ctx.setLineDash(label==="Entry"?[]:[4,2]);
      ctx.beginPath();ctx.moveTo(start,py);ctx.lineTo(right,py);ctx.stroke();
      ctx.setLineDash([]);
      const ly=py+offset;
      ctx.strokeStyle=bg;ctx.lineWidth=3;
      ctx.strokeText(label,edge-(p.early?18:4),ly);
      ctx.fillStyle=color;ctx.fillText(label,edge-(p.early?18:4),ly);
    }
    if(p.bar){
      const space=Math.max(0,14-Math.abs(y(p.entry)-y(p.stop)));
      line(p.stop,"Stop",downColor,edge,space*p.side);
      line(p.target,"1R",upColor,edge,-space*p.side);
      line(p.entry,"Entry",ink,edge,0);
      ctx.beginPath();ctx.arc(x(p.bar-1),y(p.entry),4,0,Math.PI*2);
      ctx.fillStyle=ink;ctx.fill();ctx.strokeStyle=bg;ctx.lineWidth=1.5;ctx.stroke();
    }else if(p.high>p.low){
      if(p.reason==="invalid"){
        const offset=Math.max(0,15-Math.abs(y(p.high)-y(p.low)));
        line(p.side>0?p.low:p.high,"Canceled",downColor,edge,offset*p.side);
      }
      if(p.side>=0)line(p.high,"Break ↑",ink,edge,p.side?0:-6);
      if(p.side<=0)line(p.low,"Break ↓",ink,edge,p.side?0:6);
    }
    ctx.restore();
  }

  let view="both";
  const tabs=document.getElementById("coach-tabs");
  const lesson=document.getElementById("coach-note");
  // This lesson is frozen at the decision candle. Never pass replay bars into it.
  function setupLesson(bars,marks,kind,focus,start,poleEnd,alignment,confirmed){
    const end=bars.length-1, close=bars[end].close;
    const fmt=n=>priceFormat.format(n);
    const points=[];
    function add(index,price,name){points.push({index,price,name});}
    function finish(text,decision="I’d wait."){return {points,text,decision};}
    if(kind!=="up" && kind!=="down"){
      const from=kind==="mixed"?focus:kind==="impulse"?start:poleEnd+1;
      const section=bars.slice(from);
      const high=Math.max(...section.map(b=>b.high)),low=Math.min(...section.map(b=>b.low));
      add(from+section.findIndex(b=>b.high===high),high,"Top");
      add(from+section.findIndex(b=>b.low===low),low,"Bottom");
      if(kind==="mixed")return finish("The swings give me no clear direction. I’d reconsider after a close outside "+fmt(low)+"–"+fmt(high)+" and a retest that holds.","I’d pass for now.");
      const rising=(kind==="impulse"?close:bars[poleEnd].close)>bars[start].close;
      const boundary=fmt(rising?high:low);
      if(kind==="impulse")return finish("Price moved fast. I wouldn’t chase it. I’d watch for a pullback that holds "+(rising?"above "+fmt(low):"below "+fmt(high))+" and a fresh push toward "+boundary+".");
      return finish("The "+(kind==="flag"?"flag":"pennant")+" is still forming. I’d want a close "+(rising?"above ":"below ")+boundary+" and a retest that holds. A break "+(rising?"below "+fmt(low):"above "+fmt(high))+" cancels that idea.");
    }
    const up=kind==="up", sign=up?1:-1;
    const peak=marks.filter(p=>p.above===up).slice(-1)[0];
    const base=marks.filter(p=>p.above!==up).slice(-1)[0];
    const edge=up?"high":"low", counter=up?"low":"high";
    const beyond=up?"above ":"below ";
    const last=up?"higher low":"lower high";
    add(peak.bar,peak.price,up?"Peak":"Dip");
    add(base.bar,base.price,up?"Higher low":"Lower high");
    const guard="A close "+(up?"below ":"above ")+fmt(base.price)+" would break the "+last+".";
    if(sign*(close-peak.price)>0)
      return finish("Price already closed "+beyond+fmt(peak.price)+". I’d wait for a retest. "+guard);
    const after=bars.slice(peak.bar+1);
    if(after.some(b=>sign*(b.close-peak.price)>0))
      return finish("Price cleared "+fmt(peak.price)+" but came back inside. The breakout lost ground. "+guard);
    const threshold=bars[end-1][edge];
    const pulled=bars.slice(peak.bar+1,end).some((b,i)=>sign*(b.close-bars[peak.bar+i].close)<0);
    if(!pulled)return finish("The trend is visible, but there’s no clear pullback before this candle. "+guard);
    const counterPrice=up?Math.min(...after.map(b=>b[counter])):Math.max(...after.map(b=>b[counter]));
    if(sign*(counterPrice-base.price)<=0)
      return finish("The pullback reached the "+last+" at "+fmt(base.price)+". A wick can cross it while the close still holds. Look for a fresh swing before assuming continuation.");
    if(sign*(peak.price-threshold)<=0)
      return finish("Price pulled back. The prior candle’s "+edge+" is already at or beyond the swing "+edge+", so it gives no earlier signal. "+guard);
    add(end-1,threshold,"Bounce test");
    const bounced=sign*(close-threshold)>0;
    const bias=up?"long":"short";
    if(!bounced)return finish("The pullback hasn’t broken the "+last+", but bar 36 didn’t close "+beyond+fmt(threshold)+". I’d want a fresh close "+beyond+"the previous candle’s "+edge+" first. "+guard);
    if(alignment!=="aligned" || !confirmed){
      const reason=!confirmed?"The prior swing break lacks two confirming closes.":alignment==="opposed"?"The broader move runs against this trend.":"The full chart made little progress.";
      return finish("I see a bounce, but I’d skip this early "+bias+". "+reason+" I’d reconsider after a break and retest of "+fmt(peak.price)+".","I’d pass on this pullback.");
    }
    const risk=sign*(close-counterPrice),room=sign*(peak.price-close);
    const space=fmt(room)+" points to the prior "+edge+" versus "+fmt(risk)+" back to the pullback "+counter+" at "+fmt(counterPrice)+".";
    if(risk<=0||room<=0||room<risk)return finish("There’s too little room at this close. "+space+" I’d wait for a better price.","I’d pass.");
    const signal=finish("Bar 36 closed "+beyond+fmt(threshold)+" after the pullback. At "+fmt(close)+", there’s "+space+" I’d reassess at the next open and skip if the room shrinks below the risk.","I’d consider a "+bias+".");
    signal.bounce={stop:counterPrice,trigger:threshold};
    return signal;
  }

  function drawSetup(ctx,points,x,y,left,right,ink,bg){
    ctx.save();
    ctx.font="bold 11px system-ui";
    ctx.textBaseline="middle";
    ctx.textAlign="left";
    const entries=points.slice().sort((a,b)=>b.price-a.price);
    let lastY=12;
    entries.forEach((p,i)=>{
      const py=y(p.price),px=x(p.index);
      const ly=Math.max(lastY+18,Math.min(py,y(Math.min(...chart.candles.map(b=>b.low)))+12-18*(entries.length-1-i)));
      lastY=ly;
      const color=p.name==="Bounce test"?getComputedStyle(canvas).getPropertyValue("--leg-color").trim():ink;
      ctx.strokeStyle=color;ctx.fillStyle=color;
      ctx.lineWidth=1.5;ctx.setLineDash([4,3]);
      ctx.beginPath();ctx.moveTo(left,py);ctx.lineTo(right,py);ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();ctx.arc(px,py,4,0,Math.PI*2);ctx.fill();
      const tx=px<left+(right-left)*0.45?right-ctx.measureText(p.name).width-4:left+4;
      ctx.lineWidth=4;ctx.strokeStyle=bg;
      ctx.strokeText(p.name,tx,ly);ctx.fillText(p.name,tx,ly);
    });
    ctx.restore();
  }
  function coachText(){
    const kind=chart.answer;
    const peaks=chart.marks.filter(m=>m.above), dips=chart.marks.filter(m=>!m.above);
    function compare(pair,high){
      const name=high?"high":"low";
      if(pair.length<2)return "There aren’t two marked "+name+"s to compare yet.";
      const [a,b]=pair,change=b.price-a.price;
      const hint=high?"top":"bottom";
      return "Look at the "+hint+" wicks. Bar "+(b.bar+1)+" reached "+priceFormat.format(b.price)+", "+
        (change?priceFormat.format(Math.abs(change))+" points "+(change>0?"above":"below"):"level with")+" bar "+(a.bar+1)+" ("+priceFormat.format(a.price)+").";
    }
    if(view==="setup")return chart.setup.text;
    if(view==="highs")return compare(peaks,true);
    if(view==="lows")return compare(dips,false);
    if(view==="early"||view==="breakout"||view==="pullback")return chart.plan.lesson;
    if(kind==="impulse")return "Follow the line from bar "+(chart.readStart+1)+" to 36. Price pushed "+(chart.candles[35].close>chart.candles[chart.readStart].close?"up":"down")+" quickly. One strong push alone doesn’t establish a trend.";
    if(kind==="flag")return "See how the two lines lean back together after the push? That nearly parallel pause forms a flag.";
    if(kind==="pennant")return "Follow the two lines after the push. The highs fall and the lows rise, squeezing price into a pennant.";
    if(peaks.length<2||dips.length<2)return "We need two peaks and two dips to compare. There aren’t enough clear turns here to call a trend.";
    const h=peaks[1].price-peaks[0].price,l=dips[1].price-dips[0].price;
    if(kind==="mixed"){
      if(h*l>0)return "The swings lined up at first. Then price closed "+(h>0?"below the last higher low":"above the last lower high")+", breaking that structure.";
      return "The highs "+(h>0?"rose":h<0?"fell":"stayed level")+" and the lows "+(l>0?"rose":l<0?"fell":"stayed level")+". They need to move the same way to show a trend.";
    }
    const up=kind==="up";
    return "See the "+(up?"higher high":"lower high")+" at bar "+(peaks[1].bar+1)+"? Now compare the dips. Bar "+(dips[1].bar+1)+" stopped "+(up?"above":"below")+" bar "+(dips[0].bar+1)+". Both pairs moved "+(up?"up":"down")+".";
  }
  function setView(name){
    view=name;
    const replay=name==="early"||name==="breakout"||name==="pullback";
    if(!replay)chart.plan=chart[entryMode];
    if(replay)displayPlan(name);
    for(const b of tabs.querySelectorAll("button"))b.setAttribute("aria-pressed",String(b.dataset.view===name));
    lesson.textContent=coachText();
    const info=chart.swingGuide;
    if(info && (name==="both" || name==="pullback")){
      if(name==="both"){
        lesson.textContent=chart.answer==="down"?"Both highs and lows stepped down. ":"Both highs and lows stepped up. ";
        if(chart.condition)lesson.textContent+=chart.condition+" ";
      }
      const tip=document.createElement("div");
      tip.style.marginTop="6px";
      tip.textContent=info.timing;
      if(name==="both" && chart.plan.inside)tip.textContent+=" Confirmed entry on bar "+chart.plan.bar+".";
      else if(name==="both" && chart.plan.earlierMiss)tip.textContent+=" Confirmed · "+chart.plan.earlierMiss;
      if(name==="both" && chart.early?.bar)tip.textContent+=" Early entry on bar "+chart.early.bar+".";
      lesson.appendChild(tip);
      if(name==="both" && chart.plan.blocked){
        const reason=document.createElement("strong");
        reason.textContent="No trade. "+(chart.confirmed?"Wait for fresh movement in the trend direction.":info.block);
        lesson.appendChild(reason);
      }
    }else if(name==="both" && chart.state==="Broken structure")lesson.textContent=chart.condition+" No trade.";
    else if(name==="both" && chart.plan.blocked)lesson.textContent+=" No trade at bar 36.";
    if(name==="setup"){
      const decision=document.createElement("strong");
      decision.textContent=(chart.plan.inside?"":"At bar 36 · ")+chart.setup.decision+" ";
      const note=document.createElement("div");
      note.style.marginTop="6px";
      note.append(decision,document.createTextNode(chart.setup.text));
      lesson.replaceChildren(note);
    }
    canvas.setAttribute("aria-label",lesson.textContent);
    replayBox.hidden=!replay;
    draw();
  }
  tabs.addEventListener("click",e=>{
    if(answered && structureMode && e.target.dataset.view)setView(e.target.dataset.view);
  });
  function drawPairs(ctx,x,y,left,right,height,ink,bg){
    ctx.save();
    const dark=document.documentElement.dataset.theme==="dark";
    function pair(above){
      const pts=chart.marks.filter(m=>m.above===above);
      if(!pts.length)return;
      const color=above?(dark?"#79d7ff":"#005c91"):(dark?"#ffd179":"#904700");
      const offset=above?-6:6;
      const labelY=above?13:height-13;
      ctx.font="bold 11px system-ui";
      ctx.textAlign="center";
      ctx.strokeStyle=color;
      ctx.lineWidth=2;
      ctx.beginPath();
      pts.forEach((p,j)=>ctx[j?"lineTo":"moveTo"](x(p.bar),y(p.price)+offset));
      ctx.stroke();
      pts.forEach((p,j)=>{
        const px=x(p.bar),py=y(p.price);
        const delta=p.price-pts[0].price;
        const label=(j?(delta>0?"Higher ":delta<0?"Lower ":"Equal "):"")+(above?"high":"low")+" "+(p.bar+1);
        const narrow=right-left<210;
        const labelX=pts.length===1?(left+right)/2:left+(right-left)*(j?0.73:0.23);
        ctx.lineWidth=1;ctx.setLineDash([3,3]);
        ctx.beginPath();ctx.moveTo(labelX,labelY-offset*1.4);ctx.lineTo(px,py+offset);ctx.stroke();
        ctx.setLineDash([]);
        ctx.beginPath();ctx.moveTo(px,py+offset);ctx.lineTo(px,py);ctx.stroke();
        ctx.fillStyle=color;
        ctx.beginPath();ctx.arc(px,py+offset,3.5,0,Math.PI*2);ctx.fill();
        ctx.fillText(label,labelX,labelY,narrow?(right-left)*0.46:100);
      });
    }
    if(chart.answer==="impulse" && view!=="highs" && view!=="lows"){
      ctx.strokeStyle=ink;ctx.lineWidth=2;ctx.setLineDash([4,3]);
      ctx.beginPath();ctx.moveTo(x(chart.readStart),y(chart.candles[chart.readStart].close));ctx.lineTo(x(35),y(chart.candles[35].close));ctx.stroke();
    }else{
      if(view!=="lows")pair(true);
      if(view!=="highs")pair(false);
    }
    ctx.restore();
  }

  function draw() {
    if (!context || !chart) return;
    var width = canvas.clientWidth;
    var height = canvas.clientHeight;
    if (!width || !height) return;
    var dpi = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * dpi);
    canvas.height = Math.round(height * dpi);
    context.setTransform(dpi, 0, 0, dpi, 0, 0);
    var style = getComputedStyle(canvas);
    var ink = style.getPropertyValue("--ink").trim();
    var background = style.getPropertyValue("--bg").trim();
    var line = style.getPropertyValue("--line").trim();
    var up = style.getPropertyValue("--ok").trim();
    var down = style.getPropertyValue("--danger").trim();
    var marker = style.getPropertyValue("--accent-ink").trim();
    var teaching=structureMode && answered && view!=="early" && view!=="breakout" && view!=="pullback";
    var candles = teaching?chart.candles:displayedCandles();
    var min = Math.min.apply(null, candles.map(function (bar) { return bar.low; }));
    var max = Math.max.apply(null, candles.map(function (bar) { return bar.high; }));
    if (realMode && !playbookMode && !structureMode) {
      min = Math.min(min, chart.target, chart.failure);
      max = Math.max(max, chart.target, chart.failure);
    }
    if(!teaching && structureMode && answered){
      for(const p of [chart.plan]){
        if(!p || !p.bar)continue;
        min=Math.min(min,p.stop,p.target);
        max=Math.max(max,p.stop,p.target);
      }
    }
    var margin = Math.max(0.25, (max - min) * 0.17);
    min -= margin;
    max += margin;
    var left = 13, right = width - 76, top = 10, bottom = height - 12;
    if (structureMode) { top=30; bottom=height-30; }
    var step = (right - left) / candles.length;
    var bodyWidth = Math.max(1.5, step * 0.64);

    function x(index) { return left + (index + 0.5) * step; }
    function y(value) { return bottom - (value - min) / (max - min) * (bottom - top); }

    context.font = "11px system-ui";
    context.textBaseline = "middle";
    for (var row = 0; row <= 4; row++) {
      var price = min + (max - min) * row / 4;
      var lineY = y(price);
      context.strokeStyle = line;
      context.beginPath();
      context.moveTo(left, lineY);
      context.lineTo(right, lineY);
      context.stroke();
      context.fillStyle = ink;
      context.fillText(priceFormat.format(price), right + 6, lineY);
    }

    if (realMode && !teaching) {
      if (answered) {
        context.fillStyle = line;
        context.globalAlpha = 0.24;
        var split = left + chart.candles.length * step;
        context.fillRect(split, top, right - split, bottom - top);
        context.globalAlpha = 1;
      }
      if (structureMode && !answered) {
        var endX=left+chart.candles.length*step;
        var from=chart.focusIndex;
        var startX=left+from*step;
        context.save();
        context.fillStyle=ink;
        context.globalAlpha=0.12;
        context.fillStyle=marker;
        context.fillRect(startX,top,endX-startX,bottom-top);
        context.globalAlpha=1;
        context.fillStyle=ink;
        context.fillText(from?"1 · Context":"1 · Start",left,13);
        context.textAlign="right";
        context.fillText("36 · End",endX,13);
        context.strokeStyle=marker;
        context.setLineDash([3,3]);
        context.beginPath();
        [left,endX].concat(from?[startX]:[]).forEach(function(px){
          context.moveTo(px,top);context.lineTo(px,bottom);
        });
        context.stroke();
        context.setLineDash([]);
        context.lineWidth=3;
        context.beginPath();context.moveTo(startX,bottom+2);context.lineTo(endX,bottom+2);context.stroke();
        context.textAlign="center";
        context.fillText("Focus "+(from+1)+"–36",Math.max(left+36,Math.min(endX-36,(startX+endX)/2)),bottom+16);
        if(answered)context.fillText("Next 12",(endX+right)/2,13);
        context.restore();
      }
      var levels = structureMode ? [] : playbookMode
        ? (answered && Number.isFinite(chart.boundary) ? [[chart.boundary, "Trigger"]] : [])
        : [[chart.boundary, "Break"], [chart.target, "Target"], [chart.failure, "Fail"]];
      levels.forEach(function (level) {
        var lineY = y(level[0]);
        context.strokeStyle = marker;
        context.setLineDash([4, 4]);
        context.beginPath();
        context.moveTo(left, lineY);
        context.lineTo(right, lineY);
        context.stroke();
        context.setLineDash([]);
        context.fillStyle = ink;
        context.fillText(level[1], left + 2, lineY - 7);
      });
    }

    candles.forEach(function (bar, i) {
      var barX = x(i);
      context.strokeStyle = context.fillStyle = bar.close >= bar.open ? up : down;
      context.beginPath();
      context.moveTo(barX, y(bar.high));
      context.lineTo(barX, y(bar.low));
      context.stroke();
      context.fillRect(barX - bodyWidth / 2, y(Math.max(bar.open, bar.close)), bodyWidth,
        Math.max(1.25, Math.abs(y(bar.open) - y(bar.close))));
    });

    if(teaching && chart.swingGuide){
      const info=chart.swingGuide;
      if(view==="both" && chart.plan.blocked && !chart.confirmed){
        context.save();
        const py=y(info.prior.price);
        context.strokeStyle=ink;context.setLineDash([4,3]);
        context.beginPath();context.moveTo(left,py);context.lineTo(right,py);context.stroke();
        context.fillStyle=ink;context.strokeStyle=background;context.lineWidth=4;
        context.setLineDash([]);
        context.strokeText(info.label,left+3,py-8);
        context.fillText(info.label,left+3,py-8);
        context.restore();
      }
      if(view==="setup"){
        context.save();
        context.fillStyle=marker;context.globalAlpha=.16;
        context.fillRect(x(info.turn.bar)+step/2,top,(info.known-info.turn.bar)*step,bottom-top);
        context.globalAlpha=1;context.fillStyle=ink;context.textAlign="right";
        context.fillText("Turn confirmed by bar "+(info.known+1),right,14);
        context.restore();
      }
    }
    if(teaching && view==="setup"){drawSetup(context,chart.setup.points,x,y,left,right,ink,background);return;}
    if(teaching){drawPairs(context,x,y,left,right,height,ink,background);return;}
    if(structureMode && answered){
      const edge=left+step*36;
      context.save();
      context.strokeStyle=ink;
      context.setLineDash([3,3]);
      context.beginPath();context.moveTo(edge,top);context.lineTo(edge,bottom);context.stroke();
      context.fillStyle=ink;
      context.textAlign="center";
      context.fillText("Next 12",(edge+right)/2,13);
      context.restore();
      drawPairs(context,x,y,left,edge,height,ink,background);
      if(!chart.plan.blocked)drawReplay(chart.plan,context,x,y,right,ink,background,up,down);
      return;
    }
    if (!answered && !structureMode) return;
    context.fillStyle = marker;
    chart.marks.forEach(function (point) {
      if (structureMode && !answered && (point.bar<chart.focusIndex || chart.answer==="impulse")) return;
      context.beginPath();
      var dotY=y(point.price)+(point.above?-8:8);
      context.arc(x(point.bar),dotY,3.4,0,Math.PI*2);
      context.fill();
      if(structureMode && step>=7){
        context.save();
        context.textAlign="center";
        context.font="bold 10px system-ui";
        context.strokeStyle=background;
        context.lineWidth=3;
        var labelY=dotY+(point.above?-11:11);
        context.strokeText(String(point.bar+1),x(point.bar),labelY);
        context.fillText(String(point.bar+1),x(point.bar),labelY);
        context.restore();
      }
    });
  }

  function updateStats() {
    roundLabel.textContent = "Round " + (round + 1) + " of " + deck.length;
    scoreLabel.textContent = (structureMode ? "Structure " : playbookMode ? "Playbook points " : "Correct ") + correct + " / " +
      (realMode ? reads : round + Number(answered));
    streakLabel.textContent = (playbookMode ? "Playbook streak " : "Streak ") + streak;
  }

  var guide = document.getElementById("read-guide");
  // Measure only visible closes in the highlighted window, before reveal.
  function embeddedLeg(bars,first,average){
    if(!(average>0))return null;
    let best=null;
    for(let a=first;a<bars.length-3;a++){
      let path=0,rises=0,falls=0;
      for(let b=a+1;b<bars.length && b<=a+10;b++){
        const change=bars[b].close-bars[b-1].close;
        path+=Math.abs(change);
        if(change>0)rises++;
        if(change<0)falls++;
        const delta=bars[b].close-bars[a].close;
        const distance=Math.abs(delta);
        if(distance<3*average || distance<0.8*path || (delta>0?rises:falls)<3)continue;
        const strength=distance*distance/path;
        if(!best || strength>best.strength)best={a,b,delta,strength};
      }
    }
    return best;
  }

  function focusGuide() {
    guide.hidden = !structureMode;
    if (!structureMode) return;
    var first = chart.readStart + 1;
    var tip;
    function numbers(above) {
      return chart.marks.filter(function(p){return p.above === above;})
        .map(function(p){return p.bar+1;});
    }
    var peaks=numbers(true), dips=numbers(false);
    if (Number.isInteger(chart.poleEnd)) {
      tip="Bar "+first+" starts a fast move to bar "+(chart.poleEnd+1)+". Compare the dotted peaks and dips after that push. Are the edges parallel or squeezing together?";
    } else if (chart.answer==="impulse") {
      tip="Compare the close at bar "+first+" with bar 36. How much of that move did the bars in between give back? Look for repeated swings before calling it a trend.";
    } else if (peaks.length===2 && dips.length===2) {
      // Keep the same visual cue for mixed swings and aligned swings.
      first=Math.min(peaks[0],dips[0]);
      tip="Bar "+first+" is the earliest of the last two qualifying peaks and dips. Compare peaks "+peaks.join(" and ")+", then dips "+dips.join(" and ")+". Do both pairs step the same way?";
    } else {
      tip="There are fewer than two qualifying peaks or dips. Compare the first and last closes. Did price make a steady push or keep giving ground back?";
    }
    chart.focusIndex=first-1;
    chart.leg=chart.answer==="impulse"?null:embeddedLeg(chart.candles,chart.focusIndex,chart.average);
    var title=document.createElement("strong");
    title.textContent="Focus on bars "+first+"–36. ";
    guide.replaceChildren(title,document.createTextNode(tip));
    if(first>1)guide.appendChild(document.createTextNode(" Bars 1–"+(first-1)+" give context only."));
    canvas.setAttribute("aria-label",guide.textContent);
  }

  function showRound() {
    replayBox.hidden=true;
    tabs.hidden=lesson.hidden=true;
    view="both";
    answered = false;
    chart = realMode ? history.chart(realData, deck[round]) : model.buildChart(deck[round], level, Math.random);
    canvas.setAttribute("aria-label", "Candlestick chart for round " + (round + 1));
    focusGuide();
    feedback.textContent = "";
    next.hidden = true;
    skipReveal.disabled = false;
    choices.forEach(function (choice) {
      choice.disabled = false;
      delete choice.dataset.result;
    });
    paintCandleTable();
    updateStats();
    draw();
  }

  function displayedCandles() {
    return realMode && answered ? chart.candles.concat(chart.future) : chart.candles;
  }

  function paintCandleTable() {
    table.replaceChildren();
    displayedCandles().forEach(function (bar, i) {
      var row = table.insertRow();
      row.insertCell().textContent = (i >= chart.candles.length ? "Reveal " : "") + String(i + 1);
      ["open", "high", "low", "close"].forEach(function (key) {
        row.insertCell().textContent = priceFormat.format(bar[key]);
      });
    });
  }

  function showLevels() {
    levelSelect.replaceChildren();
    model.levels.forEach(function (group, i) {
      var option = document.createElement("option");
      option.value = String(i);
      option.textContent = "Level " + (i + 1) + " · " + group.name + (i > unlocked ? " (locked)" : "");
      option.disabled = i > unlocked;
      levelSelect.appendChild(option);
    });
    levelSelect.value = String(level);
  }

  function start(selection) {
    level = selection;
    deck = structureMode ? history.structureDeck(realData, Math.random) : realMode ? history.deck(realData, Math.random, playbookMode) : model.deckFor(level, Math.random);
    levelControls.hidden = realMode;
    rules.hidden = !realMode || playbookMode || structureMode;
    document.getElementById("structure-rules").hidden = !structureMode;
    document.getElementById("structure-help").hidden = !structureMode;
    if (realMode) document.getElementById("game-title").textContent = structureMode ? structureTitle() : "Historical Price Action";
    playbookRules.hidden = !playbookMode;
    chartSource.textContent = realMode ? "Historical candles · 5 minutes" : "Simulated futures-style candles";
    if(realMode) document.title=document.getElementById("game-title").textContent+" · TSC Tools";
    if(structureMode){
      tabs.querySelector("#mode-replay").dataset.view=entryMode;
      tabs.querySelector("#mode-replay").textContent=entryMode==="pullback"?"Confirmed":"Replay";
      tabs.querySelector("#early-replay").hidden=entryMode!=="pullback";
      tabs.classList.toggle("compare-entries",entryMode==="pullback");
      document.getElementById("pullback-help").hidden=entryMode!=="pullback";
      document.getElementById("structure-rules").textContent="What do the highlighted bars show at bar 36? "+(entryMode==="breakout"?"Replay checks for a close beyond the swing and a next open that holds.":"After answering, compare Early and Confirmed entries on the same chart.")+" Only your chart read is scored.";
    }
    modeButton.value = structureMode ? (entryMode==="breakout"?"trend-breakout":"pullback") : playbookMode ? "playbook" : realMode ? "breakout" : "simulated";
    round = correct = streak = 0;
    reads = 0;
    showLevels();
    answers.replaceChildren();
    var historicalLabels = structureMode ? history.structureLabels : playbookMode ? history.playbookLabels : history.labels;
    var keys = realMode ? Object.keys(historicalLabels) : model.levels[level].keys;
    choices = keys.map(function (key, i) {
      var button = document.createElement("button");
      var shortcut = document.createElement("kbd");
      button.type = "button";
      button.dataset.answer = key;
      button.append(document.createTextNode((realMode ? historicalLabels[key] : model.patterns[key].label) + " "));
      shortcut.textContent = String(i + 1);
      button.appendChild(shortcut);
      button.addEventListener("click", function () { answer(button); });
      answers.appendChild(button);
      return button;
    });
    answers.classList.toggle("historical-answers", realMode);
    answers.classList.toggle("structure", structureMode);
    if (realMode) answers.appendChild(skipReveal);
    showRound();
  }

  function comparisonChart(host, sample) {
    const bars=sample.candles, label=history.structureLabels[sample.answer];
    const caption=document.createElement("p");
    caption.textContent=label+" · "+new Date(bars[0].time).toISOString().slice(0,16).replace("T"," ")+" UTC";
    const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");
    svg.setAttribute("viewBox","0 0 360 150");
    svg.setAttribute("role","img");
    svg.setAttribute("aria-label",sample.explanation);
    svg.style.cssText="display:block;width:100%;max-width:520px;background:var(--bg);border-radius:8px";
    const low=Math.min(...bars.map(b=>b.low)),high=Math.max(...bars.map(b=>b.high));
    const y=p=>128-106*(p-low)/(high-low||1);
    function shape(tag,attrs){
      const el=document.createElementNS(svg.namespaceURI,tag);
      for(const name in attrs)el.setAttribute(name,attrs[name]);
      svg.appendChild(el);
    }
    const first=sample.focusIndex ?? sample.readStart;
    shape("rect",{x:first*10,y:0,width:360-first*10,height:150,fill:"currentColor",opacity:0.09});
    bars.forEach((b,i)=>{
      const x=i*10+5,color=b.close>=b.open?"#169c82":"#df6262";
      shape("line",{x1:x,x2:x,y1:y(b.high),y2:y(b.low),stroke:color,"stroke-width":1.6});
      shape("rect",{x:x-3,y:y(Math.max(b.open,b.close)),width:6,height:Math.max(1.5,Math.abs(y(b.open)-y(b.close))),fill:color});
    });
    sample.marks.forEach(m=>shape("circle",{cx:m.bar*10+5,cy:y(m.price)+(m.above?-8:8),r:3,fill:"currentColor"}));
    const cue=document.createElement("p");
    const tips={up:"Both peaks and dips rise.",down:"Both peaks and dips fall.",impulse:"Look at the fast push from bar "+(first+1)+" to 36.",flag:"The pause has nearly parallel edges.",pennant:"The edges pinch together after the push.",mixed:sample.explanation.split(" Marked peaks")[0].replace("Check the full window from bar 1 to 36. ","").split(" The net change")[0]};
    cue.textContent=tips[sample.answer];
    host.append(caption,svg,cue);
  }

  function addComparison(selected){
    const panel=document.createElement("details"),title=document.createElement("summary");
    panel.className="drill-data";
    title.textContent="Compare with a real "+history.structureLabels[selected]+" example";
    panel.appendChild(title);
    feedback.appendChild(panel);
    const original=chart,data=realData,rounds=deck;
    const status=document.createElement("p");
    let index=0,found=false;
    const count=data.cutoffs.length,offset=Math.floor(Math.random()*count);
    function search(){
      if(!panel.open || chart!==original || found)return;
      const end=Math.min(index+100,count,5000);
      while(index<end){
        const cutoff=data.cutoffs[(offset+Math.floor(index++*count/Math.min(count,5000)))%count];
        if(rounds.some(r=>Math.abs(r.cutoff-cutoff)<48))continue;
        const sample=history.exampleAt(data,cutoff,selected);
        if(!sample)continue;
        found=true;
        status.textContent="Your round and another 36-bar window. Each chart has its own price scale.";
        comparisonChart(panel,original);
        comparisonChart(panel,sample);
        return;
      }
      if(index<Math.min(count,5000))setTimeout(search,0);
      else status.textContent="No separate match found in the sampled windows. Try a longer dataset.";
    }
    panel.ontoggle=()=>{
      if(!panel.open || found)return;
      status.textContent="Looking through your dataset…";
      panel.appendChild(status);
      search();
    };
  }

  // Only information available at the decision candle can affect the score.
  function gradeRead(read,pick){
    const match=pick===read.answer;
    const part=(read.state==="Weakening" && pick==="mixed") || pick==="impulse" && !!read.leg;
    return {points:match?1:part?0.5:0};
  }

  function describeOutcome(future,end,up,range,fmt){
    const last=future[future.length-1].close, move=last-end;
    const finish=move===0?"Finished flat.":"Finished "+fmt(Math.abs(move))+" points "+(move>0?"higher.":"lower.");
    if(range){
      const index=future.findIndex(b=>b.close>range.high || b.close<range.low);
      if(index<0)return "All closes stayed inside the highlighted range. "+finish;
      const above=future[index].close>range.high;
      const held=above?last>range.high:last<range.low;
      return "Candle "+(index+1)+" closed "+(above?"above ":"below ")+fmt(above?range.high:range.low)+". "+
        (held?"":"That break didn’t hold through the final close. ")+finish;
    }
    return ((up?move>0:move<0)?"Follow-through. ":"No net follow-through. ")+finish;
  }

  // Keep the coaching independent of what happened in the reveal.
  function trendClue(bars,pivot,up,fmt){
    const after=bars.slice(pivot.bar+1);
    const close=bars[bars.length-1].close;
    const edge=up?"high":"low", sign=up?1:-1;
    const clears=after.some(b=>sign*(b.close-pivot.price)>0);
    const beyond=after.some(b=>sign*(b[edge]-pivot.price)>0);
    const level=fmt(pivot.price);
    if(!clears){
      const clue=beyond?"Price poked past "+level+" but never closed beyond it.":
        "Since bar "+(pivot.bar+1)+", price hasn’t made a new "+edge+".";
      return clue+" The last close was "+fmt(Math.abs(close-pivot.price))+" points "+(close===pivot.price?"from":up?"below":"above")+" that "+edge+". Wait for a close "+(up?"above ":"below ")+level+" and see if it holds.";
    }
    if(sign*(close-pivot.price)<=0)return "Price broke "+level+" but closed back inside. Watch whether it can reclaim that level.";
    return "The last close cleared "+level+". Watch whether a retest holds. Even a clean break can reverse.";
  }

  function explainRead(selected,grade) {
    chart.swingGuide=swingLesson(chart);
    chart.setup=setupLesson(chart.candles,chart.marks,chart.answer,chart.focusIndex,chart.readStart,chart.poleEnd,chart.alignment,chart.confirmed);
    showReplay();
    if(chart.plan.inside){
      const p=chart.plan;
      chart.setup={decision:"Earlier pullback · bar "+p.bar+".",text:p.lesson,
        points:[{index:chart.swingGuide.turn.bar,price:p.stop,name:"Turn"},{index:p.bar-1,price:p.entry,name:"Entry "+p.bar}]};
    }else if(chart.plan.earlierMiss)chart.setup.text=chart.plan.earlierMiss+" "+chart.setup.text;
    if(entryMode==="breakout" && !chart.plan.blocked){
      const {high,low,side}=chart.plan, up=side>0, edge=up?high:low;
      const clear=side*(chart.candles[35].close-edge)>0;
      const beyond=(up?"above ":"below ")+priceFormat.format(edge);
      const mark=chart.marks.find(m=>m.above===up && m.price===edge);
      const index=mark?mark.bar:chart.candles.map(b=>up?b.high:b.low).lastIndexOf(edge);
      chart.setup={decision:clear?"Check the next open.":"Wait for a break.",
        text:clear?"Bar 36 closed "+beyond+". The next open must stay "+beyond+" for this drill.":"Look for a close "+beyond+". A wick alone doesn’t count. The next candle must open on the same side.",
        points:[{index,price:edge,name:up?"Break above":"Break below"}]};
    }
    if(chart.plan.blocked){
      chart.setup.decision="No trade.";
      chart.setup.text=chart.plan.blocked;
      const info=chart.swingGuide;
      if(info){
        chart.setup.text=chart.confirmed?chart.plan.blocked:info.wick+" "+info.block;
        chart.setup.points=[{index:info.prior.bar,price:info.prior.price,name:info.label},
          {index:info.turn.bar,price:info.turn.price,name:"Turn "+(info.turn.bar+1)}];
      }
    }
    const bars=chart.candles, type=chart.answer, labels=history.structureLabels;
    const fmt=v=>priceFormat.format(v);
    const end=bars[bars.length-1].close;
    const line=(name,text)=>{
      const row=document.createElement("div"), title=document.createElement("strong");
      row.style.marginTop="0.5em";
      title.textContent=name+" ";
      row.append(title,document.createTextNode(text));
      feedback.appendChild(row);
    };
    feedback.textContent="";
    const verdict=!selected?"Skipped.":grade.points===1?"Structure · +1":grade.points===0.5?"Partial credit · +0.5":"Miss · 0 points";
    const current=chart.state==="Broken structure"?"Broken structure · Noise / mixed":chart.state?chart.state+" "+labels[type].toLowerCase():labels[type];
    guide.textContent=verdict+" · "+(grade.points===1?current:"Correct answer — "+current+(selected?" (you chose "+labels[selected]+")":""));
    tabs.hidden=lesson.hidden=false;
    const range=type==="mixed"?chart.plan:undefined;
    const up=chart.plan.side>0;
    const extra=chart.leg?"There was an impulse between bars "+(chart.leg.a+1)+" and "+(chart.leg.b+1)+". ":"";
    if(grade.points===0.5)line(selected==="mixed"?"You spotted the slowdown.":"You spotted a push.",selected==="mixed"?"The swing direction still counts until a close breaks it.":extra);
    if(chart.plan.blocked && !chart.swingGuide)line("No trade.",chart.plan.blocked);
    for(const name of (entryMode==="pullback"?["early","pullback"]:[entryMode])){
      const p=chart[name], button=document.createElement("button");
      button.className="drill-next";
      button.type="button";
      button.style.margin="6px 6px 0 0";
      button.textContent=(name==="breakout"?"Breakout":name==="early"?"Early":"Confirmed")+(p.blocked?" · No trade":p.bar?" · Bar "+p.bar:" · No entry");
      button.onclick=()=>{setView(name);guide.scrollIntoView({block:"start"});};
      feedback.appendChild(button);
    }
    const details=document.createElement("details");
    details.className="drill-data";
    const heading=document.createElement("summary");
    heading.textContent="More details · swings and outcome";
    details.appendChild(heading);
    function note(text){
      const p=document.createElement("p");
      p.textContent=text; details.appendChild(p);
    }
    note(describeOutcome(chart.future,end,up,range,fmt));
    if(chart.alignment)note(chart.alignment==="aligned"?"The full 36 bars support the local trend.":chart.alignment==="limited"?"The trend is local. The full chart made little net progress.":"The wider move runs against this trend.");
    if(extra)note(extra);
    if(chart.breakNote)note(chart.breakNote);
    const pause=Number.isInteger(chart.poleEnd);
    const points=n=>String(Number(n.toFixed(4)));
    note(pause?"The blue and yellow lines trace the two latest peaks and dips inside the pause. These small turns help show its shape. They don’t have to be large trend swings.":
      "A colored dot marks a turn that held against two candles on each side. Within four bars, price also had to close at least "+points(chart.average)+" points away from the wick. That’s the average candle height on this chart.");
    chart.marks.concat(chart.skipped).sort((a,b)=>a.bar-b.bar).forEach(p=>{
      const name=(p.note?"○ ":"● ")+"Bar "+(p.bar+1)+(p.above?" peak":" dip")+" at "+fmt(p.price)+". ";
      const why=p.note || (pause?(p.above?"This peak helps draw the upper edge.":"This dip helps draw the lower edge."):
        "Bar "+(p.confirm+1)+" closed "+points(p.move)+" points "+(p.above?"below the peak.":"above the dip."));
      note(name+why);
    });
    if(!chart.marks.length&&!chart.skipped.length)note("No wick stood out against both candles on each side.");
    if(selected && selected!==type)addComparison(selected);
    feedback.appendChild(details);
    if(round+1===deck.length)line("Final score.",reads?correct+" / "+reads+" points.":"All rounds skipped.");
  }

  function answer(choice) {
    if (answered) return;
    answered = true;
    skipReveal.disabled = true;
    var selected = choice ? choice.dataset.answer : "";
    if (realMode && choice) reads++;
    var grade = structureMode ? gradeRead(chart,selected) : null;
    var right = grade ? grade.points===1 : selected === chart.answer;
    if (right) {
      correct++;
      streak++;
    } else if (grade && grade.points===0.5) {
      correct+=0.5;
    } else if (choice) streak = 0;
    choices.forEach(function (button) {
      button.disabled = true;
      if (grade) {
        if(button.dataset.answer===chart.answer)button.dataset.result="correct";
        else if(button===choice)button.dataset.result=grade.points===0.5?"partial":"incorrect";
      } else if (button.dataset.answer === chart.answer) button.dataset.result = "correct";
      else if (button === choice) button.dataset.result = "incorrect";
    });
    if (realMode) {
      var historicalLabels = structureMode ? history.structureLabels : playbookMode ? history.playbookLabels : history.labels;
      var explanation = structureMode ? chart.explanation : playbookMode ? playbookFeedback() : breakoutFeedback();
      if (structureMode) explainRead(selected,grade);
      else {
      var historicalMessage = (!choice ? "Skipped. " : right ? "Correct. " : "Incorrect. You chose " + historicalLabels[selected] + ". ") +
        historicalLabels[chart.answer] + ". " + explanation + " The shaded area shows all 12 subsequent candles.";
      if (playbookMode) {
        var move = chart.future[chart.future.length - 1].close - chart.candles[chart.candles.length - 1].close;
        historicalMessage += " After 12 candles, price closed " + (move === 0 ? "unchanged." :
          priceFormat.format(Math.abs(move)) + " points " + (move > 0 ? "higher." : "lower."));
      }
      if (round + 1 === deck.length) {
        historicalMessage += reads ? " Final score " + correct + " of " + reads + " scored reads." : " All rounds skipped.";
      }
      feedback.textContent = historicalMessage;
      if (!right) {
        var review = document.createElement("p");
        review.className = "chart-review";
        review.textContent = playbookMode ? playbookClues() : breakoutClues(selected);
        feedback.appendChild(review);
      }
      }
      canvas.setAttribute("aria-label", "Historical chart with 12 subsequent candles revealed. " + explanation);
      paintCandleTable();
      next.textContent = round + 1 === deck.length ? "Play again" : "Next chart";
      next.hidden = false;
      updateStats();
      draw();
      if(structureMode) {
        next.focus({preventScroll:true});
        setView("both");
        guide.scrollIntoView({block:"start"});
      } else next.focus();
      return;
    }
    var pattern = model.patterns[chart.answer];
    var message = (right ? "Correct. " : "Incorrect. You chose " + model.patterns[selected].label + ". ") +
      pattern.label + ". " + pattern.explanation;
    if (!right) message += " For " + model.patterns[selected].label + ", look for this instead. " + model.patterns[selected].explanation;
    var finished = round + 1 === deck.length;
    var advance = finished && correct >= 6 && level < model.levels.length - 1;
    if (finished) {
      message += " Final score: " + correct + " of " + deck.length + ".";
      if (advance && level === unlocked) {
        unlocked++;
        try { localStorage.setItem(progressKey, String(unlocked)); }
        catch (error) { /* keep progression for this visit */ }
        showLevels();
        message += " Level " + (unlocked + 1) + " unlocked.";
      }
    }
    feedback.textContent = message;
    canvas.setAttribute("aria-label", "Chart with swing landmarks. " + pattern.explanation);
    next.textContent = !finished ? "Next chart" : advance ? "Next level" :
      level === model.levels.length - 1 ? "Play again" : "Retry level";
    next.hidden = false;
    updateStats();
    draw();
    next.focus();
  }

  skipReveal.type = "button";
  skipReveal.className = "skip-reveal";
  skipReveal.textContent = "Skip & reveal";
  skipReveal.addEventListener("click", function () {
    if (realMode && chart) answer(null);
  });

  function breakoutClues(selected) {
    var bars = chart.candles;
    var last = bars[bars.length - 1];
    var up = chart.direction > 0;
    var wick = up ? last.high - Math.max(last.open, last.close) : Math.min(last.open, last.close) - last.low;
    var body = Math.abs(last.close - last.open);
    var outside = Math.abs(last.close - chart.boundary);
    var targetGap = Math.abs(chart.target - last.close);
    var failureGap = Math.abs(chart.failure - last.close);
    var format = priceFormat.format;
    var clue = "At the decision point, the candle closed " + format(outside) + " points " +
      (up ? "above the ceiling" : "below the floor") + ". ";
    if (wick > body) {
      clue += "The " + (up ? "upper" : "lower") + " wick (" + format(wick) +
        " pts) exceeded the body (" + format(body) + " pts). Price had already given back much of the push. ";
    } else if ((last.close - last.open) * chart.direction > 0) {
      clue += "It closed in the direction of the break with " + format(wick) +
        " points of wick on that side. That supported continuation, though the next close could still reverse. ";
    } else {
      clue += "It closed back toward the range after opening outside it. That weakened the case for immediate continuation. ";
    }
    if (selected === "stall") {
      var recent = bars.slice(-6);
      var span = Math.max.apply(null, recent.map(function (bar) { return bar.high; })) -
        Math.min.apply(null, recent.map(function (bar) { return bar.low; }));
      clue += "The last six candles spanned " + format(span) + " points. The nearer line was " +
        format(Math.min(targetGap, failureGap)) + " points away. Compare those distances before calling a stall.";
    } else {
      clue += "The target was " + format(targetGap) + " points away and the failure line was " + format(failureGap) +
        " away. " + (selected === "fail" ? "Check whether the close backed up the rejection you expected." :
        "Check how much of the push held at the close before judging follow-through.");
    }
    return clue;
  }

  function playbookClues() {
    var close = chart.candles[chart.candles.length - 1].close;
    var format = priceFormat.format;
    if (Number.isFinite(chart.boundary)) {
      return "At the decision point, the last close was " + format(close) +
        " and the trigger was " + format(chart.boundary) + ". " +
        (close > chart.boundary ? "The close cleared the trigger while the pullback still held." :
          "The setup needed a close above that level. A wick alone would not qualify.");
    }
    var highs = chart.marks.filter(function (mark) { return mark.above; });
    var lows = chart.marks.filter(function (mark) { return !mark.above; });
    if (chart.setup === "Prior swing low broken" && lows.length) {
      return "The pullback reached or broke the prior swing low at " + format(lows[lows.length - 1].price) +
        ". That invalidated the higher-low setup before the reveal.";
    }
    if (chart.setup === "Entry already extended" && highs.length) {
      return "Compare the last close at " + format(close) + " with the prior high at " +
        format(highs[highs.length - 1].price) + ". The rule requires a developed pullback and a trigger before price clears that high.";
    }
    if (highs.length === 2 && lows.length === 2) {
      return "Read the marked highs (" + format(highs[0].price) + " to " + format(highs[1].price) +
        ") and lows (" + format(lows[0].price) + " to " + format(lows[1].price) +
        ") in order. The rule requires distinct rises in both and a higher low between the highs.";
    }
    return "There were too few confirmed swing points to establish two higher highs and lows. The chart also lacked a qualifying flag or pennant.";
  }

  function breakoutFeedback() {
    if (chart.answer === "stall") {
      return "None of the next 12 candles closed past the target at " + priceFormat.format(chart.target) +
        " or the failure line at " + priceFormat.format(chart.failure) + ".";
    }
    var targetHit = chart.answer === "follow";
    var threshold = targetHit ? chart.target : chart.failure;
    var side = (targetHit ? chart.direction > 0 : chart.direction < 0) ? "above" : "below";
    var value = chart.future[chart.hit - 1].close;
    return "Candle " + chart.hit + " closed at " + priceFormat.format(value) + ", at or " + side + " the " +
      (targetHit ? "target" : "failure line") + " at " + priceFormat.format(threshold) + ". It reached that level first.";
  }

  function playbookFeedback() {
    var reason;
    if (chart.answer === "take") reason = "Price closed above the trigger while the pullback still qualified.";
    else if (chart.answer === "wait") reason = "The setup was forming, but price had not closed above the trigger.";
    else if (chart.setup === "Prior swing low broken") reason = "The pullback broke the last confirmed higher low.";
    else if (chart.setup === "Entry already extended") reason = "Price had already moved beyond the pullback entry window.";
    else reason = "There was no qualifying uptrend or bullish continuation structure at this point.";
    return chart.setup + ". " + reason;
  }

  var saved = document.getElementById("saved-history");
  var playSaved = document.getElementById("play-saved-history");
  var store = window.TscBacktestStore;
  var savedKey = "tsc-games-historical-dataset";
  var selectedId = "";
  var busy = false;
  var catalogRequest = 0;

  function rememberDataset(id) {
    selectedId = id || "";
    try { localStorage.setItem(savedKey, selectedId); } catch (error) { /* storage may be blocked */ }
  }

  function setBusy(value) {
    busy = value;
    fileInput.disabled = value;
    modeButton.disabled = value;
    saved.disabled = value;
    playSaved.disabled = value || !saved.value;
  }

  async function refreshLibrary() {
    var request = ++catalogRequest;
    var rows = await store.libraryDatasets();
    if (request !== catalogRequest) return;
    var previous = saved.value || selectedId;
    saved.replaceChildren(new Option("Choose a dataset", ""));
    rows.forEach(function (row) {
      var availability = store.datasetAvailability(row);
      var label = availability === "cloud" && !store.isSignedIn()
        ? (row.onDevice ? "On this device" : "Sign in to download")
        : store.datasetAvailabilityLabel(row);
      var option = new Option((row.filename || row.symbol || "Dataset") + " · " + label, row.id);
      option.disabled = !row.onDevice && (availability !== "cloud" || !store.isSignedIn());
      saved.add(option);
    });
    var found = Array.from(saved.options).find(function (option) { return option.value === previous && !option.disabled; });
    saved.value = found ? previous : "";
    playSaved.disabled = busy || !saved.value;
  }

  function openHistorical(data) {
    if (swings) return window.openSwingData(data.candles);
    realData = data;
    realMode = true;
    var hasPlaybook = Object.values(data.playbook).some(function (group) { return group.length; });
    var hasBreakout = Object.values(data.groups).some(function (group) { return group.length; });
    structureMode = !!data.cutoffs.length && (structureMode || (!hasBreakout && !hasPlaybook));
    modeButton.querySelector('[value="trend-breakout"]').disabled = !data.cutoffs.length;
    modeButton.querySelector('[value="pullback"]').disabled = !data.cutoffs.length;
    playbookMode = !structureMode && !hasBreakout && hasPlaybook;
    modeButton.querySelector('[value="playbook"]').disabled = !hasPlaybook;
    modeButton.querySelector('[value="breakout"]').disabled = !hasBreakout;
    modeButton.hidden = false;
    roundCard.hidden = false;
    start(unlocked);
  }

  async function loadSaved() {
    var id = saved.value;
    if (busy || !id) return;
    var label = (store.findDatasetMeta(id) || {}).filename || saved.options[saved.selectedIndex].textContent;
    setBusy(true);
    importStatus.textContent = "Opening " + label + "…";
    try {
      var dataset = await store.ensureDataset(id);
      if (!dataset || !dataset.bars || !dataset.bars.length) throw new Error("This dataset could not be opened on this device.");
      if (Number(dataset.barMs) > 300000) throw new Error("Choose a dataset with 1-minute or 5-minute candles.");
      openHistorical(history.fromDataset(dataset, swings));
      rememberDataset(id);
      importStatus.textContent = "Playing " + label + ".";
    } catch (error) {
      importStatus.textContent = error.message || "Could not open this dataset.";
    } finally {
      setBusy(false);
    }
  }

  fileInput.addEventListener("change", async function () {
    var file = fileInput.files[0];
    if (!file || busy) return;
    setBusy(true);
    importStatus.textContent = "Reading candles from " + file.name + "…";
    try {
      var data = swings ? {candles: await history.readCandles(file)} : await history.load(file);
      openHistorical(data);
      importStatus.textContent = "Playing " + file.name + ". Saving the 5-minute candles…";
      var dataset = history.toDataset(file, data.candles);
      var result = await store.publishLocal(dataset, null, { workerScript: "../backtest/data-worker.js?v=2" });
      var id = result.dataset.id;
      rememberDataset(id);
      await refreshLibrary();
      importStatus.textContent = "Saved on this device." + (store.isSignedIn() ? " Checking cloud sync…" : " Sign in to sync across devices.");
      var sync = await result.sync;
      if (sync && sync.remap && sync.remap[id]) {
        id = sync.remap[id];
        rememberDataset(id);
        saved.value = "";
      }
      await refreshLibrary();
      var meta = store.findDatasetMeta(id);
      importStatus.textContent = meta && meta.storagePath && store.isSignedIn()
        ? "Saved and cloud synced."
        : "Saved on this device." + (store.isSignedIn()
          ? " Cloud sync is unavailable or the account storage limit was reached."
          : " Sign in to sync across devices.");
    } catch (error) {
      importStatus.textContent = error.message || "Could not read or save this CSV.";
    } finally {
      fileInput.value = "";
      setBusy(false);
    }
  });
  modeButton.addEventListener("change", function () {
    if (!realData) return;
    structureMode = ["pullback","trend-breakout"].includes(modeButton.value);
    if(structureMode)entryMode=modeButton.value==="pullback"?"pullback":"breakout";
    const url=new URL(location.href);
    if(structureMode)url.searchParams.set("drill",modeButton.value);
    else url.searchParams.delete("drill");
    window.history.replaceState(window.history.state,"",url);
    playbookMode = modeButton.value === "playbook";
    start(level);
  });

  if (historical) {
    try { selectedId = localStorage.getItem(savedKey) || ""; } catch (error) { /* storage may be blocked */ }
    saved.addEventListener("change", function () { playSaved.disabled = !saved.value; });
    playSaved.addEventListener("click", loadSaved);
    function updateSaved() {
      refreshLibrary().catch(function () {
        importStatus.textContent = "Could not load saved datasets. You can still choose a CSV.";
      });
    }
    store.onChange(updateSaved);
    updateSaved();
  }

  if (swings) return;
  levelSelect.addEventListener("change", function () {
    var value = Number(levelSelect.value);
    if (Number.isInteger(value) && value >= 0 && value <= unlocked && value !== level) start(value);
  });
  next.addEventListener("click", function () {
    if (!answered) return;
    if (round + 1 === deck.length) start(!realMode && correct >= 6 && level < model.levels.length - 1 ? level + 1 : level);
    else {
      round++;
      showRound();
    }
    choices[0].focus();
  });
  document.addEventListener("keydown", function (event) {
    if (answered || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
        event.target.closest("input, select, textarea, [contenteditable]")) return;
    var key = Number(event.key);
    if (key >= 1 && key <= choices.length && event.key.length === 1) answer(choices[key - 1]);
  });
  if (window.ResizeObserver) new ResizeObserver(draw).observe(canvas);
  else window.addEventListener("resize", draw);
  new MutationObserver(draw).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  if (!historical) start(unlocked);
})();