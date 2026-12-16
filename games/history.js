(function (root) {
  "use strict";
  var minute = 60000;
  var interval = 5 * minute;
  var lookback = 36;
  var reveal = 12;
  var labels = {
    follow: "Breakout follows through",
    fail: "Breakout fails",
    stall: "Neither threshold is hit"
  };

  async function readCandles(file) {
    var reader = file.stream().getReader();
    var decoder = new TextDecoder();
    var carry = "", columns, volumeColumn, lastTime = -Infinity, bucket;
    var candles = [];

    function line(text) {
      if (!text.trim()) return;
      var cells = text.split(",").map(function (cell) { return cell.trim().replace(/^"|"$/g, ""); });
      if (!columns) {
        var names = cells.map(function (name) { return name.toLowerCase(); });
        columns = ["timestamp", "open", "high", "low", "close"].map(function (name) { return names.indexOf(name); });
        volumeColumn = names.indexOf("volume");
        if (columns[0] < 0) columns[0] = names.indexOf("ts_event");
        if (columns.some(function (index) { return index < 0; })) {
          throw new Error("Choose a CSV with timestamp, open, high, low, and close columns.");
        }
        return;
      }
      var values = columns.map(function (index) { return cells[index]; });
      var t = Date.parse(values[0]);
      var o = Number(values[1]), h = Number(values[2]), l = Number(values[3]), c = Number(values[4]);
      if (values.some(function (value) { return !value; }) || ![t, o, h, l, c].every(Number.isFinite) ||
          l > Math.min(o, c) || h < Math.max(o, c)) throw new Error("The CSV contains an invalid candle.");
      if (t <= lastTime) throw new Error("Use one contract series with unique timestamps in oldest-to-newest order.");
      lastTime = t;
      var volume = Math.max(0, Number(cells[volumeColumn]) || 0);
      var start = Math.floor(t / interval) * interval;
      if (bucket && bucket.time === start) {
        bucket.high = Math.max(bucket.high, h);
        bucket.low = Math.min(bucket.low, l);
        bucket.close = c;
        bucket.volume += volume;
      } else {
        bucket = { time: start, open: o, high: h, low: l, close: c, volume: volume };
        candles.push(bucket);
      }
    }

    try {
      while (true) {
        var part = await reader.read();
        if (part.done) break;
        var lines = (carry + decoder.decode(part.value, { stream: true })).split("\n");
        carry = lines.pop();
        lines.forEach(line);
      }
      line(carry + decoder.decode());
    } finally {
      await reader.cancel();
    }
    return candles;
  }

  function indexRounds(candles) {
    var rounds = { follow: [], fail: [], stall: [] };
    var run = 0;
    for (var i = 0; i < candles.length; i++) {
      run = i && candles[i].time - candles[i - 1].time === interval ? run + 1 : 1;
      if (run < lookback + reveal) continue;
      var cutoff = i - reveal;
      var bar = candles[cutoff];
      var high = -Infinity, low = Infinity, range = 0;
      for (var j = cutoff - 24; j < cutoff; j++) {
        var prior = candles[j];
        high = Math.max(high, prior.high);
        low = Math.min(low, prior.low);
        range += Math.max(prior.high - prior.low, Math.abs(prior.high - candles[j - 1].close), Math.abs(prior.low - candles[j - 1].close));
      }
      var atr = range / 24;
      if (!(atr > 0)) continue;
      var direction = bar.close > high ? 1 : bar.close < low ? -1 : 0;
      if (!direction) continue;
      var boundary = direction > 0 ? high : low;
      var distance = (bar.close - boundary) * direction;
      if (distance > atr * 0.6) continue;
      var target = boundary + direction * atr;
      var failure = boundary - direction * atr * 0.5;
      var outcome = "stall", hit = reveal;
      for (var k = 1; k <= reveal; k++) {
        var close = candles[cutoff + k].close;
        if ((close - target) * direction >= 0) outcome = "follow";
        else if ((close - failure) * direction <= 0) outcome = "fail";
        else continue;
        hit = k;
        break;
      }
      rounds[outcome].push({ cutoff: cutoff, boundary: boundary, target: target,
        failure: failure, answer: outcome, direction: direction, hit: hit });
    }
    return rounds;
  }

  var playbookLabels = {
    take: "Take · Pullback broke upward",
    wait: "Wait · Break still pending",
    pass: "Pass · No qualifying entry"
  };

  function swings(bars) {
    var highs = [], lows = [];
    for (var i = 2; i < bars.length - 2; i++) {
      var bar = bars[i];
      if (bar.high > bars[i - 1].high && bar.high > bars[i - 2].high &&
          bar.high >= bars[i + 1].high && bar.high >= bars[i + 2].high) highs.push({ bar: i, price: bar.high, above: true });
      if (bar.low < bars[i - 1].low && bar.low < bars[i - 2].low &&
          bar.low <= bars[i + 1].low && bar.low <= bars[i + 2].low) lows.push({ bar: i, price: bar.low, above: false });
    }
    return { highs: highs, lows: lows };
  }

  function lastTwo(points) { return points.slice(-2); }

  function continuation(bars, turns, average) {
    var last = bars.length - 1;
    for (var peak = last - 10; peak >= last - 19; peak--) {
      var origin = bars[peak - 6].close;
      var pole = bars[peak].close - origin;
      if (pole < 3 * average) continue;
      var path = 0;
      for (var p = peak - 5; p <= peak; p++) path += Math.abs(bars[p].close - bars[p - 1].close);
      if (pole / path < 0.7) continue;
      var highs = lastTwo(turns.highs.filter(function (point) { return point.bar > peak; }));
      var lows = lastTwo(turns.lows.filter(function (point) { return point.bar > peak; }));
      if (highs.length < 2 || lows.length < 2 ||
          bars.slice(peak + 1, last).some(function (b) { return b.low < bars[peak].close - pole * 0.6; })) continue;
      var upper = (highs[1].price - highs[0].price) / (highs[1].bar - highs[0].bar);
      var lower = (lows[1].price - lows[0].price) / (lows[1].bar - lows[0].bar);
      if (upper >= -average * 0.04) continue;
      var pennant = lower > average * 0.04;
      var flag = lower < -average * 0.04 && Math.abs(upper - lower) <= Math.max(Math.abs(upper), Math.abs(lower)) * 0.55;
      if (!pennant && !flag) continue;
      var ceiling = highs[1].price + upper * (last - highs[1].bar);
      var floor = lows[1].price + lower * (last - lows[1].bar);
      if (ceiling <= floor || bars[last - 1].close > ceiling + average * 0.2 ||
          bars[last].low < floor - average * 0.35 || bars[last].close > ceiling + average) continue;
      return { answer: bars[last].close > ceiling ? "take" : "wait",
        poleStart: peak-6, poleEnd: peak, setup: pennant ? "Bullish pennant" : "Bull flag", marks: highs.concat(lows), boundary: ceiling };
    }
    return null;
  }

  function readPlaybook(bars) {
    var last = bars.length - 1;
    var average = bars.reduce(function (sum, bar) { return sum + bar.high - bar.low; }, 0) / bars.length;
    if (!average) return null;
    var turns = swings(bars);
    var pattern = continuation(bars, turns, average);
    if (pattern) return pattern;
    var highs = lastTwo(turns.highs), lows = lastTwo(turns.lows);
    var marks = highs.concat(lows);
    var up = highs.length === 2 && lows.length === 2 &&
      highs[0].bar < lows[1].bar && lows[1].bar < highs[1].bar &&
      highs[1].price - highs[0].price > average * 0.45 &&
      lows[1].price - lows[0].price > average * 0.45;
    if (!up) return { answer: "pass", setup: "No qualifying uptrend", marks: marks };
    var peak = highs[1];
    var pullback = bars.slice(peak.bar + 1).reduce(function (low, bar) { return Math.min(low, bar.low); }, Infinity);
    if (pullback <= lows[1].price) return { answer: "pass", setup: "Prior swing low broken", marks: marks };
    var trigger = bars[last - 1].high;
    if (peak.price - pullback >= average && bars[last].close > trigger && bars[last].close <= peak.price) {
      return { answer: "take", setup: "Uptrend pullback", marks: marks, boundary: trigger };
    }
    if (bars[last].close <= trigger && bars[last].close <= peak.price) {
      return { answer: "wait", setup: "Uptrend pullback", marks: marks, boundary: trigger };
    }
    return { answer: "pass", setup: "Entry already extended", marks: marks };
  }

  function indexPlaybook(candles) {
    var groups = { take: [], wait: [], pass: [] };
    var run = 0;
    for (var i = 0; i < candles.length; i++) {
      run = i && candles[i].time - candles[i - 1].time === interval ? run + 1 : 1;
      if (run < lookback + reveal) continue;
      var cutoff = i - reveal;
      var result = readPlaybook(candles.slice(cutoff - lookback + 1, cutoff + 1));
      if (result) groups[result.answer].push(Object.assign(result, { cutoff: cutoff }));
    }
    return groups;
  }

  var structureLabels = {up:"Uptrend", down:"Downtrend", impulse:"Impulse leg", flag:"Flag", pennant:"Pennant", mixed:"Noise / mixed"};
  var hints = {
    up:"Check that both peaks and dips step up and the last dip still holds.",
    down:"Check that both peaks and dips step down and the last peak still holds.",
    impulse:"Look for one fast push. A few small bars against it are fine.",
    flag:"After a fast push, look for two nearly parallel edges leaning back.",
    pennant:"After a fast push, look for lower peaks and higher dips squeezing together.",
    mixed:"Check for a clear push or a pair of steps in the same direction before calling it noise."
  };
  // Compare only turns visible at the decision bar. A local extreme is
  // provisional until a close moves far enough away from its wick.
  function significantTurns(bars, turns, avg) {
    const chain=[];
    const candidates=turns.highs.concat(turns.lows).sort((a,b)=>a.bar-b.bar);
    candidates.forEach((p,i)=>{
      const side=p.above?1:-1;
      if ([candidates[i-1],candidates[i+1]].some(q=>q && q.bar===p.bar)){
        p.note="This bar made both turns. We can’t tell which came first.";
        return;
      }
      p.move=0;
      for(let j=p.bar+1;j<bars.length && j<=p.bar+4;j++){
        const b=bars[j];
        if(side*((p.above?b.high:b.low)-p.price)>0){
          p.note="Price passed this wick before the move away was large enough.";
          return;
        }
        p.move=Math.max(p.move,side*(p.price-b.close));
        if(p.move>=avg && p.move>0){p.confirm=j;break;}
      }
      if(p.confirm===undefined){
        p.note="The largest move away at a close was "+Number(p.move.toFixed(4))+" points, short of the cutoff.";
        return;
      }
      const last=chain[chain.length-1];
      if(last && last.above===p.above){
        if(side*(p.price-last.price)<=0){
          p.note="Bar "+(last.bar+1)+" was at least as extreme, with no qualifying opposite turn between them.";
          return;
        }
        last.note="Bar "+(p.bar+1)+" reached farther before a qualifying opposite turn.";
        chain.pop();
      }
      chain.push(p);
    });
    return {candidates,chain};
  }

  function structure(bars,trendOnly) {
    var end = bars.length - 1, close = bars[end].close;
    var avg = bars.reduce(function(s,b){return s+b.high-b.low;},0)/bars.length;
    var turns=swings(bars), audit=significantTurns(bars,turns,avg);
    var highs=lastTwo(audit.chain.filter(p=>p.above)), lows=lastTwo(audit.chain.filter(p=>!p.above));
    function num(n){return String(Number(n.toFixed(3)));}
    function pair(points){return points.map(function(p){return "#"+(p.bar+1)+" at "+num(p.price);}).join(" → ") || "none";}
    var breakNote="";
    var startBar=0, detail="";
    function result(answer, why){
      const marks=highs.concat(lows);
      const evidence=" Marked peaks (old to new) "+pair(highs)+". Dips "+pair(lows)+".";
      const skipped=audit.candidates.filter(p=>!marks.includes(p)).map(p=>({
        bar:p.bar,price:p.price,above:p.above,note:pattern?
          (p.bar<=pattern.poleEnd?"This turn came before the pause.":"A newer turn defines this edge of the pause."):
          p.note || "This swing qualified, but two newer swings of the same kind took its place."
      }));
      return {answer:answer, marks, skipped, average:avg, breakNote, readStart:startBar, poleEnd:pattern && pattern.poleEnd, explanation:detail+why+evidence};
    }
    if (!trendOnly && avg > 0) {
      var pattern = continuation(bars, turns, avg), direction = "up";
      if (!pattern) {
        var flipped = bars.map(function(b){return {open:-b.open,close:-b.close,high:-b.low,low:-b.high};});
        pattern = continuation(flipped, swings(flipped), avg);
        direction = "down";
      }
      if (pattern) {
        // Tight pauses have their own smaller scale. Use the actual
        // boundary points, including for inverted bearish patterns.
        highs=lastTwo(turns.highs.filter(p=>p.bar>pattern.poleEnd));
        lows=lastTwo(turns.lows.filter(p=>p.bar>pattern.poleEnd));
        startBar=pattern.poleStart;
        detail="The quick push runs from bar "+(startBar+1)+" to "+(pattern.poleEnd+1)+". Check the pause from bar "+(pattern.poleEnd+2)+" onward. ";
        var narrow = pattern.setup === "Bullish pennant";
        const pauseRead=result(narrow?"pennant":"flag", "After a fast move "+direction+
          (narrow?", the peaks fell and the dips rose. The space between them shrank.":", price drifted back between two nearly parallel lines."));
        // Verify the preceding trend before the pause and its survival through bar 36.
        const prior=structure(bars.slice(0,pattern.poleEnd+1),true);
        const rising=direction==="up";
        pauseRead.confirmed=false;
        if(prior.answer===direction && prior.confirmed && prior.state==="Active"){
          const pivot=prior.marks.filter(p=>p.above!==rising).slice(-1)[0];
          pauseRead.confirmed=bars.slice(pattern.poleEnd+1).every(b=>rising?b.close>=pivot.price:b.close<=pivot.price);
        }
        return pauseRead;
      }
    }
    var net = close-bars[0].close;
    var reason = "There are too few clear turns to show a steady trend.";
    if (highs.length===2 && lows.length===2) {
      var h = highs[1].price-highs[0].price, l = lows[1].price-lows[0].price;
      var dir = h>0 && l>0 ? 1 : h<0 && l<0 ? -1 : 0;
      if (!dir) reason = "The peaks and dips do not step in the same direction.";
      else {
        var pivot = dir>0 ? lows[1] : highs[1];
        var broken = bars.slice(pivot.bar+1).some(function(b){return (b.close-pivot.price)*dir<0;});
        const prior=dir>0?highs[0]:lows[0];
        let held=-1;
        for(let j=prior.bar+1;j<end;j++){
          if(dir*(bars[j].close-prior.price)>0 && dir*(bars[j+1].close-prior.price)>0){held=j;break;}
        }
        if(held>=0)breakNote="Bars "+(held+1)+" and "+(held+2)+" both closed "+(dir>0?"above":"below")+" the old "+(dir>0?"peak":"dip")+" at "+num(prior.price)+".";
        if (broken) {
          startBar=Math.min(highs[0].bar,lows[0].bar);
          const hit=bars.findIndex((b,i)=>i>pivot.bar && (b.close-pivot.price)*dir<0);
          const why="Bar "+(hit+1)+" closed "+(dir>0?"below the higher low":"above the lower high")+" at "+num(pivot.price)+". The old trend broke. A reversal still needs new swings.";
          return Object.assign(result("mixed",why),{state:"Broken structure",condition:why,confirmed:false});
        }
        else {
          startBar=Math.min(highs[0].bar,lows[0].bar);
          const resultChart=result(dir>0?"up":"down",
            "Both peaks and dips moved "+(dir>0?"higher":"lower")+" and the last "+(dir>0?"dip":"peak")+" held on closes.");
          // Grade the marked swings. Report wider drift and follow-through separately.
          resultChart.alignment=Math.abs(net)<=2*avg?"limited":net*dir>0?"aligned":"opposed";
          resultChart.confirmed=held>=0;
          const latest=dir>0?highs[1]:lows[1];
          const probe=bars.slice(pivot.bar+1).findIndex(b=>dir*((dir>0?b.low:b.high)-pivot.price)<0);
          const stalled=end-latest.bar>=5 && dir*(close-prior.price)<=0 &&
            dir*(close-bars[end-4].close)<=0;
          const weakening=held<0 || probe>=0 || stalled || resultChart.alignment==="opposed";
          resultChart.state=weakening?"Weakening":"Active";
          resultChart.condition=probe>=0?"Bar "+(pivot.bar+probe+2)+" traded "+(dir>0?"below the higher low":"above the lower high")+" at "+num(pivot.price)+", but no candle closed through it.":
            held<0?"Price couldn’t hold "+(dir>0?"above the earlier high":"below the earlier low")+" for two closes.":
            stalled?"Price moved back inside the old range and made no progress over the last four bars.":
            resultChart.alignment==="opposed"?"The wider move runs against these swings.":"The earlier swing broke on two closes and the last pullback held.";
          return resultChart;
        }
      }
    }
    for (var span of [6,end]) {
      var delta = close-bars[end-span].close, path = 0;
      for (var i=end-span+1;i<=end;i++) path+=Math.abs(bars[i].close-bars[i-1].close);
      if (path && Math.abs(delta)>=3*avg && Math.abs(delta)/path>=0.7)
        { startBar=end-span; detail="Compare closes from bar "+(startBar+1)+" to 36. "; return result("impulse","Over "+span+" moves, price moved "+num(Math.abs(delta))+" points "+(delta>0?"up":"down")+" out of "+num(path)+" points of total travel between closes. "+reason); }
    }
    return result("mixed","Check the full window from bar 1 to 36. "+reason+" The net change was "+num(net)+" points. No clear push or pause pattern met the drill rules.");
  }

  function structureDeck(data, random) {
    var pool = data.cutoffs.slice(), picked = [];
    while (pool.length && picked.length<8) {
      var index = Math.floor(random()*pool.length), cutoff = pool[index];
      pool[index] = pool[pool.length-1];
      pool.pop();
      if (picked.some(function(p){return Math.abs(p.cutoff-cutoff)<lookback+reveal;})) continue;
      var read = structure(data.candles.slice(cutoff-lookback+1,cutoff+1));
      read.cutoff = cutoff;
      picked.push(read);
    }
    return picked;
  }

  function prepare(candles) {
    var cutoffs = [], run = 0;
    candles.forEach(function(bar,i){
      run = i && bar.time-candles[i-1].time===interval ? run+1 : 1;
      if (run>=lookback+reveal) cutoffs.push(i-reveal);
    });
    var groups = indexRounds(candles);
    var playbook = indexPlaybook(candles);
    if (!cutoffs.length && !Object.values(groups).concat(Object.values(playbook)).some(function (group) { return group.length; })) {
      throw new Error("No eligible chart windows found. Try a longer 1-minute or 5-minute dataset.");
    }
    return { cutoffs: cutoffs, candles: candles, groups: groups, playbook: playbook };
  }

  async function load(file) {
    return prepare(await readCandles(file));
  }

  function fromDataset(dataset, candlesOnly) {
    var candles = [];
    var current;
    dataset.bars.forEach(function (bar) {
      var bucket = Math.floor(bar.t / interval) * interval;
      if (current && current.time === bucket) {
        current.high = Math.max(current.high, bar.h);
        current.low = Math.min(current.low, bar.l);
        current.close = bar.c;
        current.volume += bar.v || 0;
      } else {
        current = { time: bucket, open: bar.o, high: bar.h, low: bar.l, close: bar.c, volume: bar.v || 0 };
        candles.push(current);
      }
    });
    return candlesOnly ? {candles:candles} : prepare(candles);
  }

  function toDataset(file, candles) {
    var match = /^(MNQ|NQ|MES|ES|M2K|RTY|MYM|YM)(?=[^.A-Z]|\.|$)/i.exec(file.name);
    return {
      id: "ds-game-" + globalThis.crypto.randomUUID(),
      name: file.name,
      source: "game-csv",
      symbol: match ? match[1].toUpperCase() : "",
      barMs: interval,
      bars: candles.map(function (bar) {
        return { t: bar.time, o: bar.open, h: bar.high, l: bar.low, c: bar.close, v: bar.volume || 0 };
      })
    };
  }

  function deck(data, random, playbook) {
    var picked = [];
    var groups = playbook ? data.playbook : data.groups;
    var keys = Object.keys(groups).filter(function (key) { return groups[key].length; });
    if (!keys.length) return picked;
    for (var i = 0; i < 8; i++) {
      var group = groups[keys[playbook ? i % keys.length : Math.floor(random() * keys.length)]];
      if (playbook && i < keys.length) {
        var shape = keys[i % keys.length] === "take" ? "Bull flag" : "Bullish pennant";
        var examples = group.filter(function (setup) { return setup.setup === shape; });
        if (examples.length) group = examples;
      }
      var start = Math.floor(random() * group.length);
      var found;
      for (var j = 0; j < group.length; j++) {
        var candidate = group[(start + j) % group.length];
        if (picked.every(function (other) { return Math.abs(other.cutoff - candidate.cutoff) >= lookback + reveal; })) {
          found = candidate;
          break;
        }
      }
      if (found) picked.push(found);
    }
    for (var k = picked.length - 1; playbook && k > 0; k--) {
      var swap = Math.floor(random() * (k + 1));
      var item = picked[k];
      picked[k] = picked[swap];
      picked[swap] = item;
    }
    return picked;
  }

  function chart(data, setup) {
    return Object.assign({}, setup, {
      candles: data.candles.slice(setup.cutoff - lookback + 1, setup.cutoff + 1),
      future: data.candles.slice(setup.cutoff + 1, setup.cutoff + reveal + 1),
      marks: setup.marks || []
    });
  }

  function exampleAt(data,cutoff,label){
    const bars=data.candles.slice(cutoff-lookback+1,cutoff+1);
    const read=structure(bars);
    return read.answer===label ? Object.assign(read,{candles:bars,cutoff}) : null;
  }
  var api = { structure, exampleAt, structureDeck: structureDeck, structureLabels: structureLabels, hints: hints, readCandles: readCandles, indexRounds: indexRounds, load: load, fromDataset: fromDataset, toDataset: toDataset, deck: deck, chart: chart, labels: labels, playbookLabels: playbookLabels, readPlaybook: readPlaybook };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.PriceActionHistory = api;
})(typeof globalThis === "object" ? globalThis : this);
