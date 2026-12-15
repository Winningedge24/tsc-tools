(function(){
  "use strict";
  // Receives only the candles visible when the learner makes the call.
  function lesson(bars,marks,type){
    const last=bars.length-1, end=bars[last].close;
    const fmt=n=>String(+n.toFixed(6));
    const highs=marks.filter(m=>m.above), lows=marks.filter(m=>!m.above);
    const peak=highs[highs.length-1], dip=lows[lows.length-1];
    const hi=Math.max(...bars.map(b=>b.high)),lo=Math.min(...bars.map(b=>b.low));
    const net=end-bars[0].close, recent=end-bars[Math.max(0,last-6)].close;
    const location=hi===lo?"Flat range. ":"The last close of "+fmt(end)+" sits "+Math.round((end-lo)/(hi-lo)*100)+"% of the way from the chart low ("+fmt(lo)+") to its high ("+fmt(hi)+"). ";
    const context=location+"From the first close to the last, price moved "+fmt(net)+" points. The last six moves added up to "+fmt(recent)+" points. "+
      (net*recent<0?"The latest push goes against the bigger move. Check whether a swing actually broke. ":"");
    function ask(prompt,yes,no,other,why){
      return {prompt,options:[yes,no,other],why:context+why};
    }
    if((type==="up"||type==="down")&&peak&&dip){
      const up=type==="up", ref=up?dip:peak, opposite=up?peak:dip;
      const line=(up?"below ":"above ")+fmt(ref.price);
      const oppositeLine=(up?"above ":"below ")+fmt(opposite.price);
      return ask("Which close would break the latest "+(up?"higher low":"lower high")+"?",
        "Close "+line,"Close "+oppositeLine,"Touch "+fmt(ref.price)+" and close back inside",
        "Bar "+(ref.bar+1)+" set the last "+(up?"higher low":"lower high")+" at "+fmt(ref.price)+". Our rule requires a close "+line+". A wick alone doesn’t count. A break weakens this trend. Wait for opposite swings before calling a reversal.");
    }
    if(type==="flag"||type==="pennant"){
      const up=bars[marks.poleEnd].close>bars[marks.poleStart].close;
      const pause=bars.slice(marks.poleEnd+1);
      const high=Math.max(...pause.map(b=>b.high)),low=Math.min(...pause.map(b=>b.low));
      const above="Close above "+fmt(high),below="Close below "+fmt(low);
      return ask("Which next close would clear the whole pause in the direction of the first push?",
        up?above:below,up?below:above,"Close near "+fmt((high+low)/2),
        "The first push went "+(up?"up":"down")+". The pause spans "+fmt(low)+" to "+fmt(high)+". Clearing its far edge would support continuation. Watch whether price stays outside.");
    }
    if(type==="impulse"){
      const up=end>bars[marks.start].close;
      return ask("What would help distinguish this push from a lasting trend?",
        up?"A higher dip, then a higher peak":"A lower peak, then a lower dip",
        up?"A lower dip, then a lower peak":"A higher peak, then a higher dip",
        "One more candle in the same direction",
        "The push began at bar "+(marks.start+1)+". A strong move shows speed. A pullback and another push let you compare two turns.");
    }
    if(hi===lo)return ask("Every price is the same. What can you confirm?","No directional move","A higher low","A lower high","The entire chart stayed at "+fmt(hi)+".");
    const top=Math.random()<0.5;
    return ask("The swings are mixed. Which close would leave the entire visible range on the "+(top?"high":"low")+" side?",
      top?"Above "+fmt(hi):"Below "+fmt(lo),
      top?"Below "+fmt(lo):"Above "+fmt(hi),"At "+fmt((hi+lo)/2),
      "The chart spans "+fmt(lo)+" to "+fmt(hi)+". While price stays inside, waiting is a valid choice. Even a close outside needs follow-through before you can call a trend.");
  }
  window.makeReadCoach=function(host){
    let total=0,hits=0,active=false;
    return {
      get active(){return active;},
      reset(){total=hits=0;active=false;},
      ask(bars,marks,type,start,poleEnd,finish){
        active=true;
        const refs=marks.slice();
        refs.start=start;refs.poleStart=start;refs.poleEnd=poleEnd;
        const task=lesson(bars,refs,type);
        host.replaceChildren();
        const p=document.createElement("strong");
        p.textContent="Check your reasoning · "+task.prompt;
        const group=document.createElement("div");
        group.className="drill-answers";
        host.append(p,group);
        const order=[0,1,2];
        for(let i=2;i>0;i--){
          const j=Math.floor(Math.random()*(i+1));
          [order[i],order[j]]=[order[j],order[i]];
        }
        order.concat(3).forEach(i=>{
          const button=document.createElement("button");
          button.type="button";button.textContent=i===3?"Unsure · show me":task.options[i];
          button.onclick=()=>{
            if(!active)return;
            active=false;
            if(i!==3)total++;
            if(i===0)hits++;
            finish();
            const note=document.createElement("p");
            note.className="chart-review";
            note.textContent="Reasoning "+hits+" / "+total+" · "+(i===3?"Unscored. ":i===0?"Correct. ":"The stronger answer is ")+task.options[0]+". "+task.why;
            host.appendChild(note);
          };
          group.appendChild(button);
        });
        group.firstChild.focus();
      }
    };
  };
})();