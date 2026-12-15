(function(){
  "use strict";
  if(new URLSearchParams(location.search).get("mode")!=="swings") return;
  const root=document.getElementById("games-library");
  document.title="Market Structure · TSC Tools";
  root.innerHTML=`<p><a href="./">← Games</a></p>
    <header class="drill-heading"><h1>Market Structure</h1>
    <p>Green means the candle closed above its open. Red means it closed below. The thin lines above and below the body are wicks. Their tips show the highest and lowest prices.</p></header>
    <section class="drill-card" id="swing-game">
    <div class="drill-stats"><span id="stage"></span><span id="score"></span></div>
    <p id="lesson"></p><h2 id="ask" tabindex="-1"></h2>
    <div id="plot" aria-label="Practice candles, oldest on the left"></div>
    <div class="drill-answers" id="options"></div>
    <div class="drill-feedback" role="status" id="reason"></div>
    <div class="drill-actions"><button class="drill-next" id="skip">Skip &amp; reveal</button><small>Generated charts · 4 rounds per level</small><button class="drill-next" hidden id="advance">Next</button></div></section>`;
  const get=id=>root.querySelector("#"+id);
  const plot=get("plot"), options=get("options"), next=get("advance"), skip=get("skip");
  const names=["Find the turn","Wait for proof","Compare swings","Read the trend"];
  const lessons=[
    "A swing high is a local peak. A swing low is a local dip. In this game, compare the wick tip with the two candles on each side. Ignore the color.",
    "A turn needs time. We count a peak only after two more candles have finished with lower highs. For a dip, both need higher lows. Other charts may use a different number.",
    "Compare peaks with peaks and dips with dips. A higher low means the second dip stopped above the first one. Price can fall into a higher low.",
    "Read the chart from left to right. When both peaks and dips rise, the trend is up. When both fall, it’s down. If they disagree, choose Mixed."
  ];
  let round=0,score=0,attempts=0,done,level,key,choices,points,bars,why,high,focus;
  const rand=n=>Math.floor(Math.random()*n);
  function stats(){
    get("stage").textContent="Level "+(level+1)+" · "+names[level]+" · "+(round%4+1)+"/4";
    get("score").textContent=score+" / "+attempts+" correct";
  }
  function start(){
    done=false;level=Math.floor(round/4);stats();
    get("lesson").textContent=lessons[level];
    get("reason").textContent="";next.hidden=true;skip.hidden=false;
    options.replaceChildren();plot.replaceChildren();
    high=round%2===0;
    const kind=high?"peak":"dip", side=high?"high":"low", sign=high?1:-1;
    const base=100+rand(60), step=4+rand(4);
    let values=[], question;
    choices=[];
    if(level<2){
      focus=2+rand(3);
      const after=level===0?2+rand(3):[1,2,2,2][round%4];
      const broken=round===7;
      for(let i=0;i<=focus+after;i++)values.push(base-sign*(Math.abs(i-focus)*step+rand(2)));
      if(broken) values[values.length-1]=base+sign*step;
      points=[focus];
      if(!level){
        question="Tap the swing "+side+" ("+kind+").";
        key=focus;
      }else{
        question="Is the marked "+kind+" confirmed?";
        choices=["Yes","Too early","Turn failed"];
        key=broken?2:after<2?1:0;
      }
    }else{
      const type=(round%4+offset)%4;
      const h=level===2?(round<10?1:-1):[1,-1,1,-1][type];
      const l=level===2?(round<10?-1:1):[1,-1,-1,1][type];
      const delta=8+rand(6);
      const anchors=[[0,0],[2,20],[5,-18],[8,20+h*delta],[11,-18+l*delta],[13,l*delta]];
      for(let j=1;j<anchors.length;j++){
        const [x,y]=anchors[j-1], [u,v]=anchors[j];
        for(let i=x;i<u;i++)values.push(base+Math.round(y+(v-y)*(i-x)/(u-x))+rand(2));
      }
      values.push(base+l*delta);
      points=level===2?(high?[2,8]:[5,11]):[2,5,8,11];
      if(level===2){
        question="How does "+(high?"peak":"dip")+" B compare with A?";
        choices=high?["Higher high (HH)","Lower high (LH)"]:["Higher low (HL)","Lower low (LL)"];
        key=(high?h:l)>0?0:1;
      }else{
        question="Which way are the swings stepping?";
        choices=["Uptrend","Downtrend","Mixed"];
        key=h!==l?2:h>0?0:1;
      }
    }
    bars=values.map((v,i)=>{
      const green=level===0&&i===focus?(round<2?!high:high):!!rand(2);
      return {h:v+4+rand(2),l:v-4-rand(2),o:v+(green?-2:2),c:v+(green?2:-2)};
    });
    const price=i=>high?bars[i].h:bars[i].l;
    if(level<2){
      const b=bars[focus], left=[price(focus-2),price(focus-1)], right=bars.slice(focus+1).map((_,j)=>price(focus+1+j)).slice(0,2);
      why="Candle "+(focus+1)+" opened at "+b.o+" and closed at "+b.c+". Its "+side+" was "+price(focus)+". Compare the "+side+"s to its left ("+left.join(", ")+") and right ("+right.join(", ")+"). ";
      why+=level===1&&key===1?"Only one candle has finished on the right. Wait for one more.":level===1&&key===2?"The next pair includes a lower low. That rules out this dip.":"All four are "+(high?"lower":"higher")+". That makes it a swing "+side+", even if the candle is "+(b.c>b.o?"green.":"red.");
    }else if(level===2){
      why="A was "+price(points[0])+". B was "+price(points[1])+", "+Math.abs(price(points[1])-price(points[0]))+" points "+(key?"lower":"higher")+". Compare the two "+kind+"s, even when the candle colors differ.";
    }else{
      why="Peaks went from "+bars[2].h+" to "+bars[8].h+". Dips went from "+bars[5].l+" to "+bars[11].l+". "+["Both rose. The pullback stopped above the first dip.","Both fell. The bounce stopped below the first peak.","The two pairs moved in opposite directions. One pair alone can fool you."][key];
    }
    get("ask").textContent=question;
    const min=Math.min(...bars.map(b=>b.l)),max=Math.max(...bars.map(b=>b.h));
    const y=p=>12+72*(max-p)/(max-min);
    bars.forEach((b,i)=>{
      const col=document.createElement(level?"div":"button");
      col.className="swing-bar";
      const desc="Candle "+(i+1)+", open "+b.o+", high "+b.h+", low "+b.l+", close "+b.c;
      col.title=desc;col.setAttribute("aria-label",desc);
      if(level)col.setAttribute("role","img");
      if(!level)col.onclick=()=>answer(i);
      const label=level===1&&i===focus?"?":level===2&&points.includes(i)?(i===points[0]?"A":"B"):"";
      col.style.setProperty("--bar",b.c>b.o?"#12977e":"#e05a59");
      col.innerHTML='<i style="top:'+y(b.h)+'%;height:'+(y(b.l)-y(b.h))+'%"></i><i style="top:'+y(Math.max(b.o,b.c))+'%;height:'+(y(b.l)-y(b.h))*4/(b.h-b.l)+'%"></i><b></b><small>'+(i+1)+'</small>';
      plot.append(col);
      if(label)mark(i,label,high);
    });
    choices.forEach((name,i)=>{
      const el=document.createElement("button");el.textContent=name;el.onclick=()=>answer(i);options.append(el);
    });
    next.textContent=round===15?"Play again":round%4===3?"Next level":"Next chart";
  }
  function mark(i,label,top){
    const col=plot.children[i], tag=col.querySelector("b");
    col.classList.add("marked");
    tag.style.top=top?col.firstChild.style.top:parseFloat(col.firstChild.style.top)+parseFloat(col.firstChild.style.height)+"%";
    tag.style.transform=top?"translateY(-105%)":"translateY(5%)";
    tag.textContent=label;
    col.setAttribute("aria-label",col.title+", "+label);
  }
  function answer(pick){
    if(done)return;done=true;
    if(pick!==null){attempts++;if(pick===key)score++;}
    stats();
    Array.from((level?options:plot).children).forEach((el,i)=>{
      el.disabled=true;
      if(i===key)el.dataset.result="correct";
      else if(i===pick)el.dataset.result="incorrect";
    });
    if(level<2)mark(focus,level===1&&key!==0?(key===1?"?":"×"):(high?"H":"L"),high);
    if(!level&&pick!==null&&pick!==key)why="You tapped "+(high?bars[pick].h:bars[pick].l)+". Look for the "+(high?"highest":"lowest")+" wick. "+why;
    if(level===3){
      mark(2,"H",true);mark(5,"L",false);
      mark(8,bars[8].h>bars[2].h?"HH":"LH",true);
      mark(11,bars[11].l>bars[5].l?"HL":"LL",false);
    }
    get("reason").textContent=(pick===null?"Skipped. ":pick===key?"Correct! ":"Try this. ")+(level?choices[key]+". ":"")+why+(round===15?" Finished! You got "+score+" right in "+attempts+" scored rounds.":"");
    skip.hidden=true;next.hidden=false;
  }
  let offset=rand(4);
  next.onclick=()=>{if(!done)return;if(++round===16){round=score=attempts=0;offset=rand(4);}start();get("ask").focus();};
  skip.onclick=()=>answer(null);
  start();
})();