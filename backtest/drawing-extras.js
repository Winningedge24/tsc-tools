(function(root){
"use strict";
const definitions={},groups={},icons={};
function add(group,key,name,n,path,labels){
  definitions[key]={n,labels};
  (groups[group] ||= []).push([key,key,name]);
  icons[key]='<path d="'+path+'"/>';
}
const line="M4 18L20 6",grid="M3 3H21V21H3ZM9 3V21M15 3V21M3 9H21M3 15H21",fan="M3 20L8 3M3 20L15 3M3 20L21 8M3 20L21 15",fork="M3 21L20 4M4 13L14 3M11 20L21 10M4 13L11 20";
add("trend","infoLine","Info Line",2,line+"M4 5h6M4 8h3");
add("trend","angle","Trend Angle",2,line+"M4 18H21M12 18Q12 14 10 13");
add("trend","flat","Flat Top / Bottom",3,"M3 17L21 8M3 5H21");
add("trend","disjoint","Disjoint Channel",4,"M3 20L21 10M3 8L21 5");
add("trend","regression","Regression Trend",2,line+"M3 14L17 3M7 21L21 10");
add("trend","avwap","Anchored VWAP",1,"M3 19Q7 11 11 13T21 4M2 14V21H9");
for(const [id,name] of [["fork","Pitchfork"],["schiff","Schiff Pitchfork"],["modfork","Modified Schiff Pitchfork"],["insidefork","Inside Pitchfork"],["pitchfan","Pitchfan"]])
  add("forks",id,name,3,id==="pitchfan"?fan:fork);
add("fib","fibchannel","Fib Channel",3,"M3 20L21 12M3 14L21 6M3 11L21 3");
add("fib","fibtime","Fib Time Zone",2,"M3 3V21M6 3V21M11 3V21M20 3V21");
add("fib","trendtime","Trend-Based Fib Time",3,"M3 16L10 6L16 16M16 3V21M21 3V21");
add("fib","fibfan","Fib Speed Resistance Fan",2,fan);
add("fib","fibcircle","Fib Circles",2,"M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M7 12a5 5 0 1 0 10 0a5 5 0 1 0-10 0");
add("fib","fibarc","Fib Speed Resistance Arcs",2,"M3 20Q3 3 21 3M9 20Q9 9 21 9M15 20Q15 15 21 15");
add("fib","wedge","Fib Wedge",3,"M3 20L8 3Q18 6 21 17ZM6 10Q12 11 13 18");
add("fib","spiral","Fib Spiral",2,"M21 18C25 0 3 0 3 13C3 23 17 23 17 14C17 8 9 8 9 14");
add("gann","gannbox","Gann Box",2,grid);
add("gann","gannsquare","Gann Square",2,grid+"M3 3L21 21M3 21L21 3");
add("gann","fixedsquare","Gann Square Fixed",2,"M3 3H21V21H3ZM3 21L21 3M3 3L21 21");
add("gann","gannfan","Gann Fan",2,fan);
add("geo","triangle","Triangle",3,"M3 20L13 4L21 17Z");
add("geo","rotate","Rotated Rectangle",3,"M2 13L17 4L22 11L7 20Z");
add("geo","circle","Circle",2,"M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0");
add("geo","curve","Curve",3,"M3 19Q7 1 21 8");
add("geo","arc","Arc",3,"M3 16A9 9 0 1 1 21 16");
add("geo","doublecurve","Double Curve",4,"M3 19C5 -5 19 29 21 5");
add("geo","polyline","Polyline",0,"M3 19L8 6L14 15L21 4");
const patterns=[
 ["xabcd","XABCD Pattern","X A B C D"],["cypher","Cypher Pattern","X A B C D"],["abcd","ABCD Pattern","A B C D"],["patterntri","Triangle Pattern","A B C D E"],["drives","Three Drives","0 1 A 2 B 3"],["shoulders","Head and Shoulders","· LS · H · RS ·"],
 ["impulsewave","Elliott Impulse","0 1 2 3 4 5"],["triwave","Elliott Triangle","0 A B C D E"],["triplewave","Elliott Triple Combo","0 W X Y X Z"],["correction","Elliott Correction","0 A B C"],["doublewave","Elliott Double Combo","0 W X Y"]];
patterns.forEach(([id,name,seq],i)=>add(i<6?"patterns":"waves",id,name,seq.split(" ").length,i===5?"M2 19L5 10L8 15L12 3L16 15L19 10L22 19":i<6?"M2 18L7 4L12 17L17 8L22 20M2 18L12 17L22 20":"M2 21L6 14L9 18L15 6L18 10L22 2",seq.split(" ")));
add("waves","cycle","Cyclic Lines",2,"M3 3V21M9 3V21M15 3V21M21 3V21");
add("waves","timecycle","Time Cycles",2,"M2 18Q7 2 12 18Q17 2 22 18");
add("waves","sine","Sine Line",2,"M2 12Q7 -5 12 12T22 12");
add("proj","forecast","Forecast",2,"M2 19L18 5M11 5H18V12M18 15V21");
add("proj","sector","Sector",3,"M3 20L7 4Q20 7 21 16Z");
add("proj","barscopy","Bars Pattern",3,"M4 8V18M8 5V14M12 10V20M16 7V16M20 2V12");
add("proj","ghostfeed","Ghost Feed",0,"M2 17L8 9L14 16L21 4M4 20V13M10 12V5M16 19V12");
add("proj","volrange","Fixed Range Volume Profile",2,"M3 4H14V7H3ZM3 9H20V12H3ZM3 14H16V17H3ZM3 19H10V21H3Z");
for(const [key,label,path] of [
 ["upmark","Arrow Up","M12 21V3M5 10L12 3L19 10"],["downmark","Arrow Down","M12 3V21M5 14L12 21L19 14"],["leftmark","Arrow Left","M21 12H3M10 5L3 12L10 19"],["rightmark","Arrow Right","M3 12H21M14 5L21 12L14 19"],["flagmark","Flag","M5 21V4L20 8L5 12Z"],["staricon","Star","M12 2L15 9H22L16 14L18 21L12 17L6 21L8 14L2 9H9Z"],["checkicon","Check","M3 12L9 18L21 5"],["crossicon","X","M4 4L20 20M4 20L20 4"]])add("markers",key,label,1,path);

for(const [id,label] of [["note","Note"],["signpost","Signpost"],["comment","Comment"],["pricenote","Price Note"]])
  add("text",id,label,2,id==="note"?"M4 3H20V15L14 21H4ZM14 21V15H20M8 8H16M8 12H13":"M3 3H21V16H11L6 21V16H3ZM7 8H17M7 12H14");
add("markers","arrowmark","Arrow Marker",2,"M3 18L14 7L11 4L21 3L20 13L17 10L6 21Z");
add("proj","anchoredvolume","Anchored Volume Profile",1,"M3 2V22M3 5H14V8H3M3 10H21V13H3M3 15H12V18H3");
for(const [id,title,symbol] of [["bull","Bull","🐂"],["bear","Bear","🐻"],["rocket","Rocket","🚀"],["warning","Warning","⚠"],["lightning","Lightning","⚡"],["heart","Heart","♥"],["targeticon","Target","🎯"],["smile","Smile","🙂"]]){
  add("markers",id,title,1,"M12 3V21");definitions[id].symbol=symbol;
  icons[id]='<text x="12" y="18" stroke="none" fill="currentColor" text-anchor="middle" font-size="16">'+symbol+'</text>';
}
for(const [id,path] of Object.entries({
  schiff:fork+"M3 21V13",modfork:fork+"M3 21V13H10",insidefork:fork+"M3 21H11",
  abcd:"M2 19L8 4L14 15L22 3",cypher:"M2 20L7 8L11 14L17 3L22 17M2 20L11 14L22 17",
  patterntri:"M2 4L21 10L2 20L7 6L13 14L17 9",drives:"M2 20L6 12L9 16L13 7L16 11L21 2",
  triwave:"M2 3L6 20L10 6L14 17L18 9L22 14",triplewave:"M1 17L5 7L8 14L12 5L15 14L19 7L23 17",
  correction:"M3 4L9 16L15 9L21 21",doublewave:"M2 4L7 14L12 8L17 19L22 13",
  signpost:"M6 22V2M6 4H17L22 8L17 12H6",pricenote:"M2 12L10 5H22V19H10ZM7 12H9"
}))icons[id]='<path d="'+path+'"/>';
function geometry(item,P,box,data){
  const t=item.type,def=definitions[t],lines=[],texts=[];
  function line(...pts){lines.push(pts);}
  function text(p,s){texts.push([p,String(s)]);}
  const a=P[0],b=P[1]||a,c=P[2]||b,d=P[3]||c;
  const [x,y]=a,[u,v]=b,dx=u-x,dy=v-y,len=Math.hypot(dx,dy)||1;
  const mix=(p,q,r)=>p.map((m,i)=>m+(q[i]-m)*r);
  const along=(p,h,k)=>[p[0]+h,p[1]+k];
  const sample=(fn,n=64)=>line(...Array.from({length:n+1},(_,j)=>fn(j/n)));
  const arc=(p,r,ang,span)=>sample(f=>along(p,r*Math.cos(ang+f*span),r*Math.sin(ang+f*span)));
  const ratios=[0,.236,.382,.5,.618,.786,1,1.618];
  if(def.labels){
    line(...P);P.forEach((p,i)=>text(along(p,0,i&&p[1]>P[i-1][1]?15:-10),def.labels[i]));
    if(t==="xabcd"||t==="cypher"){if(P.length>=3)line(a,c);if(P.length===5)line(c,P[4]);}
    if(t==="patterntri"&&P.length>=4){line(a,c);line(b,d);}
    if(t==="shoulders"&&P.length>=5)line(c,P[4]);
  }else if(t==="infoLine"||t==="angle"||t==="forecast"||t==="arrowmark"){
    line(a,b);
    if(t==="angle"){line(a,[u,y]);text(mix(a,b,.5),(-Math.atan2(dy,dx)*180/Math.PI).toFixed(1)+"°");}
    else if(t!=="arrowmark" && item.points[1])text(mix(a,b,.5),(item.points[1].p-item.points[0].p).toFixed(2)+" pts · "+Math.round(Math.abs(item.points[1].t-item.points[0].t)/60000)+"m");
    if(t==="forecast"||t==="arrowmark")line(along(b,(-10*dx+5*dy)/len,(-10*dy-5*dx)/len),b,along(b,(-10*dx-5*dy)/len,(-10*dy+5*dx)/len));
  }else if(t==="triangle")line(a,b,c,a);
  else if(t==="flat"){line(a,b);line([x,c[1]],[u,c[1]]);}
  else if(t==="disjoint"){line(a,b);line(c,d);}
  else if(t==="rotate"){
    const h=((c[1]-y)*dx-(c[0]-x)*dy)/len;
    line(a,b,along(b,-h*dy/len,h*dx/len),along(a,-h*dy/len,h*dx/len),a);
  }else if(t==="curve")sample(f=>mix(mix(a,c,f),mix(c,b,f),f));
  else if(t==="doublecurve")sample(f=>mix(mix(mix(a,c,f),mix(c,d,f),f),mix(mix(c,d,f),mix(d,b,f),f),f));
  else if(t==="arc"){
    const h=c[0]-x,k=c[1]-y,m=2*(dx*k-dy*h),l=h*h+k*k;
    if(Math.abs(m)<.01)line(a,b);
    else{
      const o=along(a,(len*len*k-l*dy)/m,(l*dx-len*len*h)/m);
      const angle=p=>Math.atan2(p[1]-o[1],p[0]-o[0]),s=angle(a),turn=2*Math.PI;
      let span=(angle(b)-s+turn)%turn;if((angle(c)-s+turn)%turn>span)span-=turn;
      arc(o,Math.hypot(o[0]-x,o[1]-y),s,span);
    }
  }else if(t==="circle")arc(a,len,0,Math.PI*2);
  else if(t==="sector"||t==="wedge"){
    const s=Math.atan2(dy,dx),span=Math.atan2(c[1]-y,c[0]-x)-s;
    const sweep=Math.atan2(Math.sin(span),Math.cos(span));
    line(b,a,along(a,len*Math.cos(s+sweep),len*Math.sin(s+sweep)));
    for(const r of t==="wedge"?ratios.slice(1,7):[1])arc(a,r*len,s,sweep);
  }else if(t==="fibarc"||t==="fibcircle"){
    for(const r of ratios.slice(1))arc(a,len*r,t==="fibarc"?Math.atan2(dy,dx)-Math.PI/2:0,t==="fibarc"?Math.PI:Math.PI*2);
  }else if(t==="spiral"){
    sample(f=>{const q=(f-1)*Math.PI*5,r=len*Math.pow(1.618,q/(Math.PI/2)),s=q+Math.atan2(dy,dx);return along(a,r*Math.cos(s),r*Math.sin(s));},140);
  }else if(t==="fibtime"||t==="trendtime"){
    const base=t==="fibtime"?x:c[0];
    if(t==="trendtime")line(a,b,c);
    for(const n of t==="fibtime"?[0,1,2,3,5,8,13,21,34,55,89]:ratios){
      const X=base+dx*n;line([X,0],[X,box.h]);text([X,16],n);
    }
  }else if(t==="fibchannel"){
    const mid=mix(a,b,.5);
    for(const r of ratios){const E=[(c[0]-mid[0])*r,(c[1]-mid[1])*r];line(along(a,...E),along(b,...E));}
  }else if(t==="fibfan"||t==="gannfan"){
    for(const n of t==="fibfan"?ratios:[.125,.25,1/3,.5,1,2,3,4,8])line(a,along(a,dx*5,dy*n*5));
  }else if(t.startsWith("gann")||t==="fixedsquare"){
    const h=t==="fixedsquare"?Math.sign(dy)*Math.abs(dx):dy;
    for(const r of [0,.25,.5,.75,1]){line([x+r*dx,y],[x+r*dx,y+h]);line([x,y+h*r],[u,y+h*r]);}
    if(t!=="gannbox"){line(a,[u,y+h]);line([x,y+h],[u,y]);}
  }else if(t.includes("fork")||t==="pitchfan"){
    const o=t==="schiff"?[x,(y+v)/2]:t==="modfork"?mix(a,b,.5):t==="insidefork"?mix(a,c,.5):a;
    const center=mix(b,c,.5);line(b,c);line(a,o);
    if(t==="pitchfan")for(const r of ratios)line(o,mix(o,mix(b,c,r),5));
    else for(const p of [o,b,c])line(p,along(p,5*(center[0]-o[0]),5*(center[1]-o[1])));
  }else if(t==="cycle"||t==="timecycle"||t==="sine"){
    const period=Math.max(6,Math.abs(dx)),start=x-Math.ceil(x/period)*period;
    for(let X=start;X<box.w;X+=period){
      if(t==="cycle")line([X,0],[X,box.h]);
      else sample(f=>[X+period*f,y+dy*Math.sin(Math.PI*f*(t==="sine"?2:1))],24);
    }
  }else if(t==="polyline")line(...P);
  else if(t==="ghostfeed"){
    for(let j=1;j<P.length;j++){
      const q=P[j-1],e=P[j],n=Math.min(80,Math.max(1,Math.round(Math.abs(q[0]-e[0])/10)));
      for(let z=0;z<n;z++){const X=mix(q,e,(z+.5)/n)[0],Y=mix(q,e,z/n)[1],Z=mix(q,e,(z+1)/n)[1];
        line([X-3,Y],[X+3,Y],[X+3,Z],[X-3,Z],[X-3,Y]);line([X,Math.min(Y,Z)-4],[X,Math.max(Y,Z)+4]);}
    }
  }else if(["regression","avwap","barscopy","volrange","anchoredvolume"].includes(t)){
    const rows=data(x,t==="avwap"||t==="anchoredvolume"?Infinity:u);
    if(rows.length<2)line(a,b);
    else if(t==="avwap"){
      let vol=0,total=0;
      line(...rows.map(r=>{vol+=r.vol;total+=r.vol*r.typ;return [r.x,vol?total/vol:r.y];}));
    }else if(t==="regression"){
      const n=rows.length,mid=(n-1)/2,avg=rows.reduce((s,r)=>s+r.y,0)/n;
      const slope=rows.reduce((s,r,i)=>s+(i-mid)*(r.y-avg),0)/(n*(n*n-1)/12);
      const sd=Math.sqrt(rows.reduce((s,r,i)=>s+(r.y-avg-slope*(i-mid))**2,0)/n);
      for(const v of [-2,0,2])line([rows[0].x,avg-slope*mid+sd*v],[rows[n-1].x,avg+slope*mid+sd*v]);
    }else if(t==="barscopy"){
      for(const r of rows){const X=c[0]+r.x-rows[0].x,Y=c[1]-rows[0].o;
        line([X,r.h+Y],[X,r.l+Y]);line([X-3,r.o+Y],[X,r.o+Y]);line([X,r.y+Y],[X+3,r.y+Y]);}
    }else{
      const high=Math.min(...rows.map(r=>r.h)),low=Math.max(...rows.map(r=>r.l)),step=(low-high||1)/24;
      const bins=Array(24).fill(0);
      for(const r of rows){const span=Math.max(.001,r.l-r.h);bins.forEach((_,i)=>{const top=high+i*step;bins[i]+=r.vol*Math.max(0,Math.min(top+step,r.l)-Math.max(top,r.h))/span;});}
      const peak=Math.max(1,...bins);bins.forEach((v,i)=>line([x,high+(i+.5)*step],[x+(t==="anchoredvolume"?(rows.at(-1).x-x)*.3:dx)*v/peak,high+(i+.5)*step]));
    }
  }else if(def.n===1){
    const glyph={upmark:"↑",downmark:"↓",leftmark:"←",rightmark:"→",flagmark:"⚑",staricon:"★",checkicon:"✓",crossicon:"✕"};
    text(along(a,0,6),glyph[t]||def.symbol);line(a,along(a,1,1));
  }else{
    line(a,b);text(along(b,0,-5),item.text||(t==="pricenote"?item.points[0].p.toFixed(2):t));
  }
  return {lines,texts};
}
root.TscDrawingExtras={definitions,groups,icons,geometry};
})(globalThis);