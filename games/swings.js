(function(){
  "use strict";
  if(new URLSearchParams(location.search).get("mode")!=="swings") return;
  const root=document.getElementById("games-library");
  root.hidden=false;
  document.getElementById("games-player").hidden=true;
  document.title="Market Structure · TSC Tools";
  root.innerHTML=`<p><a href="./">← Games</a></p>
    <header class="drill-heading"><h1>Market Structure</h1>
    <p>Green means the candle closed above its open. Red means it closed below. The thin lines above and below the body are wicks. Their tips show the highest and lowest prices.</p></header>
    <p>Choose a saved dataset or upload a CSV to practice on real five-minute candles.</p><section hidden class="drill-card" id="swing-game">
    <div class="drill-stats"><span id="stage"></span><span id="score"></span></div>
    <p id="lesson"></p><h2 id="ask" tabindex="-1"></h2>
    <div id="plot" aria-label="Practice candles, oldest on the left"></div>
    <details class="drill-data"><summary>Check candle prices</summary>
    <div class="drill-table"><table><thead><tr><th>Bar</th><th>Open</th><th>High</th><th>Low</th><th>Close</th></tr></thead><tbody id="swing-prices"></tbody></table></div></details>
    <div class="drill-answers" id="options"></div>
    <div class="drill-feedback" role="status" id="reason"></div>
    <div class="drill-actions"><button class="drill-next" id="skip">Skip &amp; reveal</button><small><span id="stamp"></span> · 4 rounds per level</small><button class="drill-next" hidden id="advance">Next</button></div></section>`;
  root.insertBefore(document.getElementById("historical-setup"),root.querySelector("#swing-game"));
  const get=id=>root.querySelector("#"+id);
  const plot=get("plot"), options=get("options"), next=get("advance"), skip=get("skip");
  const coach=window.makeReadCoach(get("reason"));
  const names=["Find the turn","Wait for proof","Compare swings","Read the trend"];
  const lessons=[
    "A swing high is a local peak. A swing low is a local dip. In this game, compare the wick tip with the two candles on each side. Ignore the color.",
    "A turn needs time. We count a peak only after two more candles have finished with lower highs. For a dip, both need higher lows. Other charts may use a different number.",
    "Compare peaks with peaks and dips with dips. A higher low means the second dip stopped above the first one. Price can fall into a higher low.",
    "Read the chart from left to right. When both peaks and dips rise, the trend is up. When both fall, it’s down. If they disagree, choose Mixed. Then test which level would change the picture."
  ];
  let round=0,score=0,attempts=0,done,level,key,choices,points,bars,why,high,focus;
  const rand=n=>Math.floor(Math.random()*n);
  // Only store indices. Every chart is one unmodified slice of the source.
  function buildDeck(data){
    const pools=Array.from({length:8},()=>[]);
    const add=(id,item)=>{if(pools[id].length<80)pools[id].push(item);};
    const size=data.length;
    const first=rand(size);
    let run=0, turns=[];
    // Wrap once and recheck the seam with enough context for a full chart.
    for(let n=0;n<size+Math.min(size,20)&&size;n++){
      const i=(first+n)%size;
      if(!i || data[i].time-data[i-1].time!==300000){run=0;turns=[];}
      if(++run<7)continue;
      const p=i-2;
      const isTop=(j,top,offset)=>{
        const field=top?"high":"low";
        return (data[j][field]-data[j+offset][field])*(top?1:-1)>0;
      };
      let pivot=null;
      for(const top of [true,false]){
        const test=k=>isTop(p,top,k);
        if(!test(-2)||!test(-1)||!test(1))continue;
        const ok=test(2);
        const item={a:p-4,b:i,p,top};
        add(3,{...item,b:p+1});
        if(!ok){
          if(isTop(i,top,-2))add(4,item);
          continue;
        }
        add(2,item);
        pivot=pivot?{both:true}:item;
        const a=p-2-rand(3);
        if(a+6<size && Array.from({length:7},(_,k)=>a+k).every(j=>j===p||isTop(p,top,j-p)) && data[a+6].time-data[a].time===1800000)
          add(top?0:1,{a,b:a+6,p,top});
      }
      if(!pivot)continue;
      if(pivot.both){turns=[];continue;}
      turns.push(pivot);
      if(turns.length>4)turns.shift();
      const same=turns.filter(t=>t.top===pivot.top);
      if(same.length>=2){
        const prev=same[same.length-2],field=pivot.top?"high":"low";
        if(p-prev.p<=11 && data[prev.p][field]!==data[p][field])
          add(pivot.top?5:6,{a:prev.p-2,b:i,top:pivot.top,indices:[prev.p,p]});
      }
      if(turns.length===4 && p-turns[0].p<=13 && turns.every((t,j)=>!j||t.top!==turns[j-1].top)){
        const indices=turns.filter(t=>t.top).concat(turns.filter(t=>!t.top)).map(t=>t.p);
        [indices[1],indices[2]]=[indices[2],indices[1]];
        const [h,l,H,L]=indices;
        if(data[h].high!==data[H].high && data[l].low!==data[L].low)
          add(7,{a:turns[0].p-2,b:i,indices});
      }
      if(pools.every(pool=>pool.length>=32))break;
    }
    const used=new Set();
    return [0,1,0,1,3,2,4,2,5,6,5,6,7,7,7,7].map(id=>{
      const pool=pools[id].filter(t=>!used.has(t.a+"-"+t.b));
      if(!pool.length)throw new Error("Too few distinct swing examples. Choose a longer 1-minute or 5-minute dataset with several trading days.");
      const item=pool[rand(pool.length)];
      used.add(item.a+"-"+item.b);
      return {...item,id};
    });
  }
  let source,deck;
  window.openSwingData=function(data){
    const fresh=buildDeck(data);
    coach.reset();source=data;deck=fresh;
    round=score=attempts=0;
    get("swing-game").hidden=false;
    start();
  };
  function stats(){
    get("stage").textContent="Level "+(level+1)+" · "+names[level]+" · "+(round%4+1)+"/4";
    get("score").textContent=score+" / "+attempts+" correct";
  }
  function start(){
    done=false;level=Math.floor(round/4);stats();
    get("lesson").textContent=lessons[level];
    get("reason").textContent="";next.hidden=true;skip.hidden=false;
    options.replaceChildren();plot.replaceChildren();
    const t=deck[round];
    bars=source.slice(t.a,t.b+1).map(b=>({o:b.open,h:b.high,l:b.low,c:b.close}));
    get("swing-prices").innerHTML=bars.map((b,i)=>"<tr>"+[i+1,b.o,b.h,b.l,b.c].map(v=>"<td>"+Number(v)+"</td>").join("")+"</tr>").join("");
    get("stamp").textContent="5 min · "+new Date(source[t.a].time).toISOString().slice(0,16).replace("T"," ")+" UTC";
    high=t.top;
    const kind=high?"peak":"dip", side=high?"high":"low";
    focus=t.p-t.a;
    points=t.indices?t.indices.map(i=>i-t.a):[focus];
    const [h,l,H,L]=points;
    let question;
    choices=[];
    if(!level){
      key=focus;question="Tap the swing "+side+" ("+kind+").";
    }else if(level===1){
      key=t.id-2;choices=["Yes","Too early","Turn failed"];
      question="Is the marked "+kind+" confirmed?";
    }else if(level===2){
      question="How does "+kind+" B compare with A?";
      choices=high?["Higher high (HH)","Lower high (LH)"]:["Higher low (HL)","Lower low (LL)"];
      key=(high?bars[l].h>bars[h].h:bars[l].l>bars[h].l)?0:1;
    }else{
      question="Which way are the swings stepping?";
      choices=["Uptrend","Downtrend","Mixed"];
      const up=bars[H].h>bars[h].h;
      key=up!==(bars[L].l>bars[l].l)?2:up?0:1;
    }
    const price=i=>high?bars[i].h:bars[i].l;
    if(level<2){
      const b=bars[focus], left=[price(focus-2),price(focus-1)], right=bars.slice(focus+1).map((_,j)=>price(focus+1+j)).slice(0,2);
      why="Candle "+(focus+1)+" opened at "+b.o+" and closed at "+b.c+". Its "+side+" was "+price(focus)+". Compare the "+side+"s to its left ("+left.join(", ")+") and right ("+right.join(", ")+"). ";
      why+=level===1&&key===1?"Only one candle has finished on the right. Wait for one more.":level===1&&key===2?"The next pair includes a "+(high?"higher high":"lower low")+". That rules out this "+kind+".":"All four are "+(high?"lower":"higher")+". That makes it a swing "+side+". Candle color does not decide the turn.";
    }else if(level===2){
      why="A was "+price(points[0])+". B was "+price(points[1])+", "+Number(Math.abs(price(points[1])-price(points[0])).toFixed(8))+" points "+(key?"lower":"higher")+". Compare the two "+kind+"s, even when the candle colors differ.";
    }else{
      why="Peaks went from "+bars[h].h+" to "+bars[H].h+". Dips went from "+bars[l].l+" to "+bars[L].l+". "+["Both rose. The pullback stopped above the first dip.","Both fell. The bounce stopped below the first peak.","The two pairs moved in opposite directions. One pair alone can fool you."][key];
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
      col.style.setProperty("--bar",b.c===b.o?"var(--ink)":b.c>b.o?"#12977e":"#e05a59");
      col.innerHTML='<i style="top:'+y(b.h)+'%;height:'+(y(b.l)-y(b.h))+'%"></i><i style="top:'+y(Math.max(b.o,b.c))+'%;height:'+Math.abs(y(b.o)-y(b.c))+'%;min-height:2px"></i><b></b><small>'+(i+1)+'</small>';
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
  function answer(pick,reviewed){
    if(done||coach.active)return;
    if(level===3 && pick!==null && !reviewed){
      skip.hidden=true;
      Array.from(options.children).forEach(el=>el.disabled=true);
      const visible=bars.map(b=>({high:b.h,low:b.l,close:b.c}));
      const marks=points.map((bar,i)=>({bar,above:i%2===0,price:i%2===0?bars[bar].h:bars[bar].l}));
      coach.ask(visible,marks,["up","down","mixed"][key],0,null,()=>answer(pick,true));
      return;
    }
    done=true;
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
      const [h,l,H,L]=points;mark(h,"H",true);mark(l,"L",false);
      mark(H,bars[H].h>bars[h].h?"HH":"LH",true);
      mark(L,bars[L].l>bars[l].l?"HL":"LL",false);
    }
    get("reason").textContent=(pick===null?"Skipped. ":pick===key?"Correct! ":"Try this. ")+(level?choices[key]+". ":"")+why+(round===15?" Finished! You got "+score+" right in "+attempts+" scored rounds.":"");
    skip.hidden=true;next.hidden=false;
  }

  next.onclick=()=>{if(!done)return;if(++round===16){coach.reset();round=score=attempts=0;try{deck=buildDeck(source);}catch(error){deck=deck.slice();}}start();get("ask").focus();};
  skip.onclick=()=>answer(null);
})();