/* Chart chrome for the replay: site-themed Lightweight Charts, indicators,
   legend, and the drawing toolbar. Indicator series are built only from
   bars the replay has already revealed. */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.TscBacktestChart = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var EXTRA_STUDIES = {
    vwap: { label: "VWAP", length: 0, source: "hlc3", pane: false,
      plots: ["VWAP", "Upper Band #1", "Lower Band #1", "Upper Band #2", "Lower Band #2", "Upper Band #3", "Lower Band #3"] },
    chopzone: {"label":"Chop Zone","length":34,"source":"close","pane":true,"inputs":{"slow":30},"plots":["Angle","Zone"]},
    bookadx: {"label":"RB ADX Breakout","length":14,"source":"","pane":true,"inputs":{"smooth":14,"upperLimit":25},"plots":["ADX","Bullish Breakout","Bearish Breakout"]},
    bookknox: {"label":"Knoxville Divergence","length":20,"source":"close","pane":false,"inputs":{"fast":14,"leftBars":5,"rightBars":5,"upperLimit":70,"lowerLimit":30},"plots":["Bullish Divergence","Bearish Divergence"]},
    correlation: { label: "Correlation", length: 20, source: "", pane: true },
    macrossstrategy: {"label":"MA Price Cross","length":9,"source":"close","pane":false,"inputs":{"confirm":1},"plots":["Average","Long Signal","Short Signal"]},
    ma2cross: {"label":"MA 2-Line Cross","length":9,"source":"close","pane":false,"inputs":{"slow":18},"plots":["Fast MA","Slow MA","Long Signal","Short Signal"]},
    annualseasonals: {"label":"Annual Seasonals","length":0,"source":"","pane":false,"inputs":{"years":3},"plots":["Year 1","Year 2","Year 3","Year 4","Year 5"]},
    autokey: { label: "Auto Key Levels", length: 0, source: "", pane: false, inputs: {anchor: 0, profileRows: 24, areaPercent: 70}, plots: ["POC", "VAH", "VAL", "Open", "High", "Low", "Close"] },
    bookmissed: { label: "RB Missed Pivots", length: 0, source: "", pane: false, inputs: {anchor: 0}, plots: ["Missed Pivots"] },
    autotrend: { label: "Auto Trendlines", length: 0, source: "", pane: false, inputs: {breakout: 3, lineSize: 0, showPivots: 0}, plots: ["Resistance", "Support"] },
    performance: { label: "Performance", length: 0, source: "", pane: false, plots: ["Positive", "Negative"] },
    moonphases: { label: "Moon Phases", length: 0, source: "", pane: false, plots: ["Waxing", "Waning"] },
    seasonality: { label: "Seasonality", length: 0, source: "", pane: false, inputs: {startYear: 2000}, plots: ["Positive", "Negative"] },
    bookreversal: {"label":"RB Reversal","length":14,"source":"","pane":false,"inputs":{"fast":12,"slow":26,"signal":3,"upperLimit":80,"lowerLimit":20},"plots":["Reversal Up","Reversal Down"]},
    bookintraday: {"label":"RB Intraday Pivots","length":0,"source":"","pane":false,"inputs":{"bookPeriod":0},"plots":["Pivot"]},
    bookghost: {"label":"RB Ghost Pivots","length":0,"source":"","pane":false,"inputs":{},"plots":["4h","8h","Week","Month"]},
    tradingsessions: { label: "Trading Sessions", length: 0, source: "", pane: false, inputs: {session0: 1, session1: 1, session2: 1, showAverage: 0, showRange: 0}, plots: ["Tokyo", "London", "New York"] },
    multiperiod: { label: "HTF Charts", length: 0, source: "", pane: false, inputs: {boxPeriod: 0, boxRange: 0}, plots: ["Up", "Down"] },
    autovwap: { label: "Auto VWAP", length: 100, source: "hlc3", pane: false, inputs: {anchor: 0, bandMode: 0, mult: 1, bandTwo: 2, bandThree: 3}, plots: ["VWAP", "Upper 1", "Lower 1", "Upper 2", "Lower 2", "Upper 3", "Lower 3"] },
    autofib: {"label":"Auto Fib","length":10,"source":"","pane":false,"inputs":{"mult":3,"reverse":0},"plots":["0","0.236","0.382","0.5","0.618","0.786","1"]},
    fibext: {"label":"Auto Fib Ext","length":10,"source":"","pane":false,"inputs":{"mult":3,"reverse":0},"plots":["0","0.618","1","1.618","2","2.618"]},
    pitchfork: {"label":"Pitchfork","length":10,"source":"","pane":false,"inputs":{"pitchType":0},"plots":["Upper","Median","Lower"]},
    technicalrating: { label: "Tech Ratings", length: 0, source: "", pane: true, plots: ["Overall", "Moving Averages", "Oscillators"] },
    linreg: {"label":"Linear Reg","length":100,"source":"close","pane":false,"inputs":{"mult":2,"lowerMult":2},"plots":["Upper","Regression","Lower"]},
    bbbars: {"label":"Bollinger Bars","length":0,"source":"","pane":false,"inputs":{},"plots":[]},
    woodies: {"label":"Woodies CCI","length":14,"source":"hlc3","pane":true,"inputs":{"fast":6},"plots":["CCI","Turbo CCI","Histogram"]},
    zigzag: {"label":"Zig Zag","length":10,"source":"","pane":false,"inputs":{"mult":5},"plots":[]},
    hv: {"label":"HV","length":10,"source":"close","pane":true,"inputs":{},"plots":[]},
    rsidiv: {"label":"RSI Div","length":14,"source":"close","pane":true,"inputs":{"leftBars":5,"rightBars":5,"minimum":5,"maximum":60,"showHidden":0},"plots":["RSI","Bullish","Bearish","Hidden Bullish","Hidden Bearish"]},
    relvoltime: {"label":"RVOL at Time","length":10,"source":"","pane":true,"inputs":{"anchor":0,"volumeMode":0},"plots":[]},
    visibleavg: {"label":"Visible Avg","length":0,"source":"close","pane":false,"inputs":{},"plots":[]},
    adr: {"label":"ADR","length":14,"source":"","pane":true,"inputs":{"anchor":0},"plots":[]},
    pivstandard: {"label":"Pivots","length":0,"source":"","pane":false,"inputs":{"anchor":0},"plots":["P","R1","S1","R2","S2","R3","S3","R4","S4","R5","S5"]},
    median: {"label":"Median","length":3,"source":"hl2","pane":false,"inputs":{"atr":14,"mult":2},"plots":["Median","Median EMA","Upper Band","Lower Band"]},
    twap: {"label":"TWAP","length":0,"source":"ohlc4","pane":false,"inputs":{"anchor":0},"plots":[]},
    fractals: {"label":"Fractals","length":2,"source":"","pane":false,"inputs":{},"plots":["Up Fractal","Down Fractal"]},
    chandelier: {"label":"CE","length":22,"source":"","pane":false,"inputs":{"mult":3},"plots":["Long Exit","Short Exit"]},
    klinger: {"label":"Klinger","length":34,"source":"","pane":true,"inputs":{"slow":55,"signal":13},"plots":["Klinger","Signal"]},
    relvolidx: {"label":"RVI Volatility","length":10,"source":"close","pane":true,"inputs":{"smooth":14},"plots":[]},
    ichimoku: {"label":"Ichimoku","length":9,"source":"","pane":false,"inputs":{"slow":26,"third":52,"firstShift":26},"plots":["Conversion","Base","Leading A","Leading B","Lagging"]},
    pivothl: {"label":"Pivot HL","length":10,"source":"","pane":false,"inputs":{"slow":10},"plots":["Pivot High","Pivot Low"]},
    maribbon: {"label":"MA Ribbon","length":20,"source":"close","pane":false,"inputs":{"second":50,"third":100,"slow":200,"ma1":0,"ma2":0,"ma3":0,"ma4":0},"plots":["MA 1","MA 2","MA 3","MA 4"]},
    macross: {"label":"MA Cross","length":9,"source":"close","pane":false,"inputs":{"slow":26},"plots":["Fast MA","Slow MA","Cross"]},
    alligator: {"label":"Alligator","length":13,"source":"hl2","pane":false,"inputs":{"fast":5,"slow":8,"firstShift":8,"secondShift":5,"thirdShift":3},"plots":["Jaw","Teeth","Lips"]},
    kst: {"label":"KST","length":0,"source":"close","pane":true,"inputs":{"signal":9},"plots":["KST","Signal"]},
    specialk: {"label":"Special K","length":0,"source":"close","pane":true,"inputs":{},"plots":[]},
    dpo: {"label":"DPO","length":21,"source":"close","pane":true,"inputs":{},"plots":[]},
    crsi: {"label":"CRSI","length":3,"source":"close","pane":true,"inputs":{"fast":2,"slow":100},"plots":[]},
    fisher: {"label":"Fisher","length":9,"source":"hl2","pane":true,"inputs":{},"plots":["Fisher","Trigger"]},
    psar: {"label":"SAR","length":0,"source":"","pane":false,"inputs":{"start":0.02,"increment":0.02,"maximum":0.2},"plots":[]},
    ckstop: {"label":"CK Stop","length":10,"source":"","pane":false,"inputs":{"slow":9,"mult":1},"plots":["Short Stop","Long Stop"]},
    bbtrend: {"label":"BBTrend","length":20,"source":"close","pane":true,"inputs":{"slow":50,"mult":2},"plots":[]},
    rci: {"label":"RCI","length":9,"source":"close","pane":true,"inputs":{},"plots":[]},
    rciribbon: {"label":"RCI Ribbon","length":9,"source":"close","pane":true,"inputs":{"fast":26,"slow":52},"plots":["Short","Middle","Long"]},
    pmo: {"label":"PMO","length":35,"source":"close","pane":true,"inputs":{"slow":20,"signal":10},"plots":["PMO","Signal"]},
    volstop: {"label":"VStop","length":20,"source":"close","pane":false,"inputs":{"mult":2},"plots":[]},
    alma: {"label":"ALMA","length":9,"source":"close","pane":false,"inputs":{"sigma":6,"center":0.85},"plots":[]},
    coppock: {"label":"Coppock","length":10,"source":"close","pane":true,"inputs":{"fast":11,"slow":14},"plots":[]},
    mass: {"label":"Mass Index","length":10,"source":"","pane":true,"inputs":{"slow":9},"plots":[]},
    rvi: {"label":"RVI","length":10,"source":"","pane":true,"inputs":{},"plots":["RVI","Signal"]},
    smi: {"label":"SMI","length":10,"source":"","pane":true,"inputs":{"fast":3,"signal":3},"plots":["SMI","EMA"]},
    kama: {"label":"KAMA","length":10,"source":"close","pane":false,"inputs":{"fast":2,"slow":30},"plots":[]},
    temaerg: {"label":"SMI Ergodic","length":5,"source":"close","pane":true,"inputs":{"slow":20,"signal":5},"plots":["SMI","Signal"]},
    smiemaosc: {"label":"SMI Ergodic Osc","length":5,"source":"close","pane":true,"inputs":{"slow":20,"signal":5},"plots":[]},
    tsi: {"label":"TSI","length":13,"source":"close","pane":true,"inputs":{"slow":25,"signal":13},"plots":["TSI","Signal"]},
    hma: {"label":"HMA","length":9,"source":"close","pane":false,"inputs":{},"plots":[]},
    vortex: {"label":"VI","length":14,"source":"","pane":true,"inputs":{},"plots":["+VI","−VI"]},
    ultosc: {"label":"UO","length":7,"source":"","pane":true,"inputs":{"fast":14,"slow":28},"plots":[]},
    stoch: {"label":"Stoch","length":14,"source":"","pane":true,"inputs":{"fast":3,"signal":3},"plots":["%K","%D"]},
    stochrsi: {"label":"Stoch RSI","length":14,"source":"close","pane":true,"inputs":{"slow":14,"fast":3,"signal":3},"plots":["%K","%D"]},
    aroon: {"label":"Aroon","length":14,"source":"","pane":true,"inputs":{},"plots":["Aroon Up","Aroon Down"]},
    ppo: {"label":"PPO","length":12,"source":"close","pane":true,"inputs":{"slow":26,"signal":9},"plots":["PPO","Signal","Histogram"]},
    pvo: {"label":"PVO","length":12,"source":"","pane":true,"inputs":{"slow":26,"signal":9},"plots":["PVO","Signal","Histogram"]},
    envelope: {"label":"ENV","length":20,"source":"close","pane":false,"inputs":{"mult":10},"plots":["Upper","Basis","Lower"]},
    bullbear: {"label":"BBP","length":13,"source":"","pane":true,"inputs":{},"plots":[]},
    aroonosc: { label: "Aroon Osc", length: 14, source: "", pane: true },
    eom: { label: "EOM", length: 14, source: "", pane: true },
    chaikin: { label: "Chaikin", length: 3, source: "", pane: true },
    adratio: { label: "A/D Ratio", length: 9, source: "", pane: true },
    cmo: { label: "CMO", length: 9, source: "close", pane: true },
    chop: { label: "CHOP", length: 14, source: "", pane: true },
    efi: { label: "EFI", length: 13, source: "", pane: true },
    lsma: { label: "LSMA", length: 25, source: "close", pane: false },
    mcginley: { label: "McGinley", length: 14, source: "close", pane: false },
    trix: { label: "TRIX", length: 18, source: "close", pane: true },
    ulcer: { label: "UI", length: 14, source: "close", pane: true },
    trendstrength: { label: "TSI", length: 14, source: "close", pane: true },
    donchian: { label: "DC", length: 20, source: "", pane: false },
    supertrend: { label: "Supertrend", length: 10, source: "", pane: false },
    bbpercent: { label: "BB %b", length: 20, source: "close", pane: true },
    bbwidth: { label: "BBW", length: 20, source: "close", pane: true },
    adx: { label: "ADX", length: 14, source: "", pane: true },
    mfi: { label: "MFI", length: 14, source: "hlc3", pane: true },
    nvi: { label: "NVI", length: 0, source: "", pane: true },
    pvi: { label: "PVI", length: 0, source: "", pane: true },
    adl: { label: "ADL", length: 0, source: "", pane: true },
    obv: { label: "OBV", length: 0, source: "", pane: true },
    bop: { label: "BOP", length: 0, source: "", pane: true },
    ao: { label: "AO", length: 0, source: "", pane: true },
    cmf: { label: "CMF", length: 20, source: "", pane: true },
    smma: { label: "SMMA", length: 7, source: "close", pane: false },
    dema: { label: "DEMA", length: 9, source: "close", pane: false },
    tema: { label: "TEMA", length: 9, source: "close", pane: false },
    pvt: { label: "PVT", length: 0, source: "", pane: true },
    netvol: { label: "Net Volume", length: 0, source: "", pane: true },
    atr: { label: "ATR", length: 14, source: "", pane: true },
    wma: { label: "WMA", length: 9, source: "close", pane: false },
    vwma: { label: "VWMA", length: 20, source: "close", pane: false },
    mom: { label: "MOM", length: 10, source: "close", pane: true },
    roc: { label: "ROC", length: 9, source: "close", pane: true },
    cci: { label: "CCI", length: 20, source: "hlc3", pane: true },
    willr: { label: "%R", length: 14, source: "", pane: true }
  };

  function extraStudy(type) {
    return Object.prototype.hasOwnProperty.call(EXTRA_STUDIES, type) ? EXTRA_STUDIES[type] : null;
  }

  var CATALOG = [
    { type: "chopzone", name: "Chop Zone", search: "chop zone chop zone", pane: true, blurb: "EMA angle and trend zone (reconstructed)" },
    { type: "bookadx", name: "Rob Booker - ADX Breakout", search: "rob booker - adx breakout rb adx breakout", pane: true, blurb: "ADX threshold crosses with DI direction (reconstructed)" },
    { type: "bookknox", name: "Rob Booker - Knoxville Divergence", search: "rob booker - knoxville divergence knoxville divergence", pane: false, blurb: "Confirmed momentum divergence with an RSI filter (reconstructed)" },
    { type: "correlation", name: "Correlation Coefficient", search: "correlation coefficient comparison benchmark", pane: true, blurb: "Compare against a second CSV with matching candle timestamps" },
    { type: "macrossstrategy", name: "MovingAvg Cross", search: "movingavg cross ma price cross", pane: false, blurb: "Historical entry signals for manual replay" },
    { type: "ma2cross", name: "MovingAvg2Line Cross", search: "movingavg2line cross ma 2-line cross", pane: false, blurb: "Historical entry signals for manual replay" },
    { type: "annualseasonals", name: "Annual Seasonals", search: "learn using seasonals annual seasonals", pane: false, blurb: "Compare price paths across earlier years" },
    { type: "autokey", name: "Auto Key Levels", search: "auto key levels volume profile poc vah val", pane: false, blurb: "Developing and previous-period OHLC and volume-profile levels" },
    { type: "bookmissed", name: "Rob Booker Missed Pivot Points", search: "rob booker missed pivot points", pane: false, blurb: "Untouched completed-period pivot levels" },
    { type: "autotrend", name: "Auto Trendlines", search: "auto trendlines support resistance", pane: false, blurb: "Support and resistance from confirmed price pivots" },
    { type: "performance", name: "Performance", search: "performance returns heatmap current symbol", pane: false, blurb: "Daily-close returns for the current replay symbol" },
    { type: "moonphases", name: "Moon Phases", search: "moon phases lunar new full", pane: false, blurb: "New and full moons from 2019 through 2027" },
    { type: "seasonality", name: "Seasonality", search: "seasonality monthly performance seasonals heatmap", pane: false, blurb: "Monthly returns and seasonal averages" },
    { type: "bookreversal", name: "Rob Booker Reversal", search: "rob booker reversal rb reversal", pane: false, blurb: "MACD zero crosses with stochastic filters" },
    { type: "bookintraday", name: "Rob Booker Intraday Pivot Points", search: "rob booker intraday pivot points rb intraday pivots", pane: false, blurb: "Pivot price levels from replay bars" },
    { type: "bookghost", name: "Rob Booker Ziv Ghost Pivots", search: "rob booker ziv ghost pivots rb ghost pivots", pane: false, blurb: "Pivot price levels from replay bars" },
    { type: "tradingsessions", name: "Trading Sessions", search: "trading sessions tokyo london new york", pane: false, blurb: "Price-range boxes for regional trading sessions" },
    { type: "multiperiod", name: "Multi-Time Period Charts", search: "multi time period charts htf range boxes", pane: false, blurb: "Higher-timeframe price ranges overlaid on the chart" },
    { type: "autovwap", name: "VWAP Auto Anchored", search: "vwap auto anchored", pane: false, blurb: "VWAP from a rolling extreme or calendar period" },
    { type: "autofib", name: "Auto Fib Retracement", search: "auto fib retracement auto fib", pane: false, blurb: "Calculated from confirmed replay pivots" },
    { type: "fibext", name: "Auto Fib Extension", search: "auto fib extension auto fib ext", pane: false, blurb: "Calculated from confirmed replay pivots" },
    { type: "pitchfork", name: "Auto Pitchfork", search: "auto pitchfork pitchfork", pane: false, blurb: "Calculated from confirmed replay pivots" },
    { type: "technicalrating", name: "Technical Ratings", search: "technical ratings buy sell oscillators moving averages", pane: true, blurb: "Aggregate trend and oscillator ratings on the replay timeframe" },
    { type: "linreg", name: "Linear Regression", search: "linear regression linear reg", pane: false, blurb: "Regression channel over recent bars" },
    { type: "bbbars", name: "Bollinger Bars", search: "bollinger bars bollinger bars", pane: false, blurb: "Candles with full-width wicks" },
    { type: "woodies", name: "Woodies CCI", search: "woodies cci woodies cci", pane: true, blurb: "Two CCI lengths and a histogram" },
    { type: "zigzag", name: "Zigzag indicator", search: "zigzag indicator zig zag", pane: false, blurb: "Confirmed swing-to-swing segments" },
    { type: "hv", name: "Historical Volatility", search: "historical volatility hv", pane: true, blurb: "Annualized volatility of log returns" },
    { type: "rsidiv", name: "RSI Divergence", search: "rsi divergence rsi div", pane: true, blurb: "Confirmed differences between RSI and price swings" },
    { type: "relvoltime", name: "Relative Volume at Time", search: "relative volume at time rvol at time", pane: true, blurb: "Compare volume with the same time in prior periods" },
    { type: "visibleavg", name: "Visible Average Price", search: "visible average price visible avg", pane: false, blurb: "Average price of the currently visible bars" },
    { type: "adr", name: "Average Daily Range", search: "average daily range adr", pane: true, blurb: "Average range of completed periods" },
    { type: "pivstandard", name: "Pivot Points Standard", search: "pivot points standard pivots", pane: false, blurb: "Traditional pivot levels from the completed period" },
    { type: "median", name: "Median", search: "median median", pane: false, blurb: "Price overlay" },
    { type: "twap", name: "Time Weighted Average Price", search: "time weighted average price twap", pane: false, blurb: "Price overlay" },
    { type: "fractals", name: "Williams Fractal", search: "williams fractal fractals", pane: false, blurb: "Confirmed highs and lows" },
    { type: "chandelier", name: "Chandelier Exit", search: "chandelier exit ce", pane: false, blurb: "ATR-based long and short exit levels" },
    { type: "klinger", name: "Klinger Oscillator", search: "klinger oscillator klinger", pane: true, blurb: "Oscillator pane" },
    { type: "relvolidx", name: "Relative Volatility Index", search: "relative volatility index rvi volatility", pane: true, blurb: "Oscillator pane" },
    { type: "ichimoku", name: "Ichimoku Cloud", search: "ichimoku cloud ichimoku", pane: false, blurb: "Conversion, base, leading and lagging lines" },
    { type: "pivothl", name: "Pivot Points High Low", search: "pivot points high low pivot hl", pane: false, blurb: "Marks swing levels once right-side bars arrive" },
    { type: "maribbon", name: "Moving Average Ribbon", search: "moving average ribbon ma ribbon", pane: false, blurb: "Moving average overlay" },
    { type: "macross", name: "MA Cross", search: "ma cross ma cross", pane: false, blurb: "Moving average overlay" },
    { type: "alligator", name: "Williams Alligator", search: "williams alligator alligator", pane: false, blurb: "Moving average overlay" },
    { type: "kst", name: "Know Sure Thing", search: "know sure thing kst", pane: true, blurb: "Momentum oscillator" },
    { type: "specialk", name: "Pring’s Special K", search: "pring’s special k special k", pane: true, blurb: "Momentum oscillator" },
    { type: "dpo", name: "Detrended Price Oscillator", search: "detrended price oscillator dpo", pane: true, blurb: "Momentum oscillator" },
    { type: "crsi", name: "Connors RSI", search: "connors rsi crsi", pane: true, blurb: "Oscillator pane" },
    { type: "fisher", name: "Fisher Transform", search: "fisher transform fisher", pane: true, blurb: "Oscillator pane" },
    { type: "psar", name: "Parabolic SAR", search: "parabolic sar sar", pane: false, blurb: "Trend-following price overlay" },
    { type: "ckstop", name: "Chande Kroll Stop", search: "chande kroll stop ck stop", pane: false, blurb: "Trend-following price overlay" },
    { type: "bbtrend", name: "BBTrend", search: "bbtrend bbtrend", pane: true, blurb: "Oscillator pane" },
    { type: "rci", name: "Rank Correlation Index", search: "rank correlation index rci", pane: true, blurb: "Oscillator pane" },
    { type: "rciribbon", name: "RCI Ribbon", search: "rci ribbon rci ribbon", pane: true, blurb: "Oscillator pane" },
    { type: "pmo", name: "Price Momentum Oscillator", search: "price momentum oscillator pmo", pane: true, blurb: "Oscillator pane" },
    { type: "volstop", name: "Volatility Stop", search: "volatility stop vstop", pane: false, blurb: "Volatility-based trailing stop" },
    { type: "alma", name: "Arnaud Legoux Moving Average", search: "arnaud legoux moving average alma", pane: false, blurb: "Moving average overlay" },
    { type: "coppock", name: "Coppock Curve", search: "coppock curve coppock", pane: true, blurb: "Oscillator pane" },
    { type: "mass", name: "Mass Index", search: "mass index mass index", pane: true, blurb: "Oscillator pane" },
    { type: "rvi", name: "Relative Vigor Index", search: "relative vigor index rvi", pane: true, blurb: "Oscillator pane" },
    { type: "smi", name: "Stochastic Momentum Index", search: "stochastic momentum index smi", pane: true, blurb: "Oscillator pane" },
    { type: "kama", name: "Kaufman's Adaptive Moving Average", search: "kaufman's adaptive moving average kama", pane: false, blurb: "Moving average overlay" },
    { type: "temaerg", name: "SMI Ergodic Indicator", search: "smi ergodic indicator smi ergodic", pane: true, blurb: "Oscillator pane" },
    { type: "smiemaosc", name: "SMI Ergodic Oscillator", search: "smi ergodic oscillator smi ergodic osc", pane: true, blurb: "Oscillator pane" },
    { type: "tsi", name: "True Strength Index", search: "true strength index tsi", pane: true, blurb: "Oscillator pane" },
    { type: "hma", name: "Hull Moving Average", search: "hull moving average hma", pane: false, blurb: "Price overlay" },
    { type: "vortex", name: "Vortex Indicator", search: "vortex indicator vi", pane: true, blurb: "Oscillator pane" },
    { type: "ultosc", name: "Ultimate Oscillator", search: "ultimate oscillator uo", pane: true, blurb: "Oscillator pane" },
    { type: "stoch", name: "Stochastic", search: "stochastic stoch", pane: true, blurb: "Oscillator pane" },
    { type: "stochrsi", name: "Stochastic RSI", search: "stochastic rsi stoch rsi", pane: true, blurb: "Oscillator pane" },
    { type: "aroon", name: "Aroon Indicator", search: "aroon indicator aroon", pane: true, blurb: "Oscillator pane" },
    { type: "ppo", name: "Percentage Price Oscillator", search: "percentage price oscillator ppo", pane: true, blurb: "Oscillator pane" },
    { type: "pvo", name: "Percentage Volume Oscillator", search: "percentage volume oscillator pvo", pane: true, blurb: "Oscillator pane" },
    { type: "envelope", name: "Envelope", search: "envelope env", pane: false, blurb: "Price overlay" },
    { type: "bullbear", name: "Bull Bear Power", search: "bull bear power bbp", pane: true, blurb: "Oscillator pane" },
    { type: "aroonosc", name: "Aroon Oscillator", search: "aroon oscillator aroon osc", pane: true, blurb: "Difference between Aroon Up and Aroon Down" },
    { type: "eom", name: "Ease of Movement", search: "ease of movement eom", pane: true, blurb: "Average price movement relative to volume and range" },
    { type: "chaikin", name: "Chaikin Oscillator", search: "chaikin oscillator chaikin", pane: true, blurb: "Difference between fast and slow moving averages of accumulation/distribution" },
    { type: "adratio", name: "Advance/Decline Ratio (Bars)", search: "advance/decline ratio (bars) a/d ratio", pane: true, blurb: "Rising closes divided by falling closes" },
    { type: "cmo", name: "Chande Momentum Oscillator", search: "chande momentum oscillator cmo", pane: true, blurb: "Balance of upward and downward price changes" },
    { type: "chop", name: "Choppiness Index", search: "choppiness index chop", pane: true, blurb: "True range relative to the lookback high-low range" },
    { type: "efi", name: "Elder’s Force Index", search: "elder’s force index efi", pane: true, blurb: "Exponential average of volume times price change" },
    { type: "lsma", name: "Least Squares Moving Average", search: "least squares moving average lsma", pane: false, blurb: "Endpoint of the least-squares fit" },
    { type: "mcginley", name: "McGinley Dynamic", search: "mcginley dynamic mcginley", pane: false, blurb: "Moving average that adapts to price changes" },
    { type: "trix", name: "TRIX", search: "trix trix", pane: true, blurb: "Percentage change of a triple-smoothed EMA" },
    { type: "ulcer", name: "Ulcer Index", search: "ulcer index ui", pane: true, blurb: "Root mean square of percentage drawdowns" },
    { type: "trendstrength", name: "Trend Strength Index", search: "trend strength index tsi", pane: true, blurb: "Correlation of price with elapsed bars" },
    { type: "donchian", name: "Donchian Channels", search: "donchian channels dc", pane: false, blurb: "Highest high, lowest low, and midpoint" },
    { type: "supertrend", name: "Supertrend", search: "supertrend supertrend", pane: false, blurb: "Trend line based on ATR" },
    { type: "bbpercent", name: "Bollinger Bands %b", search: "bollinger bands %b bb %b", pane: true, blurb: "Price position relative to the bands" },
    { type: "bbwidth", name: "Bollinger BandWidth", search: "bollinger bandwidth bbw", pane: true, blurb: "Band width as a percentage of the basis" },
    { type: "adx", name: "Average Directional Index", search: "average directional index adx", pane: true, blurb: "Smoothed directional trend strength" },
    { type: "mfi", name: "Money Flow Index", search: "money flow index mfi", pane: true, blurb: "Volume-weighted price momentum" },
    { type: "nvi", name: "Negative Volume Index", search: "negative volume index nvi", pane: true, blurb: "Cumulative return on falling-volume bars" },
    { type: "pvi", name: "Positive Volume Index", search: "positive volume index pvi", pane: true, blurb: "Cumulative return on rising-volume bars" },
    { type: "adl", name: "Accumulation Distribution", search: "accumulation distribution adl", pane: true, blurb: "Cumulative money flow volume" },
    { type: "obv", name: "On Balance Volume", search: "on balance volume obv", pane: true, blurb: "Cumulative signed volume" },
    { type: "bop", name: "Balance of Power", search: "balance of power bop", pane: true, blurb: "Open-to-close change relative to the bar range" },
    { type: "ao", name: "Awesome Oscillator", search: "awesome oscillator ao", pane: true, blurb: "Difference between 5- and 34-bar midpoint averages" },
    { type: "cmf", name: "Chaikin Money Flow", search: "chaikin money flow cmf", pane: true, blurb: "Money flow volume relative to total volume" },
    { type: "smma", name: "Smoothed Moving Average", search: "smoothed moving average smma", pane: false, blurb: "Wilder-smoothed moving average" },
    { type: "dema", name: "Double Exponential Moving Average", search: "double exponential moving average dema", pane: false, blurb: "Double exponential moving average" },
    { type: "tema", name: "Triple Exponential Moving Average", search: "triple exponential moving average tema", pane: false, blurb: "Triple exponential moving average" },
    { type: "pvt", name: "Price Volume Trend", search: "price volume trend pvt", pane: true, blurb: "Cumulative volume weighted by price change" },
    { type: "netvol", name: "Net Volume", search: "net volume net volume", pane: true, blurb: "Volume signed by the close-to-close move" },
    { type: "atr", name: "Average True Range", blurb: "Wilder-smoothed true range", search: "average true range atr", pane: true },
    { type: "wma", name: "Weighted Moving Average", blurb: "Moving average weighted toward recent bars", search: "weighted moving average wma", pane: false },
    { type: "vwma", name: "Volume Weighted Moving Average", blurb: "Moving average weighted by volume", search: "volume weighted moving average vwma", pane: false },
    { type: "mom", name: "Momentum", blurb: "Price change over a lookback", search: "momentum mom", pane: true },
    { type: "roc", name: "Rate of Change", blurb: "Percentage price change over a lookback", search: "rate of change roc", pane: true },
    { type: "cci", name: "Commodity Channel Index", blurb: "Price deviation from its moving average", search: "commodity channel index cci", pane: true },
    { type: "willr", name: "Williams %R", blurb: "Close location within the recent high-low range", search: "williams %r %r", pane: true },
    { type: "ema", name: "EMA", blurb: "Exponential moving average", search: "ema exponential moving average" },
    { type: "sma", name: "SMA", blurb: "Simple moving average", search: "sma simple moving average" },
    { type: "vwap", name: "VWAP", blurb: "Session volume-weighted average price", search: "vwap session volume weighted" },
    { type: "kc", name: "Keltner Channels", blurb: "EMA band with ATR", search: "keltner channels kc atr" },
    { type: "bb", name: "Bollinger Bands", blurb: "SMA band with standard deviation", search: "bollinger bands bb" },
    { type: "volume", name: "Volume", blurb: "Volume histogram", search: "volume histogram" },
    { type: "rsi", name: "RSI", blurb: "Relative strength index, separate pane", search: "rsi relative strength", pane: true },
    { type: "macd", name: "MACD", blurb: "MACD, signal, and histogram", search: "macd convergence divergence", pane: true },
    { type: "dmi", name: "Directional Movement Index", blurb: "+DI, −DI, and ADX", search: "dmi adx directional movement index di", pane: true },
    { type:"sessionHL", name:"Sessions Highs/Lows", blurb:"Tokyo · London · New York · NY PM", search:"community session highs lows asia london new york tokyo", community:true }
  ];

  var SINGLE = { volume: 1 };

  // Native implementation of the Sessions Highs/Lows concept.
  // Reference https://www.tradingview.com/script/D8P2T38o/
  var sessions = [
    ["Tokyo",1200,180,"#ef5350"],["London",180,480,"#3984ff"],
    ["New York",480,1020,"#84919f"],["New York PM",810,1020,"#ef941f"]
  ];
  function sessionDefaults(){
    var p={extreme:1,extendMode:2,reach:20,markers:1,labels:1,font:11,eastern:0};
    sessions.forEach(function(s,k){p["on"+k]=k===3?0:1;p["begin"+k]=s[1];p["end"+k]=s[2];});
    return p;
  }
  function sessionRange(bars,cursor,p,time){
    var last=Math.min(cursor,bars.length-1), levels=[];
    if(!bars[last])return levels;
    var lo=0,hi=last,cut=bars[last].t-4*86400000;
    while(lo<hi){var mid=(lo+hi)>>1;if(bars[mid].t<cut)lo=mid+1;else hi=mid;}
    var dayEnd=0,diff=0;
    for(var j=lo;j<=last;j++){
      var b=bars[j],t=b.t;
      if(p.eastern && t>=dayEnd){
        var et=time.utcToEtParts(t);
        dayEnd=t+3600000-(t%3600000);
        diff=t-t%60000-Date.UTC(et.year,et.month-1,et.day,et.hour,et.minute);
      }
      var minute=Math.floor((t-(p.eastern?diff:14400000))/60000);
      for(var k=0;k<sessions.length;k++){
        if(!p["on"+k])continue;
        var a=p["begin"+k],z=p["end"+k],age=((minute-a)%1440+1440)%1440;
        var key=minute-age,r=levels[k];
        if(age<((z-a+1440)%1440||1440)){
          if(!r||r.key!==key)r=levels[k]={key:key,start:j,high:-Infinity,low:Infinity};
          if(b.h>r.high){r.high=b.h;r.highAt=j;}
          if(b.l<r.low){r.low=b.l;r.lowAt=j;}
          r.last=j;
        }else if(r){
          if(r.end==null)r.end=j;
          if(b.h>r.high && r.highBreak==null)r.highBreak=j;
          if(b.l<r.low && r.lowBreak==null)r.lowBreak=j;
        }
      }
    }
    return levels;
  }

  var ICONS = {
    cursor: '<path d="M5 3.5 11.2 20l1.7-6.1L19 12.2 5 3.5z"/>',
    trend: '<path d="M7.4 16.2 16.6 7.6"/><circle cx="5.6" cy="18" r="2.1"/><circle cx="18.4" cy="6" r="2.1"/>',
    ray: '<path d="M4 17 16 7"/><path d="M12.2 7H16v3.8"/>',
    hline: '<path d="M3 12h18"/><circle cx="12" cy="12" r="2"/>',
    hray: '<path d="M8 12h13"/><circle cx="7" cy="12" r="2"/>',
    vline: '<path d="M12 3v18"/><circle cx="12" cy="12" r="2"/>',
    rect: '<rect x="5" y="6" width="14" height="12" rx="1.5"/>',
    fib: '<path d="M4 4.5h16M9.2 9.2H20M4 13.8h16M9.2 18.5H20"/><circle cx="6.2" cy="9.2" r="1.85"/><circle cx="6.2" cy="18.5" r="1.85"/>',
    geo: '<path d="M6.2 16.2 10.2 6.4 15.2 12.2 19.4 6.6"/><circle cx="6.2" cy="16.2" r="1.7"/><circle cx="10.2" cy="6.4" r="1.7"/><circle cx="15.2" cy="12.2" r="1.7"/><circle cx="19.4" cy="6.6" r="1.7"/>',
    position: '<path d="M8.4 6.5H20M8.4 17.5H20"/><circle cx="6" cy="6.5" r="1.85"/><circle cx="6" cy="17.5" r="1.85"/><path d="M11.2 8.6v6.6h4.4"/>',
    long: '<path d="M6 16h12"/><path d="M8 16V8h8v8"/><path d="M12 13.5V9.5M10.4 11 12 9.4 13.6 11"/>',
    short: '<path d="M6 8h12"/><path d="M8 8v8h8V8"/><path d="M12 10.5v4M10.4 13 12 14.6 13.6 13"/>',
    text: '<path d="M5 5.2h14M5 5.2v2.3M19 5.2v2.3M12 5.2v12.2M9.2 17.6h5.6"/>',
    magnet: '<path d="M7 13.2V8.6a5 5 0 0 1 10 0v4.6"/><path d="M7 13v4.4h3.15V13M13.85 13v4.4H17V13"/>',
    trash: '<path d="M4.8 7.2h14.4M9.2 7.2V5.2h5.6v2M7.4 7.4l.9 12h7.4l.9-12M10.2 10.4v6M13.8 10.4v6"/>',
    eraser: '<path d="M4 14.5 13.2 5.3a2 2 0 0 1 2.8 0l2.7 2.7a2 2 0 0 1 0 2.8L10 19.5H5.2L4 14.5z"/><path d="M8 20h12"/>',
    clear: '<path d="M4 13 12 5l7 7-7 7H4v-6z"/>',
    crosshair: '<path d="M12 2.4v5.2M12 16.4v5.2M2.4 12h5.2M16.4 12h5.2"/>',
    extended: '<path d="M3 19 21 5"/><path d="M3 19 6.2 16.6M21 5 17.8 7.4"/>',
    cross: '<path d="M12 4v16M4 12h16"/>',
    channel: '<path d="M4 16 16 6M8 19 20 9"/><path d="M6 14.5 10 16.5"/>',
    fibext: '<path d="M4 18 10 8l8 6"/><path d="M4 6h16M4 12h16M4 18h16"/>',
    prange: '<path d="M7 6h10M7 18h10M12 6v12"/><path d="M10 8.5 12 6.5 14 8.5M10 15.5 12 17.5 14 15.5"/>',
    drange: '<path d="M7 4v16M17 4v16M7 12h10"/>',
    dprange: '<rect x="5" y="6" width="14" height="12" rx="1"/><path d="M5 18 19 6"/>',
    brush: '<path d="M14.6 3.8c1.7 1.15 2.35 3.15 1.15 4.7L8.7 16.6c-.7.95-2 .95-2.75 0-.85-.95-.6-2.2.25-2.95l7.05-6.7c.85-1 .95-2.15 1.35-3.15z"/><path d="M12.15 7.15 16.7 11.5"/>',
    highlighter: '<path d="M4 15c2.2-.4 3.4-2.2 5.2-2.2 1.6 0 2.2 1.6 4 1.6 1.8 0 2.6-1.4 4.8-1.6"/>',
    arrow: '<path d="M5 17 17 7"/><path d="M11 7h6v6"/>',
    ellipse: '<ellipse cx="12" cy="12" rx="7" ry="5"/>',
    path: '<path d="M4 16 9 8l5 6 6-8"/>',
    callout: '<path d="M6 15 10 8h8v7H10z"/><path d="M8 15 6 19"/>',
    price: '<path d="M5 12h6"/><rect x="11" y="8" width="8" height="8" rx="1.5"/>',
    measure: '<g transform="rotate(-45 12 12)"><rect x="3.2" y="9" width="17.6" height="6" rx="0.9"/><path d="M7 9v2.15M10.3 9v3.15M13.6 9v2.15M16.9 9v3.15"/></g>',
    zoom: '<circle cx="10.2" cy="10.2" r="5.6"/><path d="M14.4 14.4 20.2 20.2M10.2 7.7v5M7.7 10.2h5"/>',
    lock: '<rect x="6" y="11" width="12" height="8.4" rx="1.4"/><path d="M8.6 11V8.1a3.4 3.4 0 0 1 6.8 0V11"/>',
    gear: '<path d="M12 3.2 19.62 7.6 19.62 16.4 12 20.8 4.38 16.4 4.38 7.6Z"/><circle cx="12" cy="12" r="2.65"/>',
    "pane-up": '<path d="M12 18.5V6M7.25 10.75 12 6l4.75 4.75"/>',
    "pane-down": '<path d="M12 5.5V18M7.25 13.25 12 18l4.75-4.75"/>',
    unlock: '<rect x="6" y="11" width="12" height="8.4" rx="1.4"/><path d="M8.6 11V8.1a3.4 3.4 0 0 1 6.6-1"/>',
    eye: '<path d="M2.5 12S6 6.5 12 6.5 21.5 12 21.5 12 18 17.5 12 17.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.2"/>',
    eyebrush: '<path d="M2.2 12.2S5.8 7.6 11.2 7.6 20.2 12.2 20.2 12.2 16.6 16.8 11.2 16.8 2.2 12.2 2.2 12.2z"/><circle cx="11.2" cy="12.2" r="2"/><path d="M16.2 16.4c.7-.8 1.9-.7 2.5.1l.5.7-2.3 2.2-.6-.6c-.7-.8-.8-1.7-.1-2.4z"/>',
    eyeoff: '<path d="M4 5 20 19"/><path d="M9.2 6.8A9 9 0 0 1 12 6.5C18 6.5 21.5 12 21.5 12a16 16 0 0 1-3.1 3.6"/><path d="M6.1 8.2C3.8 10 2.5 12 2.5 12S6 17.5 12 17.5c1.2 0 2.3-.2 3.2-.6"/>',
    stay: '<path d="M4.2 16.8 5.6 12.2 13.2 4.6l2.7 2.7-7.6 7.6-4.1 1.9z"/><path d="M11.6 6.2 15.2 9.8"/><rect x="14.5" y="14.4" width="6" height="4.8" rx="0.8"/><path d="M15.9 14.4v-1.15a1.6 1.6 0 0 1 3.2 0V14.4"/>',
    chevron: '<path d="M9 7l5 5-5 5"/>',
    "ctype-candles": '<path d="M8 4v4M8 14v6M16 6v3M16 15v5"/><path d="M6.2 8h3.6v6H6.2zM14.2 9h3.6v6h-3.6z" fill="currentColor"/>',
    "ctype-hollow": '<path d="M8 4v4M8 14v6M16 6v3M16 15v5"/><rect x="6.2" y="8" width="3.6" height="6"/><path d="M14.2 9h3.6v6h-3.6z" fill="currentColor"/>',
    "ctype-volume": '<path d="M7 5v3M7 15v4M12 4v3M12 14v6M17 6v2M17 16v3"/><path d="M5.6 8h2.8v7H5.6z" fill="currentColor" opacity="0.45"/><path d="M10.6 7h2.8v7h-2.8z" fill="currentColor"/><path d="M15.6 8h2.8v8h-2.8z" fill="currentColor" opacity="0.7"/>',
    "ctype-bars": '<path d="M8 5v14M16 4v16M5 9h3M8 15h3M13 8h3M16 16h3"/>',
    "ctype-line": '<path d="M4 16.5 9 11l4 3 7-8"/>',
    "ctype-markers": '<path d="M4 16.5 9 11l4 3 7-8"/><circle cx="4" cy="16.5" r="1.3" fill="currentColor"/><circle cx="9" cy="11" r="1.3" fill="currentColor"/><circle cx="13" cy="14" r="1.3" fill="currentColor"/><circle cx="20" cy="6" r="1.3" fill="currentColor"/>',
    "ctype-step": '<path d="M4 17h5V12h5V7h6"/>',
    "ctype-area": '<path d="M4 16.5 9 11l4 3 7-8"/><path d="M4 16.5 9 11l4 3 7-8V20H4z" fill="currentColor" stroke="none" opacity="0.28"/>',
    "ctype-hlc": '<path d="M4 15c2-4 4-1 6-5s4 1 6-3 4 0 4-2" fill="none"/><path d="M4 18c2-3 4 0 6-3s4 1 6-2 4 1 4-1V20H4z" fill="currentColor" stroke="none" opacity="0.28"/>',
    "ctype-baseline": '<path d="M3 13h18"/><path d="M4 15.5 8 10l3 4 4-6 5 3"/>',
    "ctype-columns": '<path d="M6 18V10M12 18V6M18 18v-5" stroke-width="3"/>',
    "ctype-hl": '<path d="M8 5v14M16 7v12"/>',
    "ctype-heikin": '<path d="M8 5v3M8 15v4M16 6v2.5M16 15.5V19"/><path d="M6.2 8h3.6v7H6.2zM14.2 8.5h3.6v7h-3.6z" fill="currentColor"/>',
    "ctype-renko": '<path d="M5 16h6V10h6V6"/><path d="M5 16h6v-6h6" fill="currentColor" opacity="0.2"/>',
    "ctype-range": '<path d="M5 15h6V9h8"/><path d="M5 15V9h6v6"/>',
    "ctype-profile": '<path d="M5 7h8M5 12h12M5 17h6"/>'
  };

  var CHART_TYPES = [
    { id: "candles", name: "Candles", icon: "ctype-candles", group: "Candles" },
    { id: "hollow", name: "Hollow candles", icon: "ctype-hollow", group: "Candles" },
    { id: "volume-candles", name: "Volume candles", icon: "ctype-volume", group: "Candles" },
    { id: "bars", name: "Bars", icon: "ctype-bars", group: "Candles" },
    { id: "line", name: "Line", icon: "ctype-line", group: "Line" },
    { id: "line-markers", name: "Line with markers", icon: "ctype-markers", group: "Line" },
    { id: "step", name: "Step line", icon: "ctype-step", group: "Line" },
    { id: "area", name: "Area", icon: "ctype-area", group: "Area" },
    { id: "hlc-area", name: "HLC area", icon: "ctype-hlc", group: "Area" },
    { id: "baseline", name: "Baseline", icon: "ctype-baseline", group: "Area" },
    { id: "columns", name: "Columns", icon: "ctype-columns", group: "Columns" },
    { id: "high-low", name: "High-low", icon: "ctype-hl", group: "Columns" },
    { id: "heikin", name: "Heikin Ashi", icon: "ctype-heikin", group: "Other" },
    { id: "renko", name: "Renko", icon: "ctype-renko", group: "Other" },
    { id: "range", name: "Range", icon: "ctype-range", group: "Other" }
  ];

  var DRAW_GROUPS = [
    { id: "cursor", icon: "crosshair", label: "Crosshair", tools: [["crosshair", "crosshair", "Crosshair"], ["select", "cursor", "Pointer"]] },
    { id: "trend", icon: "trend", label: "Trend Line", tools: [["trend", "trend", "Trend Line"], ["ray", "ray", "Ray"], ["extended", "extended", "Extended Line"], ["hline", "hline", "Horizontal Line"], ["hray", "hray", "Horizontal Ray"], ["vline", "vline", "Vertical Line"], ["cross", "cross", "Cross Line"], ["channel", "channel", "Parallel Channel"]] },
    { id: "fib", icon: "fib", label: "Fib Retracement", tools: [["fib", "fib", "Fib Retracement"], ["fibext", "fibext", "Trend-Based Fib Extension"]] },
    { id: "geo", icon: "rect", label: "Shapes", tools: [["rect", "rect", "Rectangle"], ["ellipse", "ellipse", "Ellipse"], ["path", "path", "Path"], ["arrow", "arrow", "Arrow"]] },
    { id: "proj", icon: "position", label: "Long / Short Position", tools: [["long", "long", "Long Position"], ["short", "short", "Short Position"], ["prange", "prange", "Price Range"], ["drange", "drange", "Date Range"], ["dprange", "dprange", "Date & Price Range"]] },
    { id: "brush", icon: "brush", label: "Brush", tools: [["brush", "brush", "Brush"], ["highlighter", "highlighter", "Highlighter"]] },
    { id: "text", icon: "text", label: "Text", tools: [["text", "text", "Text"], ["callout", "callout", "Callout"], ["price", "price", "Price Label"]] }
  ];

  const extras=globalThis.TscDrawingExtras;
  if(extras){
    Object.assign(ICONS,extras.icons);
    const groupTitles={forks:"Pitchforks",gann:"Gann",patterns:"Patterns",waves:"Elliott & cycles",markers:"Icons & arrows"};
    for(const [id,tools] of Object.entries(extras.groups)){
      const group=DRAW_GROUPS.find(g=>g.id===id);
      if(group)group.tools.push(...tools);
      else DRAW_GROUPS.push({id,label:groupTitles[id],icon:tools[0][1],tools});
    }
    const order=["cursor","trend","forks","fib","gann","patterns","waves","proj","brush","geo","text","markers"];
    DRAW_GROUPS.sort((a,b)=>order.indexOf(a.id)-order.indexOf(b.id));
  }

  if(extras){
    const g=Object.fromEntries(DRAW_GROUPS.map(x=>[x.id,x]));
    for(const group of DRAW_GROUPS)for(const tool of group.tools)tool[3]=group.label;
    for(const [to,from] of [["trend","forks"],["fib","gann"],["patterns","waves"],["brush","geo"]]){
      g[to].tools.push(...g[from].tools);
      DRAW_GROUPS.splice(DRAW_GROUPS.indexOf(g[from]),1);
    }
    g.cursor.tools.push(["eraser","eraser","Eraser","Cursors"]);
    g.brush.label="Brushes & shapes";
    const marks=g.markers.tools;
    for(const t of marks.slice())if(t[0].endsWith("mark")){
      marks.splice(marks.indexOf(t),1);t[3]="Arrows";g.brush.tools.push(t);
    }
    marks.sort((a,b)=>Number(b[0]==="smile")-Number(a[0]==="smile"));
    const paths={
      crosshair:"M12 1V9M12 15V23M1 12H9M15 12H23",
      trend:"M4 18L19 4M5 20a2 2 0 1 1-4 0a2 2 0 1 1 4 0M23 3a2 2 0 1 1-4 0a2 2 0 1 1 4 0",
      fib:"M1 3H23M1 9H17M21 9H23M1 15H23M1 21H3M7 21H23M21 9a2 2 0 1 1-4 0a2 2 0 1 1 4 0M7 21a2 2 0 1 1-4 0a2 2 0 1 1 4 0",
      long:"M5 4H22M2 12H14M6 20H22M5 4a2 2 0 1 1-4 0a2 2 0 1 1 4 0M18 12a2 2 0 1 1-4 0a2 2 0 1 1 4 0M6 20a2 2 0 1 1-4 0a2 2 0 1 1 4 0",
      brush:"M1 19Q4 19 6 13C10 4 19 2 13 11S3 22 5 16Q9 10 14 14T23 9",
      text:"M5 7V4H19V7M12 4V20M9 20H15",
      smile:"M22 12a10 10 0 1 1-20 0a10 10 0 1 1 20 0M8 10V9M16 10V9M7 15Q12 21 17 15",
      measure:"M1 16L16 1L23 8L8 23ZM5 12L8 15M9 8L12 11M13 4L16 7",
      zoom:"M17 9a8 8 0 1 1-16 0a8 8 0 1 1 16 0M15 15L23 23M5 9H13M9 5V13",
      magnet:"M4 21V10a8 8 0 0 1 16 0V21H15V10a3 3 0 0 0-6 0V21ZM4 16H9M15 16H20",
      link:"M8 16L16 8M10 6L13 3A5.65 5.65 0 0 1 21 11L18 14M14 18L11 21A5.65 5.65 0 0 1 3 13L6 10",
      trash:"M3 5H21M9 5V2H15V5M5 5L6 22H18L19 5M10 9V18M14 9V18",
      focus:"M2 3V21M22 3V21M12 5Q13 11 17 12Q13 13 12 19Q11 13 7 12Q11 11 12 5Z"
    };
    for(const [id,path] of Object.entries(paths))ICONS[id]='<path d="'+path+'"/>';
    ICONS.xabcd='<path d="M3 19L6 4L18 18L21 5L3 19"/>'+[[3,19],[6,4],[18,18],[21,5],[12,12]].map(([x,y])=>'<circle cx="'+x+'" cy="'+y+'" r="2" fill="var(--bg)"/>').join("");
  }
  function create(deps) {
    var $ = deps.$;
    var S = deps.S;
    var engine = deps.engine;
    var slots = {};
    var panes = {};
    var splitEls = [];
    var layoutLock = false;
    var layoutState = {
      custom: null,
      maximized: null,
      dragging: false,
      sig: "",
      hostH: 0,
      width: 0,
      applied: ""
    };
    var PANE_DIVIDER = 6;
    var PANE_MAIN_MIN = 120;
    var PANE_SUB_MIN = 56;
    var MOBILE_SUB_MIN = 72;
    var MOBILE_PRICE_FRAC = 0.4;
    var SPLIT_HOLD_MS = 450;
    var SPLIT_HOLD_SLOP = 8;
    var touchAxisResetAt = 0;
    var drawings = null;
    var railTool = {};
    DRAW_GROUPS.forEach(function (group) { railTool[group.id] = group.tools[0][0]; });
    var panDrag = null;
    var scaleDrag = null;
    var priceLock = null;
    var lastCenterCursor = null;
    var draggingBracketLeg = false;
    var bracketRange = null;
    var bracketPrice = null;
    var bracketPrevLock = null;
    var menuOwner = "main";
    var cursorLock = null;
    var clipPrice = null;
    var hoverPrice = null;
    var treeGuard = 0;
    var eatMenu = false;
    var flyoutGroup = "";
    var bound = false;
    var rangeLock = 0;
    var seriesBusy = false;
    var userView = null;
    var maximized = null;
    var chromeQueued = false;
    var dragProviders = false;
    var crossLock = false;
    var pointerChart = null;
    var settingsId = "";
    var selectedId = "";
    var modalState = { id: "", tab: "inputs", snap: null, vwapMode: "", bound: false };
    var legendCollapsed = false;
    var swallowClick = false;
    var pointers = {};
    var hold = null;
    var drawClickGuard = null;
    var LONG_PRESS_MS = 500;
    var LONG_PRESS_SLOP = 10;
    try { legendCollapsed = window.localStorage.getItem("tsc-bt-legend-collapsed") === "1"; } catch (err) { legendCollapsed = false; }
    var displayId = "candles";
    var candleKind = "";
    var styleDirty = false;
    var seriesCache = null;
    var priceMode = "";
    var priceKey = "";
    var volumeStamp = "";
    var pendingStudyPlan = null;
    var bandMemo = {};
    var prefQueue = {};
    var prefTimer = 0;
    var profileOn = false;
    var pineScripts = [];
    var pineSlots = [];
    var pineLines = [];
    var pineFrame = null;
    var pineMemoKey = "";
    var tradeMarks = [];
    var tradeHighlight = { id: "", until: 0, timer: 0 };
    var legendNodes = null;
    var hoverQueued = 0;
    var hoverParam = null;
    var rangeNotify = 0;
    var pinePaneOn = false;
    var forceFull = false;
    var sourceRows = [];
    var displayRows = [];
    var studyMemo = {};
    var seriesFeed = {};
    var brickMemo = { id: "", size: 0 };
    var rangeMemo = { id: "", size: 0 };
    var BAR_COLOR_KEY = "tsc-bt-bar-colors";
    var barColors = null;
    try {
      var savedType = window.localStorage.getItem("tsc-bt-chart-type");
      if (savedType && CHART_TYPES.some(function (item) { return item.id === savedType; })) displayId = savedType;
      profileOn = window.localStorage.getItem("tsc-bt-svp") === "1";
      var savedColors = JSON.parse(window.localStorage.getItem(BAR_COLOR_KEY) || "null");
      if (savedColors && savedColors.upBody && savedColors.downBody) barColors = savedColors;
    } catch (err2) { /* keep defaults */ }

    function toHex(value, fallback) {
      var v = String(value || "").trim();
      var short = /^#([0-9a-fA-F]{3})$/.exec(v);
      if (short) {
        var s = short[1];
        return ("#" + s.charAt(0) + s.charAt(0) + s.charAt(1) + s.charAt(1) + s.charAt(2) + s.charAt(2)).toLowerCase();
      }
      if (/^#[0-9a-fA-F]{6}$/.test(v)) return v.toLowerCase();
      var m = v.match(/rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/i);
      if (!m) return fallback;
      function hex(n) {
        var h = Math.max(0, Math.min(255, Number(n))).toString(16);
        return h.length === 1 ? "0" + h : h;
      }
      return "#" + hex(m[1]) + hex(m[2]) + hex(m[3]);
    }

    function theme() {
      var node = document.querySelector(".bt-chart-card") || document.documentElement;
      var cs = getComputedStyle(node);
      function pick(name, fallback) {
        return toHex(cs.getPropertyValue(name), fallback);
      }
      var font = getComputedStyle(document.documentElement).getPropertyValue("--font").trim();
      return {
        bg: pick("--surface", "#ffffff"),
        page: pick("--bg", "#f4f6f8"),
        text: pick("--muted", "#5c6773"),
        ink: pick("--ink", "#1a1f26"),
        grid: pick("--line", "#e3e7ec"),
        border: pick("--line-strong", "#cfd6de"),
        up: pick("--ok", "#0f6b4c"),
        down: pick("--danger", "#9b2c2c"),
        accent: pick("--accent", "#0f5c56"),
        font: font || '"Segoe UI", system-ui, sans-serif'
      };
    }

    function barTone(up) {
      var look = theme();
      if (!barColors) {
        var tone = up ? look.up : look.down;
        return { body: tone, border: tone, wick: tone };
      }
      return up
        ? { body: barColors.upBody, border: barColors.upBorder || barColors.upBody, wick: barColors.upWick || barColors.upBody }
        : { body: barColors.downBody, border: barColors.downBorder || barColors.downBody, wick: barColors.downWick || barColors.downBody };
    }

    function saveBarColors(next) {
      barColors = next;
      try {
        if (next) window.localStorage.setItem(BAR_COLOR_KEY, JSON.stringify(next));
        else window.localStorage.removeItem(BAR_COLOR_KEY);
      } catch (err) { /* private mode */ }
    }

    function withAlpha(hex, alpha) {
      var h = toHex(hex, "#0f6b4c").slice(1);
      var n = parseInt(h, 16);
      return "rgba(" + ((n >> 16) & 255) + "," + ((n >> 8) & 255) + "," + (n & 255) + "," + alpha + ")";
    }

    function icon(name) {
      return '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">' + (ICONS[name] || "") + "</svg>";
    }

    function findStudy(id) {
      for (var i = 0; i < S.studies.length; i++) if (S.studies[i].id === id) return S.studies[i];
      return null;
    }

    function phone() {
      return window.matchMedia("(max-width: 1023px)").matches;
    }

    var SOURCE_IDS = ["close", "open", "high", "low", "hl2", "hlc3", "ohlc4"];
    var SOURCE_LABELS = { close: "Close", open: "Open", high: "High", low: "Low", hl2: "HL2", hlc3: "HLC3", ohlc4: "OHLC4" };
    var SHORT_NAMES = { ema: "EMA", sma: "SMA", vwap: "VWAP", kc: "KC", bb: "BB", volume: "Volume", rsi: "RSI", macd: "MACD", dmi: "DMI", sessionHL: "Sessions Highs/Lows" };

    function usesSource(type) {
      if (extraStudy(type)) return !!extraStudy(type).source;
      return type === "ema" || type === "sma" || type === "bb" || type === "rsi" || type === "macd" || type === "kc" || type === "vwap";
    }

    function defaultSource(type) {
      return extraStudy(type) && extraStudy(type).source || (type === "vwap" ? "hlc3" : "close");
    }

    function sourceOk(value) {
      return SOURCE_IDS.indexOf(value) !== -1;
    }

    function timeframeMap(raw) {
      var map = {};
      var list = engine && engine.TIMEFRAMES ? engine.TIMEFRAMES : [];
      for (var i = 0; i < list.length; i++) {
        var id = list[i].id;
        map[id] = !(raw && raw[id] === false);
      }
      return map;
    }

    function clampOffset(value) {
      var n = Math.round(Number(value));
      if (!isFinite(n)) return 0;
      if (n > 500) return 500;
      if (n < -500) return -500;
      return n;
    }

    function clampWidth(value) {
      var n = Math.round(Number(value));
      if (!isFinite(n) || n < 1) return 1;
      if (n > 4) return 4;
      return n;
    }

    function clampOpacity(value, fallback) {
      var n = Number(value);
      if (!isFinite(n)) return fallback;
      if (n < 0) return 0;
      if (n > 1) return 1;
      return n;
    }

    function lineStyleName(value) {
      if (value === "dashed" || value === "dotted") return value;
      return "solid";
    }

    function lineStyleValue(name) {
      var styles = window.LightweightCharts && LightweightCharts.LineStyle;
      if (!styles) return 0;
      if (name === "dashed") return styles.Dashed;
      if (name === "dotted") return styles.Dotted;
      return styles.Solid;
    }

    function baseParams(type) {
      var params = {};
      if (type === "ema" || type === "sma") params = { length: 20 };
      else if (type === "kc") params = { length: 20, mult: 2, atr: 10 };
      else if (type === "bb") params = { length: 20, mult: 2 };
      else if (type === "rsi") params = { length: 14 };
      else if (type === "macd") params = { fast: 12, slow: 26, signal: 9 };
      else if (type === "dmi") params = { length: 14, smooth: 14 };
      else if (type==="sessionHL") return sessionDefaults();
      else if (extraStudy(type) && extraStudy(type).length) params.length = extraStudy(type).length;
      if (type === "chaikin") params.slow = 10;
      if (type === "eom") params.divisor = 10000;
      if (type === "adx") params.smooth = 14;
      if (type === "supertrend") params.mult = 3;
      if (type === "bbpercent" || type === "bbwidth") params.mult = 2;
      var extra = extraStudy(type);
      if (extra && extra.inputs) Object.assign(params, extra.inputs);
      if (type === "vwap") Object.assign(params, {
        anchor: 6, hideDaily: 0, bandMode: 0, mult: 1, bandTwo: 2, bandThree: 3,
        enableOne: 1, enableTwo: 0, enableThree: 0, fillOne: 1, fillTwo: 1, fillThree: 1,
        calcFrame: 0, waitCloses: 1
      });
      if (usesSource(type)) params.source = defaultSource(type);
      params.offset = 0;
      return params;
    }

    function makePlot(id, label, color, width, histogram) {
      return {
        id: id,
        label: label,
        visible: true,
        color: color,
        width: width || (histogram ? 1 : 2),
        style: "solid",
        priceLine: false,
        lastValue: !histogram,
        histogram: !!histogram
      };
    }

    var VWAP_LINE_COLOR = "#5364ff";
    var VWAP_BAND_COLORS = ["#42a66b", "#5094c6", "#a78bcb"];

    function defaultPlots(type, study) {
      var color = study.color;
      var color2 = study.color2;
      var color3 = study.color3;
      var signal = study.signalColor || "#9a6b12";
      var extra = extraStudy(type);
      if (extra && extra.plots && extra.plots.length) {
        return extra.plots.map(function (label, i) {
          var plot = makePlot(type === "vwap" && i === 0 ? "line" : "output" + i, label, [color, color2, color3, "#5874b7", "#8c53ac"][i % 5], 2, label === "Histogram");
          if (type === "autovwap" && i > 2) plot.visible = false;
          if (type === "vwap") {
            plot.width = 1;
            if (i > 0) {
              plot.color = VWAP_BAND_COLORS[Math.floor((i - 1) / 2)];
              plot.lastValue = false;
            }
          }
          return plot;
        });
      }
      if (type === "bb" || type === "kc" || type === "donchian") {
        return [makePlot("upper", "Upper", color, 1), makePlot("basis", "Basis", color, 2), makePlot("lower", "Lower", color, 1)];
      }
      if (type === "macd") {
        var look = theme();
        var hist = makePlot("hist", "Histogram", look.up, 1, true);
        hist.colorDown = look.down;
        return [hist, makePlot("macd", "MACD", color, 2), makePlot("signal", "Signal", signal, 2)];
      }
      if (type === "dmi") {
        return [makePlot("plus", "+DI", color, 2), makePlot("minus", "−DI", color2, 2), makePlot("adx", "ADX", color3, 2)];
      }
      if(type==="sessionHL"){
        var out=[];
        sessions.forEach(function(s,k){["high","low"].forEach(function(key){
          out.push(makePlot(key+k,s[0]+" "+key,s[3],1));
        });});
        var marker=makePlot("marker","Boundary","#e65d52",1);marker.style="dotted";out.push(marker);
        return out;
      }
      if (type === "volume") return [makePlot("up", "Up", color, 1, true), makePlot("down", "Down", color2, 1, true)];
      return [makePlot("line", SHORT_NAMES[type] || "Line", color, 2)];
    }

    function plotById(study, id) {
      var plots = study && study.plots ? study.plots : [];
      for (var i = 0; i < plots.length; i++) if (plots[i].id === id) return plots[i];
      return null;
    }

    function mergePlots(type, study, rawPlots) {
      var plots = defaultPlots(type, study);
      if (!rawPlots || !rawPlots.length) return plots;
      plots.forEach(function (plot) {
        var raw = null;
        for (var i = 0; i < rawPlots.length; i++) if (rawPlots[i] && rawPlots[i].id === plot.id) raw = rawPlots[i];
        if (!raw) return;
        if (raw.visible === false) plot.visible = false;
        var color = safeColor(raw.color, "");
        if (color) plot.color = color;
        if (raw.width != null) plot.width = clampWidth(raw.width);
        plot.style = lineStyleName(raw.style);
        plot.priceLine = raw.priceLine === true;
        if (raw.lastValue === false) plot.lastValue = false;
        if (plot.histogram) {
          var down = safeColor(raw.colorDown, "");
          if (down) plot.colorDown = down;
        }
      });
      return plots;
    }

    function syncLegacyColors(study) {
      if (!study) return;
      function color(id, fallback) {
        var plot = plotById(study, id);
        return plot && plot.color ? plot.color : fallback;
      }
      if (study.type === "dmi") {
        study.color = color("plus", study.color);
        study.color2 = color("minus", study.color2);
        study.color3 = color("adx", study.color3);
      } else if (study.type === "macd") {
        study.color = color("macd", study.color);
        study.signalColor = color("signal", study.signalColor);
      } else if (study.type === "volume") {
        study.color = color("up", study.color);
        study.color2 = color("down", study.color2);
      } else if (study.type === "bb" || study.type === "kc" || study.type === "donchian") {
        study.color = color("basis", study.color);
      } else if (study.plots && study.plots[0]) study.color = study.plots[0].color;
    }

    function barPrice(bar, name) {
      if (!bar) return null;
      var open = bar.o != null ? bar.o : bar.open;
      var high = bar.h != null ? bar.h : bar.high;
      var low = bar.l != null ? bar.l : bar.low;
      var close = bar.c != null ? bar.c : bar.close;
      if (name === "open") return open;
      if (name === "high") return high;
      if (name === "low") return low;
      if (name === "hl2") return (Number(high) + Number(low)) / 2;
      if (name === "hlc3") return (Number(high) + Number(low) + Number(close)) / 3;
      if (name === "ohlc4") return (Number(open) + Number(high) + Number(low) + Number(close)) / 4;
      return close;
    }

    function priceSeries(candles, name) {
      var out = new Array(candles.length);
      for (var i = 0; i < candles.length; i++) out[i] = barPrice(candles[i], name);
      return out;
    }

    function timeframeAllows(study) {
      if (!study) return false;
      var tf = S.tf || "1m";
      var map = study.timeframes;
      if (map && map[tf] === false) return false;
      return true;
    }

    function studyShown(study) {
      if (!study || study.visible === false || !timeframeAllows(study)) return false;
      if (study.type !== "vwap" || !study.params.hideDaily) return true;
      var frame = engine.TIMEFRAMES.find(function (item) { return item.id === S.tf; });
      return !frame || frame.ms < 86400000;
    }

    function defaultFill(type) {
      if (type === "volume") return 0.45;
      if (type === "macd") return 0.75;
      if (type === "vwap") return 0.065;
      return 0.12;
    }

    function defaultStudy(type, opts) {
      var look = theme();
      var color = look.accent;
      var color2 = look.down;
      var color3 = "#9a6b12";
      var signalColor = "#9a6b12";
      if (type === "ema") color = "#9a6b12";
      if (type === "vwap") color = VWAP_LINE_COLOR;
      if (type === "sma") color = "#5c4d7a";
      if (type === "bb") color = "#5c4d7a";
      if (type === "kc") color = "#3d5c73";
      if (type === "rsi") color = "#5c4d7a";
      if (type === "volume") {
        color = look.up;
        color2 = look.down;
      }
      if (type === "dmi") {
        color = look.accent;
        color2 = look.down;
        color3 = "#9a6b12";
      }
      if (!opts || !opts.stable) {
        var count = 0;
        S.studies.forEach(function (study) { if (study.type === type) count++; });
        if (type === "ema" || type === "sma" || type === "kc" || type === "bb" || type === "macd" || type === "rsi" || type === "dmi") {
          var cycle = ["#9a6b12", "#3d5c73", "#5c4d7a", look.accent];
          color = cycle[count % cycle.length];
        }
        if (count > 0 && (type === "rsi" || type === "macd" || type === "dmi")) {
          var extraCycle = ["#3d5c73", "#5c4d7a", "#8a3d4a", "#2f6f6a"];
          color = extraCycle[(count - 1) % extraCycle.length];
        }
      }
      var study = {
        id: deps.uid("ind"),
        type: type,
        visible: true,
        color: color,
        color2: color2,
        color3: color3,
        signalColor: signalColor,
        params: baseParams(type),
        fillOpacity: defaultFill(type),
        timeframes: timeframeMap(null)
      };
      study.plots = defaultPlots(type, study);
      return study;
    }

    function defaultStudies() {
      var volume = defaultStudy("volume");
      volume.id = "ind-volume";
      return [volume];
    }

    function safeColor(value, fallback) {
      return /^#[0-9a-fA-F]{6}$/.test(value || "") ? value : fallback;
    }

    function refreshLegacyVwapStyle(study) {
      var plots = study.plots;
      var center = plots[0];
      if (!center) return;
      var oldCenter = ["#9a6b12", "#3d5c73", "#5c4d7a", theme().accent].indexOf(center.color) !== -1;
      var oldFirstPair = plots[1] && plots[2] && plots[1].color === "#459b71" && plots[2].color === "#459b71";
      if (oldCenter && center.width === 2 && center.style === "solid") {
        center.color = VWAP_LINE_COLOR;
        center.width = 1;
      }
      if (oldFirstPair) {
        if (study.fillOpacity === 0.10 || study.fillOpacity === 0.12) study.fillOpacity = 0.065;
        plots.slice(1).forEach(function (plot, i) {
          var pair = Math.floor(i / 2);
          var previousColor = pair === 0 ? "#459b71" : VWAP_BAND_COLORS[pair];
          if (plot.width === 2 && plot.style === "solid" && plot.color === previousColor) {
            plot.color = VWAP_BAND_COLORS[pair];
            plot.width = 1;
          }
        });
      }
    }

    function normalize(raw) {
      if (!raw || !baseParams(raw.type) && raw.type !== "vwap" && raw.type !== "volume") {
        if (!raw || (raw.type !== "vwap" && raw.type !== "volume" && !baseParams(raw.type))) return null;
      }
      if (!raw || !CATALOG.some(function (item) { return item.type === raw.type; })) return null;
      var study = defaultStudy(raw.type);
      study.id = raw.id || study.id;
      study.visible = raw.visible !== false;
      study.color = safeColor(raw.color, study.color);
      study.color2 = safeColor(raw.color2, study.color2);
      study.color3 = safeColor(raw.color3, study.color3);
      study.signalColor = safeColor(raw.signalColor, study.signalColor);
      Object.keys(study.params).forEach(function (key) {
        if (key === "source") return;
        var n = Number(raw.params && raw.params[key]);
        if (isFinite(n)) study.params[key] = key === "offset" ? clampOffset(n) : n;
      });
      if (raw.params && sourceOk(raw.params.source)) study.params.source = raw.params.source;
      if (raw.fillOpacity != null && isFinite(Number(raw.fillOpacity))) study.fillOpacity = clampOpacity(Number(raw.fillOpacity), study.fillOpacity);
      study.timeframes = timeframeMap(raw.timeframes);
      study.plots = mergePlots(raw.type, study, raw.plots);
      if (raw.type === "vwap") refreshLegacyVwapStyle(study);
      var paneHeight = Math.round(Number(raw.paneHeight));
      if (paneHeight >= 72 && paneHeight <= 480) study.paneHeight = paneHeight;
      syncLegacyColors(study);
      return study;
    }

    function studiesFromSession(session) {
      if (session && session.indicators && session.indicators.length) {
        var list = [];
        session.indicators.forEach(function (raw) {
          var study = normalize(raw);
          if (study) list.push(study);
        });
        if (list.length) return list;
      }
      var fresh = defaultStudies();
      if (session && session.vwapOn !== false && !(session.indicators && session.indicators.length)) {
        var vwap = defaultStudy("vwap");
        vwap.id = "ind-vwap";
        fresh.push(vwap);
      }
      return fresh;
    }

    function captureIndicators() {
      return S.studies.map(function (study) {
        syncLegacyColors(study);
        var params = {};
        Object.keys(study.params || {}).forEach(function (key) { params[key] = study.params[key]; });
        var plots = (study.plots || []).map(function (plot) {
          var copy = {
            id: plot.id,
            visible: plot.visible !== false,
            color: plot.color,
            width: clampWidth(plot.width),
            style: lineStyleName(plot.style),
            priceLine: !!plot.priceLine,
            lastValue: plot.lastValue !== false
          };
          if (plot.colorDown) copy.colorDown = plot.colorDown;
          return copy;
        });
        var timeframes = {};
        Object.keys(study.timeframes || {}).forEach(function (key) { timeframes[key] = study.timeframes[key] !== false; });
        return {
          id: study.id,
          type: study.type,
          visible: study.visible !== false,
          color: study.color,
          color2: study.color2,
          color3: study.color3,
          signalColor: study.signalColor,
          params: params,
          plots: plots,
          fillOpacity: study.fillOpacity,
          timeframes: timeframes,
          paneHeight: study.paneHeight >= 72 ? study.paneHeight : 0
        };
      });
    }

    function vwapOn() {
      return S.studies.some(function (study) { return study.type === "vwap" && study.visible !== false; });
    }

    function chartOptions(look, timeVisible, margins) {
      return {
        layout: {
          background: { type: "solid", color: look.bg },
          textColor: look.text,
          fontFamily: look.font,
          fontSize: 12
        },
        grid: {
          vertLines: { color: look.grid },
          horzLines: { color: look.grid }
        },
        rightPriceScale: {
          borderColor: look.border,
          visible: true,
          scaleMargins: margins || { top: 0.08, bottom: 0.22 }
        },
        leftPriceScale: { visible: false },
        timeScale: {
          borderColor: look.border,
          timeVisible: timeVisible !== false,
          secondsVisible: false,
          visible: timeVisible !== false,
          rightOffset: 4,
          shiftVisibleRangeOnNewBar: false,
          minBarSpacing: 0.02,
          fixLeftEdge: false,
          fixRightEdge: false
        },
        crosshair: {
          mode: LightweightCharts.CrosshairMode.Normal,
          vertLine: {
            color: look.text,
            width: 1,
            style: LightweightCharts.LineStyle.Dashed,
            labelBackgroundColor: look.ink
          },
          horzLine: {
            color: look.text,
            width: 1,
            style: LightweightCharts.LineStyle.Dashed,
            labelBackgroundColor: look.ink
          }
        },
        handleScroll: chartGestureOptions().handleScroll,
        handleScale: chartGestureOptions().handleScale
      };
    }

    function createLine(target, color, width) {
      return target.addLineSeries({
        color: color,
        lineWidth: width || 2,
        priceLineVisible: false,
        lastValueVisible: true,
        crosshairMarkerVisible: false
      });
    }

    function lockRanges() { rangeLock = (rangeLock || 0) + 1; }
    function unlockRanges() { rangeLock = Math.max(0, (rangeLock || 0) - 1); }

    function stampChartRange(el, chart) {
      if (!el || !chart) return;
      try {
        var range = chart.timeScale().getVisibleLogicalRange();
        if (range) el.dataset.logical = Number(range.from).toFixed(3) + ":" + Number(range.to).toFixed(3);
      } catch (err) { /* scale not ready */ }
    }

    function syncLogicalRange(source, range) {
      if (rangeLock || seriesBusy || !range) return;
      lockRanges();
      var list = [];
      if (S.chart && S.chart !== source) list.push({ chart: S.chart, el: $("chart") });
      Object.keys(panes).forEach(function (key) {
        var pane = panes[key];
        if (pane.chart && pane.chart !== source && !pane.el.hidden) list.push({ chart: pane.chart, el: pane.el });
      });
      list.forEach(function (item) {
        try { item.chart.timeScale().setVisibleLogicalRange(range); } catch (err) { /* chart gone */ }
        stampChartRange(item.el, item.chart);
      });
      if (source) {
        var sourceEl = source === S.chart ? $("chart") : null;
        if (!sourceEl) {
          Object.keys(panes).forEach(function (key) {
            if (panes[key].chart === source) sourceEl = panes[key].el;
          });
        }
        stampChartRange(sourceEl, source);
      }
      unlockRanges();
      if (source && source !== S.chart) scheduleChartChrome();
    }

    function chartMetrics(chart, el) {
      var rect = el.getBoundingClientRect();
      var scaleW = 0;
      var timeH = 0;
      try { scaleW = chart.priceScale("right").width() || 0; } catch (err) { scaleW = 0; }
      try { timeH = chart.timeScale().height() || 0; } catch (err2) { timeH = 0; }
      if (rect.width > 0 && scaleW > rect.width * 0.45) scaleW = Math.min(72, rect.width);
      if (rect.height > 0 && timeH > rect.height * 0.45) timeH = 28;
      return { rect: rect, scaleW: scaleW, timeH: timeH };
    }

    function axisZone(chart, el, event) {
      var box = chartMetrics(chart, el);
      var x = event.clientX - box.rect.left;
      var y = event.clientY - box.rect.top;
      var onPrice = box.scaleW > 0 && x >= box.rect.width - box.scaleW && x <= box.rect.width + 2 && !(box.timeH > 0 && y >= box.rect.height - box.timeH);
      var onTime = box.timeH > 0 && y >= box.rect.height - box.timeH && y <= box.rect.height + 2;
      return { x: x, y: y, onPrice: onPrice, onTime: onTime };
    }

    function drawingBlocksMaximize() {
      return !!(drawings && drawings.isPlacing && drawings.isPlacing());
    }

    function paneSeriesOf(pane) {
      if (pane && pane.crossSeries) return pane.crossSeries;
      var match = null;
      Object.keys(slots).forEach(function (id) {
        var slot = slots[id];
        if (slot && pane && slot.chart === pane.chart && slot.series && slot.series[0]) match = slot.series[0];
      });
      return match;
    }

    function releasePaneScale(pane) {
      if (!pane || !pane.chart) return;
      pane.priceLock = null;
      Object.keys(slots).forEach(function (id) {
        var slot = slots[id];
        if (!slot || slot.chart !== pane.chart) return;
        slot.series.forEach(function (series, idx) {
          var provider = slot.baseProvider && idx === 0 ? slot.baseProvider : function () { return null; };
          try { series.applyOptions({ autoscaleInfoProvider: provider }); } catch (err) { /* series gone */ }
        });
      });
      if (pane.anchor) {
        try { pane.anchor.applyOptions({ autoscaleInfoProvider: function () { return null; } }); } catch (err2) { /* ignore */ }
      }
      try { pane.chart.priceScale("right").applyOptions({ autoScale: true }); } catch (err3) { /* ignore */ }
      if (pane.el) pane.el.dataset.scale = "auto";
    }

    function lockPaneScale(pane, from, to) {
      if (!pane || !pane.chart || !(to > from)) return;
      pane.priceLock = { from: from, to: to };
      var provider = function () {
        var lock = pane.priceLock;
        if (lock && lock.to > lock.from) return { priceRange: { minValue: lock.from, maxValue: lock.to } };
        return null;
      };
      Object.keys(slots).forEach(function (id) {
        var slot = slots[id];
        if (!slot || slot.chart !== pane.chart) return;
        slot.series.forEach(function (series) {
          try { series.applyOptions({ autoscaleInfoProvider: provider }); } catch (err) { /* series gone */ }
        });
      });
      try { pane.chart.priceScale("right").applyOptions({ autoScale: true }); } catch (err2) { /* ignore */ }
      if (pane.el) pane.el.dataset.scale = from.toFixed(4) + ":" + to.toFixed(4);
    }

    function relayoutSoon() {
      var run = function () {
        fit();
        syncPaneRanges();
      };
      if (window.requestAnimationFrame) requestAnimationFrame(function () { requestAnimationFrame(run); });
      else setTimeout(run, 30);
    }

    function chartBoxEl() {
      var plot = $("plot");
      if (plot && plot.parentElement) return plot.parentElement;
      return paneHost();
    }

    function pinFill(el, px) {
      if (!el) return;
      var h = Math.max(1, Math.round(Number(px) || 0));
      el.style.setProperty("flex", "1 1 100%", "important");
      el.style.setProperty("height", h + "px", "important");
      el.style.setProperty("min-height", "0px", "important");
      el.style.setProperty("max-height", "none", "important");
    }

    function clearFillStyles(el) {
      if (!el || !el.style) return;
      ["flex", "height", "min-height", "max-height"].forEach(function (prop) {
        el.style.removeProperty(prop);
      });
    }

    function resizeMaximizedNow() {
      if (!maximized) return;
      var box = chartBoxEl();
      if (!box) return;
      var fullH = Math.round(box.clientHeight);
      var fullW = Math.round(box.clientWidth);
      if (!(fullH > 0)) return;
      if (maximized.what === "plot") {
        var plot = $("plot");
        pinFill(plot, fullH);
        var chartEl = $("chart");
        var w = Math.max(chartEl && chartEl.clientWidth || 0, plot && plot.clientWidth || 0, fullW);
        var h = Math.max(chartEl && chartEl.clientHeight || 0, fullH);
        if (S.chart && w > 0 && h > 0) {
          try { S.chart.resize(Math.round(w), Math.round(h)); } catch (err) { /* chart gone */ }
        }
      } else if (maximized.what === "pane" && panes[maximized.id]) {
        var stack = $("pane-stack");
        var pane = panes[maximized.id];
        pinFill(stack, fullH);
        if (pane.el) pinFill(pane.el, fullH);
        var w2 = Math.max(pane.el && pane.el.clientWidth || 0, fullW);
        var h2 = Math.max(pane.el && pane.el.clientHeight || 0, fullH);
        if (pane.chart && w2 > 0 && h2 > 0) {
          try { pane.chart.resize(Math.round(w2), Math.round(h2)); } catch (err2) { /* chart gone */ }
        }
      }
    }

    function scheduleMaximizeResize() {
      resizeMaximizedNow();
      var run = function () { resizeMaximizedNow(); };
      if (window.requestAnimationFrame) requestAnimationFrame(function () { requestAnimationFrame(run); });
      else setTimeout(run, 30);
    }

    function clearMaximize() {
      if (!maximized && !document.querySelector(".is-max-hidden, .is-maximized, .is-fill")) {
        var idle = $("bt-max-badge");
        if (idle) idle.hidden = true;
        return;
      }
      maximized = null;
      document.querySelectorAll(".is-max-hidden").forEach(function (node) { node.classList.remove("is-max-hidden"); });
      document.querySelectorAll(".is-maximized").forEach(function (node) { node.classList.remove("is-maximized"); });
      var stack = $("pane-stack");
      if (stack) stack.classList.remove("is-fill");
      var stage = $("chart-stage");
      if (stage) stage.classList.remove("is-chart-max");
      var badge = $("bt-max-badge");
      if (badge) badge.hidden = true;
      clearFillStyles($("plot"));
      clearFillStyles(stack);
      Object.keys(panes).forEach(function (key) {
        if (panes[key] && panes[key].el) clearFillStyles(panes[key].el);
      });
      splitEls.forEach(function (el) { el.classList.remove("is-max-hidden"); });
      layoutState.applied = "";
      if (replayLayoutActive()) layoutPanes();
      else layoutNaturalPanes();
      relayoutSoon();
    }

    function placeMaxBadge(host) {
      var badge = $("bt-max-badge");
      if (!badge) {
        badge = document.createElement("button");
        badge.id = "bt-max-badge";
        badge.type = "button";
        badge.className = "bt-max-badge";
        badge.textContent = "Double-click to restore";
        badge.addEventListener("click", function (event) {
          event.preventDefault();
          event.stopPropagation();
          clearMaximize();
        });
        badge.addEventListener("dblclick", function (event) {
          event.preventDefault();
          event.stopPropagation();
          clearMaximize();
        });
      }
      if (host && badge.parentNode !== host) host.appendChild(badge);
      badge.textContent = document.body.classList.contains("bt-mobile-replay") ? "Double-tap to restore" : "Double-click to restore";
      badge.hidden = false;
    }

    function applyMaximize(spec) {
      if (!spec) return;
      if (maximized && maximized.what === spec.what && maximized.id === spec.id) {
        clearMaximize();
        return;
      }
      if (maximized) clearMaximize();
      if (layoutState.maximized && layoutState.maximized.snapshot) layoutState.custom = layoutState.maximized.snapshot;
      layoutState.maximized = null;
      maximized = spec;
      var stage = $("chart-stage");
      if (stage) stage.classList.add("is-chart-max");
      var stack = $("pane-stack");
      var plot = $("plot");
      var paneA = document.querySelector("[data-chart-pane='a']");
      var paneB = document.querySelector("[data-chart-pane='b']");
      if (spec.what === "tile") {
        document.querySelectorAll("[data-chart-pane]").forEach(function (node) {
          var on = node.getAttribute("data-chart-pane") === spec.id;
          if (!on && !node.hidden) node.classList.add("is-max-hidden");
          node.classList.toggle("is-maximized", on);
        });
        placeMaxBadge(document.querySelector("[data-chart-pane='" + spec.id + "']"));
        relayoutSoon();
        return;
      }
      splitEls.forEach(function (el) { el.classList.add("is-max-hidden"); });
      if (spec.what === "plot") {
        if (stack) stack.classList.add("is-max-hidden");
        if (paneB && !paneB.hidden) paneB.classList.add("is-max-hidden");
        if (plot) plot.classList.add("is-maximized");
        if (paneA) paneA.classList.add("is-maximized");
        placeMaxBadge(plot || paneA);
      } else if (spec.what === "pane") {
        if (plot) plot.classList.add("is-max-hidden");
        if (paneB && !paneB.hidden) paneB.classList.add("is-max-hidden");
        Object.keys(panes).forEach(function (key) {
          if (!panes[key].el) return;
          if (key !== spec.id) panes[key].el.classList.add("is-max-hidden");
          else {
            panes[key].el.hidden = false;
            panes[key].el.classList.add("is-maximized");
          }
        });
        if (stack) {
          stack.hidden = false;
          stack.classList.add("is-fill");
        }
        placeMaxBadge((panes[spec.id] && panes[spec.id].el) || stack);
      }
      scheduleMaximizeResize();
      syncPaneScrollbar();
    }

    function clampPaneHeight(value) {
      var h = Math.round(Number(value));
      if (!isFinite(h)) h = 108;
      if (h < 72) h = 72;
      if (h > 480) h = 480;
      return h;
    }

    function orderedPanes() {
      var stack = $("pane-stack");
      if (!stack) return [];
      var out = [];
      var kids = stack.children;
      for (var i = 0; i < kids.length; i++) {
        var el = kids[i];
        if (!el.classList || !el.classList.contains("bt-pane")) continue;
        if (el.hidden || el.classList.contains("is-max-hidden")) continue;
        Object.keys(panes).forEach(function (key) {
          if (panes[key].el === el) out.push(panes[key]);
        });
      }
      return out;
    }

    function paintPaneHeight(pane, value) {
      if (!pane || !pane.el) return 108;
      var h = clampPaneHeight(value);
      pane.height = h;
      pane.el.style.height = h + "px";
      pane.el.dataset.height = String(h);
      var w = pane.el.clientWidth || ($("plot") && $("plot").clientWidth) || 0;
      if (pane.chart && w > 0) pane.chart.resize(w, h);
      return h;
    }

    function rememberPaneHeight(pane) {
      if (!pane || !pane.studyId) return;
      var study = findStudy(pane.studyId);
      if (study) study.paneHeight = pane.height;
    }

    function resizeMainChartSoon() {
      var run = function () {
        var chartEl = $("chart");
        if (S.chart && chartEl && chartEl.clientWidth > 0 && chartEl.clientHeight > 0) {
          S.chart.resize(chartEl.clientWidth, chartEl.clientHeight);
        }
        syncPaneRanges();
      };
      if (window.requestAnimationFrame) requestAnimationFrame(run);
      else run();
    }

    function bindDoubleTap(el, onTap) {
      if (!el || el.dataset.doubleTap === "1") return;
      el.dataset.doubleTap = "1";
      var tap = null;
      var prev = null;
      el.addEventListener("pointerdown", function (event) {
        if (!event.pointerType || event.pointerType === "mouse") return;
        tap = { id: event.pointerId, x: event.clientX, y: event.clientY, t: Date.now(), moved: false };
      }, true);
      el.addEventListener("pointermove", function (event) {
        if (!tap || tap.id !== event.pointerId) return;
        if (Math.abs(event.clientX - tap.x) > 10 || Math.abs(event.clientY - tap.y) > 10) tap.moved = true;
      }, true);
      el.addEventListener("pointerup", function (event) {
        if (!tap || tap.id !== event.pointerId) return;
        var moved = tap.moved;
        var duration = Date.now() - tap.t;
        var x = event.clientX;
        var y = event.clientY;
        tap = null;
        if (moved || duration > 220) { prev = null; return; }
        if (event.target && event.target.closest && event.target.closest("button, a, input, select, textarea, .bt-leg-tools, .bt-max-badge, .bt-pane-grip, .bt-pane-split, .bt-floatnav, .bt-pane-legend")) {
          prev = null;
          return;
        }
        if (prev && Date.now() - prev.t < 340 && Math.abs(x - prev.x) < 28 && Math.abs(y - prev.y) < 28) {
          prev = null;
          onTap(event);
          event.preventDefault();
          event.stopPropagation();
          return;
        }
        prev = { t: Date.now(), x: x, y: y };
      }, true);
    }

    function watchUserGesture(el) {
      if (!el || el.dataset.userGesture === "1") return;
      el.dataset.userGesture = "1";
      var g = null;
      el.addEventListener("pointerdown", function (event) {
        if (!event.pointerType || event.pointerType === "mouse") return;
        var range = null;
        try { range = S.chart && S.chart.timeScale().getVisibleLogicalRange(); } catch (err) { range = null; }
        g = {
          id: event.pointerId,
          x: event.clientX,
          y: event.clientY,
          moved: false,
          from: range ? range.from : null,
          to: range ? range.to : null
        };
      }, true);
      el.addEventListener("pointermove", function (event) {
        if (!g || g.id !== event.pointerId) return;
        if (Math.abs(event.clientX - g.x) > 6 || Math.abs(event.clientY - g.y) > 6) g.moved = true;
      }, true);
      function end(event) {
        if (!g || !event || g.id !== event.pointerId) return;
        var start = g;
        g = null;
        if (!start.moved || start.from == null) return;
        var range = null;
        try { range = S.chart && S.chart.timeScale().getVisibleLogicalRange(); } catch (err2) { range = null; }
        if (!range) return;
        if (Math.abs(range.from - start.from) > 0.05 || Math.abs(range.to - start.to) > 0.05) noteUserView();
      }
      el.addEventListener("pointerup", end, true);
      el.addEventListener("pointercancel", function (event) {
        if (g && event && g.id === event.pointerId) g = null;
      }, true);
    }

    function bindSplitter(pane) {
      var grip = document.createElement("div");
      grip.className = "bt-pane-grip";
      grip.title = "Drag to resize";
      grip.setAttribute("role", "separator");
      grip.setAttribute("aria-orientation", "horizontal");
      grip.setAttribute("aria-label", "Resize indicator pane");
      pane.el.insertBefore(grip, pane.el.firstChild);
      var drag = null;
      grip.addEventListener("pointerdown", function (event) {
        if (event.button != null && event.button !== 0) return;
        if (maximized) return;
        var above = null;
        var list = orderedPanes();
        for (var i = 0; i < list.length; i++) {
          if (list[i] === pane && i > 0) above = list[i - 1];
        }
        drag = {
          id: event.pointerId,
          y: event.clientY,
          h: pane.el.getBoundingClientRect().height,
          above: above,
          aboveH: above ? above.el.getBoundingClientRect().height : 0
        };
        try { grip.setPointerCapture(event.pointerId); } catch (err) { /* ignore */ }
        event.preventDefault();
        event.stopPropagation();
      });
      grip.addEventListener("pointermove", function (event) {
        if (!drag || drag.id !== event.pointerId) return;
        var dy = event.clientY - drag.y;
        if (drag.above) {
          var belowH = drag.h - dy;
          var aboveH = drag.aboveH + dy;
          if (belowH < 72) { aboveH -= 72 - belowH; belowH = 72; }
          if (aboveH < 72) { belowH -= 72 - aboveH; aboveH = 72; }
          if (belowH > 480) { aboveH += belowH - 480; belowH = 480; }
          if (aboveH > 480) { belowH += aboveH - 480; aboveH = 480; }
          belowH = clampPaneHeight(belowH);
          aboveH = clampPaneHeight(aboveH);
          paintPaneHeight(pane, belowH);
          paintPaneHeight(drag.above, aboveH);
        } else {
          paintPaneHeight(pane, drag.h - dy);
          resizeMainChartSoon();
        }
        event.preventDefault();
      });
      function endDrag(event) {
        if (!drag || !event || drag.id !== event.pointerId) return;
        var above = drag.above;
        drag = null;
        rememberPaneHeight(pane);
        if (above) rememberPaneHeight(above);
        resizeMainChartSoon();
        if (deps.onStudiesChange) deps.onStudiesChange();
      }
      grip.addEventListener("pointerup", endDrag);
      grip.addEventListener("pointercancel", endDrag);
    }

    function bindSubpane(pane) {
      var el = pane.el;
      var chart = pane.chart;
      var state = { pan: null, scale: null, pinch: null };
      var touchPts = {};
      var swipe = null;
      var touchGesture = null;
      try { chart.applyOptions(chartGestureOptions()); } catch (err) { /* chart not ready */ }
      try {
        chart.applyOptions({
          handleScroll: { horzTouchDrag: false, vertTouchDrag: false },
          handleScale: { pinch: false }
        });
      } catch (errTouch) { /* chart not ready */ }
      chart.timeScale().subscribeVisibleLogicalRangeChange(function (range) {
        if (!range || seriesBusy || rangeLock) return;
        syncLogicalRange(chart, range);
      });
      el.addEventListener("pointermove", function () { pointerChart = chart; });
      chart.subscribeCrosshairMove(function (param) {
        if (crossLock) return;
        if (pointerChart && pointerChart !== chart) return;
        if (document.body.classList.contains("bt-mobile-replay")) {
          if (!touchCrossChart && param && param.time != null) {
            crossLock = true;
            try { chart.clearCrosshairPosition(); } catch (errHide) { /* chart gone */ }
            crossLock = false;
          }
          return;
        }
        if (!param || param.time == null) {
          S.hover = null;
          renderLegendValues();
          syncCrosshair(null, chart);
          return;
        }
        S.hover = timeIndex(S.painted, param.time);
        renderLegendValues();
        syncCrosshair(param, chart);
      });
      function pinchSpan(from, to, startDist, dist) {
        var scale = startDist / Math.max(1, dist);
        if (scale < 0.15) scale = 0.15;
        if (scale > 8) scale = 8;
        var mid = (from + to) / 2;
        var half = (to - from) / 2 * scale;
        if (half < 2) half = 2;
        var bars = S.painted && S.painted.length ? S.painted.length : 200;
        var cap = (bars + 24) / 2;
        if (half > cap) half = cap;
        return { from: mid - half, to: mid + half };
      }
      function pointDist(a, b) {
        var dx = a.x - b.x;
        var dy = a.y - b.y;
        return Math.sqrt(dx * dx + dy * dy);
      }
      el.addEventListener("pointerdown", function (event) {
        if (onPaneScrollbar(event.target)) return;
        var touch = event.pointerType === "touch";
        if (event.pointerType && event.pointerType !== "mouse" && !touch) return;
        var blocked = ".bt-pane-grip, .bt-max-badge, button, a, input, select, textarea";
        if (!touch) blocked = ".bt-pane-legend, " + blocked;
        if (!event.target || (event.target.closest && event.target.closest(blocked))) return;
        if (touch && event.target.closest && event.target.closest(".bt-leg-tools, .bt-settings")) return;
        if (touch) {
          var prior = Object.keys(touchPts).length;
          touchPts[event.pointerId] = { x: event.clientX, y: event.clientY };
          if (prior >= 1) {
            state.pan = null;
            state.scale = null;
            if (touchGesture && touchGesture.mode === "cross") clearTouchCrosshair(chart, el);
            endTouchGesture(touchGesture);
            touchGesture = null;
            cancelChartSwipe(swipe);
            swipe = null;
            var range = null;
            try { range = chart.timeScale().getVisibleLogicalRange(); } catch (errP) { range = null; }
            var ids = Object.keys(touchPts);
            if (range && ids.length >= 2) {
              state.pinch = {
                dist: Math.max(1, pointDist(touchPts[ids[0]], touchPts[ids[1]])),
                from: range.from,
                to: range.to
              };
            }
            try { el.setPointerCapture(event.pointerId); } catch (errC) { /* ignore */ }
            event.preventDefault();
            return;
          }
        }
        var zone = axisZone(chart, el, event);
        if ((touch || event.button === 0) && zone.onPrice) {
          var series = paneSeriesOf(pane);
          var span = priceSpanNow(el, chart, series, pane.priceLock);
          if (!span) return;
          state.scale = { id: event.pointerId, y: event.clientY, span: span };
          try { el.setPointerCapture(event.pointerId); } catch (err2) { /* ignore */ }
          el.style.cursor = "ns-resize";
          event.preventDefault();
          if (!touch) event.stopPropagation();
          return;
        }
        if (zone.onPrice || zone.onTime) return;
        if (!touch && event.button != null && event.button !== 0) return;
        if (touch && document.body.classList.contains("bt-mobile-replay")) {
          endTouchGesture(touchGesture);
          touchGesture = armTouchGesture(event.pointerId, event.clientX, event.clientY, function (gesture) {
            moveTouchCrosshair(chart, el, paneSeriesOf(pane), gesture.x, gesture.y);
          });
          try { el.setPointerCapture(event.pointerId); } catch (errG) { /* ignore */ }
          event.preventDefault();
          return;
        }
        beginChartPan(state, event, el, chart);
        event.preventDefault();
        event.stopPropagation();
      }, true);
      el.addEventListener("pointermove", function (event) {
        if (touchPts[event.pointerId]) touchPts[event.pointerId] = { x: event.clientX, y: event.clientY };
        if (state.pinch) {
          var ids = Object.keys(touchPts);
          if (ids.length >= 2) {
            var next = pinchSpan(state.pinch.from, state.pinch.to, state.pinch.dist, pointDist(touchPts[ids[0]], touchPts[ids[1]]));
            try { chart.timeScale().setVisibleLogicalRange(next); } catch (errZ) { /* chart gone */ }
            event.preventDefault();
            return;
          }
        }
        if (state.scale && state.scale.id === event.pointerId) {
          var factor = Math.exp((event.clientY - state.scale.y) / 180);
          factor = Math.max(0.2, Math.min(8, factor));
          var next = scaleAroundSpan(state.scale.span, factor);
          lockPaneScale(pane, next.from, next.to);
          event.preventDefault();
          return;
        }
        if (touchGesture && event.pointerType === "touch" && touchGesture.id === event.pointerId && touchGesture.mode !== "done") {
          var touchMode = stepTouchGesture(touchGesture, event);
          if (touchMode === "pending") return;
          if (touchMode === "cross") {
            moveTouchCrosshair(chart, el, paneSeriesOf(pane), event.clientX, event.clientY);
            event.preventDefault();
            return;
          }
          if (touchMode === "pan" && (!state.pan || state.pan.id !== event.pointerId)) {
            beginChartPan(state, {
              pointerId: event.pointerId,
              clientX: touchGesture.x,
              clientY: touchGesture.y,
              button: 0,
              timeOnly: false
            }, el, chart);
          }
        }
        if (!state.pan || state.pan.id !== event.pointerId) {
          if (!state.pan && !state.scale) {
            var zone = axisZone(chart, el, event);
            el.style.cursor = zone.onPrice ? "ns-resize" : "";
          }
          return;
        }
        moveChartPan(state, event, el, chart, paneSeriesOf(pane), function (from, to) {
          lockPaneScale(pane, from, to);
        });
        event.preventDefault();
      }, true);
      function endPointer(event) {
        if (event && touchGesture && touchGesture.id === event.pointerId) {
          if (touchGesture.mode === "cross") clearTouchCrosshair(chart, el);
          endTouchGesture(touchGesture);
          touchGesture = null;
        }
        if (event && swipe && swipe.id === event.pointerId) {
          cancelChartSwipe(swipe);
          swipe = null;
        }
        if (event && event.pointerId != null) delete touchPts[event.pointerId];
        if (state.pinch && Object.keys(touchPts).length < 2) state.pinch = null;
        if (state.scale && event && state.scale.id === event.pointerId) {
          state.scale = null;
          if (el.style.cursor === "ns-resize") el.style.cursor = "";
          return;
        }
        if (!state.pan || !event || state.pan.id !== event.pointerId) return;
        state.pan = null;
        if (el.style.cursor === "grabbing") el.style.cursor = "";
      }
      el.addEventListener("pointerup", endPointer, true);
      el.addEventListener("pointercancel", endPointer, true);
      el.addEventListener("touchstart", function (event) {
        if (onPaneScrollbar(event.target)) return;
        if (event.target && event.target.closest && event.target.closest(".bt-pane-grip, .bt-max-badge, button, a, input, select, textarea, .bt-leg-tools, .bt-settings")) return;
        if (!document.body.classList.contains("bt-mobile-replay")) {
          if (event.cancelable) event.preventDefault();
          event.stopPropagation();
          return;
        }
        if (event.touches && event.touches.length > 1) {
          if (event.cancelable) event.preventDefault();
          event.stopPropagation();
          return;
        }
        var t = event.changedTouches && event.changedTouches[0];
        if (!t) return;
        var zone = axisZone(chart, el, t);
        if (zone.onPrice) {
          if (event.cancelable) event.preventDefault();
          event.stopPropagation();
        }
      }, { capture: true, passive: false });
      el.addEventListener("touchmove", function (event) {
        if (!document.body.classList.contains("bt-mobile-replay")) {
          if (!(state.pan || state.scale || state.pinch)) return;
          if (event.cancelable) event.preventDefault();
          event.stopPropagation();
          return;
        }
        if (event.touches && event.touches.length > 1) {
          if (event.cancelable) event.preventDefault();
          event.stopPropagation();
          return;
        }
        if (event.cancelable) event.preventDefault();
        if (state.pinch || state.scale || (touchGesture && touchGesture.mode !== "done")) {
          event.stopPropagation();
        }
      }, { capture: true, passive: false });
      el.addEventListener("wheel", function (event) {
        var zone = axisZone(chart, el, event);
        if (zone.onPrice) {
          var series = paneSeriesOf(pane);
          var span = priceSpanNow(el, chart, series, pane.priceLock);
          if (!span) return;
          event.preventDefault();
          event.stopPropagation();
          var steps = (event.deltaY || 0) / 100;
          if (!steps) return;
          var factor = Math.max(0.25, Math.min(6, Math.pow(1.15, steps)));
          var next = scaleAroundSpan(span, factor);
          lockPaneScale(pane, next.from, next.to);
          return;
        }
        if (zone.onTime) return;
        if (overDesktopScrollbar(event)) {
          event.preventDefault();
          event.stopPropagation();
          var stackWheel = $("pane-stack");
          if (stackWheel) scrollIndicatorStack(stackWheel, event.deltaY || 0, event);
          return;
        }
        /* Plot area: lightweight-charts zooms this chart. Synced time scales follow. */
      }, { capture: true, passive: false });
      function onPaneDouble(event) {
        if (event.target && event.target.closest && event.target.closest(".bt-pane-legend, .bt-pane-grip, .bt-max-badge, button, a, input, select, textarea")) return;
        var zone = axisZone(chart, el, event);
        if (zone.onPrice) {
          event.preventDefault();
          event.stopPropagation();
          releasePaneScale(pane);
          return;
        }
        if (zone.onTime) return;
        var hitId = indicatorAt(chart, el, event);
        if (hitId) {
          event.preventDefault();
          event.stopPropagation();
          openIndicatorModal(hitId);
          return;
        }
        if (drawingBlocksMaximize()) return;
        event.preventDefault();
        event.stopPropagation();
        applyMaximize({ what: "pane", id: pane.kind });
      }
      el.addEventListener("dblclick", onPaneDouble, true);
      bindDoubleTap(el, onPaneDouble);
      watchUserGesture(el);
    }

    function ensurePane(kind, study) {
      if (panes[kind]) return panes[kind];
      var stack = $("pane-stack");
      if (!stack) return null;
      var el = document.createElement("div");
      el.className = "bt-pane";
      el.setAttribute("data-pane", kind);
      if (study && study.type) el.setAttribute("data-study-type", study.type);
      stack.appendChild(el);
      stack.hidden = false;
      var look = theme();
      var width = el.clientWidth || ($("plot") && $("plot").clientWidth) || 640;
      var chart = LightweightCharts.createChart(el, chartOptions(look, false, { top: 0.18, bottom: 0.12 }));
      chart.resize(width, 108);
      var anchor = null;
      try {
        anchor = chart.addLineSeries({
          priceScaleId: "bt-anchor",
          color: "rgba(0,0,0,0)",
          lineWidth: 1,
          lineVisible: false,
          priceLineVisible: false,
          lastValueVisible: false,
          crosshairMarkerVisible: false
        });
        chart.priceScale("bt-anchor").applyOptions({ visible: false, scaleMargins: { top: 0.5, bottom: 0.5 } });
      } catch (err) { anchor = null; }
      var paneLegend = document.createElement("div");
      paneLegend.className = "bt-pane-legend";
      var paneRows = document.createElement("div");
      paneRows.className = "bt-pane-rows";
      paneLegend.appendChild(paneRows);
      el.appendChild(paneLegend);
      if (window.ResizeObserver) {
        new ResizeObserver(function () {
          if (el.hidden || el.classList.contains("is-max-hidden")) return;
          if (paneScrollRecent()) return;
          var w = el.clientWidth;
          var h = el.clientHeight || 108;
          if (!(w > 0 && h > 0)) return;
          if (el.dataset.boxW === String(w) && el.dataset.boxH === String(h)) return;
          el.dataset.boxW = String(w);
          el.dataset.boxH = String(h);
          chart.resize(w, h);
          syncPaneRanges();
        }).observe(el);
      }
      var pane = {
        kind: kind,
        studyId: study ? study.id : (kind === "pine" ? "" : kind),
        el: el,
        chart: chart,
        crossSeries: null,
        anchor: anchor,
        priceLock: null,
        height: study && study.paneHeight >= 72 ? study.paneHeight : 108
      };
      panes[kind] = pane;
      bindSubpane(pane);
      return pane;
    }

    function cachedDisplay(study, idx) {
      var cache = S.studyCache && S.studyCache[study.id];
      if (!cache) return null;
      var off = (study.params && study.params.offset) || 0;
      var src = idx - off;
      if (src < 0 || src >= cache.length) return null;
      return cache[src];
    }

    function markerPlot(plot) {
      return plot && ["Cross", "Pivot High", "Pivot Low", "Up Fractal", "Down Fractal", "Bullish", "Bearish", "Hidden Bullish", "Hidden Bearish", "Reversal Up", "Reversal Down", "Long Signal", "Short Signal", "Bullish Breakout", "Bearish Breakout", "Bullish Divergence", "Bearish Divergence"].indexOf(plot.label) !== -1;
    }

    function plotOffset(study, index) {
      var p = study.params || {};
      var offset = p.offset || 0;
      if (study.type === "alligator") offset += [p.firstShift, p.secondShift, p.thirdShift][index] || 0;
      if (study.type === "ichimoku" && index >= 2) offset += Math.max(0, (p.firstShift || 26) - 1) * (index === 4 ? -1 : 1);
      if (study.type === "pivothl") offset -= p.slow || 10;
      if (study.type === "fractals") offset -= Math.max(2, Math.min(100, p.length || 2));
      if ((study.type === "rsidiv" && index > 0) || study.type === "bookknox") offset -= p.rightBars || 5;
      return offset;
    }

    function seriesNumbers(study, point, idx) {
      if (study.type === "alligator" || study.type === "ichimoku" || study.type === "pivothl" || study.type === "fractals" || study.type === "rsidiv" || study.type === "bookknox") {
        var values = S.studyCache[study.id];
        return study.plots.map(function (_, i) {
          var row = shiftedRaw(values, idx, plotOffset(study, i));
          return row ? row[i] : null;
        });
      }
      if (study.type === "volume") {
        var row = S.painted && S.painted[idx];
        return [row ? row.volume : null];
      }
      if (point == null) return [];
      if (Array.isArray(point) && extraStudy(study.type)) return point;
      if (study.type === "kc" || study.type === "bb" || study.type === "donchian") return [point.upper, point.mid, point.lower];
      if (study.type === "macd") return [point.hist, point.macd, point.signal];
      if (study.type === "dmi") return [point.plus, point.minus, point.adx];
      if (typeof point === "number") return [point];
      return [];
    }

    function segDist(px, py, x1, y1, x2, y2) {
      var dx = x2 - x1;
      var dy = y2 - y1;
      var len2 = dx * dx + dy * dy;
      if (!(len2 > 0)) return Math.hypot(px - x1, py - y1);
      var t = ((px - x1) * dx + (py - y1) * dy) / len2;
      if (t < 0) t = 0;
      if (t > 1) t = 1;
      return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
    }

    function logicalAtX(chart, x) {
      var logical = null;
      try { logical = chart.timeScale().coordinateToLogical(x); } catch (err) { logical = null; }
      if (logical != null && isFinite(logical)) return logical;
      if (!S.painted || !S.painted.length) return null;
      var step = Math.max(1, Math.floor(S.painted.length / 48));
      var best = null;
      var bestDx = 1e9;
      for (var i = 0; i < S.painted.length; i += step) {
        var cx = null;
        try { cx = chart.timeScale().logicalToCoordinate(i); } catch (err2) { cx = null; }
        if (cx == null || !isFinite(cx)) continue;
        var dist = Math.abs(cx - x);
        if (dist < bestDx) { bestDx = dist; best = i; }
      }
      if (best == null) return null;
      for (var j = Math.max(0, best - step); j <= Math.min(S.painted.length - 1, best + step); j++) {
        var xj = null;
        try { xj = chart.timeScale().logicalToCoordinate(j); } catch (err3) { xj = null; }
        if (xj == null || !isFinite(xj)) continue;
        var dj = Math.abs(xj - x);
        if (dj < bestDx) { bestDx = dj; best = j; }
      }
      return best;
    }

    function indicatorAt(chart, el, event) {
      if (!chart || !el || !S.painted || !S.painted.length) return "";
      var zone = axisZone(chart, el, event);
      if (zone.onPrice || zone.onTime) return "";
      if (zone.x < 0 || zone.y < 0) return "";
      var logical = null;
      try { logical = chart.timeScale().coordinateToLogical(zone.x); } catch (err) { logical = null; }
      if (logical == null || !isFinite(logical)) logical = logicalAtX(chart, zone.x);
      if (logical == null || !isFinite(logical)) return "";
      var idx = Math.round(logical);
      var tol = 10;
      var bestId = "";
      var best = tol + 1;
      function consider(id, dist) {
        if (dist <= tol && dist < best) { best = dist; bestId = id; }
      }
      S.studies.forEach(function (study) {
        if (!studyShown(study)) return;
        var slot = slots[study.id];
        if (!slot || slot.chart !== chart || !slot.series) return;
        for (var s = 0; s < slot.series.length; s++) {
          var plot = study.plots ? study.plots[s] : null;
          if (study.type !== "volume" && plot && plot.visible === false) continue;
          if (study.type === "volume") {
            var upPlot = plotById(study, "up");
            var downPlot = plotById(study, "down");
            if (upPlot && upPlot.visible === false && downPlot && downPlot.visible === false) continue;
          }
          var histogram = (plot && plot.histogram) || study.type === "volume" || (study.type === "macd" && s === 0);
          var pts = [];
          for (var k = -1; k <= 1; k++) {
            var i = idx + k;
            var lx = null;
            var py = null;
            if (i >= 0 && i < S.painted.length) {
              try { lx = chart.timeScale().logicalToCoordinate(i); } catch (err2) { lx = null; }
              var nums = seriesNumbers(study, cachedDisplay(study, i), i);
              var value = nums[s];
              if (value != null && isFinite(value)) {
                try { py = slot.series[s].priceToCoordinate(value); } catch (err3) { py = null; }
              }
              if (histogram && lx != null && py != null && isFinite(lx) && isFinite(py) && k === 0) {
                var base = null;
                try { base = slot.series[s].priceToCoordinate(0); } catch (err4) { base = null; }
                if (base != null && isFinite(base)) {
                  var half = 10;
                  try {
                    var left = chart.timeScale().logicalToCoordinate(i - 0.45);
                    var right = chart.timeScale().logicalToCoordinate(i + 0.45);
                    if (left != null && right != null && isFinite(left) && isFinite(right)) half = Math.max(10, Math.abs(right - left) / 2);
                  } catch (err5) { /* keep the default half width */ }
                  if (zone.x >= lx - half && zone.x <= lx + half) {
                    var top = Math.min(py, base);
                    var bot = Math.max(py, base);
                    var hd = tol + 1;
                    if (zone.y >= top - tol && zone.y <= bot + tol) {
                      hd = zone.y >= top && zone.y <= bot ? 0 : (zone.y < top ? top - zone.y : zone.y - bot);
                    }
                    consider(study.id, hd);
                  }
                }
              }
            }
            pts.push({ x: lx, y: py });
            if (!histogram && py != null && isFinite(py)) consider(study.id, Math.abs(zone.y - py));
          }
          if (histogram) continue;
          for (var a = 0; a < pts.length - 1; a++) {
            var p0 = pts[a];
            var p1 = pts[a + 1];
            if (p0.x == null || p1.x == null || p0.y == null || p1.y == null) continue;
            if (!isFinite(p0.x) || !isFinite(p1.x) || !isFinite(p0.y) || !isFinite(p1.y)) continue;
            var minX = Math.min(p0.x, p1.x);
            var maxX = Math.max(p0.x, p1.x);
            if (zone.x < minX - 2 || zone.x > maxX + 2) continue;
            var span = p1.x - p0.x;
            var t = Math.abs(span) < 0.001 ? 0 : (zone.x - p0.x) / span;
            if (t < 0) t = 0;
            if (t > 1) t = 1;
            consider(study.id, Math.abs(zone.y - (p0.y + t * (p1.y - p0.y))));
            consider(study.id, segDist(zone.x, zone.y, p0.x, p0.y, p1.x, p1.y));
          }
        }
      });
      return bestId;
    }

    function dropPane(kind) {
      var pane = panes[kind];
      if (!pane) return;
      if (maximized && maximized.id === kind) clearMaximize();
      try { pane.chart.remove(); } catch (err) { /* already gone */ }
      if (pane.el.parentNode) pane.el.parentNode.removeChild(pane.el);
      delete panes[kind];
      if (layoutState.custom && layoutState.custom.panes) delete layoutState.custom.panes[kind];
      if (layoutState.maximized && layoutState.maximized.key === kind) layoutState.maximized = null;
      layoutState.applied = "";
    }

    function replayLayoutActive() {
      return document.body.classList.contains("bt-mode-replay");
    }

    var paneHostWatch = null;
    var paneHostWatchEl = null;
    function watchPaneHost() {
      if (!window.ResizeObserver) return;
      var host = paneHost();
      if (!host || host === paneHostWatchEl) return;
      if (paneHostWatch) paneHostWatch.disconnect();
      paneHostWatchEl = host;
      paneHostWatch = new ResizeObserver(function () {
        if (layoutState.dragging || !replayLayoutActive()) return;
        if (maximized) resizeMaximizedNow();
        else layoutPanes();
      });
      paneHostWatch.observe(host);
    }

    function paneHost() {
      var plot = $("plot");
      var stack = $("pane-stack");
      if (!plot || !stack || !plot.parentNode || plot.parentNode !== stack.parentNode) return null;
      return plot.parentNode;
    }

    function visiblePaneEntries() {
      var list = [];
      var seen = {};
      (S.studies || []).forEach(function (study) {
        var key = paneKind(study);
        if (!key || seen[key] || !panes[key] || !panes[key].el) return;
        if (panes[key].el.hidden || panes[key].el.classList.contains("is-max-hidden")) return;
        seen[key] = true;
        list.push(panes[key]);
      });
      Object.keys(panes).forEach(function (key) {
        if (seen[key]) return;
        var pane = panes[key];
        if (!pane || !pane.el || pane.el.hidden || pane.el.classList.contains("is-max-hidden")) return;
        if (key === "pine" && !pinePaneOn) return;
        seen[key] = true;
        list.push(pane);
      });
      return list;
    }

    function mainFraction(count) {
      if (count <= 1) return 0.52;
      if (count === 2) return 0.44;
      if (count === 3) return 0.36;
      if (count === 4) return 0.32;
      if (count === 5) return 0.30;
      return 0.28;
    }

    var DESKTOP_PRICE_FRAC = 0.52;
    var DESKTOP_SUB_READABLE = 96;
    var DESKTOP_SHOW = 4;

    function desktopPaneParts(hostH, entries, divider) {
      var count = entries.length;
      var usable = Math.max(1, hostH - count * divider);
      var i;
      if (count < 5) {
        var mainShare = count <= 1 ? 0.62 : DESKTOP_PRICE_FRAC;
        var mainPx = Math.round(hostH * mainShare);
        if (mainPx > usable - count) mainPx = Math.max(1, usable - count);
        var budget = Math.max(count, usable - mainPx);
        var raw = [];
        for (i = 0; i < count; i++) raw.push(1);
        return { parts: [mainPx].concat(packTo(budget, raw)), scroll: false };
      }
      var show = Math.min(DESKTOP_SHOW, count);
      var sub = DESKTOP_SUB_READABLE;
      var view = show * sub + show * divider;
      var price = hostH - view;
      var minMain = Math.round(hostH * 0.50);
      if (price < minMain) {
        sub = Math.floor((hostH - minMain - show * divider) / show);
        if (sub < 72) sub = 72;
        view = show * sub + show * divider;
        price = hostH - view;
      }
      var subs = [];
      for (i = 0; i < count; i++) subs.push(sub);
      return { parts: [price].concat(subs), scroll: true };
    }

    function packTo(total, parts) {
      var floors = [];
      var used = 0;
      var i;
      for (i = 0; i < parts.length; i++) {
        var n = Math.floor(Number(parts[i]) + 1e-6);
        if (n < 1) n = 1;
        floors.push(n);
        used += n;
      }
      if (!floors.length) return floors;
      if (used > total) {
        while (used > total) {
          var big = 0;
          for (i = 1; i < floors.length; i++) if (floors[i] > floors[big]) big = i;
          if (floors[big] <= 1) break;
          floors[big] -= 1;
          used -= 1;
        }
        return floors;
      }
      var rem = total - used;
      var order = [];
      for (i = 0; i < parts.length; i++) order.push({ i: i, f: Number(parts[i]) - Math.floor(Number(parts[i])) });
      order.sort(function (a, b) { return b.f - a.f; });
      var k = 0;
      while (rem > 0) {
        floors[order[k % order.length].i] += 1;
        rem -= 1;
        k += 1;
      }
      return floors;
    }

    function autoParts(usable, count) {
      if (count <= 0) return [Math.max(1, usable)];
      var main = usable * mainFraction(count);
      var sub = (usable - main) / count;
      var parts = [main];
      var i;
      for (i = 0; i < count; i++) parts.push(sub);
      var minSum = PANE_MAIN_MIN + count * PANE_SUB_MIN;
      if (minSum <= usable + 0.01) {
        if (parts[0] < PANE_MAIN_MIN) parts[0] = PANE_MAIN_MIN;
        var deficit = 0;
        for (i = 1; i < parts.length; i++) if (parts[i] < PANE_SUB_MIN) deficit += PANE_SUB_MIN - parts[i];
        if (deficit > 0) {
          parts[0] = Math.max(PANE_MAIN_MIN, parts[0] - deficit);
          var subBudget = usable - parts[0];
          var base = subBudget / count;
          for (i = 1; i < parts.length; i++) parts[i] = base;
        } else {
          var rest = (usable - parts[0]) / count;
          for (i = 1; i < parts.length; i++) parts[i] = rest;
        }
      } else if (usable > 0) {
        var scale = usable / minSum;
        parts = [PANE_MAIN_MIN * scale];
        for (i = 0; i < count; i++) parts.push(PANE_SUB_MIN * scale);
      }
      return packTo(usable, parts);
    }

    function maxParts(usable, count, index) {
      var minMain = Math.min(PANE_MAIN_MIN, Math.max(40, Math.floor(usable * 0.16)));
      var minSub = Math.min(PANE_SUB_MIN, Math.max(28, Math.floor(usable * 0.08)));
      var mins = [minMain];
      var i;
      for (i = 0; i < count; i++) mins.push(minSub);
      var minSum = 0;
      for (i = 0; i < mins.length; i++) minSum += mins[i];
      if (!(usable > 0)) return [1];
      if (minSum > usable) {
        return packTo(usable, mins.map(function () { return usable / mins.length; }));
      }
      var parts = mins.slice();
      if (index < 0 || index >= parts.length) index = 0;
      parts[index] += usable - minSum;
      return packTo(usable, parts);
    }

    function customParts(usable, entries) {
      var custom = layoutState.custom;
      if (!custom) return autoParts(usable, entries.length);
      var weights = [custom.main > 0 ? custom.main : 1];
      entries.forEach(function (pane) {
        var w = custom.panes && custom.panes[pane.kind];
        weights.push(w > 0 ? w : 1);
      });
      var sum = 0;
      weights.forEach(function (w) { sum += w; });
      if (!(sum > 0)) return autoParts(usable, entries.length);
      return packTo(usable, weights.map(function (w) { return usable * w / sum; }));
    }

    function setFixedBox(el, px) {
      if (!el) return;
      var h = Math.max(1, Math.round(px));
      el.style.flex = "0 0 " + h + "px";
      el.style.height = h + "px";
      el.style.minHeight = "0px";
      el.style.maxHeight = h + "px";
    }

    function clearReplayPaneLayout() {
      var plot = $("plot");
      if (plot) {
        plot.style.height = "";
        plot.style.flex = "";
        plot.style.minHeight = "";
        plot.style.maxHeight = "";
      }
      var stack = $("pane-stack");
      if (stack) {
        stack.style.height = "";
        stack.style.flex = "";
        stack.style.minHeight = "";
        stack.style.maxHeight = "";
        stack.classList.remove("is-scroll");
        syncPaneScrollbar();
      }
      splitEls.forEach(function (el) {
        if (el.parentNode) el.parentNode.removeChild(el);
      });
      Object.keys(panes).forEach(function (key) {
        var el = panes[key] && panes[key].el;
        if (!el) return;
        el.style.height = "";
        el.style.flex = "";
        el.style.minHeight = "";
        el.style.maxHeight = "";
        el.classList.remove("is-compact");
      });
      layoutState.applied = "";
    }

    function resizeChartBox(chart, el, subPane) {
      if (!chart || !el) return;
      var w = el.clientWidth;
      var h = el.clientHeight;
      if (!(w > 0) || !(h > 0)) return;
      var opts = { width: w, height: h };
      if (subPane) {
        var mobileReplay = document.body.classList.contains("bt-mobile-replay");
        var compact = h < 78;
        var mobileFit = mobileReplay && h < 96;
        opts.layout = { fontSize: (compact || mobileFit) ? 10 : 12 };
        opts.rightPriceScale = {
          scaleMargins: mobileFit
            ? { top: 0.2, bottom: 0.16 }
            : (compact ? { top: 0.3, bottom: 0.28 } : { top: 0.18, bottom: 0.1 })
        };
        el.classList.toggle("is-compact", compact || mobileFit);
      }
      try { chart.applyOptions(opts); } catch (err) { /* chart gone */ }
      try { chart.resize(w, h); } catch (err2) { /* chart gone */ }
    }

    function ensureSplitCount(n) {
      while (splitEls.length < n) {
        var el = document.createElement("div");
        el.className = "bt-pane-split";
        el.setAttribute("role", "separator");
        el.setAttribute("aria-orientation", "horizontal");
        el.setAttribute("aria-label", "Resize panes");
        el.title = "Drag to resize. Double-click to maximize or restore.";
        el.tabIndex = 0;
        el.addEventListener("pointerdown", onSplitPointerDown);
        el.addEventListener("dblclick", onSplitDblClick);
        splitEls.push(el);
      }
    }

    function placeStack(entries, divider) {
      var stack = $("pane-stack");
      if (!stack) return;
      ensureSplitCount(entries.length);
      var splitH = divider == null ? PANE_DIVIDER : divider;
      var i;
      for (i = 0; i < entries.length; i++) {
        var split = splitEls[i];
        split.dataset.split = String(i);
        split.hidden = false;
        if (splitH > 0) setFixedBox(split, splitH);
        else {
          split.style.flex = "0 0 0px";
          split.style.height = "0px";
          split.style.minHeight = "0px";
          split.style.maxHeight = "0px";
        }
        stack.appendChild(split);
        stack.appendChild(entries[i].el);
        entries[i].el.hidden = false;
      }
      for (i = entries.length; i < splitEls.length; i++) {
        if (splitEls[i].parentNode) splitEls[i].parentNode.removeChild(splitEls[i]);
      }
    }

    function readFractions(entries) {
      var plot = $("plot");
      if (!plot) return null;
      var main = plot.getBoundingClientRect().height;
      var panesFrac = {};
      var sum = main;
      entries.forEach(function (pane) {
        var h = pane.el.getBoundingClientRect().height;
        panesFrac[pane.kind] = h;
        sum += h;
      });
      if (!(sum > 0)) return null;
      var out = { main: main / sum, panes: {} };
      Object.keys(panesFrac).forEach(function (id) { out.panes[id] = panesFrac[id] / sum; });
      return out;
    }

    function cloneFractions(custom) {
      if (!custom) return null;
      var panesFrac = {};
      Object.keys(custom.panes || {}).forEach(function (id) { panesFrac[id] = custom.panes[id]; });
      return { main: custom.main, panes: panesFrac };
    }

    function togglePaneMaximize(key) {
      if (!key) return;
      if (layoutState.maximized && layoutState.maximized.key === key) {
        layoutState.custom = layoutState.maximized.snapshot;
        layoutState.maximized = null;
      } else {
        layoutState.maximized = { key: key, snapshot: cloneFractions(layoutState.custom) };
        layoutState.custom = null;
      }
      layoutState.applied = "";
      layoutPanes();
    }

    function onSplitDblClick(event) {
      event.preventDefault();
      event.stopPropagation();
      var index = Number(event.currentTarget.getAttribute("data-split"));
      var entries = visiblePaneEntries();
      var pane = entries[index];
      if (!pane) return;
      togglePaneMaximize(pane.kind);
    }

    function beginSplitResize(split, event, touchHold, onDone) {
      function finish() {
        if (onDone) onDone();
      }
      var index = Number(split.getAttribute("data-split"));
      var entries = visiblePaneEntries();
      if (!entries.length || index < 0 || index >= entries.length) { finish(); return; }
      var aboveEl = index === 0 ? $("plot") : entries[index - 1].el;
      var belowEl = entries[index].el;
      if (!aboveEl || !belowEl) { finish(); return; }
      if (!touchHold) {
        event.preventDefault();
        event.stopPropagation();
      }
      var startY = event.clientY;
      var aboveH = aboveEl.getBoundingClientRect().height;
      var belowH = belowEl.getBoundingClientRect().height;
      var pair = aboveH + belowH;
      function dragFloor(preferred) {
        if (pair >= preferred * 2) return preferred;
        return Math.max(28, Math.min(preferred, Math.floor(pair * 0.28)));
      }
      var minAbove = dragFloor(index === 0 ? PANE_MAIN_MIN : PANE_SUB_MIN);
      var minBelow = dragFloor(PANE_SUB_MIN);
      if (minAbove + minBelow > pair - 8) {
        var floor = Math.max(1, Math.floor((pair - 8) / 2));
        minAbove = floor;
        minBelow = floor;
      }
      if (document.body.classList.contains("bt-mobile-replay")) {
        var mobileHost = paneHost();
        var mobileHostH = mobileHost ? Math.floor(mobileHost.clientHeight) : 0;
        if (index === 0 && mobileHostH > 0) {
          var priceFloor = Math.max(1, Math.ceil(mobileHostH * MOBILE_PRICE_FRAC));
          if (priceFloor < pair - 8) minAbove = priceFloor;
          if (minAbove + minBelow > pair - 4) minBelow = Math.max(8, pair - minAbove - 4);
        } else if (index > 0 && pair >= MOBILE_SUB_MIN * 2 + 4) {
          minAbove = MOBILE_SUB_MIN;
          minBelow = MOBILE_SUB_MIN;
        }
      }
      layoutState.dragging = true;
      split.classList.add("is-active");
      if (touchHold) {
        split.classList.add("is-grip");
        split.style.touchAction = "none";
      }
      document.body.classList.add("bt-pane-resize");
      if (split.setPointerCapture) {
        try { split.setPointerCapture(event.pointerId); } catch (err) { /* ignore */ }
      }
      function move(ev) {
        if (ev.cancelable) ev.preventDefault();
        var delta = ev.clientY - startY;
        var nextAbove = aboveH + delta;
        if (nextAbove < minAbove) nextAbove = minAbove;
        if (nextAbove > pair - minBelow) nextAbove = pair - minBelow;
        var nextBelow = pair - nextAbove;
        if (index === 0) {
          setFixedBox($("plot"), nextAbove);
          var host = paneHost();
          var hostH = host ? Math.floor(host.clientHeight) : 0;
          if (hostH > nextAbove) setFixedBox($("pane-stack"), hostH - Math.round(nextAbove));
        } else setFixedBox(entries[index - 1].el, nextAbove);
        setFixedBox(belowEl, nextBelow);
        if (index === 0) resizeChartBox(S.chart, $("chart"), false);
        else resizeChartBox(entries[index - 1].chart, entries[index - 1].el, true);
        resizeChartBox(entries[index].chart, entries[index].el, true);
        syncPaneScrollbar();
      }
      function end(ev) {
        split.removeEventListener("pointermove", move);
        split.removeEventListener("pointerup", end);
        split.removeEventListener("pointercancel", end);
        layoutState.dragging = false;
        split.classList.remove("is-active");
        split.classList.remove("is-grip");
        split.style.touchAction = "";
        document.body.classList.remove("bt-pane-resize");
        finish();
        var moved = ev && Math.abs(ev.clientY - startY) >= 3;
        if (moved) {
          layoutState.maximized = null;
          layoutState.custom = readFractions(visiblePaneEntries());
          layoutState.applied = "";
          layoutPanes();
          try { syncPaneRanges(); } catch (err2) { /* range sync is optional */ }
        }
      }
      split.addEventListener("pointermove", move);
      split.addEventListener("pointerup", end);
      split.addEventListener("pointercancel", end);
    }

    function cancelSplitHold(split, hold) {
      if (!hold || hold.done) return;
      hold.done = true;
      try { split.releasePointerCapture(hold.id); } catch (err) { /* capture already released */ }
      clearTimeout(hold.timer);
      split.removeEventListener("pointermove", hold.onMove);
      split.removeEventListener("pointerup", hold.onUp);
      split.removeEventListener("pointercancel", hold.onUp);
      split.removeEventListener("touchmove", hold.onTouchMove);
    }

    function armSplitHold(split, event) {
      try { split.setPointerCapture(event.pointerId); } catch (err) { /* the pointer may already be captured */ }
      var hold = {
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        done: false,
        armed: false,
        timer: 0
      };
      hold.onMove = function (ev) {
        if (hold.done || hold.armed || ev.pointerId !== hold.id) return;
        var dx = ev.clientX - hold.x;
        var dy = ev.clientY - hold.y;
        if (dx * dx + dy * dy > SPLIT_HOLD_SLOP * SPLIT_HOLD_SLOP) cancelSplitHold(split, hold);
      };
      hold.onUp = function (ev) {
        if (hold.done || ev.pointerId !== hold.id) return;
        if (!hold.armed) cancelSplitHold(split, hold);
      };
      hold.onTouchMove = function (ev) {
        if (!hold.armed) return;
        if (ev.cancelable) ev.preventDefault();
      };
      hold.timer = setTimeout(function () {
        if (hold.done || hold.armed) return;
        hold.armed = true;
        split.removeEventListener("pointermove", hold.onMove);
        split.removeEventListener("pointerup", hold.onUp);
        split.removeEventListener("pointercancel", hold.onUp);
        beginSplitResize(split, {
          clientX: event.clientX,
          clientY: event.clientY,
          pointerId: event.pointerId,
          button: event.button,
          pointerType: "touch"
        }, true, function () {
          split.removeEventListener("touchmove", hold.onTouchMove);
          hold.done = true;
        });
      }, SPLIT_HOLD_MS);
      split.addEventListener("pointermove", hold.onMove);
      split.addEventListener("pointerup", hold.onUp);
      split.addEventListener("pointercancel", hold.onUp);
      split.addEventListener("touchmove", hold.onTouchMove, { passive: false });
    }

    function onSplitPointerDown(event) {
      if (event.button != null && event.button !== 0) return;
      if (event.detail > 1) return;
      var split = event.currentTarget;
      if (!split) return;
      if (event.pointerType === "touch") {
        armSplitHold(split, event);
        return;
      }
      beginSplitResize(split, event, false);
    }

    function layoutNaturalPanes() {
      var stack = $("pane-stack");
      if (!stack || maximized) return;
      clearReplayPaneLayout();
      visiblePaneEntries().forEach(function (pane) {
        if (pane.el && pane.el.parentNode === stack) stack.appendChild(pane.el);
      });
      var any = false;
      Object.keys(panes).forEach(function (kind) {
        var pane = panes[kind];
        if (!pane || !pane.el) return;
        if (kind === "pine") pane.el.hidden = !pinePaneOn;
        if (pane.el.hidden) return;
        any = true;
        var w = pane.el.clientWidth || ($("plot") && $("plot").clientWidth) || 0;
        var h = pane.el.clientHeight || 132;
        if (w > 0 && h > 0) {
          try { pane.chart.applyOptions({ width: w, height: h }); } catch (err) { /* ignore */ }
          try { pane.chart.resize(w, h); } catch (err2) { /* ignore */ }
        }
      });
      stack.hidden = !any;
    }

    /* Phone replay keeps the price pane near 40% of the chart box.
       Up to four indicator panes split what is left and stay on screen.
       A fifth pane is what turns on vertical swipe scrolling. */
    function mobilePaneParts(hostH, entries, divider, maxIndex) {
      var count = entries.length;
      var usable = Math.max(1, hostH - count * divider);
      var maxMain = Math.max(1, usable - count);
      var mainPx = Math.min(maxMain, Math.max(1, Math.round(hostH * MOBILE_PRICE_FRAC)));
      var custom = layoutState.custom;
      if (custom && custom.main > 0 && !(maxIndex >= 0)) {
        mainPx = Math.round(custom.main * usable);
        if (mainPx < 1) mainPx = 1;
        if (mainPx > maxMain) mainPx = maxMain;
      }
      if (maxIndex === 0) {
        var expanded = usable - count * MOBILE_SUB_MIN;
        if (expanded > mainPx) mainPx = Math.min(maxMain, expanded);
      }
      var subBudget = usable - mainPx;
      if (subBudget < count) {
        mainPx = Math.max(1, usable - count);
        subBudget = usable - mainPx;
      }
      var subs = [];
      var i;
      var weights = [];
      if (maxIndex > 0) {
        for (i = 0; i < count; i++) weights.push(i === maxIndex - 1 ? 4 : 1);
      } else if (custom && custom.panes && !(maxIndex >= 0)) {
        for (i = 0; i < count; i++) {
          var w = custom.panes[entries[i].kind];
          weights.push(w > 0 ? w : 1);
        }
      } else {
        for (i = 0; i < count; i++) weights.push(1);
      }
      var sum = 0;
      weights.forEach(function (w) { sum += w; });
      var raw = weights.map(function (w) { return subBudget * w / (sum || 1); });
      subs = packTo(Math.max(count, Math.round(subBudget)), raw);
      var scroll = count >= 5 && subs.some(function (n) { return n < MOBILE_SUB_MIN; });
      if (scroll) {
        subs = [];
        var mainFrac = custom && custom.main > 0 ? custom.main : 0;
        for (i = 0; i < count; i++) {
          var px = MOBILE_SUB_MIN;
          if (maxIndex > 0 && i === maxIndex - 1) px = Math.max(MOBILE_SUB_MIN, Math.round(hostH * 0.35));
          else if (maxIndex < 0 && custom && custom.panes && mainFrac > 0) {
            var frac = Number(custom.panes[entries[i].kind]) || 0;
            if (frac > 0) px = Math.max(MOBILE_SUB_MIN, Math.round(frac / mainFrac * mainPx));
          }
          subs.push(px);
        }
      }
      return { parts: [mainPx].concat(subs), scroll: scroll };
    }

    function layoutPanes() {
      fitMobileReplayBar();
      if (layoutLock || layoutState.dragging || maximized) return;
      if (!replayLayoutActive()) {
        layoutNaturalPanes();
        return;
      }
      var host = paneHost();
      var stack = $("pane-stack");
      var plot = $("plot");
      if (!host || !stack || !plot) return;
      var hostH = Math.floor(host.clientHeight);
      if (!(hostH > 0)) return;
      layoutLock = true;
      try {
        var entries = visiblePaneEntries();
        var orderSig = entries.map(function (pane) { return pane.kind; }).join("|");
        var sig = entries.map(function (pane) { return pane.kind; }).sort().join("|");
        if (!entries.length) {
          var emptyKey = "0:" + hostH;
          if (layoutState.applied === emptyKey) return;
          stack.hidden = true;
          stack.classList.remove("is-scroll");
          clearReplayPaneLayout();
          layoutState.sig = "";
          layoutState.hostH = hostH;
          layoutState.custom = null;
          layoutState.maximized = null;
          layoutState.applied = emptyKey;
          resizeChartBox(S.chart, $("chart"), false);
          return;
        }
        if (sig !== layoutState.sig) {
          layoutState.custom = null;
          layoutState.maximized = null;
          layoutState.sig = sig;
        } else if (layoutState.hostH && Math.abs(hostH - layoutState.hostH) > 2) {
          layoutState.custom = null;
        }
        layoutState.hostH = hostH;
        var mobile = document.body.classList.contains("bt-mobile-replay");
        var divider = mobile ? 16 : PANE_DIVIDER;
        if (!mobile) {
          var minRows = entries.length + 1;
          if (hostH - entries.length * divider < minRows) {
            var room = hostH - minRows;
            divider = room > 0 ? Math.floor(room / entries.length) : 0;
          }
        }
        var dividerSum = entries.length * divider;
        var usable = hostH - dividerSum;
        if (!mobile && usable < 1) {
          divider = 0;
          dividerSum = 0;
          usable = Math.max(1, hostH);
        }
        var maxIndex = -1;
        if (layoutState.maximized) {
          if (layoutState.maximized.key === "main") maxIndex = 0;
          else {
            for (var m = 0; m < entries.length; m++) {
              if (entries[m].kind === layoutState.maximized.key) maxIndex = m + 1;
            }
          }
        }
        var scroll = false;
        var parts;
        if (mobile) {
          var laid = mobilePaneParts(hostH, entries, divider, maxIndex);
          parts = laid.parts;
          scroll = laid.scroll;
        } else if (maxIndex >= 0) {
          parts = maxParts(usable, entries.length, maxIndex);
        } else {
          var desk = desktopPaneParts(hostH, entries, divider);
          parts = desk.parts;
          scroll = desk.scroll;
        }
        var width = plot.clientWidth || host.clientWidth || 0;
        var key = hostH + ":" + width + ":" + orderSig + ":" + (scroll ? "s" : "f") + ":" + parts.join(",");
        if (key === layoutState.applied) return;
        layoutState.applied = key;
        layoutState.width = width;
        stack.hidden = false;
        stack.classList.toggle("is-scroll", scroll);
        placeStack(entries, divider);
        setFixedBox(plot, parts[0]);
        setFixedBox(stack, Math.max(1, hostH - parts[0]));
        var i;
        for (i = 0; i < entries.length; i++) setFixedBox(entries[i].el, parts[i + 1]);
        resizeChartBox(S.chart, $("chart"), false);
        for (i = 0; i < entries.length; i++) resizeChartBox(entries[i].chart, entries[i].el, true);
        if (mobile) {
          Object.keys(panes).forEach(function (key) {
            var pane = panes[key];
            if (!pane || !pane.chart) return;
            try {
              pane.chart.applyOptions({
                handleScroll: {
                  mouseWheel: true,
                  pressedMouseMove: true,
                  horzTouchDrag: false,
                  vertTouchDrag: false
                }
              });
            } catch (errTouch) { /* chart gone */ }
            suppressMobileCrosshair(pane.chart);
          });
          suppressMobileCrosshair(S.chart);
        }
      } finally {
        layoutLock = false;
        syncPaneScrollbar();
      }
    }

    function refreshPanes() {
      var stack = $("pane-stack");
      if (!stack) return;
      var any = false;
      Object.keys(panes).forEach(function (key) {
        var pane = panes[key];
        if (!pane || !pane.el) return;
        var alive = key === "pine" ? pinePaneOn : !!(pane.studyId && findStudy(pane.studyId));
        pane.el.hidden = !alive;
        if (alive && !pane.el.classList.contains("is-max-hidden")) any = true;
      });
      if (maximized && maximized.what === "plot") stack.hidden = true;
      else if (!any) stack.hidden = true;
      if (maximized) {
        if (maximized.what === "plot") {
          var chartEl = $("chart");
          if (S.chart && chartEl && chartEl.clientWidth > 0 && chartEl.clientHeight > 0) {
            try { S.chart.resize(chartEl.clientWidth, chartEl.clientHeight); } catch (errMax) { /* ignore */ }
          }
        }
        Object.keys(panes).forEach(function (key) {
          var pane = panes[key];
          if (!pane || !pane.el || pane.el.hidden || pane.el.classList.contains("is-max-hidden")) return;
          var w = pane.el.clientWidth || 0;
          var h = pane.el.clientHeight || pane.height || 108;
          if (w > 0 && h > 0 && pane.chart) pane.chart.resize(w, h);
        });
        resizeMaximizedNow();
        return;
      }
      if (!replayLayoutActive()) layoutNaturalPanes();
      else layoutPanes();
    }

    function makeSlot(study) {
      var look = theme();
      if (study.type === "tradingsessions" || study.type === "multiperiod" || study.type === "autotrend" || study.type === "autokey" || study.type === "bookmissed" || study.type === "moonphases" || study.type === "seasonality" || study.type === "performance" || study.type === "annualseasonals") {
        slots[study.id] = { type: study.type, chart: S.chart, series: [], owned: false };
        return;
      }
      if (study.type === "bbbars") {
        var options = { wickVisible: false, borderVisible: false, priceLineVisible: false, lastValueVisible: false };
        var ranges = S.chart.addCandlestickSeries(Object.assign({}, options, { upColor: "#4389d9", downColor: "#4389d9" }));
        var bodies = S.chart.addCandlestickSeries(Object.assign({}, options, { upColor: look.up, downColor: look.down }));
        slots[study.id] = { type: study.type, chart: S.chart, series: [ranges, bodies], owned: true };
        return;
      }
      if (study.type === "volume") {
        slots[study.id] = { type: "volume", chart: S.chart, series: [S.volume], owned: false };
        return;
      }
      if (study.type === "rsi") {
        var rsiPane = ensurePane(study.id, study);
        var rsiLine = createLine(rsiPane.chart, study.color, 2);
        rsiLine.applyOptions({
          autoscaleInfoProvider: function () {
            return { priceRange: { minValue: 0, maxValue: 100 } };
          }
        });
        rsiLine.createPriceLine({ price: 70, color: withAlpha(look.down, 0.7), lineWidth: 1, lineStyle: LightweightCharts.LineStyle.Dashed, axisLabelVisible: true, title: "" });
        rsiLine.createPriceLine({ price: 30, color: withAlpha(look.up, 0.7), lineWidth: 1, lineStyle: LightweightCharts.LineStyle.Dashed, axisLabelVisible: true, title: "" });
        rsiPane.crossSeries = rsiLine;
        slots[study.id] = {
          type: "rsi",
          chart: rsiPane.chart,
          series: [rsiLine],
          owned: true,
          pane: study.id,
          baseProvider: function () { return { priceRange: { minValue: 0, maxValue: 100 } }; }
        };
        return;
      }
      if (study.type === "macd") {
        var macdPane = ensurePane(study.id, study);
        var hist = macdPane.chart.addHistogramSeries({ priceLineVisible: false, lastValueVisible: false });
        var macdLine = createLine(macdPane.chart, study.color, 2);
        var signal = createLine(macdPane.chart, study.signalColor || "#9a6b12", 2);
        macdLine.createPriceLine({ price: 0, color: look.grid, lineWidth: 1, lineStyle: LightweightCharts.LineStyle.Solid, axisLabelVisible: false, title: "" });
        macdPane.crossSeries = macdLine;
        slots[study.id] = { type: "macd", chart: macdPane.chart, series: [hist, macdLine, signal], owned: true, pane: study.id };
        return;
      }
      if (study.type === "dmi") {
        var dmiPane = ensurePane(study.id, study);
        var plus = createLine(dmiPane.chart, study.color, 2);
        var minus = createLine(dmiPane.chart, study.color2 || look.down, 2);
        var adx = createLine(dmiPane.chart, study.color3 || "#9a6b12", 2);
        dmiPane.crossSeries = adx;
        slots[study.id] = { type: "dmi", chart: dmiPane.chart, series: [plus, minus, adx], owned: true, pane: study.id };
        return;
      }
      if (study.type === "kc" || study.type === "bb" || study.type === "donchian") {
        var upper = createLine(S.chart, study.color, 1);
        var mid = createLine(S.chart, study.color, 2);
        var lower = createLine(S.chart, study.color, 1);
        slots[study.id] = { type: study.type, chart: S.chart, series: [upper, mid, lower], owned: true };
        return;
      }
      if(study.type==="sessionHL"){
        slots[study.id]={type:study.type,chart:S.chart,series:[],owned:true};return;
      }

      var extra = extraStudy(study.type);
      var pane = extra && extra.pane ? ensurePane(study.id, study) : null;
      var chart = pane ? pane.chart : S.chart;
      var lines = extra && extra.plots && extra.plots.length
        ? study.plots.map(function (plot) {
          if (plot.histogram) return chart.addHistogramSeries({ color: plot.color, priceLineVisible: false });
          var line = createLine(chart, plot.color, plot.width);
          if (markerPlot(plot)) line.applyOptions({ lineVisible: false, pointMarkersVisible: true, pointMarkersRadius: 3 });
          if (study.type === "pivstandard" || study.type === "bookintraday") line.applyOptions({ lineType: 1 });
          return line;
        })
        : [createLine(chart, study.color, 2)];
      if (pane) pane.crossSeries = lines[0];
      slots[study.id] = { type: study.type, chart: chart, series: lines, owned: true, pane: pane ? study.id : null };
    }

    function destroySlot(id) {
      var slot = slots[id];
      if (!slot) return;
      if (slot.owned) {
        slot.series.forEach(function (series) {
          try { slot.chart.removeSeries(series); } catch (err) { /* ignore */ }
        });
      }
      if (slot.type === "volume" && S.volume) S.volume.setData([]);
      Object.keys(seriesFeed).forEach(function (key) {
        if (key.indexOf(id + ":") === 0) delete seriesFeed[key];
      });
      delete slots[id];
      if (!findStudy(id)) delete benchmarkData[id];
    }

    function plotOptions(plot, show) {
      var on = !!(show && (!plot || plot.visible !== false));
      var width = plot ? clampWidth(plot.width) : 2;
      var style = lineStyleValue(plot ? plot.style : "solid");
      return {
        color: plot && plot.color ? plot.color : "#0f5c56",
        lineWidth: width,
        lineStyle: style,
        lineVisible: on,
        visible: on,
        priceLineVisible: on && !!(plot && plot.priceLine),
        lastValueVisible: on && (!plot || plot.lastValue !== false),
        crosshairMarkerVisible: false
      };
    }

    function styleStudy(study) {
      var slot = slots[study.id];
      if (!slot) return;
      var show = studyShown(study);
      if (study.type === "volume") {
        if (S.volume) {
          try { S.volume.applyOptions({ visible: show, priceLineVisible: false, lastValueVisible: false }); } catch (err) { /* series gone */ }
        }
        return;
      }
      slot.series.forEach(function (series, idx) {
        var plot = study.plots ? study.plots[idx] : null;
        var plotShown = show && (study.type !== "vwap" || idx === 0 ||
          !![study.params.enableOne, study.params.enableTwo, study.params.enableThree][Math.floor((idx - 1) / 2)]);
        if (plot && plot.histogram) {
          var histOn = show && plot.visible !== false;
          try {
            series.applyOptions({
              visible: histOn,
              priceLineVisible: false,
              lastValueVisible: histOn && plot.lastValue !== false
            });
          } catch (err2) { /* series gone */ }
          return;
        }
        try {
          var options = plotOptions(plot, plotShown);
          if (markerPlot(plot)) {
            options.pointMarkersVisible = options.lineVisible;
            options.lineVisible = false;
          }
          series.applyOptions(options);
        } catch (err3) { /* series gone */ }
      });
    }

    function sync() {
      if (!S.chart) return;
      var keep = {};
      S.studies.forEach(function (study) {
        keep[study.id] = true;
        if (!slots[study.id]) makeSlot(study);
        styleStudy(study);
      });
      Object.keys(slots).forEach(function (id) {
        if (!keep[id]) destroySlot(id);
      });
      Object.keys(panes).forEach(function (key) {
        if (key === "pine" || key === "volume") return;
        if (!findStudy(key)) dropPane(key);
      });
      var liveMemo = {};
      S.studies.forEach(function (study) { liveMemo[studyKey(study)] = true; });
      Object.keys(studyMemo).forEach(function (key) {
        if (!liveMemo[key]) delete studyMemo[key];
      });
      refreshPanes();
      renderLegendStructure();
    }

    function closes(candles) {
      var out = new Array(candles.length);
      for (var i = 0; i < candles.length; i++) out[i] = candles[i].c;
      return out;
    }

    function viewOf(full, allLen, viewLen) {
      var offset = Math.max(0, allLen - viewLen);
      var out = new Array(viewLen);
      for (var i = 0; i < viewLen; i++) out[i] = full[offset + i];
      return out;
    }

    function shiftedRaw(values, index, offset) {
      var src = index - (offset | 0);
      if (!values || src < 0 || src >= values.length) return null;
      return values[src];
    }

    function overlayPoints(rows, values, pick, offset) {
      var data = [];
      var last = -1;
      for (var i = 0; i < rows.length; i++) {
        var raw = shiftedRaw(values, i, offset);
        var value = raw == null ? null : (pick ? pick(raw) : raw);
        if (value == null || !isFinite(value) || rows[i].time <= last) continue;
        last = rows[i].time;
        data.push({ time: rows[i].time, value: value });
      }
      return data;
    }

    function panePoints(rows, values, pick, offset) {
      var data = [];
      var last = -1;
      for (var i = 0; i < rows.length; i++) {
        var t = rows[i].time;
        if (!(t > last)) continue;
        last = t;
        var raw = shiftedRaw(values, i, offset);
        var value = raw == null ? null : (pick ? pick(raw) : raw);
        if (value == null || !isFinite(value)) data.push({ time: t });
        else data.push({ time: t, value: value });
      }
      return data;
    }

    function anchorPoints(rows) {
      var data = [];
      var last = -1;
      for (var i = 0; i < rows.length; i++) {
        var t = rows[i].time;
        if (!(t > last)) continue;
        last = t;
        data.push({ time: t, value: 0 });
      }
      return data;
    }

    function syncPaneAnchors(rows, incremental) {
      if (!rows || !rows.length) return;
      var last = rows[rows.length - 1];
      var point = { time: last.time, value: 0 };
      Object.keys(panes).forEach(function (key) {
        var pane = panes[key];
        if (!pane.anchor) return;
        if (incremental && pane.anchorN > 0 && pane.anchorTime != null && last.time >= pane.anchorTime) {
          try {
            pane.anchor.update(point);
            if (last.time !== pane.anchorTime) pane.anchorN += 1;
            pane.anchorTime = last.time;
            if (pane.el) pane.el.dataset.bars = String(pane.anchorN);
            return;
          } catch (err) { /* the anchor series needs a full upload */ }
        }
        var data = anchorPoints(rows);
        try { pane.anchor.setData(data); } catch (err2) { /* chart gone */ }
        pane.anchorN = data.length;
        pane.anchorTime = data.length ? data[data.length - 1].time : null;
        if (pane.el) pane.el.dataset.bars = String(pane.anchorN);
      });
    }

    function lastFinite(values) {
      if (!values) return null;
      for (var i = values.length - 1; i >= 0; i--) {
        var v = values[i];
        if (typeof v === "number" && isFinite(v)) return v;
        if (Array.isArray(v) && v.some(Number.isFinite)) return v;
      }
      return null;
    }

    var benchmarkData = Object.create(null);

    function paramsSignature(study) {
      var params = study.params || {};
      return JSON.stringify(Object.keys(params).sort().map(function (key) { return [key, params[key]]; }));
    }

    function studyKey(study) {
      var benchmark = benchmarkData[study.id];
      var usesTimeframe = study.type === "hv" || study.type === "autovwap" || study.type === "vwap";
      return [study.id, study.type, paramsSignature(study), S.vwapMode || "",
        usesTimeframe ? S.tf : "", benchmark ? benchmark.revision : 0].join("|");
    }

    function fullStudy(study, all) {
      var p = study.params || {};
      var srcName = p.source || defaultSource(study.type);
      if (study.type === "ema") return engine.ema(priceSeries(all, srcName), p.length || 20);
      if (study.type === "sma") return engine.sma(priceSeries(all, srcName), p.length || 20);
      if (study.type === "kc") {
        var length = p.length || 20;
        var atrLen = p.atr || 10;
        var mult = p.mult == null ? 2 : p.mult;
        if (srcName === "close") return engine.keltner(all, length, atrLen, mult);
        var mid = engine.ema(priceSeries(all, srcName), length);
        var range = engine.atr(all, atrLen);
        var out = new Array(all.length);
        for (var i = 0; i < all.length; i++) {
          if (mid[i] == null || range[i] == null) out[i] = null;
          else out[i] = { mid: mid[i], upper: mid[i] + mult * range[i], lower: mid[i] - mult * range[i] };
        }
        return out;
      }
      if (study.type === "bb") return engine.bollinger(priceSeries(all, srcName), p.length || 20, p.mult == null ? 2 : p.mult);
      if (study.type === "rsi") return engine.rsi(priceSeries(all, srcName), p.length || 14);
      if (study.type === "macd") return engine.macd(priceSeries(all, srcName), p.fast || 12, p.slow || 26, p.signal || 9);
      if (study.type === "dmi") return engine.dmi(all, p.length || 14, p.smooth || 14);
      return null;
    }

    function windowStudy(study, all) {
      var p = study.params || {};
      var period = Math.max(p.length || 0, p.slow || 0, p.atr || 0, p.smooth || 0, p.fast || 0, 20);
      var keep = Math.max(1800, period * 8);
      if (!all || all.length <= keep) return fullStudy(study, all);
      var start = all.length - keep;
      var tail = fullStudy(study, all.slice(start));
      var values = new Array(all.length);
      if (tail) {
        for (var i = 0; i < tail.length; i++) values[start + i] = tail[i];
      }
      return values;
    }

    function candleSig(bar) {
      if (!bar) return "";
      return String(bar.t) + ":" + bar.o + ":" + bar.h + ":" + bar.l + ":" + bar.c + ":" + (bar.v == null ? bar.volume : bar.v);
    }

    function candleOrigin(all) {
      if (!all || !all.length) return "empty";
      var first = all[0];
      return String(first.t) + ":" + (first.from == null ? "" : first.from);
    }

    function takeStudy(study, all, incremental) {
      if (!all) all = [];
      var key = studyKey(study);
      var hit = studyMemo[key];
      var n = all.length;
      var origin = candleOrigin(all);
      var tail = n ? candleSig(all[n - 1]) : "";
      if (hit && hit.runner && hit.origin === origin && hit.n === n && hit.tail === tail) return hit.values;
      if (incremental && hit && hit.runner && hit.origin === origin && n >= hit.n && hit.n > 0) {
        if (n === hit.n) hit.values[n - 1] = hit.runner.replaceLast(all[n - 1]);
        else {
          if (candleSig(all[hit.n - 1]) !== hit.tail) hit.values[hit.n - 1] = hit.runner.replaceLast(all[hit.n - 1]);
          for (var i = hit.n; i < n; i++) hit.values.push(hit.runner.push(all[i]));
        }
        hit.n = n;
        hit.t = n ? all[n - 1].t : 0;
        hit.tail = tail;
        hit.state = lastFinite(hit.values);
        return hit.values;
      }
      var params = study.params || {};
      if (study.type === "hv" || study.type === "autovwap") {
        var tf = engine.TIMEFRAMES.find(function (item) { return item.id === S.tf; });
        params = Object.assign({}, params, { barDays: tf ? tf.ms / 86400000 : 1 });
      }
      if (study.type === "correlation" && benchmarkData[study.id]) {
        params = Object.assign({}, params, { benchmark: benchmarkData[study.id].closes });
      }
      var runner = engine && engine.makeIndicator ? engine.makeIndicator(study.type, params) : null;
      var values;
      var generation = ((hit && hit.generation) || 0) + 1;
      if (runner) {
        values = new Array(n);
        for (var j = 0; j < n; j++) values[j] = runner.push(all[j]);
      } else {
        var heavy = study.type !== "ema" && study.type !== "sma";
        values = (incremental && heavy && n > 1800 ? windowStudy(study, all) : fullStudy(study, all)) || [];
      }
      studyMemo[key] = {
        values: values,
        runner: runner,
        n: n,
        t: n ? all[n - 1].t : 0,
        origin: origin,
        tail: tail,
        generation: generation,
        state: lastFinite(values),
        sum: null
      };
      return values;
    }

    function takeVwap(view, study) {
      var p = study.params;
      var raw = S.bars || [];
      var mode = S.vwapMode || "globex";
      var chartFrame = engine.TIMEFRAMES.find(function (item) { return item.id === S.tf; });
      var explicitFrame = p.calcFrame ? engine.TIMEFRAMES[p.calcFrame - 1] : null;
      var baseMs = raw.length > 1 ? Math.min(60000, Math.max(1, raw[1].t - raw[0].t)) : 60000;
      var tfMs = Math.max(baseMs, (explicitFrame || chartFrame || {}).ms || 60000);
      var wait = !!(explicitFrame && p.waitCloses && (!chartFrame || tfMs > chartFrame.ms));
      var key = studyKey(study);
      var prev = studyMemo[key];
      var barEnd = view.length ? Math.min(view[view.length - 1].to, raw.length - 1) : -1;
      var from = view.length ? view[0].from : null;
      if (from == null || !(barEnd >= 0) || !raw[from]) return { values: [], generation: 0 };
      function anchorKey(t) { return engine.vwapAnchorKey(t, p.anchor || 6, mode); }
      var hit = prev;
      if (!hit || hit.raw !== raw || from < hit.from || barEnd < hit.end) {
        var anchor = anchorKey(raw[from].t);
        var low = 0;
        var high = from;
        while (low < high) {
          var mid = Math.floor((low + high) / 2);
          if (anchorKey(raw[mid].t) === anchor) high = mid;
          else low = mid + 1;
        }
        hit = { raw: raw, from: from, end: low - 1, values: new Map(),
          runner: engine.makeIndicator("autovwap", Object.assign({}, p, { sessionMode: mode, anchor: p.anchor || 6 })),
          generation: prev ? prev.generation + 1 : 1, current: null, value: null, closed: null };
        studyMemo[key] = hit;
      }
      var ends = new Set(view.map(function (bar) { return bar.to; }));
      for (var i = hit.end + 1; i <= barEnd; i++) {
        var row = raw[i];
        var bucket = Math.floor(row.t / tfMs) * tfMs;
        var group = anchorKey(row.t);
        var last = hit.current;
        if (!last || last.bucket !== bucket || last.group !== group) {
          hit.closed = last && last.group === group ? hit.value : null;
          hit.current = { t: Math.max(bucket, row.t), bucket: bucket, group: group,
            o: row.o, h: row.h, l: row.l, c: row.c, v: row.v || 0 };
          hit.value = hit.runner.push(hit.current);
        } else {
          last.h = Math.max(last.h, row.h);
          last.l = Math.min(last.l, row.l);
          last.c = row.c;
          last.v += row.v || 0;
          hit.value = hit.runner.replaceLast(last);
        }
        if (ends.has(i)) hit.values.set(i, wait && row.t + baseMs < bucket + tfMs ? hit.closed : hit.value);
      }
      hit.end = barEnd;
      if (from > hit.from) {
        hit.values.forEach(function (_, index) { if (index < from) hit.values.delete(index); });
        hit.from = from;
      }
      return { values: view.map(function (bar) { return hit.values.get(bar.to) || null; }), generation: hit.generation };
    }

    function writeSeries(series, data, incremental) {
      if (!series) return;
      var points = data || [];
      if (incremental && points.length) {
        try {
          series.update(points[points.length - 1]);
          return;
        } catch (err) { /* series is empty or the time went backwards */ }
      }
      try { series.setData(points); } catch (err2) { /* keep the previous frame */ }
    }

    function tailPoints(rows, values, offset, pick, colorOf) {
      var out = [];
      if (!rows || !rows.length) return out;
      var start = Math.max(0, rows.length - 4);
      var last = -1;
      for (var i = start; i < rows.length; i++) {
        var t = rows[i].time;
        if (!(t > last)) continue;
        last = t;
        var raw = shiftedRaw(values, i, offset);
        var value = raw == null ? null : (pick ? pick(raw) : raw);
        if (colorOf) {
          if (value == null || !isFinite(value)) out.push({ time: t });
          else {
            var point = { time: t, value: value };
            var color = colorOf(value, raw);
            if (color) point.color = color;
            out.push(point);
          }
        } else if (value != null && isFinite(value)) out.push({ time: t, value: value });
      }
      return out;
    }

    function commitSeries(id, idx, series, incremental, generation, points, build) {
      if (!series) return;
      var key = id + ":" + idx;
      var stamp = seriesFeed[key];
      var same = stamp && stamp.gen === generation;
      if (incremental && same && stamp.n > 0 && points && points.length && stamp.time != null) {
        var start = 0;
        while (start < points.length && points[start] && points[start].time < stamp.time) start++;
        if (start < points.length) {
          var n = stamp.n;
          var time = stamp.time;
          var ok = true;
          for (var i = start; i < points.length; i++) {
            var point = points[i];
            if (!point || point.time == null || point.time < time) { ok = false; break; }
            try {
              series.update(point);
              if (point.time !== time) n += 1;
              time = point.time;
            } catch (err) { ok = false; break; }
          }
          if (ok) {
            seriesFeed[key] = { gen: generation, n: n, time: time };
            return;
          }
        }
      }
      if (incremental && same && (!points || !points.length)) return;
      var data = build() || [];
      try { series.setData(data); } catch (err2) { /* keep the previous frame */ }
      var last = data.length ? data[data.length - 1] : null;
      seriesFeed[key] = { gen: generation, n: data.length, time: last ? last.time : null };
    }

    function autoSwingStudy(type) {
      return type === "autofib" || type === "fibext" || type === "pitchfork";
    }

    function paintAutoSwing(study, pivots, view, rows) {
      var slot = slots[study.id];
      if (!pivots || !studyShown(study) || rows.length < 2) {
        slot.series.forEach(function (series) { series.setData([]); });
        return;
      }
      var indexes = pivots.map(function (point) {
        for (var i = 0; i < view.length; i++) {
          if (view[i].t >= point.time) return i;
        }
        return rows.length - 1;
      });
      var end = rows.length - 1;
      if (study.type === "pitchfork") {
        var a = pivots[0].price, b = pivots[1].price, c = pivots[2].price;
        var ax = indexes[0], bx = indexes[1], cx = indexes[2];
        var midpointX = (bx + cx) / 2;
        var midpointY = (b + c) / 2;
        var originX = ax;
        var originY = a;
        if (study.params.pitchType === 1) originY = (a + b) / 2;
        if (study.params.pitchType === 2) {
          originX = (ax + bx) / 2;
          originY = (a + b) / 2;
        }
        if (study.params.pitchType === 3) {
          originX = bx;
          originY = b;
          midpointX = cx;
          midpointY = c;
        }
        var slope = midpointX === originX ? 0 : (midpointY - originY) / (midpointX - originX);
        var through = [[bx, b], [originX, originY], [cx, c]];
        through.sort(function (aPoint, bPoint) {
          return (bPoint[1] - slope * bPoint[0]) - (aPoint[1] - slope * aPoint[0]);
        });
        slot.series.forEach(function (series, i) {
          var start = Math.floor(through[i][0]);
          var data = end > start && study.plots[i].visible !== false ? [
            { time: rows[start].time, value: through[i][1] + slope * (start - through[i][0]) },
            { time: rows[end].time, value: through[i][1] + slope * (end - through[i][0]) }
          ] : [];
          series.setData(data);
        });
        return;
      }
      var last = pivots.length - 1;
      var endPivot = pivots[last].price;
      var base = study.type === "autofib" ? endPivot : pivots[last - 1].price;
      var origin = study.type === "autofib" ? pivots[last - 1].price : pivots[last - 2].price;
      var delta = study.type === "autofib" ? origin - base : base - origin;
      if (study.params.reverse) {
        if (study.type === "autofib") endPivot = origin;
        delta = -delta;
      }
      slot.series.forEach(function (series, i) {
        var start = indexes[study.type === "autofib" ? last - 1 : last];
        var level = endPivot + delta * Number(study.plots[i].label);
        series.setData(end > start && study.plots[i].visible !== false ? [
          { time: rows[start].time, value: level },
          { time: rows[end].time, value: level }
        ] : []);
      });
    }

    function paintLinearRegression(study, rows) {
      var slot = slots[study.id];
      var length = Math.max(2, Math.min(400, Math.round(Number(study.params.length)) || 100));
      if (!studyShown(study) || rows.length < length) {
        slot.series.forEach(function (series) { series.setData([]); });
        return;
      }
      var source = study.params.source || "close";
      var windowRows = rows.slice(-length);
      var prices = windowRows.map(function (row) { return barPrice(row, source); });
      if (!prices.every(Number.isFinite)) {
        slot.series.forEach(function (series) { series.setData([]); });
        return;
      }
      var mean = prices.reduce(function (sum, price) { return sum + price; }, 0) / length;
      var center = (length - 1) / 2;
      var covariance = 0;
      var variance = 0;
      prices.forEach(function (price, i) {
        var x = i - center;
        covariance += x * (price - mean);
        variance += x * x;
      });
      var slope = covariance / variance;
      var squareError = prices.reduce(function (sum, price, i) {
        return sum + Math.pow(price - mean - slope * (i - center), 2);
      }, 0);
      var deviation = Math.sqrt(squareError / (length - 1));
      var adjustments = [deviation * study.params.mult, 0, -deviation * study.params.lowerMult];
      slot.series.forEach(function (series, i) {
        var adjust = adjustments[i];
        series.setData(study.plots[i].visible === false ? [] : [
          { time: windowRows[0].time, value: mean - slope * center + adjust },
          { time: windowRows[length - 1].time, value: mean + slope * center + adjust }
        ]);
      });
    }

    function paintBollingerBars(study, rows, live) {
      var slot = slots[study.id];
      var shown = studyShown(study) && study.plots[0].visible !== false;
      var look = theme();
      var full = [];
      var bodies = [];
      var previous = -Infinity;
      var incremental = live && slot.lastTime != null && rows.length > 0 && rows[rows.length - 1].time >= slot.lastTime;
      for (var i = incremental ? Math.max(0, rows.length - 4) : 0; shown && i < rows.length; i++) {
        var row = rows[i];
        if (row.time <= previous) continue;
        previous = row.time;
        full.push({ time: row.time, open: row.low, high: row.high, low: row.low, close: row.high });
        bodies.push({ time: row.time, open: row.open, high: row.high, low: row.low, close: row.close,
          color: row.close >= row.open ? look.up : look.down });
      }
      if (!incremental || !shown) {
        slot.series[0].setData(full);
        slot.series[1].setData(bodies);
      } else {
        full.forEach(function (point, i) {
          if (point.time < slot.lastTime) return;
          slot.series[0].update(point);
          slot.series[1].update(bodies[i]);
        });
      }
      slot.lastTime = full.length ? full[full.length - 1].time : null;
    }

    function refreshVisibleAverage(study, rows) {
      var slot = slots[study.id];
      if (!slot || !rows || !rows.length) return;
      var range = S.chart.timeScale().getVisibleRange();
      if (!range || typeof range.from !== "number" || typeof range.to !== "number") return;
      var plot = study.plots[0];
      var source = study.params.source || "close";
      var first = -1;
      var last = -1;
      var sum = 0;
      var count = 0;
      for (var i = 0; i < rows.length; i++) {
        if (rows[i].time < range.from || rows[i].time > range.to) continue;
        var price = barPrice(rows[i], source);
        if (!Number.isFinite(price)) continue;
        if (first < 0) first = i;
        last = i;
        count++;
        sum += price;
      }
      var average = count > 0 ? sum / count : null;
      var points = [];
      var values = new Array(rows.length);
      if (average != null && studyShown(study) && plot.visible !== false) {
        for (var j = first; j <= last; j++) values[j] = average;
        points.push({ time: rows[first].time, value: average });
        if (last > first) points.push({ time: rows[last].time, value: average });
      }
      S.studyCache[study.id] = values;
      lockRanges();
      try { slot.series[0].setData(points); } finally { unlockRanges(); }
    }

    function paintStudies(all, view, rows, incremental, flags) {
      if (!S.candle) return;
      incremental = !!incremental;
      flags = flags || {};
      var plan = flags.plan || pendingStudyPlan;
      pendingStudyPlan = null;
      var look = theme();
      S.studyCache = {};
      S.bandFills = [];
      var volumeOn = false;
      var volKey = windowSeriesKey(rows || []);
      var heldRange = null;
      try { heldRange = S.chart && S.chart.timeScale().getVisibleLogicalRange(); } catch (errHold) { heldRange = null; }
      var paintErr = null;
      lockRanges();
      try {
      syncPaneAnchors(rows, incremental);
      S.studies.forEach(function (study) {
        var slot = slots[study.id];
        if (!slot) return;
        var show = studyShown(study);
        var p = study.params || {};
        var off = p.offset || 0;
        var live = incremental && !off;
        var dataLive = live && (!plan || plan[study.id] !== "style");
        var action = plan ? plan[study.id] : "";
        if (study.type === "volume") {
          volumeOn = show;
          S.studyCache[study.id] = rows;
          if (!show) {
            if (volumeStamp !== "off") {
              S.volume.setData([]);
              volumeStamp = "off";
            }
            return;
          }
          var upPlot = plotById(study, "up");
          var downPlot = plotById(study, "down");
          var volAlpha = study.fillOpacity == null ? 0.45 : study.fillOpacity;
          var up = withAlpha((upPlot && upPlot.color) || study.color || look.up, volAlpha);
          var down = withAlpha((downPlot && downPlot.color) || study.color2 || look.down, volAlpha);
          var upOn = !upPlot || upPlot.visible !== false;
          var downOn = !downPlot || downPlot.visible !== false;
          var volStamp = volKey + "|" + up + "|" + down + "|" + off + "|" + (upOn ? 1 : 0) + (downOn ? 1 : 0);
          if ((flags.skipVolume || action === "keep") && volumeStamp === volStamp) return;
          if (live && rows.length && action !== "style" && !off && upOn && downOn) {
            var volRow = rows[rows.length - 1];
            try {
              S.volume.update({
                time: volRow.time,
                value: volRow.volume,
                color: volRow.close >= volRow.open ? up : down
              });
              volumeStamp = volStamp;
              return;
            } catch (errVol) { /* series is empty; upload the window */ }
          }
          var volPoints = (!off && upOn && downOn) ? volumePoints(rows, up, down) : volumeShifted(rows, up, down, off, upOn, downOn);
          writeSeries(S.volume, volPoints, live && !off && upOn && downOn);
          volumeStamp = volStamp;
          return;
        }
        if(study.type==="sessionHL"){
          var key=JSON.stringify(p);
          if(slot.bars!==S.bars || slot.cursor!==S.cursor || slot.settings!==key){
            slot.bars=S.bars;slot.cursor=S.cursor;slot.settings=key;
            slot.levels=sessionRange(S.bars,S.cursor,p,deps.time);
          }
          slot.view=view;slot.rows=rows;return;
        }

        if (study.type === "autokey") {
          slot.keyLevels = show ? computeKeyLevels(study) : [];
          return;
        }
        if (study.type === "autotrend") {
          slot.trendlines = show ? automaticTrendlines(study, view, rows) : [];
          return;
        }
        if (study.type === "tradingsessions" || study.type === "multiperiod") {
          slot.boxes = show ? periodBoxes(study, view, rows) : [];
          return;
        }
        if (study.type === "linreg") {
          paintLinearRegression(study, rows);
          return;
        }
        if (study.type === "bbbars") {
          paintBollingerBars(study, rows, dataLive);
          return;
        }
        if (study.type === "visibleavg") {
          refreshVisibleAverage(study, rows);
          return;
        }
        if (study.type === "vwap") {
          var vwap = takeVwap(view, study);
          var vwapValues = vwap.values;
          S.studyCache[study.id] = vwapValues;
          var enabled = [p.enableOne, p.enableTwo, p.enableThree];
          slot.series.forEach(function (series, index) {
            var plot = study.plots[index];
            var on = show && plot.visible !== false && (!index || enabled[Math.floor((index - 1) / 2)]);
            function pick(point) { return point ? point[index] : null; }
            commitSeries(study.id, index, series, dataLive && on, vwap.generation,
              on ? tailPoints(rows, vwapValues, off, pick, null) : null, function () {
                return on ? panePoints(rows, vwapValues, pick, off) : [];
              });
          });
          [p.fillOne, p.fillTwo, p.fillThree].forEach(function (fillOn, band) {
            if (!show || !enabled[band] || !fillOn || !(study.fillOpacity > 0)) return;
            var upper = 2 * band + 1;
            var fill = null;
            for (var i = 0; i < view.length; i++) {
              var vals = shiftedRaw(vwapValues, i, off);
              if (!vals || vals[upper] == null) continue;
              if (!fill || fill.anchor !== vals.anchor) {
                fill = { anchor: vals.anchor, color: study.plots[upper].color, opacity: study.fillOpacity,
                  times: [], upper: [], lower: [] };
                S.bandFills.push(fill);
              }
              fill.times.push(view[i].t);
              fill.upper.push(vals[upper]);
              fill.lower.push(vals[upper + 1]);
            }
          });
          return;
        }
        if (action === "keep") {
          var kept = studyMemo[studyKey(study)];
          var keptN = all ? all.length : 0;
          if (kept && kept.n === keptN && kept.tail && kept.tail === candleSig(all[keptN - 1])) {
            S.studyCache[study.id] = viewOf(kept.values || [], keptN, view.length);
            if (show && bandMemo[study.id]) S.bandFills.push(bandMemo[study.id]);
            return;
          }
        } else if (action === "style") {
          styleStudy(study);
          var styled = studyMemo[studyKey(study)];
          if (styled) S.studyCache[study.id] = viewOf(styled.values, all ? all.length : 0, view.length);
          if (bandMemo[study.id]) {
            bandMemo[study.id].color = study.color;
            bandMemo[study.id].opacity = study.fillOpacity;
            if (show) S.bandFills.push(bandMemo[study.id]);
          }
          if (study.type !== "volume" && study.type !== "macd") return;
        }
        var values = viewOf(takeStudy(study, all, live), all.length, view.length);
        S.studyCache[study.id] = values || [];
        if (!values) return;
        var gen = (studyMemo[studyKey(study)] || {}).generation || 0;
        if (study.type === "bookmissed") {
          var pending = values[values.length - 1];
          slot.keyLevels = show && pending ? pending.levels.map(function (level) { return { t: level.t, price: level.price, plot: 0 }; }) : [];
          return;
        }
        if (study.type === "moonphases" || study.type === "seasonality" || study.type === "performance" || study.type === "annualseasonals") {
          slot.context = show ? { values: values, rows: rows } : null;
          return;
        }
        if (study.type === "autovwap") {
          var lastAnchor = values.length ? values[values.length - 1] : null;
          var anchorTime = lastAnchor ? lastAnchor.anchor : null;
          var resetKey = String(anchorTime);
          slot.series.forEach(function (series, i) {
            var visible = show && study.plots[i].visible !== false;
            var pickAnchored = function (point) {
              return point && point.anchor === anchorTime ? point[i] : null;
            };
            commitSeries(study.id, i, series, dataLive && visible && slot.anchorKey === resetKey, gen,
              visible ? tailPoints(rows, values, off, pickAnchored, null) : null, function () {
                return visible ? overlayPoints(rows, values, pickAnchored, off) : [];
              });
          });
          slot.anchorKey = resetKey;
          return;
        }
        if (autoSwingStudy(study.type)) {
          paintAutoSwing(study, values[values.length - 1], view, rows);
          return;
        }
        if (study.type === "zigzag") {
          var pivots = [];
          if (show && study.plots[0].visible !== false) {
            var timestamps = new Map();
            for (var zi = 0; zi < rows.length; zi++) {
              var visible = view[zi];
              if (visible) timestamps.set(visible.t, rows[zi].time);
            }
            var history = studyMemo[studyKey(study)].values || [];
            history.forEach(function (event) {
              if (!event) return;
              var t = timestamps.get(event.point.time);
              if (t == null) return;
              var point = { time: t, value: event.point.price };
              if (event.replace && pivots.length) pivots[pivots.length - 1] = point;
              else pivots.push(point);
            });
          }
          slot.series[0].setData(pivots);
          return;
        }
        if (study.type === "kc" || study.type === "bb" || study.type === "donchian") {
          var upperPlot = plotById(study, "upper");
          var basisPlot = plotById(study, "basis");
          var lowerPlot = plotById(study, "lower");
          var upperOn = show && (!upperPlot || upperPlot.visible !== false);
          var basisOn = show && (!basisPlot || basisPlot.visible !== false);
          var lowerOn = show && (!lowerPlot || lowerPlot.visible !== false);
          commitSeries(study.id, 0, slot.series[0], dataLive && upperOn, gen, upperOn ? tailPoints(rows, values, off, function (v) { return v && v.upper; }, null) : null, function () {
            return upperOn ? overlayPoints(rows, values, function (v) { return v && v.upper; }, off) : [];
          });
          commitSeries(study.id, 1, slot.series[1], dataLive && basisOn, gen, basisOn ? tailPoints(rows, values, off, function (v) { return v && v.mid; }, null) : null, function () {
            return basisOn ? overlayPoints(rows, values, function (v) { return v && v.mid; }, off) : [];
          });
          commitSeries(study.id, 2, slot.series[2], dataLive && lowerOn, gen, lowerOn ? tailPoints(rows, values, off, function (v) { return v && v.lower; }, null) : null, function () {
            return lowerOn ? overlayPoints(rows, values, function (v) { return v && v.lower; }, off) : [];
          });
          if (show && study.fillOpacity > 0) {
            var times = [];
            var upper = [];
            var lower = [];
            for (var i = 0; i < view.length; i++) {
              var band = shiftedRaw(values, i, off);
              if (!band) continue;
              times.push(view[i].t);
              upper.push(band.upper);
              lower.push(band.lower);
            }
            var fill = { color: (basisPlot && basisPlot.color) || study.color, opacity: study.fillOpacity, times: times, upper: upper, lower: lower };
            bandMemo[study.id] = fill;
            S.bandFills.push(fill);
          }
          return;
        }
        if (study.type === "rsi") {
          var rsiPlot = plotById(study, "line");
          var rsiOn = show && (!rsiPlot || rsiPlot.visible !== false);
          commitSeries(study.id, 0, slot.series[0], dataLive && rsiOn, gen, rsiOn ? tailPoints(rows, values, off, null, function () { return ""; }) : null, function () {
            return rsiOn ? panePoints(rows, values, null, off) : [];
          });
          return;
        }
        if (study.type === "macd") {
          var histPlot = plotById(study, "hist");
          var macdPlot = plotById(study, "macd");
          var signalPlot = plotById(study, "signal");
          var histAlpha = study.fillOpacity == null ? 0.75 : study.fillOpacity;
          var histUp = withAlpha((histPlot && histPlot.color) || look.up, histAlpha);
          var histDown = withAlpha((histPlot && histPlot.colorDown) || look.down, histAlpha);
          var histOn = show && (!histPlot || histPlot.visible !== false);
          var macdOn = show && (!macdPlot || macdPlot.visible !== false);
          var signalOn = show && (!signalPlot || signalPlot.visible !== false);
          function histColor(value) { return value >= 0 ? histUp : histDown; }
          commitSeries(study.id, 0, slot.series[0], dataLive && histOn, gen, histOn ? tailPoints(rows, values, off, function (v) { return v && v.hist; }, histColor) : null, function () {
            if (!histOn) return [];
            var hist = [];
            var last = -1;
            for (var h = 0; h < rows.length; h++) {
              if (rows[h].time <= last) continue;
              last = rows[h].time;
              var point = shiftedRaw(values, h, off);
              if (!point || point.hist == null || !isFinite(point.hist)) hist.push({ time: rows[h].time });
              else hist.push({ time: rows[h].time, value: point.hist, color: histColor(point.hist) });
            }
            return hist;
          });
          commitSeries(study.id, 1, slot.series[1], dataLive && macdOn, gen, macdOn ? tailPoints(rows, values, off, function (v) { return v && v.macd; }, function () { return ""; }) : null, function () {
            return macdOn ? panePoints(rows, values, function (v) { return v && v.macd; }, off) : [];
          });
          commitSeries(study.id, 2, slot.series[2], dataLive && signalOn, gen, signalOn ? tailPoints(rows, values, off, function (v) { return v && v.signal; }, function () { return ""; }) : null, function () {
            return signalOn ? panePoints(rows, values, function (v) { return v && v.signal; }, off) : [];
          });
          return;
        }
        if (study.type === "dmi") {
          var plusPlot = plotById(study, "plus");
          var minusPlot = plotById(study, "minus");
          var adxPlot = plotById(study, "adx");
          var plusOn = show && (!plusPlot || plusPlot.visible !== false);
          var minusOn = show && (!minusPlot || minusPlot.visible !== false);
          var adxOn = show && (!adxPlot || adxPlot.visible !== false);
          commitSeries(study.id, 0, slot.series[0], dataLive && plusOn, gen, plusOn ? tailPoints(rows, values, off, function (v) { return v && v.plus; }, function () { return ""; }) : null, function () {
            return plusOn ? panePoints(rows, values, function (v) { return v && v.plus; }, off) : [];
          });
          commitSeries(study.id, 1, slot.series[1], dataLive && minusOn, gen, minusOn ? tailPoints(rows, values, off, function (v) { return v && v.minus; }, function () { return ""; }) : null, function () {
            return minusOn ? panePoints(rows, values, function (v) { return v && v.minus; }, off) : [];
          });
          commitSeries(study.id, 2, slot.series[2], dataLive && adxOn, gen, adxOn ? tailPoints(rows, values, off, function (v) { return v && v.adx; }, function () { return ""; }) : null, function () {
            return adxOn ? panePoints(rows, values, function (v) { return v && v.adx; }, off) : [];
          });
          return;
        }
        var extra = extraStudy(study.type);
        if (extra && extra.plots && extra.plots.length) {
          if (study.type === "ichimoku" && show && study.fillOpacity > 0) {
            var cloud = { color: study.color, opacity: study.fillOpacity, times: [], upper: [], lower: [] };
            for (var cloudIndex = 0; cloudIndex < view.length; cloudIndex++) {
              var spans = shiftedRaw(values, cloudIndex, plotOffset(study, 2));
              if (!spans || spans[2] == null || spans[3] == null) continue;
              cloud.times.push(view[cloudIndex].t);
              cloud.upper.push(Math.max(spans[2], spans[3]));
              cloud.lower.push(Math.min(spans[2], spans[3]));
            }
            bandMemo[study.id] = cloud;
            S.bandFills.push(cloud);
          }
          slot.series.forEach(function (series, i) {
            var plot = study.plots[i];
            var on = show && plot.visible !== false;
            var pick = function (value) { return value == null ? null : value[i]; };
            var shift = plotOffset(study, i);
            commitSeries(study.id, i, series, dataLive && on && shift >= 0, gen, on ? tailPoints(rows, values, shift, pick, null) : null, function () {
              return on ? panePoints(rows, values, pick, shift) : [];
            });
          });
          return;
        }
        var linePlot = plotById(study, "line");
        var lineOn = show && (!linePlot || linePlot.visible !== false);
        commitSeries(study.id, 0, slot.series[0], dataLive && lineOn, gen, lineOn ? tailPoints(rows, values, off, null, null) : null, function () {
          if (!lineOn) return [];
          return slot.pane ? panePoints(rows, values, function (value) { return value; }, off) : overlayPoints(rows, values, null, off);
        });
      });
      } catch (errPaint) { paintErr = errPaint; }
      unlockRanges();
      if (heldRange && !incremental) syncLogicalRange(S.chart, heldRange);
      if (paintErr) throw paintErr;
      if (!incremental) {
        try {
          S.chart.priceScale("right").applyOptions({
            scaleMargins: { top: 0.08, bottom: volumeOn ? 0.22 : 0.08 }
          });
        } catch (err) { /* chart not ready */ }
        refreshPanes();
      }
      var legRows = document.querySelectorAll(".bt-leg[data-study]");
      for (var leg = 0; leg < legRows.length; leg++) {
        var legStudy = findStudy(legRows[leg].getAttribute("data-study"));
        legRows[leg].classList.toggle("is-tf-off", !!(legStudy && legStudy.visible !== false && !timeframeAllows(legStudy)));
      }
    }

    function signedDollars(value) {
      var n = Number(value) || 0;
      var body = engine.money(Math.abs(n));
      if (body.charAt(0) === "-" || body.charAt(0) === "+") body = body.slice(1);
      return (n < 0 ? "-" : "+") + body;
    }

    function entryTitle(pos) {
      if (!pos) return "Entry";
      var side = pos.side === "short" ? "SHORT" : "LONG";
      var qty = Math.max(1, Math.round(Number(pos.contracts) || 1));
      var signed = (pos.side === "short" ? "-" : "+") + qty;
      var bar = S.bars && S.bars.length ? S.bars[Math.min(S.cursor || 0, S.bars.length - 1)] : null;
      var pnl = bar && engine.unrealized ? engine.unrealized(S.engine, bar) : 0;
      return side + " " + signed + " · " + signedDollars(pnl);
    }

    function legPnlText(pos, price) {
      if (!pos || price == null || !isFinite(Number(price)) || pos.entry == null) return "";
      var points = pos.side === "short" ? Number(pos.entry) - Number(price) : Number(price) - Number(pos.entry);
      var pv = Number(pos.pointValue) || (S.engine && S.engine.pointValue) || 0;
      var qty = Number(pos.contracts) || 1;
      return signedDollars(points * qty * pv);
    }

    function pnlTitle(kind, price, entry, qty) {
      var name = kind === "stop" ? "Stop" : "Target";
      var pv = (S.engine && S.engine.pointValue) || (S.settings && S.settings.pointValue) || 0;
      var dollars = Math.abs(Number(price) - Number(entry)) * Math.max(1, Number(qty) || 1) * pv;
      if (!isFinite(dollars) || price == null || entry == null) return name;
      return name + " " + (kind === "stop" ? "-" : "+") + signedDollars(dollars).slice(1);
    }

    function syncLines() {
      if (!S.candle) return;
      var look = theme();
      var pos = S.engine && S.engine.position;
      var pending = !pos && S.engine && S.engine.pending && S.engine.pending.price != null && isFinite(Number(S.engine.pending.price))
        ? S.engine.pending
        : null;
      function clearKey(key) {
        if (!S.lines[key]) return;
        try { S.candle.removePriceLine(S.lines[key]); } catch (err) { /* series gone */ }
        S.lines[key] = null;
      }
      function put(key, price, color, title, dashed, pill) {
        if (price == null || !isFinite(Number(price))) {
          clearKey(key);
          return;
        }
        var spec = {
          price: Number(price),
          color: color,
          lineWidth: 2,
          lineStyle: dashed ? LightweightCharts.LineStyle.Dashed : LightweightCharts.LineStyle.Solid,
          axisLabelVisible: !pill,
          title: pill ? "" : title
        };
        if (!S.lines[key]) S.lines[key] = S.candle.createPriceLine(spec);
        else S.lines[key].applyOptions(spec);
      }
      if (!pos) {
        clearKey("entry");
        clearKey("stop");
        clearKey("target");
        if (pending) {
          var kind = pending.orderType === "stop" ? "Stop" : "Limit";
          put("pending", pending.price, look.ink, kind, true, true);
        } else clearKey("pending");
      } else {
        clearKey("pending");
        var entry = pos.entry;
        var qty = pos.contracts || 1;
        put("entry", pos.entry, look.ink, entryTitle(pos), false, true);
        put("stop", pos.stop, look.down, pos.stop != null ? pnlTitle("stop", pos.stop, entry, qty) : "Stop", true, pos.stop != null);
        put("target", pos.target, look.up, pos.target != null ? pnlTitle("target", pos.target, entry, qty) : "Target", true, pos.target != null);
      }
      var node = $("chart");
      if (node) {
        var labels = [];
        if (pos && pos.stop != null) labels.push(pnlTitle("stop", pos.stop, pos.entry, pos.contracts || 1));
        if (pos && pos.target != null) labels.push(pnlTitle("target", pos.target, pos.entry, pos.contracts || 1));
        if (!pos && pending) labels.push(pending.orderType === "stop" ? "Stop" : "Limit");
        node.dataset.lineLabels = labels.join("|");
        node.dataset.entryLabel = pos ? entryTitle(pos) : "";
        node.dataset.flat = pos ? "0" : "1";
      }
      placeBracketMarks();
      if (window.requestAnimationFrame) requestAnimationFrame(placeBracketMarks);
    }

    function bracketCancelMode() {
      try { return localStorage.getItem("tsc-bt-bracket-x") === "leg" ? "leg" : "oco"; } catch (err) { return "oco"; }
    }

    function cancelBracketLeg(which) {
      var pos = S.engine && S.engine.position;
      if (!pos || !engine) return;
      if (bracketCancelMode() !== "leg") {
        engine.setStop(S.engine, null);
        engine.setTarget(S.engine, null);
      } else if (which === "stop") engine.setStop(S.engine, null);
      else engine.setTarget(S.engine, null);
      syncLines();
      if (deps.onBracketCancel) deps.onBracketCancel();
      else if (deps.onBracketEnd) deps.onBracketEnd();
    }

    function ensureBracketMarks() {
      var plot = $("plot");
      if (!plot) return null;
      var host = plot.querySelector(".bt-pills");
      if (host) return host;
      host = document.createElement("div");
      host.className = "bt-pills";
      ["entry", "target", "stop", "pending"].forEach(function (key) {
        var pill = document.createElement("div");
        pill.className = "bt-line-pill is-" + key;
        pill.setAttribute("data-pill", key);
        pill.hidden = true;
        var text = document.createElement("span");
        text.className = "bt-pill-text";
        pill.appendChild(text);
        if (key === "entry") {
          var rev = document.createElement("button");
          rev.type = "button";
          rev.setAttribute("data-pill-act", "reverse");
          rev.setAttribute("aria-label", "Reverse position");
          rev.title = "Reverse position";
          rev.textContent = "⇄";
          pill.appendChild(rev);
          var close = document.createElement("button");
          close.type = "button";
          close.setAttribute("data-pill-act", "close");
          close.setAttribute("aria-label", "Close all positions");
          close.title = "Close all positions";
          close.textContent = "×";
          pill.appendChild(close);
        } else {
          var cancel = document.createElement("button");
          cancel.type = "button";
          cancel.setAttribute("data-pill-act", key);
          cancel.setAttribute("aria-label", key === "target" ? "Cancel target" : (key === "pending" ? "Cancel order" : "Cancel stop-loss"));
          cancel.title = key === "target" ? "Cancel target" : (key === "pending" ? "Cancel order" : "Cancel stop-loss");
          cancel.textContent = "×";
          pill.appendChild(cancel);
        }
        host.appendChild(pill);
      });
      host.addEventListener("pointerdown", function (event) { event.stopPropagation(); });
      host.addEventListener("click", function (event) {
        var btn = event.target && event.target.closest ? event.target.closest("[data-pill-act]") : null;
        if (!btn) return;
        event.preventDefault();
        event.stopPropagation();
        var act = btn.getAttribute("data-pill-act");
        if (act === "reverse") {
          if (deps.onReverse) deps.onReverse();
        } else if (act === "close") {
          if (deps.onClose) deps.onClose();
        } else if (act === "pending") {
          if (S.engine) S.engine.pending = null;
          syncLines();
          if (deps.onBracketEnd) deps.onBracketEnd();
        } else cancelBracketLeg(act);
      });
      plot.appendChild(host);
      return host;
    }

    function placeBracketMarks() {
      var host = ensureBracketMarks();
      var plot = $("plot");
      var chartEl = $("chart");
      if (!host || !S.candle || !chartEl) return;
      var pos = S.engine && S.engine.position;
      var scaleW = 56;
      var paneH = chartEl.clientHeight || (plot && plot.clientHeight) || 0;
      try {
        var timeH = S.chart.timeScale().height() || 0;
        if (timeH > 0 && paneH > timeH) paneH -= timeH;
        scaleW = S.chart.priceScale("right").width() || scaleW;
      } catch (err) { /* chart not ready */ }
      if (!(scaleW > 0) || scaleW > 160) scaleW = 64;
      var right = Math.round(scaleW + 6);
      function place(key, price, label) {
        var pill = host.querySelector("[data-pill='" + key + "']");
        if (!pill) return false;
        var y = null;
        if (price != null && isFinite(Number(price))) {
          try { y = S.candle.priceToCoordinate(Number(price)); } catch (err2) { y = null; }
        }
        if (!label || y == null || !isFinite(y) || y < 0 || y > paneH) {
          pill.hidden = true;
          return false;
        }
        var text = pill.querySelector(".bt-pill-text");
        if (text && text.textContent !== label) text.textContent = label;
        pill.hidden = false;
        pill.style.top = Math.round(y) + "px";
        pill.style.right = right + "px";
        return true;
      }
      var entry = "";
      var stop = "";
      var target = "";
      var pendingLabel = "";
      var pending = !pos && S.engine && S.engine.pending && S.engine.pending.price != null && isFinite(Number(S.engine.pending.price))
        ? S.engine.pending
        : null;
      if (pos) {
        entry = entryTitle(pos);
        var qty = pos.contracts || 1;
        if (pos.stop != null) stop = pnlTitle("stop", pos.stop, pos.entry, qty);
        if (pos.target != null) target = pnlTitle("target", pos.target, pos.entry, qty);
      } else if (pending) {
        var pendingName = pending.orderType === "stop" ? "Stop" : "Limit";
        var pendingSide = pending.side === "short" ? "Short" : "Long";
        pendingLabel = pendingSide + " " + pendingName + " " + (deps.px ? deps.px(pending.price) : pending.price);
      }
      var live = [];
      if (place("target", pos && pos.target, target)) live.push("target");
      if (place("stop", pos && pos.stop, stop)) live.push("stop");
      if (place("entry", pos && pos.entry, entry)) live.push("entry");
      if (place("pending", pending && pending.price, pendingLabel)) live.push("pending");
      if (plot) {
        plot.dataset.bracketXs = live.filter(function (key) { return key !== "entry"; }).join(",");
        plot.dataset.pills = live.join(",");
        plot.dataset.bracketMode = bracketCancelMode();
      }
    }

    function paneKind(study) {
      if (!study) return "";
      var extra = extraStudy(study.type);
      if ((extra && extra.pane) || study.type === "rsi" || study.type === "macd" || study.type === "dmi") return study.id;
      if (study.type === "volume" && panes.volume) return "volume";
      return "";
    }

    function sourceTag(study) {
      if (!usesSource(study.type) || study.type === "vwap") return "";
      var src = (study.params && study.params.source) || defaultSource(study.type);
      return " " + src;
    }

    function offsetTag(study) {
      var off = (study.params && study.params.offset) || 0;
      if (!off) return "";
      return off > 0 ? " +" + off : " " + off;
    }

    function titleOf(study) {
      var extra = extraStudy(study.type);
      return extra ? extra.label : SHORT_NAMES[study.type] || study.type;
    }

    function labelOf(study) {
      var p = study.params || {};
      var src = sourceTag(study);
      var off = offsetTag(study);
      if (study.type === "ema") return "EMA " + p.length + src + off;
      if (study.type === "sma") return "SMA " + p.length + src + off;
      if (study.type === "vwap") {
        var vwapSrc = (p.source || "hlc3") === "hlc3" ? "" : " " + p.source;
        return "VWAP" + vwapSrc + off;
      }
      if (study.type === "kc") return "KC " + p.length + " " + p.mult + src + off;
      if (study.type === "bb") return "BB " + p.length + " " + p.mult + src + off;
      if (study.type === "volume") return "Vol" + off;
      if(study.type==="sessionHL")return "Sessions Highs/Lows · "+(p.eastern?"ET":"UTC−4");
      if (study.type === "rsi") return "RSI " + p.length + src + off;
      if (study.type === "macd") return "MACD " + p.fast + " " + p.slow + " " + p.signal + src + off;
      if (study.type === "dmi") return "DMI " + p.length + " " + p.smooth + off;
      if (extraStudy(study.type)) return titleOf(study) + (p.length ? " " + p.length : "") + src + off;
      return study.type;
    }

    function partCount(study) {
      var extra = extraStudy(study.type);
      if (extra && extra.plots && extra.plots.length) return extra.plots.length;
      if(study.type==="sessionHL")return 0;
      if (study.type === "kc" || study.type === "bb" || study.type === "donchian" || study.type === "macd" || study.type === "dmi") return 3;
      return 1;
    }

    function valueParts(study, idx) {
      var blank = [{ text: "—", color: "" }];
      var hidden = study.visible === false;
      function part(text, color) {
        return { text: text, color: hidden ? "" : (color || "") };
      }
      if (idx == null || idx < 0) return blank;
      if (study.type === "volume") {
        var row = S.painted[idx];
        if (!row) return blank;
        var look = theme();
        var volColor = row.close >= row.open ? (study.color || look.up) : (study.color2 || look.down);
        return [part(formatVol(row.volume), volColor)];
      }
      var cache = S.studyCache && S.studyCache[study.id];
      var value = cache ? cache[idx] : null;
      if (value == null) return blank;
      if (study.type === "vwap" && Array.isArray(value)) {
        var enabled = [study.params.enableOne, study.params.enableTwo, study.params.enableThree];
        return value.map(function (number, i) {
          return (!i || enabled[Math.floor((i - 1) / 2)]) && study.plots[i].visible !== false
            ? part(number == null ? "—" : deps.px(number), study.plots[i].color) : part("", "");
        });
      }
      if (Array.isArray(value) && extraStudy(study.type)) {
        var displayed = study.type === "alligator" || study.type === "ichimoku" || study.type === "pivothl" || study.type === "fractals" || study.type === "rsidiv" || study.type === "bookknox" ? seriesNumbers(study, value, idx + ((study.params && study.params.offset) || 0)) : value;
        return displayed.map(function (number, i) {
          return part(number == null ? "—" : deps.px(number), study.plots[i].color);
        });
      }

      if (study.type === "kc" || study.type === "bb" || study.type === "donchian") {
        var upperPlot = plotById(study, "upper");
        var basisPlot = plotById(study, "basis");
        var lowerPlot = plotById(study, "lower");
        return [
          part(deps.px(value.upper), upperPlot ? upperPlot.color : study.color),
          part(deps.px(value.mid), basisPlot ? basisPlot.color : study.color),
          part(deps.px(value.lower), lowerPlot ? lowerPlot.color : study.color)
        ];
      }
      if (study.type === "macd") {
        var tone = theme();
        var histPlot = plotById(study, "hist");
        var macdPlot = plotById(study, "macd");
        var signalPlot = plotById(study, "signal");
        var histColor = value.hist == null ? study.color : (value.hist >= 0 ? ((histPlot && histPlot.color) || tone.up) : ((histPlot && histPlot.colorDown) || tone.down));
        return [
          part(deps.px(value.macd), macdPlot ? macdPlot.color : study.color),
          part(value.signal == null ? "—" : deps.px(value.signal), signalPlot ? signalPlot.color : (study.signalColor || "#9a6b12")),
          part(value.hist == null ? "—" : deps.px(value.hist), histColor)
        ];
      }
      if (study.type === "dmi") {
        var ink = theme();
        var plusPlot = plotById(study, "plus");
        var minusPlot = plotById(study, "minus");
        var adxPlot = plotById(study, "adx");
        return [
          part(value.plus == null ? "—" : deps.px(value.plus), plusPlot ? plusPlot.color : study.color),
          part(value.minus == null ? "—" : deps.px(value.minus), minusPlot ? minusPlot.color : (study.color2 || ink.down)),
          part(value.adx == null ? "—" : deps.px(value.adx), adxPlot ? adxPlot.color : (study.color3 || "#9a6b12"))
        ];
      }
      if (typeof value !== "number") return blank;
      return [part(deps.px(value), study.color)];
    }

    function formatVol(value) {
      if (value == null || !isFinite(value)) return "—";
      var n = Number(value);
      if (Math.abs(n) >= 1e6) return (n / 1e6).toFixed(2) + "M";
      if (Math.abs(n) >= 1e3) return (n / 1e3).toFixed(2) + "K";
      return String(Math.round(n));
    }

    function symbolLabel() {
      if (!S.meta) return "";
      if (S.meta.symbol) return S.meta.symbol;
      if (S.meta.demo) return "BTCUSDT";
      return (S.settings && S.settings.instrument) || "";
    }

    function paintOhlc(idx) {
      var el = $("ohlc");
      if (!el) return;
      if (!S.painted.length || idx == null || idx < 0 || !S.painted[idx]) {
        el.textContent = "";
        return;
      }
      var row = S.painted[idx];
      var prev = idx > 0 ? S.painted[idx - 1].close : row.open;
      var change = row.close - prev;
      var pct = prev ? (change / prev) * 100 : 0;
      var dir = row.close >= row.open ? "up" : "down";
      var ch = change > 0 ? "up" : change < 0 ? "down" : "";
      var sign = change > 0 ? "+" : "";
      var sym = symbolLabel();
      el.innerHTML =
        (sym ? '<span class="bt-ohlc-sym">' + deps.esc(sym) + "</span>" : "") +
        '<span class="bt-ohlc-px ' + dir + '">O ' + deps.px(row.open) + "</span>" +
        '<span class="bt-ohlc-px ' + dir + '">H ' + deps.px(row.high) + "</span>" +
        '<span class="bt-ohlc-px ' + dir + '">L ' + deps.px(row.low) + "</span>" +
        '<span class="bt-ohlc-px ' + dir + '">C ' + deps.px(row.close) + "</span>" +
        '<span class="bt-ohlc-ch ' + ch + '">' + sign + deps.px(change) + " (" + sign + pct.toFixed(2) + "%)</span>";
    }

    function legendGroups() {
      if (legendNodes) return legendNodes;
      var nodes = document.querySelectorAll("[data-leg-val]");
      var grouped = {};
      for (var i = 0; i < nodes.length; i++) {
        var id = nodes[i].getAttribute("data-leg-val");
        if (!grouped[id]) grouped[id] = [];
        grouped[id].push(nodes[i]);
      }
      legendNodes = grouped;
      return grouped;
    }

    function renderLegendValues() {
      var idx = S.hover == null ? S.painted.length - 1 : S.hover;
      if (idx < 0) idx = null;
      paintOhlc(idx);
      var grouped = legendGroups();
      Object.keys(grouped).forEach(function (id) {
        var study = findStudy(id);
        var parts = study ? valueParts(study, idx) : [];
        var spans = grouped[id];
        for (var j = 0; j < spans.length; j++) {
          var part = parts[j] || { text: "—", color: "" };
          var span = spans[j];
          if (span.textContent !== part.text) span.textContent = part.text;
          if (part.color) {
            if (span.style.color !== part.color) span.style.color = part.color;
          } else if (span.style.color) span.style.removeProperty("color");
        }
      });
    }

    function rowHtml(study, paneMeta) {
      var off = study.visible === false ? " is-off" : "";
      var tfOff = study.visible !== false && !timeframeAllows(study) ? " is-tf-off" : "";
      var selected = study.id === selectedId ? " is-selected" : "";
      var name = deps.esc(labelOf(study));
      var id = deps.esc(study.id);
      var parts = "";
      var count = partCount(study);
      for (var i = 0; i < count; i++) {
        parts += '<span class="bt-leg-val" data-leg-val="' + id + '" data-leg-part="' + i + '"></span>';
      }
      var nudge = "";
      if (paneMeta) {
        var upOff = paneMeta.index <= 0;
        var downOff = paneMeta.index >= paneMeta.count - 1;
        nudge =
          '<button type="button" class="bt-iconbtn" data-act="pane-up" data-id="' + id + '"' + (upOff ? " disabled" : "") + ' aria-label="Move pane up" title="Move pane up">' + icon("pane-up") + "</button>" +
          '<button type="button" class="bt-iconbtn" data-act="pane-down" data-id="' + id + '"' + (downOff ? " disabled" : "") + ' aria-label="Move pane down" title="Move pane down">' + icon("pane-down") + "</button>";
      }
      return '<div class="bt-leg' + off + tfOff + selected + '" data-study="' + id + '">' +
        '<button type="button" class="bt-leg-hit" data-act="select" data-id="' + id + '">' +
        '<span class="bt-leg-name">' + name + "</span>" +
        '<span class="bt-leg-vals">' + parts + "</span>" +
        "</button>" +
        '<span class="bt-leg-tools">' +
        nudge +
        '<button type="button" class="bt-iconbtn" data-act="eye" data-id="' + id + '" aria-label="' + (study.visible === false ? "Show " : "Hide ") + name + '"></button>' +
        '<button type="button" class="bt-iconbtn" data-act="gear" data-id="' + id + '" aria-expanded="' + (modalState.id === study.id ? "true" : "false") + '" aria-label="Settings for ' + name + '" title="Settings">' + icon("gear") + "</button>" +
        '<button type="button" class="bt-iconbtn" data-act="x" data-id="' + id + '" aria-label="Remove ' + name + '" title="Remove">' + icon("trash") + "</button>" +
        "</span></div>";
    }

    function fillEyes(root) {
      if (!root) return;
      root.querySelectorAll('[data-act="eye"]').forEach(function (btn) {
        btn.innerHTML = eyeIcon(findStudy(btn.getAttribute("data-id")));
      });
    }

    function foldHtml(count) {
      if (!count) return "";
      var pill = legendCollapsed
        ? '<button type="button" class="bt-leg-pill" data-act="legend-fold">+' + count + "</button>"
        : "";
      var mark = legendCollapsed ? "v" : "^";
      var label = legendCollapsed ? "Expand indicator legend" : "Collapse indicator legend";
      return '<div class="bt-leg-fold">' + pill +
        '<button type="button" class="bt-leg-caret" data-act="legend-fold" aria-expanded="' + (legendCollapsed ? "false" : "true") + '" aria-label="' + label + '">' + mark + "</button></div>";
    }

    function renderPaneLegends() {
      legendNodes = null;
      var order = visiblePaneEntries();
      var indexOf = {};
      order.forEach(function (pane, index) { indexOf[pane.kind] = index; });
      Object.keys(panes).forEach(function (kind) {
        var pane = panes[kind];
        var rows = pane.el.querySelector(".bt-pane-rows");
        if (!rows) return;
        var html = "";
        var meta = indexOf[kind] == null ? null : { index: indexOf[kind], count: order.length };
        S.studies.forEach(function (study) {
          if (paneKind(study) !== kind) return;
          html += rowHtml(study, meta);
        });
        rows.innerHTML = html;
        fillEyes(rows);
      });
    }

    function studyIndexForPane(kind) {
      for (var i = 0; i < S.studies.length; i++) {
        if (paneKind(S.studies[i]) === kind) return i;
      }
      return -1;
    }

    function moveStudyPane(id, dir) {
      var study = findStudy(id);
      var kind = paneKind(study);
      if (!kind || !panes[kind]) return;
      var entries = [];
      var seen = {};
      (S.studies || []).forEach(function (item) {
        var key = paneKind(item);
        if (!key || seen[key] || !panes[key] || !panes[key].el || panes[key].el.hidden) return;
        seen[key] = true;
        entries.push(panes[key]);
      });
      var pos = -1;
      for (var i = 0; i < entries.length; i++) if (entries[i].kind === kind) pos = i;
      var next = pos + dir;
      if (pos < 0 || next < 0 || next >= entries.length) return;
      var a = studyIndexForPane(entries[pos].kind);
      var b = studyIndexForPane(entries[next].kind);
      if (a < 0 || b < 0 || a === b) return;
      var tmp = S.studies[a];
      S.studies[a] = S.studies[b];
      S.studies[b] = tmp;
      layoutState.applied = "";
      if (replayLayoutActive() && !maximized) layoutPanes();
      else {
        var stack = $("pane-stack");
        if (stack) {
          entries = [];
          seen = {};
          S.studies.forEach(function (item) {
            var key = paneKind(item);
            if (!key || seen[key] || !panes[key] || !panes[key].el) return;
            seen[key] = true;
            entries.push(panes[key]);
          });
          entries.forEach(function (pane) {
            if (pane.el.parentNode === stack) stack.appendChild(pane.el);
          });
        }
      }
      try { syncPaneRanges(); } catch (err) { /* range sync is optional */ }
      renderPaneLegends();
      if (deps.onStudiesChange) deps.onStudiesChange();
    }

    function renderLegendStructure() {
      legendNodes = null;
      var host = $("legend-studies");
      if (!host) return;
      var overlays = [];
      S.studies.forEach(function (study) {
        if (!paneKind(study)) overlays.push(study);
      });
      var html = "";
      if (!legendCollapsed) {
        overlays.forEach(function (study) { html += rowHtml(study); });
      }
      html += foldHtml(overlays.length);
      host.innerHTML = html;
      fillEyes(host);
      renderPaneLegends();
      renderLegendValues();
      renderSettings();
      paintSelection();
    }

    function paintSelection() {
      var rows = document.querySelectorAll(".bt-leg[data-study]");
      for (var i = 0; i < rows.length; i++) {
        var on = rows[i].getAttribute("data-study") === selectedId;
        rows[i].classList.toggle("is-selected", on);
      }
    }

    function rememberFold() {
      try { window.localStorage.setItem("tsc-bt-legend-collapsed", legendCollapsed ? "1" : "0"); } catch (err) { /* ignore */ }
    }

    function toggleLegendFold() {
      legendCollapsed = !legendCollapsed;
      rememberFold();
      if (legendCollapsed && selectedId) {
        var study = findStudy(selectedId);
        if (study && !paneKind(study)) {
          selectedId = "";
          if (settingsId === study.id) settingsId = "";
        }
      }
      renderLegendStructure();
    }

    function eyeIcon(study) {
      var hidden = study && study.visible === false;
      if (hidden) return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3l18 18"/><path d="M9.5 9.8A3.2 3.2 0 0 0 12 15a3 3 0 0 0 2.4-1.2"/><path d="M6 7.2C3.8 8.8 2.4 11 2 12c1.2 2.2 5 6.2 10 6.2 1.7 0 3.2-.4 4.5-1.1"/><path d="M10 6.1A10 10 0 0 1 12 5.8c5 0 8.8 4 10 6.2-.3.6-1 1.6-2 2.6"/></svg>';
      return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12z"/><circle cx="12" cy="12" r="2.4"/></svg>';
    }

    function numField(key, label, value, step, min, max) {
      return '<label class="bt-ind-row"><span>' + label + '</span><input data-in="' + key + '" type="number" min="' + min + '" max="' + max + '" step="' + step + '" value="' + deps.esc(value) + '"></label>';
    }

    function renderSettings() {
      var host = $("study-settings");
      if (!host) return;
      host.hidden = true;
      host.innerHTML = "";
      var open = document.querySelectorAll(".bt-pane.is-settings");
      for (var i = 0; i < open.length; i++) open[i].classList.remove("is-settings");
    }

    function replaceStudy(study, next) {
      var id = study.id;
      Object.keys(study).forEach(function (key) { delete study[key]; });
      Object.keys(next).forEach(function (key) { study[key] = next[key]; });
      study.id = id;
    }

    function hideModal() {
      modalState.id = "";
      modalState.snap = null;
      settingsId = "";
      var host = $("ind-modal");
      if (host) host.hidden = true;
      markGears();
    }

    function previewStudy() {
      var study = findStudy(modalState.id);
      if (study) syncLegacyColors(study);
      sync();
      if (deps.repaint) deps.repaint();
      else changed();
    }

    function cancelModal() {
      var id = modalState.id;
      var snap = modalState.snap;
      var mode = modalState.vwapMode;
      hideModal();
      var study = id ? findStudy(id) : null;
      if (study && snap) {
        replaceStudy(study, snap);
        if (study.type === "vwap") S.vwapMode = mode || "globex";
        sync();
        if (deps.repaint) deps.repaint();
      }
      paintSelection();
    }

    function okModal() {
      var study = findStudy(modalState.id);
      if (study) syncLegacyColors(study);
      hideModal();
      sync();
      touch();
      paintSelection();
    }

    function defaultsModal() {
      var study = findStudy(modalState.id);
      if (!study) return;
      var fresh = defaultStudy(study.type, { stable: true });
      fresh.id = study.id;
      replaceStudy(study, fresh);
      if (study.type === "vwap") S.vwapMode = "globex";
      paintModal();
      previewStudy();
    }

    function sourceSelect(study) {
      var current = (study.params && study.params.source) || defaultSource(study.type);
      var html = '<label class="bt-ind-row"><span>Source</span><select data-in="source">';
      SOURCE_IDS.forEach(function (id) {
        html += '<option value="' + id + '"' + (id === current ? " selected" : "") + ">" + SOURCE_LABELS[id] + "</option>";
      });
      return html + "</select></label>";
    }

    function inputsHtml(study) {
      var p = study.params || {};
      var html = "";
      if (study.type === "ema" || study.type === "sma" || study.type === "rsi" || (extraStudy(study.type) && extraStudy(study.type).length)) html += numField("length", study.type === "pivothl" ? "Left bars" : study.type === "ichimoku" ? "Conversion length" : "Length", p.length, "1", "1", "400");
      if (study.type === "kc") {
        html += numField("length", "Length", p.length, "1", "1", "400");
        html += numField("mult", "Multiplier", p.mult, "0.1", "0.1", "10");
        html += numField("atr", "ATR length", p.atr, "1", "1", "200");
      }
      if (study.type === "bb") {
        html += numField("length", "Length", p.length, "1", "1", "400");
        html += numField("mult", "StdDev", p.mult, "0.1", "0.1", "10");
      }
      if (study.type === "macd") {
        html += numField("fast", "Fast", p.fast, "1", "1", "200");
        html += numField("slow", "Slow", p.slow, "1", "1", "400");
        html += numField("signal", "Signal", p.signal, "1", "1", "200");
      }
      if (study.type === "dmi") {
        html += numField("length", "DI length", p.length, "1", "1", "200");
        html += numField("smooth", "ADX smoothing", p.smooth, "1", "1", "200");
      }
      if (study.type === "chaikin") html += numField("slow", "Slow length", p.slow, "1", "1", "400");
      if (study.type === "eom") html += numField("divisor", "Divisor", p.divisor, "1", "1", "1000000000");
      var extra = extraStudy(study.type);
      if (extra && extra.inputs) {
        var labels = { slow: study.type === "stochrsi" ? "RSI length" : study.type === "pivothl" ? "Right bars" : study.type === "ichimoku" ? "Base length" : "Slow length", fast: study.type === "woodies" ? "Turbo length" : study.type === "ultosc" ? "Middle length" : study.type === "stoch" || study.type === "stochrsi" ? "K smoothing" : "Fast length", center: "Offset within window", sigma: "Sigma", smooth: "Smoothing length", atr: "ATR length", upperLimit: study.type === "bookadx" ? "ADX threshold" : study.type === "bookknox" ? "RSI upper" : "Stochastic upper", lowerLimit: study.type === "bookknox" ? "RSI lower" : "Stochastic lower", leftBars: "Pivot left", rightBars: "Pivot right", minimum: "Minimum range", start: "Start", increment: "Increment", maximum: study.type === "rsidiv" ? "Maximum range" : "Maximum", startYear: "Starting year", confirm: "Confirmation bars", years: "Years", profileRows: "Volume rows", areaPercent: "Value area percent", firstShift: study.type === "ichimoku" ? "Displacement" : "Jaw offset", secondShift: "Teeth offset", thirdShift: "Lips offset", second: "MA 2 length", third: study.type === "ichimoku" ? "Leading span B length" : "MA 3 length", signal: study.type === "stoch" || study.type === "stochrsi" ? "D smoothing" : "Signal length", bandTwo: "Band 2 multiplier", bandThree: "Band 3 multiplier", lowerMult: "Lower deviation", mult: study.type === "envelope" || study.type === "zigzag" ? "Percent" : study.type === "linreg" ? "Upper deviation" : "Multiplier" };
        Object.keys(extra.inputs).forEach(function (key) {
          if (key === "showPivots" || key === "lineSize") {
            var choices = key === "lineSize" ? ["Both", "Small", "Large"] : ["Off", "On"];
            html += '<label class="bt-ind-row"><span>' + (key === "lineSize" ? "Line size" : "Show pivots") + '</span><select data-in="' + key + '">' +
              choices.map(function (name, i) { return '<option value="' + i + '"' + (p[key] === i ? " selected" : "") + ">" + name + "</option>"; }).join("") + "</select></label>";
          }
          else if (key === "breakout") html += numField(key, "Bars to breakout", p[key], "1", "1", "100");
          else if (key === "profileRows" || key === "areaPercent") html += numField(key, labels[key], p[key], "1", "2", "100");
          else if (key === "years") html += numField(key, "Years", p[key], "1", "1", "5");
          else if (key === "startYear") html += numField(key, labels[key], p[key], "1", "1900", "2100");
          else if (key === "showPivots") study.params.showPivots = n === 1 ? 1 : 0;
        else if (key === "lineSize") study.params.lineSize = Math.max(0, Math.min(2, Math.round(n)));
        else if (key === "bookPeriod") {
            html += '<label class="bt-ind-row"><span>Period</span><select data-in="bookPeriod">' +
              ["1 hour", "4 hours", "8 hours"].map(function (name, i) {
                return '<option value="' + i + '"' + (p.bookPeriod === i ? " selected" : "") + ">" + name + "</option>";
              }).join("") + "</select></label>";
          }
          else if (/^session[0-2]$/.test(key) || key === "showAverage" || key === "showRange" || key === "boxPeriod" || key === "boxRange") {
            var label = key === "boxPeriod" ? "Higher timeframe" : key === "boxRange" ? "Range" : key === "showAverage" ? "Average" : key === "showRange" ? "Price range" : ["Tokyo", "London", "New York"][Number(key.slice(-1))];
            var choices = key === "boxPeriod" ? ["Auto", "Day", "Week", "Month", "2 hours"] : key === "boxRange" ? ["High/Low", "Open/Close", "OHLC", "True range"] : ["Off", "On"];
            html += '<label class="bt-ind-row"><span>' + label + '</span><select data-in="' + key + '">' +
              choices.map(function (name, i) { return '<option value="' + i + '"' + (p[key] === i ? " selected" : "") + ">" + name + "</option>"; }).join("") + "</select></label>";
          }
          else if (key === "bandMode" || (key === "anchor" && study.type === "autovwap")) {
            var items = key === "bandMode" ? ["Standard deviation", "Percentage"] : ["Auto", "Week", "Month", "Highest high", "Lowest low", "Highest volume", "Session", "Quarter", "Year", "Decade", "Century"];
            html += '<label class="bt-ind-row"><span>' + (key === "bandMode" ? "Bands calculation" : "Anchor period") + '</span><select data-in="' + key + '">' +
              items.map(function (name, i) { return '<option value="' + i + '"' + (p[key] === i ? " selected" : "") + ">" + name + "</option>"; }).join("") + "</select></label>";
          }
          else if (/^session[0-2]$/.test(key) || key === "showAverage" || key === "showRange") study.params[key] = n === 1 ? 1 : 0;
        else if (key === "boxPeriod" || key === "boxRange") study.params[key] = Math.max(0, Math.min(key === "boxPeriod" ? 4 : 3, Math.round(n)));
        else if (key === "bookPeriod") study.params.bookPeriod = Math.max(0, Math.min(2, Math.round(n)));
        else if (key === "pitchType") {
            var pitchTypes = ["Original", "Schiff", "Modified Schiff", "Inside"];
            html += '<label class="bt-ind-row"><span>Type</span><select data-in="pitchType">' +
              pitchTypes.map(function (name, i) { return '<option value="' + i + '"' + (p.pitchType === i ? " selected" : "") + ">" + name + "</option>"; }).join("") + "</select></label>";
          }
          else if (key === "reverse") {
            html += '<label class="bt-ind-row"><span>Reverse</span><select data-in="reverse"><option value="0"' + (p.reverse === 0 ? " selected" : "") + '>Off</option><option value="1"' + (p.reverse === 1 ? " selected" : "") + '>On</option></select></label>';
          }
          else if (key === "pitchType") study.params.pitchType = Math.max(0, Math.min(3, Math.round(n)));
        else if (key === "reverse") study.params.reverse = n === 1 ? 1 : 0;
        else if (key === "showHidden") {
            html += '<label class="bt-ind-row"><span>Hidden divergences</span><select data-in="showHidden"><option value="0"' + (p.showHidden === 0 ? " selected" : "") + '>Off</option><option value="1"' + (p.showHidden === 1 ? " selected" : "") + '>On</option></select></label>';
          } else if (key === "volumeMode") {
            html += '<label class="bt-ind-row"><span>Volume</span><select data-in="volumeMode"><option value="0"' + (p.volumeMode === 0 ? " selected" : "") + '>Cumulative</option><option value="1"' + (p.volumeMode === 1 ? " selected" : "") + '>Regular</option></select></label>';
          } else if (key === "anchor") {
            html += '<label class="bt-ind-row"><span>Anchor period</span><select data-in="anchor"><option value="0"' + (p.anchor === 0 ? " selected" : "") + '>Session</option><option value="1"' + (p.anchor === 1 ? " selected" : "") + '>Week</option><option value="2"' + (p.anchor === 2 ? " selected" : "") + '>Month</option></select></label>';
          } else if (/^ma[1-4]$/.test(key)) {
            var options = ["SMA", "EMA", "SMMA", "WMA", "VWMA"];
            html += '<label class="bt-ind-row"><span>MA ' + key.slice(2) + ' type</span><select data-in="' + key + '">' +
              options.map(function (name, i) { return '<option value="' + i + '"' + (p[key] === i ? " selected" : "") + ">" + name + "</option>"; }).join("") + "</select></label>";
          }
          else if (key === "firstShift" || key === "secondShift" || key === "thirdShift") html += numField(key, labels[key], p[key], "1", "0", "400");
          else if (key === "showHidden") study.params.showHidden = n === 1 ? 1 : 0;
        else if (key === "volumeMode") study.params.volumeMode = n === 1 ? 1 : 0;
        else if (key === "bandMode") study.params.bandMode = n === 1 ? 1 : 0;
        else if (key === "anchor") study.params.anchor = Math.max(0, Math.min(study.type === "autovwap" ? 10 : 2, Math.round(n)));
        else if (/^ma[1-4]$/.test(key)) study.params[key] = Math.max(0, Math.min(4, Math.round(n)));
        else if (key === "start" || key === "increment" || (key === "maximum" && study.type === "psar")) html += numField(key, labels[key], p[key], "0.01", "0.01", "1");
          else if (key === "start" || key === "increment" || (key === "maximum" && study.type === "psar")) study.params[key] = Math.max(0.01, Math.min(1, n));
        else if (key === "center") html += numField(key, labels[key], p[key], "0.01", "0", "1");
          else if (key === "lowerMult" || key === "bandTwo" || key === "bandThree") html += numField(key, labels[key], p[key], "0.1", "0.1", "10");
          else html += numField(key, labels[key], p[key], key === "mult" ? "0.1" : "1", key === "mult" ? "0.1" : "1", key === "mult" ? "10" : "400");
        });
      }
      if (study.type === "correlation") {
        var benchmark = benchmarkData[study.id];
        html += '<label class="bt-ind-row"><span>Comparison CSV</span><input type="file" data-ind-benchmark accept=".csv,.txt,text/csv"></label>';
        html += '<p class="bt-ind-note" data-benchmark-status>' + (benchmark ? deps.esc(benchmark.name + " · " + benchmark.closes.size + " bars") : "Choose a second symbol at this chart timeframe. Timestamps must match. Reloading clears the comparison file.") + '</p>';
      }
      if (study.type === "adx") html += numField("smooth", "ADX smoothing", p.smooth, "1", "1", "200");
      if (study.type === "supertrend" || study.type === "bbpercent" || study.type === "bbwidth") {
        html += numField("mult", "Multiplier", p.mult, "0.1", "0.1", "10");
      }
      if (study.type === "vwap") {
        function select(key, label, options) {
          return '<label class="bt-ind-row"><span>' + label + '</span><select data-in="' + key + '">' +
            options.map(function (option) {
              return '<option value="' + option[0] + '"' + (p[key] === option[0] ? " selected" : "") +
                (option[2] ? " disabled" : "") + ">" + deps.esc(option[1]) + "</option>";
            }).join("") + "</select></label>";
        }
        function check(key, label) {
          return '<label class="bt-ind-check"><input type="checkbox" data-in="' + key + '"' +
            (p[key] ? " checked" : "") + '><span>' + label + "</span></label>";
        }
        html += check("hideDaily", "Hide VWAP on 1D or above");
        html += select("anchor", "Anchor period", [[6, "Session"], [1, "Week"], [2, "Month"], [7, "Quarter"],
          [8, "Year"], [9, "Decade"], [10, "Century"], [11, "Earnings (requires event data)", true],
          [12, "Dividends (requires event data)", true], [13, "Splits (requires event data)", true]]);
        html += '<label class="bt-ind-row"><span>Session clock</span><select data-vwap-mode><option value="globex"' +
          (S.vwapMode !== "utc" ? " selected" : "") + '>Globex 18:00 ET</option><option value="utc"' +
          (S.vwapMode === "utc" ? " selected" : "") + ">UTC day</option></select></label>";
        html += sourceSelect(study);
        html += numField("offset", "Offset", p.offset, "1", "-500", "500");
        html += select("bandMode", "Bands calculation mode", [[0, "Standard deviation"], [1, "Percentage"]]);
        [["enableOne", "mult"], ["enableTwo", "bandTwo"], ["enableThree", "bandThree"]].forEach(function (band, i) {
          html += check(band[0], "Bands multiplier #" + (i + 1));
          html += numField(band[1], "Multiplier #" + (i + 1), p[band[1]], "0.1", "0.1", "10");
        });
        html += select("calcFrame", "Timeframe", [[0, "Chart"]].concat(engine.TIMEFRAMES.map(function (frame, i) {
          return [i + 1, frame.label];
        })));
        return html + check("waitCloses", "Wait for timeframe closes");
      }
      if(study.type==="sessionHL"){
        function select(key,name,options){
          return '<label class="bt-ind-row"><span>'+name+'</span><select data-in="'+key+'">'+options.map(function(label,i){
            return '<option value="'+i+'"'+(p[key]===i?' selected':'')+'>'+label+'</option>';
          }).join("")+'</select></label>';
        }
        function clock(key,name){
          var m=p[key],value=String(Math.floor(m/60)).padStart(2,"0")+":"+String(m%60).padStart(2,"0");
          return '<label class="bt-ind-row"><span>'+name+'</span><input type="time" data-in="'+key+'" value="'+value+'"></label>';
        }
        html=select("eastern","Session clock",["UTC−4 fixed","New York (DST)"])+select("extreme","Start lines",["Session open","Extreme candle"])+
          select("extendMode","Extend",["Infinite","Offset","Until broken"])+numField("reach","Offset bars",p.reach,1,0,500)+
          select("markers","Boundaries",["Off","Candle range","Full height"])+select("labels","Labels",["Off","On"])+numField("font","Label size",p.font,1,9,18);
        sessions.forEach(function(s,k){
          html+='<details><summary style="cursor:pointer;padding:10px 0">'+s[0]+'</summary>'+select("on"+k,"Session",["Off","On"])+clock("begin"+k,"Start")+clock("end"+k,"End")+'</details>';
        });
        return html+'<p class="bt-ind-note">Use Style to customize each high and low. <a href="https://www.tradingview.com/script/D8P2T38o/" target="_blank" rel="noopener">TradingView reference</a></p>';
      }

      if (study.type === "volume" && !usesSource(study.type)) html += '<p class="bt-ind-note">Volume uses each bar\'s volume.</p>';
      if (usesSource(study.type)) html += sourceSelect(study);
      html += numField("offset", "Offset", p.offset || 0, "1", "-500", "500");
      return html;
    }

    function styleRow(plot) {
      var html = '<div class="bt-ind-style" data-plot="' + deps.esc(plot.id) + '">';
      html += '<label class="bt-ind-check"><input type="checkbox" data-style="visible"' + (plot.visible !== false ? " checked" : "") + "><span>" + deps.esc(plot.label) + "</span></label>";
      html += '<input type="color" data-style="color" value="' + deps.esc(plot.color || "#0f5c56") + '" aria-label="' + deps.esc(plot.label) + ' color">';
      if (plot.histogram && plot.colorDown) {
        html += '<input type="color" data-style="colorDown" value="' + deps.esc(plot.colorDown) + '" aria-label="' + deps.esc(plot.label) + ' down color">';
      }
      if (!plot.histogram) {
        html += '<select data-style="width" aria-label="' + deps.esc(plot.label) + ' width">';
        for (var w = 1; w <= 4; w++) html += '<option value="' + w + '"' + (clampWidth(plot.width) === w ? " selected" : "") + ">" + w + "px</option>";
        html += "</select>";
        html += '<select data-style="linestyle" aria-label="' + deps.esc(plot.label) + ' style">';
        [["solid", "Solid"], ["dashed", "Dashed"], ["dotted", "Dotted"]].forEach(function (item) {
          html += '<option value="' + item[0] + '"' + (lineStyleName(plot.style) === item[0] ? " selected" : "") + ">" + item[1] + "</option>";
        });
        html += "</select>";
        html += '<label class="bt-ind-check"><input type="checkbox" data-style="priceLine"' + (plot.priceLine ? " checked" : "") + "><span>Price line</span></label>";
      }
      html += '<label class="bt-ind-check"><input type="checkbox" data-style="lastValue"' + (plot.lastValue !== false ? " checked" : "") + "><span>Last value</span></label>";
      html += "</div>";
      return html;
    }

    function styleHtml(study) {
      var html = "";
      (study.plots||[]).forEach(function(plot){
        var row=styleRow(plot);
        if(study.type==="sessionHL")row=row.replace(/<label class="bt-ind-check"><input type="checkbox" data-style="priceLine".*?<\/label>/,"").replace("Last value","Price in label");
        html+=row;
      });
      var opacity = study.fillOpacity == null ? defaultFill(study.type) : study.fillOpacity;
      var pct = Math.round(opacity * 100);
      if (study.type === "vwap") {
        ["fillOne", "fillTwo", "fillThree"].forEach(function (key, i) {
          html += '<label class="bt-ind-check"><input type="checkbox" data-in="' + key + '"' +
            (study.params[key] ? " checked" : "") + '>Bands fill #' + (i + 1) + "</label>";
        });
        html += '<label class="bt-ind-row"><span>Band fill opacity</span><input type="range" min="0" max="100" step="1" data-opacity="1" value="' +
          pct + '" aria-label="Band fill opacity"><b data-opacity-read>' + pct + "%</b></label>";
      } else if (study.type === "bb" || study.type === "kc" || study.type === "donchian" || study.type === "ichimoku") {
        html += '<label class="bt-ind-row"><span>Band fill</span><input type="range" min="0" max="100" step="1" data-opacity="1" value="' + pct + '" aria-label="Band fill opacity"><b data-opacity-read>' + pct + "%</b></label>";
      } else if (study.type === "macd" || study.type === "volume") {
        html += '<label class="bt-ind-row"><span>Opacity</span><input type="range" min="0" max="100" step="1" data-opacity="1" value="' + pct + '" aria-label="Histogram opacity"><b data-opacity-read>' + pct + "%</b></label>";
      }
      return html;
    }

    function visibilityHtml(study) {
      var list = engine && engine.TIMEFRAMES ? engine.TIMEFRAMES : [];
      var html = '<p class="bt-ind-note">Choose which chart timeframes display this indicator.</p><div class="bt-ind-tfs">';
      list.forEach(function (tf) {
        var on = !study.timeframes || study.timeframes[tf.id] !== false;
        html += '<label class="bt-ind-check"><input type="checkbox" data-tf="' + deps.esc(tf.id) + '"' + (on ? " checked" : "") + "><span>" + deps.esc(tf.label) + "</span></label>";
      });
      return html + "</div>";
    }

    function paintModal() {
      var host = $("ind-modal");
      var study = findStudy(modalState.id);
      if (!host || !study) return;
      var title = host.querySelector("#ind-modal-title");
      if (title) title.textContent = titleOf(study);
      host.querySelectorAll("[data-ind-tab]").forEach(function (tab) {
        var on = tab.getAttribute("data-ind-tab") === modalState.tab;
        tab.setAttribute("aria-selected", on ? "true" : "false");
        tab.classList.toggle("is-on", on);
      });
      var body = host.querySelector("#ind-modal-body");
      if (!body) return;
      if (modalState.tab === "style") body.innerHTML = styleHtml(study);
      else if (modalState.tab === "visibility") body.innerHTML = visibilityHtml(study);
      else body.innerHTML = inputsHtml(study);
      host.hidden = false;
    }

    function applyModalEdit(target) {
      var study = findStudy(modalState.id);
      if (!study || !target) return false;
      if (target.hasAttribute("data-vwap-mode")) {
        S.vwapMode = target.value === "utc" ? "utc" : "globex";
        return true;
      }
      if (target.hasAttribute("data-in")) {
        var key = target.getAttribute("data-in");
        if(study.type==="sessionHL" && target.tagName==="SELECT"){study.params[key]=Number(target.value);return true;}
        if(study.type==="sessionHL" && target.type==="time"){
          if(!target.value)return false;
          study.params[key]=Number(target.value.slice(0,2))*60+Number(target.value.slice(3));return true;
        }
        if (study.type === "vwap" && target.type === "checkbox") {
          study.params[key] = target.checked ? 1 : 0;
          return true;
        }
        if (study.type === "vwap" && key === "anchor") {
          var anchor = Number(target.value);
          if ([1, 2, 6, 7, 8, 9, 10].indexOf(anchor) !== -1) study.params.anchor = anchor;
          return true;
        }
        if (study.type === "vwap" && key === "calcFrame") {
          study.params.calcFrame = Math.max(0, Math.min(engine.TIMEFRAMES.length, Math.round(Number(target.value)) || 0));
          return true;
        }
        if (key === "source") {
          if (sourceOk(target.value)) study.params.source = target.value;
          return true;
        }
        var n = Number(target.value);
        if (!isFinite(n)) return false;
        if (key === "offset") study.params.offset = clampOffset(n);
        else if (key === "center") study.params.center = Math.max(0, Math.min(1, n));
        else if (key === "regular") study.params.regular = n === 1 ? 1 : 0;
        else if (key === "mult" || key === "lowerMult" || key === "bandTwo" || key === "bandThree") {
          if (n < 0.1) n = 0.1;
          if (n > 10) n = 10;
          study.params[key] = n;
        } else {
          var min = Number(target.min);
          var max = Number(target.max);
          n = Math.round(n);
          if (isFinite(min) && n < min) n = min;
          if (isFinite(max) && n > max) n = max;
          study.params[key] = n;
        }
        return true;
      }
      if (target.hasAttribute("data-style")) {
        var row = target.closest ? target.closest("[data-plot]") : null;
        var plot = row ? plotById(study, row.getAttribute("data-plot")) : null;
        if (!plot) return false;
        var kind = target.getAttribute("data-style");
        if (kind === "visible") plot.visible = !!target.checked;
        else if (kind === "color") plot.color = target.value;
        else if (kind === "colorDown") plot.colorDown = target.value;
        else if (kind === "width") plot.width = clampWidth(target.value);
        else if (kind === "linestyle") plot.style = lineStyleName(target.value);
        else if (kind === "priceLine") plot.priceLine = !!target.checked;
        else if (kind === "lastValue") plot.lastValue = !!target.checked;
        syncLegacyColors(study);
        return true;
      }
      if (target.hasAttribute("data-opacity")) {
        study.fillOpacity = clampOpacity(Number(target.value) / 100, study.fillOpacity);
        var read = target.parentNode && target.parentNode.querySelector("[data-opacity-read]");
        if (read) read.textContent = Math.round(study.fillOpacity * 100) + "%";
        return true;
      }
      if (target.hasAttribute("data-tf")) {
        if (!study.timeframes) study.timeframes = timeframeMap(null);
        study.timeframes[target.getAttribute("data-tf")] = !!target.checked;
        return true;
      }
      return false;
    }

    function ensureModal() {
      if (modalState.bound) return;
      var host = $("ind-modal");
      if (!host) return;
      modalState.bound = true;
      host.addEventListener("click", function (event) {
        var tab = event.target && event.target.closest ? event.target.closest("[data-ind-tab]") : null;
        if (tab && host.contains(tab)) {
          event.preventDefault();
          event.stopPropagation();
          modalState.tab = tab.getAttribute("data-ind-tab") || "inputs";
          paintModal();
          return;
        }
        var act = event.target && event.target.closest ? event.target.closest("[data-ind-modal]") : null;
        if (!act || !host.contains(act)) return;
        var kind = act.getAttribute("data-ind-modal");
        if (kind === "ok") okModal();
        else if (kind === "defaults") defaultsModal();
        else cancelModal();
      });
      host.addEventListener("change", async function (event) {
        var target = event.target;
        if (!target || !target.hasAttribute("data-ind-benchmark") || !target.files || !target.files[0]) return;
        var id = modalState.id;
        var file = target.files[0];
        var status = host.querySelector("[data-benchmark-status]");
        if (status) status.textContent = "Reading comparison candles…";
        try {
          var parser = window.TscBacktestParse;
          if (!parser) throw new Error("The candle importer is unavailable.");
          var parsed = parser.parse(await file.text(), {});
          if (!parsed.ok || !parsed.bars || !parsed.bars.length) throw new Error((parsed.errors || [])[0] || "No comparison candles found.");
          if (!findStudy(id) || modalState.id !== id) return;
          var closes = new Map();
          parsed.bars.forEach(function (bar) {
            if (Number.isFinite(bar.t) && Number.isFinite(bar.c)) closes.set(bar.t, bar.c);
          });
          if (!closes.size) throw new Error("No comparison candles with valid close prices.");
          var previous = benchmarkData[id];
          benchmarkData[id] = { name: file.name, closes: closes, revision: previous ? previous.revision + 1 : 1 };
          if (status) status.textContent = file.name + " · " + closes.size + " bars";
          previewStudy();
        } catch (error) {
          if (status) status.textContent = error.message || "Unable to read the comparison file.";
        }
      });
      host.addEventListener("input", function (event) {
        if (!applyModalEdit(event.target)) return;
        previewStudy();
      });
      document.addEventListener("keydown", function (event) {
        if (event.key !== "Escape" || !modalState.id) return;
        event.preventDefault();
        event.stopPropagation();
        cancelModal();
      }, true);
    }

    function openIndicatorModal(id) {
      var study = findStudy(id);
      if (!study) return;
      if (modalState.id && modalState.id !== id) {
        var prevId = modalState.id;
        var snap = modalState.snap;
        var mode = modalState.vwapMode;
        modalState.id = "";
        modalState.snap = null;
        var prev = findStudy(prevId);
        if (prev && snap) {
          replaceStudy(prev, snap);
          if (prev.type === "vwap") S.vwapMode = mode || "globex";
        }
      }
      if (modalState.id !== id) {
        modalState.id = id;
        modalState.tab = "inputs";
        modalState.snap = JSON.parse(JSON.stringify(study));
        modalState.vwapMode = S.vwapMode || "globex";
      }
      selectedId = id;
      settingsId = id;
      closeDrawMenu();
      setMenu(false);
      setDrawSheet(false);
      ensureModal();
      paintModal();
      paintSelection();
      markGears();
      var card = $("ind-modal") && $("ind-modal").querySelector(".bt-ind-modal-card");
      if (card) {
        try { card.focus(); } catch (err) { /* ignore */ }
      }
    }

    function markGears() {
      var nodes = document.querySelectorAll("[data-act='gear']");
      for (var i = 0; i < nodes.length; i++) {
        var on = !!modalState.id && nodes[i].getAttribute("data-id") === modalState.id;
        nodes[i].setAttribute("aria-expanded", on ? "true" : "false");
      }
    }

    function closeSettings() {
      if (modalState.id) cancelModal();
      settingsId = "";
      renderSettings();
    }

    function armSwallow() {
      swallowClick = true;
      setTimeout(function () { swallowClick = false; }, 450);
    }

    function settingsCloseTarget(target) {
      if (!target || !target.closest) return null;
      var btn = target.closest('[data-act="settings-close"]');
      var host = $("study-settings");
      if (!btn || !host || !host.contains(btn)) return null;
      return btn;
    }

    function inStudyChrome(target) {
      if (!target || !target.closest) return false;
      return !!(target.closest("#legend") || target.closest(".bt-pane-legend") || target.closest("#study-settings") || target.closest("#ind-modal"));
    }

    function openSettings(id) {
      openIndicatorModal(id);
    }

    function touch() {
      if (deps.repaint) deps.repaint();
      if (deps.onStudiesChange) deps.onStudiesChange();
    }

    function changed() {
      S.studies.forEach(function (study) {
        var rows = document.querySelectorAll('[data-study="' + study.id + '"]');
        for (var i = 0; i < rows.length; i++) {
          var name = rows[i].querySelector(".bt-leg-name");
          if (name) name.textContent = labelOf(study);
        }
      });
      renderLegendValues();
      touch();
    }

    function addStudy(type) {
      if (SINGLE[type] && S.studies.some(function (study) { return study.type === type; })) return;
      S.studies.push(defaultStudy(type));
      sync();
      touch();
    }

    function removeStudy(id) {
      S.studies = S.studies.filter(function (study) { return study.id !== id; });
      if (modalState.id === id) hideModal();
      if (settingsId === id) settingsId = "";
      if (selectedId === id) selectedId = "";
      sync();
      touch();
    }

    function toggleStudy(id) {
      var study = findStudy(id);
      if (!study) return;
      study.visible = study.visible === false;
      styleStudy(study);
      var row = document.querySelector('[data-study="' + study.id + '"]');
      if (row) {
        row.classList.toggle("is-off", study.visible === false);
        var eye = row.querySelector('[data-act="eye"]');
        if (eye) {
          eye.innerHTML = eyeIcon(study);
          eye.setAttribute("aria-label", (study.visible === false ? "Show " : "Hide ") + labelOf(study));
        }
      }
      refreshPanes();
      renderLegendValues();
      touch();
    }

    var indicatorCategory = "builtin";
    var indicatorAliases = {
      adl: "accumulation distribution money flow",
      atr: "average true range volatility",
      bb: "bbands bollinger band volatility",
      bbwidth: "bbw bandwidth bollinger squeeze",
      bbpercent: "percent b bollinger band position",
      dmi: "di plus di minus directional movement adx",
      ema: "exponential moving average ma",
      macd: "moving average convergence divergence signal histogram",
      macrossstrategy: "moving average price cross",
      ma2cross: "moving average two line crossover",
      obv: "on balance volume",
      relvoltime: "rvol relative volume time cumulative",
      rsi: "relative strength index overbought oversold",
      sessionHL: "session highs and lows session high low london tokyo new york",
      sma: "simple moving average ma",
      stoch: "stochastic k d oscillator",
      stochrsi: "stochastic rsi stoch rsi",
      vwap: "volume weighted average price",
      vwma: "volume weighted moving average",
      wma: "weighted moving average ma"
    };

    function indicatorSearchText(value) {
      return String(value || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
        .toLowerCase().replace(/['’]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
    }

    var searchableIndicators = CATALOG.map(function (item) {
      var name = indicatorSearchText(item.name);
      var aliases = indicatorSearchText([item.search, indicatorAliases[item.type], item.type].join(" "));
      return { item: item, name: name, aliases: aliases, description: indicatorSearchText(item.blurb) };
    });

    function matchingIndicators(filter) {
      var query = indicatorSearchText(filter);
      var terms = query ? query.split(" ") : [];
      return searchableIndicators.map(function (entry) {
        var haystack = entry.name + " " + entry.aliases + " " + entry.description;
        if (!terms.every(function (term) { return haystack.includes(term); })) return null;
        var score = !query ? 0 : entry.name === query ? 4 : entry.name.startsWith(query) ? 3
          : terms.every(function (term) { return entry.name.includes(term); }) ? 2
          : entry.aliases.includes(query) ? 1 : 0;
        return { item: entry.item, score: score };
      }).filter(Boolean).sort(function (a, b) {
        return b.score - a.score || a.item.name.localeCompare(b.item.name);
      }).map(function (entry) { return entry.item; });
    }

    function renderCatalog(filter) {
      var host = $("ind-list");
      var menu = $("ind-menu");
      if (!host || !menu) return;
      var matches = matchingIndicators(filter);
      var categories = { builtin: [], community: [] };
      matches.forEach(function (item) { categories[item.community ? "community" : "builtin"].push(item); });
      menu.querySelectorAll("[data-ind-category]").forEach(function (button) {
        var category = button.getAttribute("data-ind-category");
        button.setAttribute("aria-pressed", category === indicatorCategory ? "true" : "false");
        var count = button.querySelector("[data-ind-count]");
        if (count) count.textContent = String(categories[category].length);
      });
      var results = categories[indicatorCategory];
      var counts = Object.create(null);
      S.studies.forEach(function (study) { counts[study.type] = (counts[study.type] || 0) + 1; });
      host.innerHTML = results.map(function (item) {
        var count = counts[item.type];
        var badge = count ? '<em class="bt-cat-count">' + count + "</em>" : "";
        return '<button type="button" class="bt-cat" data-add="' + item.type + '"><span class="bt-cat-line"><span>' +
          deps.esc(item.name) + badge + '</span><b class="bt-cat-add">+ Add</b></span><small>' +
          deps.esc(item.blurb) + "</small></button>";
      }).join("");
      if (!results.length) {
        var other = indicatorCategory === "builtin" ? "Community" : "Built-in";
        host.innerHTML = '<p class="bt-cat-empty">' + (matches.length ? "Matching indicators are in " + other + "." : "No matching indicators.") + "</p>";
      }
      var status = $("ind-result-status");
      if (status) status.textContent = results.length + (results.length === 1 ? " matching indicator" : " matching indicators");
    }

    function placeBarMenu(menu, anchor) {
      if (!menu || !anchor || !anchor.getBoundingClientRect) return;
      if (menu.parentNode !== document.body) document.body.appendChild(menu);
      var rect = anchor.getBoundingClientRect();
      var width = Math.min(320, Math.max(220, (window.innerWidth || 320) - 16));
      menu.style.position = "fixed";
      menu.style.zIndex = "140";
      menu.style.width = width + "px";
      menu.style.maxHeight = "min(70vh, 440px)";
      menu.style.overflow = "auto";
      var left = rect.left;
      if (left + width > window.innerWidth - 8) left = window.innerWidth - width - 8;
      if (left < 8) left = 8;
      var top = rect.bottom + 6;
      if (top + 240 > window.innerHeight) top = Math.max(8, rect.top - 240);
      menu.style.left = Math.round(left) + "px";
      menu.style.top = Math.round(top) + "px";
      menu.style.right = "auto";
      menu.style.bottom = "auto";
    }

    function setMenu(open) {
      var menu = $("ind-menu");
      var btn = $("ind-btn");
      if (!menu || !btn) return;
      open = !!open;
      if (open) {
        closeDrawMenu();
        closeSettings();
        setDrawSheet(false);
        setTypeMenu(false);
        selectedId = "";
        paintSelection();
        placeBarMenu(menu, btn);
      }
      menu.hidden = !open;
      btn.setAttribute("aria-expanded", open ? "true" : "false");
      var search = $("ind-search");
      if (open) {
        var moreSheet = $("bt-m-more-sheet");
        if (moreSheet) moreSheet.hidden = true;
        var moreBtn = $("bt-m-more");
        if (moreBtn) moreBtn.setAttribute("aria-expanded", "false");
        if (deps.onIndicatorsOpen) deps.onIndicatorsOpen();
        if (search) {
          search.value = "";
          renderCatalog("");
          setTimeout(function () { try { search.focus(); } catch (err) { /* ignore */ } }, 0);
        }
      } else if (search && document.activeElement === search) {
        search.blur();
      }
    }

    function refreshTf() {
      var host = $("tf-buttons");
      var sel = $("tf");
      if (!host || !sel) return;
      var current = sel.value || S.tf || "1m";
      host.innerHTML = engine.TIMEFRAMES.map(function (tf) {
        var on = tf.id === current;
        return '<button type="button" class="bt-tf' + (on ? " is-on" : "") + '" data-tf="' + tf.id + '" aria-pressed="' + (on ? "true" : "false") + '">' + deps.esc(tf.label) + "</button>";
      }).join("");
    }

    function refreshMeta() {
      var el = $("tv-symbol");
      if (!el) return;
      if (!S.meta) {
        el.textContent = "—";
        return;
      }
      el.textContent = S.meta.symbol || (S.meta.demo ? "BTCUSDT" : (S.settings.instrument || "Chart"));
    }

    function setDrawSheet(open) {
      open = !!open;
      if (document.body.classList.contains("bt-mobile-replay")) {
        setMobileDrawSheet(open);
        return;
      }
      var bar = $("toolbar");
      if (!bar) return;
      if (open) {
        closeDrawMenu();
        setMenu(false);
        closeSettings();
        selectedId = "";
        paintSelection();
      }
      bar.classList.toggle("is-open", open);
      var btn = $("draw-toggle");
      if (btn) btn.setAttribute("aria-expanded", open ? "true" : "false");
      document.body.classList.toggle("bt-draw-open", open && phone());
    }

    function groupFor(tool) {
      for (var i = 0; i < DRAW_GROUPS.length; i++) {
        var tools = DRAW_GROUPS[i].tools;
        for (var j = 0; j < tools.length; j++) if (tools[j][0] === tool) return DRAW_GROUPS[i];
      }
      return null;
    }

    function toolMeta(tool) {
      var group = groupFor(tool);
      if (!group) {
        if (tool === "measure") return ["measure", "measure", "Measure"];
        if (tool === "zoom") return ["zoom", "zoom", "Zoom"];
        return [tool, tool, tool];
      }
      for (var i = 0; i < group.tools.length; i++) if (group.tools[i][0] === tool) return group.tools[i];
      return group.tools[0];
    }

    function syncToolButtons(tool) {
      tool = tool || (drawings && drawings.getTool()) || "select";
      var group = groupFor(tool);
      if (group) railTool[group.id] = tool;
      document.querySelectorAll(".bt-rail-main").forEach(function (btn) {
        var id = btn.getAttribute("data-group");
        var current = railTool[id] || btn.getAttribute("data-tool");
        var meta = toolMeta(current);
        var group = groupFor(current);
        var title = meta[2];
        btn.innerHTML=icon(meta[1]);
        btn.setAttribute("data-tool", current);
        btn.title = title;
        btn.setAttribute("aria-label", title);
      });
      document.querySelectorAll("[data-tool]").forEach(function (btn) {
        var on = btn.getAttribute("data-tool") === tool;
        btn.classList.toggle("is-on", on);
        btn.setAttribute("aria-pressed", on ? "true" : "false");
      });
      syncPencil();
      if ($("draw-grid") && $("draw-sheet") && !$("draw-sheet").hidden) paintDrawSheet();
    }

    function closeFlyout() {
      var menu = $("draw-flyout");
      flyoutGroup = "";
      if (!menu) return;
      menu.hidden = true;
      document.querySelectorAll("[data-flyout]").forEach(function (btn) {
        btn.setAttribute("aria-expanded", "false");
      });
    }

    function openFlyout(groupId, anchor) {
      var group = null;
      for (var i = 0; i < DRAW_GROUPS.length; i++) if (DRAW_GROUPS[i].id === groupId) group = DRAW_GROUPS[i];
      if (!group || !anchor) return;
      var menu = $("draw-flyout");
      if (!menu) {
        menu = document.createElement("div");
        menu.id = "draw-flyout";
        menu.className = "bt-flyout";
        menu.style.maxHeight="min(75dvh,540px)";menu.style.overflowY="auto";
        menu.hidden = true;
        menu.setAttribute("role", "menu");
        document.body.appendChild(menu);
        menu.addEventListener("click", function (event) {
          var btn = event.target && event.target.closest ? event.target.closest("[data-tool]") : null;
          if (!btn) return;
          event.preventDefault();
          selectTool(btn.getAttribute("data-tool"));
          closeFlyout();
        });
      }
      if (flyoutGroup === groupId && !menu.hidden) {
        closeFlyout();
        return;
      }
      var active = drawings ? drawings.getTool() : "select";
      menu.scrollTop=0;
      menu.innerHTML = group.tools.map(function (tool,i) {
        var heading=!i||tool[3]!==group.tools[i-1][3]?'<div class="bt-section">'+tool[3]+'</div>':"";
        var on = tool[0] === active;
        return heading+'<button type="button" role="menuitem" data-tool="' + tool[0] + '" class="' + (on ? "is-on" : "") + '" aria-pressed="' + (on ? "true" : "false") + '">' + icon(tool[1]) + "<span>" + tool[2] + "</span></button>";
      }).join("");
      menu.hidden = false;
      menu.setAttribute("aria-label", group.tools[0][2]);
      var rect = anchor.getBoundingClientRect();
      var width = menu.offsetWidth || 220;
      var left = rect.right + 6;
      if (left + width > window.innerWidth - 8) left = Math.max(8, rect.left - width - 6);
      if (left + width > window.innerWidth - 8) left = Math.max(8, window.innerWidth - width - 8);
      menu.style.left = Math.round(left) + "px";
      menu.style.top = Math.round(rect.top) + "px";
      var height = menu.offsetHeight || 0;
      var top = rect.top;
      if (top + height > window.innerHeight - 8) top = Math.max(8, window.innerHeight - height - 8);
      menu.style.top = Math.round(top) + "px";
      flyoutGroup = groupId;
      document.querySelectorAll("[data-flyout]").forEach(function (btn) {
        btn.setAttribute("aria-expanded", btn.getAttribute("data-flyout") === groupId ? "true" : "false");
      });
    }

    function selectTool(tool) {
      if (!drawings) return;
      drawings.setTool(tool);
      syncToolButtons(tool);
      applyGesture();
      syncDrawActions();
      if (document.body.classList.contains("bt-mobile-replay")) setDrawSheet(false);
      else if (phone() && tool !== "select" && tool !== "crosshair") setDrawSheet(false);
    }

    function syncDrawActions() {
      var selected = !!(drawings && drawings.hasSelection && drawings.hasSelection());
      document.querySelectorAll('#toolbar [data-action="delete"]').forEach(function (btn) {
        btn.disabled = !selected;
        btn.classList.toggle("is-on", selected);
      });
    }

    function chartGestureOptions() {
      return {
        handleScroll: {
          mouseWheel: true,
          pressedMouseMove: true,
          horzTouchDrag: false,
          vertTouchDrag: false
        },
        handleScale: {
          mouseWheel: true,
          pinch: true,
          axisPressedMouseMove: { time: true, price: true },
          axisDoubleClickReset: { time: true, price: true }
        }
      };
    }

    function applyGesture() {
      if (!S.chart || !drawings) return;
      if (draggingBracketLeg) return;
      var toolNow = drawings.getTool();
      var select = toolNow === "select" || toolNow === "crosshair";
      S.chart.applyOptions(chartGestureOptions());
      var plot = $("plot");
      if (plot) plot.classList.toggle("is-drawing", !select);
    }

    function syncHistory() {
      var hist = deps.historyState ? deps.historyState() : null;
      var undoOn = hist ? hist.undo > 0 : !!(drawings && drawings.canUndo && drawings.canUndo());
      var redoOn = hist ? hist.redo > 0 : !!(drawings && drawings.canRedo && drawings.canRedo());
      document.querySelectorAll("[data-hist='undo']").forEach(function (btn) { btn.disabled = !undoOn; });
      document.querySelectorAll("[data-hist='redo']").forEach(function (btn) { btn.disabled = !redoOn; });
      drawEditPlaced = false;
      syncDrawEdit();
      syncSwatch();
    }

    function railMain(group) {
      var current = railTool[group.id] || group.tools[0][0];
      var meta = toolMeta(current);
      var active = drawings ? drawings.getTool() : "crosshair";
      var on = current === active;
      var glyph = meta[1] || group.icon;
      var title = meta[2];
      return '<div class="bt-rail-item">' +
        '<button type="button" class="bt-tool bt-rail-main' + (on ? " is-on" : "") + '" data-group="' + group.id + '" data-tool="' + current + '" aria-pressed="' + (on ? "true" : "false") + '" title="' + title + '" aria-label="' + title + '">' + icon(glyph) + "</button>" +
        '<button type="button" class="bt-rail-arrow" data-flyout="' + group.id + '" aria-expanded="false" aria-haspopup="menu" title="' + group.tools.map(function (tool) { return tool[2]; }).join(", ") + '" aria-label="Open ' + meta[2] + ' menu">' + icon("chevron") + "</button>" +
        "</div>";
    }

    function buildToolbar() {
      var host = $("toolbar");
      if (!host || host.childNodes.length) return;
      var html = '<div class="bt-rail">';
      DRAW_GROUPS.forEach(function (group) { html += railMain(group); });
      html+='<span class="bt-rail-sep"></span><button type="button" class="bt-tool" data-action="focus" title="Maximize or restore price chart" aria-label="Maximize or restore price chart">'+icon("focus")+'</button>';
      html += '<button type="button" class="bt-tool" data-tool="measure" aria-pressed="false" title="Ruler" aria-label="Ruler">' + icon("measure") + "</button>";
      html += '<button type="button" class="bt-tool" data-tool="zoom" aria-pressed="false" title="Zoom in" aria-label="Zoom in">' + icon("zoom") + "</button>";
      html += '<span class="bt-rail-sep"></span>';
      html += '<button type="button" class="bt-tool" data-action="magnet" aria-pressed="false" title="Magnet" aria-label="Magnet">' + icon("magnet") + "</button>";
      html += '<button type="button" class="bt-tool" data-action="stay" aria-pressed="false" title="Stay in drawing mode" aria-label="Stay in drawing mode">' + icon("stay") + "</button>";
      html += '<button type="button" class="bt-tool" data-action="lock" aria-pressed="false" title="Lock all drawings" aria-label="Lock all drawings">' + icon("unlock") + "</button>";
      html += '<button type="button" class="bt-tool" data-action="hide" aria-pressed="false" title="Hide all drawings" aria-label="Hide all drawings">' + icon("eyebrush") + "</button>";
      html+='<button type="button" class="bt-tool" data-action="link" aria-pressed="false" title="Mirror drawings on chart 2" aria-label="Mirror drawings on chart 2">'+icon("link")+'</button><span class="bt-rail-sep"></span>';
      html += '<button type="button" class="bt-tool bt-clear" data-action="clear" title="Remove drawings" aria-label="Remove drawings">' + icon("trash") + "</button>";
      html += '<label class="bt-swatch" title="Drawing color"><input id="draw-color" type="color" value="' + theme().accent + '" aria-label="Drawing color"></label>';
      html += "</div>";
      host.innerHTML = html;
    }

    var drawSheetGroup = "trend";
    var drawSheetQuery = "";

    function drawSheetGroups() {
      function of(id) {
        for (var i = 0; i < DRAW_GROUPS.length; i++) {
          if (DRAW_GROUPS[i].id === id) return DRAW_GROUPS[i].tools.slice();
        }
        return [];
      }
      const names={trend:"Trend lines",geo:"Shapes",proj:"Positions & ranges",fib:"Fib & Gann"};
      return DRAW_GROUPS.filter(g=>g.id!=="cursor").map(g=>({id:g.id,label:names[g.id]||g.label,tools:of(g.id)}))
        .concat([{id:"tools",label:"Tools",tools:of("cursor").concat([["measure","measure","Ruler"],["zoom","zoom","Zoom in"]])}]);
    }

    function drawingToolActive() {
      var tool = drawings ? drawings.getTool() : "crosshair";
      return tool !== "select" && tool !== "crosshair";
    }

    function syncPencil() {
      var btn = $("draw-pencil");
      if (!btn) return;
      var open = !!($("draw-sheet") && !$("draw-sheet").hidden);
      var on = open || drawingToolActive();
      btn.classList.toggle("is-on", on);
      btn.setAttribute("aria-pressed", on ? "true" : "false");
      btn.setAttribute("aria-expanded", open ? "true" : "false");
    }

    function paintDrawToggle(btn, action) {
      if (!btn || !drawings) return;
      if (action === "magnet") {
        var magnet = !!drawings.getMagnet();
        btn.classList.toggle("is-on", magnet);
        btn.setAttribute("aria-pressed", magnet ? "true" : "false");
      } else if (action === "stay" && drawings.getStay) {
        var stay = !!drawings.getStay();
        btn.classList.toggle("is-on", stay);
        btn.setAttribute("aria-pressed", stay ? "true" : "false");
      } else if (action === "lock" && drawings.getLocked) {
        var locked = !!drawings.getLocked();
        btn.classList.toggle("is-on", locked);
        btn.setAttribute("aria-pressed", locked ? "true" : "false");
        btn.innerHTML = icon(locked ? "lock" : "unlock");
        btn.title = locked ? "Unlock all drawings" : "Lock all drawings";
        btn.setAttribute("aria-label", btn.title);
      } else if (action === "hide" && drawings.getHidden) {
        var hidden = !!drawings.getHidden();
        btn.classList.toggle("is-on", hidden);
        btn.setAttribute("aria-pressed", hidden ? "true" : "false");
        btn.title = hidden ? "Show all drawings" : "Hide all drawings";
        btn.setAttribute("aria-label", btn.title);
        btn.innerHTML = icon(hidden ? "eyeoff" : "eyebrush");
      }
    }

    function syncDrawToggles() {
      ["magnet", "stay", "lock", "hide"].forEach(function (action) {
        document.querySelectorAll('[data-action="' + action + '"]').forEach(function (btn) {
          paintDrawToggle(btn, action);
        });
      });
      var tool = drawings ? drawings.getTool() : "";
      document.querySelectorAll('[data-tool="eraser"]').forEach(function (btn) {
        var on = tool === "eraser";
        btn.classList.toggle("is-on", on);
        btn.setAttribute("aria-pressed", on ? "true" : "false");
      });
    }

    var linked=false, mirror=null, mirrorQueued=false, mirrorRows=[];
    function refreshMirror(){
      if(!linked||!extra||!extra.chart||!drawings||mirrorQueued)return;
      mirrorQueued=true;
      window.requestAnimationFrame(function(){
        mirrorQueued=false;
        if(!linked||!extra.chart||!extra.series)return;
        if(!mirror){
          var canvas=document.createElement("canvas");
          canvas.className="bt-draw";canvas.style.pointerEvents="none";
          $("plot-b").appendChild(canvas);
          mirror=window.TscBacktestDraw.create({canvas:canvas,getChart:()=>extra.chart,getSeries:()=>extra.series,
            getRows:()=>mirrorRows,chartTime:deps.time.chartTime,chartTimeToUtc:deps.time.chartTimeToUtc,getSpec:deps.spec,
            getInk:()=>theme().ink,font:theme().font});
        }
        mirror.previewItems(drawings.getHidden()?[]:drawings.exportItems());
      });
    }
    function runDrawAction(action) {
      if(action==="focus"){applyMaximize({what:"plot",id:"a"});return;}
      if(action==="link"){
        linked=!linked;
        var btn=document.querySelector('#toolbar [data-action="link"]');
        btn.classList.toggle("is-on",linked);btn.setAttribute("aria-pressed",String(linked));
        if(!linked&&mirror)mirror.previewItems([]);
        refreshMirror();return;
      }
      if (!drawings || !action) return;
      if (action === "magnet") drawings.setMagnet(!drawings.getMagnet());
      else if (action === "stay" && drawings.setStay) drawings.setStay(!drawings.getStay());
      else if (action === "lock" && drawings.setLocked) drawings.setLocked(!drawings.getLocked());
      else if (action === "hide" && drawings.setHidden) drawings.setHidden(!drawings.getHidden());
      else if (action === "delete") {
        drawings.deleteSelected();
        closeDrawMenu();
      } else if (action === "clear" && drawings.clearAll) {
        if (window.confirm("Remove all drawings?")) {
          drawings.clearAll();
          closeDrawMenu();
        }
      } else return;
      syncDrawToggles();
      syncDrawActions();
    }

    function paintDrawSheet() {
      var chips = $("draw-chips");
      var grid = $("draw-grid");
      if (!chips || !grid) return;
      var groups = drawSheetGroups();
      var q = String(drawSheetQuery || "").trim().toLowerCase();
      var active = drawings ? drawings.getTool() : "";
      chips.innerHTML = groups.map(function (group) {
        var on = group.id === drawSheetGroup;
        return '<button type="button" class="bt-draw-chip' + (on ? " is-on" : "") + '" role="tab" data-draw-group="' + group.id + '" aria-selected="' + (on ? "true" : "false") + '">' + group.label + "</button>";
      }).join("");
      var tools = [];
      if (q) {
        groups.forEach(function (group) {
          group.tools.forEach(function (tool) {
            if (String(tool[2]).toLowerCase().indexOf(q) !== -1) tools.push(tool);
          });
        });
      } else {
        for (var i = 0; i < groups.length; i++) if (groups[i].id === drawSheetGroup) tools = groups[i].tools;
      }
      if (!tools.length) grid.innerHTML = '<p class="bt-draw-empty">No matching tool.</p>';
      else {
        grid.innerHTML = tools.map(function (tool) {
          var on = tool[0] === active;
          return '<button type="button" class="bt-draw-tile' + (on ? " is-on" : "") + '" data-tool="' + tool[0] + '" aria-pressed="' + (on ? "true" : "false") + '">' +
            icon(tool[1]) + "<span>" + tool[2] + "</span></button>";
        }).join("");
      }
    }

    function ensureDrawSheet() {
      if ($("draw-sheet")) return;
      var root = document.createElement("div");
      root.id = "draw-sheet";
      root.className = "bt-draw-sheet";
      root.hidden = true;
      root.innerHTML =
        '<button type="button" class="bt-draw-sheet-backdrop" data-draw-close aria-label="Close drawings"></button>' +
        '<div class="bt-draw-sheet-card" role="dialog" aria-modal="true" aria-labelledby="draw-sheet-title">' +
          '<div class="bt-draw-sheet-grab" aria-hidden="true"></div>' +
          '<div class="bt-draw-sheet-head">' +
            '<h2 id="draw-sheet-title">Drawings</h2>' +
            '<button type="button" class="bt-draw-sheet-x" data-draw-close aria-label="Close">×</button>' +
          "</div>" +
          '<input id="draw-search" class="bt-draw-search" type="search" placeholder="Search" aria-label="Search drawings" autocomplete="off">' +
          '<div class="bt-draw-chips" id="draw-chips" role="tablist" aria-label="Drawing groups"></div>' +
          '<div class="bt-draw-grid" id="draw-grid"></div>' +
          '<div class="bt-draw-toggles" role="toolbar" aria-label="Drawing options">' +
            '<button type="button" class="bt-tool" data-action="magnet" aria-pressed="false" title="Magnet" aria-label="Magnet">' + icon("magnet") + "</button>" +
            '<button type="button" class="bt-tool" data-action="stay" aria-pressed="false" title="Stay in drawing mode" aria-label="Stay in drawing mode">' + icon("stay") + "</button>" +
            '<button type="button" class="bt-tool" data-action="lock" aria-pressed="false" title="Lock all drawings" aria-label="Lock all drawings">' + icon("unlock") + "</button>" +
            '<button type="button" class="bt-tool" data-action="hide" aria-pressed="false" title="Hide all drawings" aria-label="Hide all drawings">' + icon("eyebrush") + "</button>" +
            '<button type="button" class="bt-tool bt-tool-eraser" data-tool="eraser" aria-pressed="false" title="Eraser" aria-label="Eraser">' + icon("eraser") + "</button>" +
            '<button type="button" class="bt-tool" data-action="clear" title="Remove drawings" aria-label="Remove drawings">' + icon("trash") + "</button>" +
            '<label class="bt-swatch" title="Drawing color"><input id="draw-sheet-color" type="color" value="' + theme().accent + '" aria-label="Drawing color"></label>' +
          "</div>" +
        "</div>";
      document.body.appendChild(root);
      root.addEventListener("click", function (event) {
        var close = event.target && event.target.closest ? event.target.closest("[data-draw-close]") : null;
        if (close) {
          event.preventDefault();
          setDrawSheet(false);
          return;
        }
        var chip = event.target && event.target.closest ? event.target.closest("[data-draw-group]") : null;
        if (chip) {
          drawSheetGroup = chip.getAttribute("data-draw-group") || "trend";
          drawSheetQuery = "";
          var search = $("draw-search");
          if (search) search.value = "";
          paintDrawSheet();
          return;
        }
        var toolBtn = event.target && event.target.closest ? event.target.closest("[data-tool]") : null;
        if (toolBtn && root.contains(toolBtn)) {
          selectTool(toolBtn.getAttribute("data-tool"));
          return;
        }
        var actionBtn = event.target && event.target.closest ? event.target.closest("[data-action]") : null;
        if (actionBtn && root.contains(actionBtn)) runDrawAction(actionBtn.getAttribute("data-action"));
      });
      var search = $("draw-search");
      if (search) {
        search.addEventListener("input", function () {
          drawSheetQuery = search.value || "";
          paintDrawSheet();
        });
        search.addEventListener("keydown", function (event) {
          event.stopPropagation();
        });
      }
      var sheetColor = $("draw-sheet-color");
      if (sheetColor) {
        sheetColor.addEventListener("input", function () {
          if (drawings) drawings.setColor(sheetColor.value);
          var main = $("draw-color");
          if (main) main.value = sheetColor.value;
        });
      }
    }

    function setMobileDrawSheet(open) {
      ensureDrawSheet();
      var sheet = $("draw-sheet");
      var bar = $("toolbar");
      if (!sheet) return;
      if (open) {
        closeDrawMenu();
        closeFlyout();
        setMenu(false);
        closeSettings();
        if (typeof setTypeMenu === "function") setTypeMenu(false);
        selectedId = "";
        paintSelection();
        if (bar) bar.classList.remove("is-open");
        paintDrawSheet();
        syncDrawToggles();
        syncSwatch();
      }
      sheet.hidden = !open;
      if (bar) bar.classList.remove("is-open");
      var legacy = $("draw-toggle");
      if (legacy) legacy.setAttribute("aria-expanded", "false");
      document.body.classList.toggle("bt-draw-open", open);
      syncPencil();
    }

    function initDrawings() {
      if (drawings || !window.TscBacktestDraw || !$("draw-layer")) return;
      var look = theme();
      drawings = window.TscBacktestDraw.create({
        canvas: $("draw-layer"),onRendered:refreshMirror,
        getChart: function () { return S.chart; },
        getSeries: function () { return S.candle; },
        getRows: function () { return S.painted; },
        chartTime: deps.time.chartTime,
        chartTimeToUtc: deps.time.chartTimeToUtc,
        getSpec: deps.spec,
        getBands: function () { return S.bandFills || []; },
        getInk: function () { return theme().ink; },
        getUp: function () { return theme().up; },
        getDown: function () { return theme().down; },
        font: look.font,
        onTool: function (tool) {
          syncToolButtons(tool);
          applyGesture();
        },
        onChange: function () { if (deps.onDrawingsChange) deps.onDrawingsChange(); },
        onSelect: function () { syncDrawActions(); syncDrawEdit(); },
        onTapSelect: function () {
          syncDrawActions();
          if (!phone()) return;
          armSwallow();
          setTimeout(function () { setDrawSheet(true); }, 30);
        },
        onHistory: function () { syncHistory(); }
      });
      drawings.setColor(look.accent);
      if (S.meta && S.meta.id) drawings.setDataset(S.meta.id);
    }

    function priceAt(event) {
      if (!S.candle) return null;
      var rect = $("chart").getBoundingClientRect();
      return S.candle.coordinateToPrice(event.clientY - rect.top);
    }

    function snap(price) {
      var inst = deps.instrumentById(S.settings.instrument);
      var tick = inst && inst.tick > 0 ? inst.tick : 0.01;
      return Math.round(price / tick) * tick;
    }

    function hitLine(event) {
      var pos = S.engine && S.engine.position;
      var pending = !pos && S.engine && S.engine.pending && S.engine.pending.price != null && isFinite(Number(S.engine.pending.price))
        ? S.engine.pending
        : null;
      if ((!pos && !pending) || !S.candle || !$("chart")) return "";
      var rect = $("chart").getBoundingClientRect();
      var y = event.clientY - rect.top;
      var x = event.clientX - rect.left;
      var scaleW = 0;
      try { scaleW = S.chart.priceScale("right").width() || 0; } catch (err) { scaleW = 0; }
      if (rect.width > 0 && scaleW > rect.width * 0.4) scaleW = Math.min(72, rect.width);
      if (scaleW > 0 && x >= rect.width - scaleW) return "";
      var limit = phone() ? 22 : 16;
      var best = "";
      var bestDist = limit + 1;
      function consider(key, price) {
        if (price == null || !isFinite(Number(price))) return;
        var cy = null;
        try { cy = S.candle.priceToCoordinate(Number(price)); } catch (err2) { cy = null; }
        if (cy == null || !isFinite(cy)) return;
        var dist = Math.abs(cy - y);
        if (dist <= limit && dist < bestDist) {
          best = key;
          bestDist = dist;
        }
      }
      if (pos) {
        consider("stop", pos.stop);
        consider("target", pos.target);
      } else if (pending) consider("pending", pending.price);
      return best;
    }

    function pillDragTarget(event) {
      var node = event.target && event.target.closest ? event.target.closest(".bt-line-pill") : null;
      if (!node) return "";
      if (event.target.closest && event.target.closest("[data-pill-act]")) return "button";
      var key = node.getAttribute("data-pill");
      if (key === "stop" || key === "target" || key === "pending") return key;
      return "ignore";
    }

    function syncSwatch() {
      if (!drawings) return;
      var color = drawings.selectedColor();
      if (!/^#[0-9a-fA-F]{6}$/.test(color)) return;
      ["draw-color", "draw-sheet-color"].forEach(function (id) {
        var swatch = $(id);
        if (swatch) swatch.value = color;
      });
    }

    var drawEditDrag = null;
    var drawEditPlaced = false;
    var drawEditId = "";

    function hideDrawEdit() {
      var bar = $("draw-edit");
      if (bar) bar.hidden = true;
      drawEditPlaced = false;
      drawEditId = "";
    }

    function placeDrawEdit(bar, snap) {
      var pad = 8;
      var rect = bar.getBoundingClientRect();
      var left = (snap && snap.x != null ? snap.x : 80) + 12;
      var top = (snap && snap.y != null ? snap.y : 80) - rect.height - 14;
      if (top < pad) top = (snap && snap.y != null ? snap.y : 40) + 16;
      if (left + rect.width > window.innerWidth - pad) left = window.innerWidth - rect.width - pad;
      if (top + rect.height > window.innerHeight - pad) top = window.innerHeight - rect.height - pad;
      if (left < pad) left = pad;
      if (top < pad) top = pad;
      bar.style.left = Math.round(left) + "px";
      bar.style.top = Math.round(top) + "px";
    }

    function ensureDrawEdit() {
      var bar = $("draw-edit");
      if (bar) return bar;
      bar = document.createElement("div");
      bar.id = "draw-edit";
      bar.className = "bt-draw-edit";
      bar.hidden = true;
      bar.setAttribute("role", "toolbar");
      bar.setAttribute("aria-label", "Drawing style");
      bar.innerHTML =
        '<button type="button" class="bt-draw-edit-grip" data-edit-drag aria-label="Move toolbar" title="Drag toolbar">⋮⋮</button>' +
        '<label class="bt-draw-edit-color" title="Line color">' +
          '<span class="bt-draw-pencil" aria-hidden="true">✎</span>' +
          '<input type="color" id="draw-edit-color" aria-label="Line color" value="#2962ff">' +
          '<i id="draw-edit-bar"></i>' +
        "</label>" +
        '<label class="bt-draw-edit-label" title="Text color and label">' +
          '<span aria-hidden="true">T</span>' +
          '<input type="color" id="draw-edit-text" aria-label="Text color" value="#2962ff">' +
          '<input type="text" id="draw-edit-text-value" maxlength="80" placeholder="Label" aria-label="Label">' +
        "</label>" +
        '<select id="draw-edit-width" aria-label="Line width">' +
          '<option value="1">1px</option><option value="2">2px</option><option value="3">3px</option><option value="4">4px</option>' +
        "</select>" +
        '<select id="draw-edit-style" aria-label="Line style">' +
          '<option value="solid">Solid</option><option value="dashed">Dashed</option><option value="dotted">Dotted</option>' +
        "</select>" +
        '<button type="button" id="draw-edit-lock" aria-pressed="false" title="Lock" aria-label="Lock">🔓</button>' +
        '<button type="button" id="draw-edit-delete" title="Delete" aria-label="Delete">🗑</button>';
      document.body.appendChild(bar);
      bar.addEventListener("pointerdown", function (event) { event.stopPropagation(); });
      bar.addEventListener("input", function (event) {
        if (!drawings || !drawings.patchSelected) return;
        var id = event.target && event.target.id;
        if (id === "draw-edit-color") {
          drawings.patchSelected({ color: event.target.value });
          var ink = $("draw-edit-bar");
          if (ink) ink.style.background = event.target.value;
        } else if (id === "draw-edit-text") drawings.patchSelected({ textColor: event.target.value });
        else if (id === "draw-edit-text-value") drawings.patchSelected({ text: event.target.value });
        else if (id === "draw-edit-width") drawings.patchSelected({ width: Number(event.target.value) });
        else if (id === "draw-edit-style") drawings.patchSelected({ style: event.target.value });
      });
      bar.addEventListener("change", function (event) {
        var id = event.target && event.target.id;
        if (id !== "draw-edit-width" && id !== "draw-edit-style") return;
        if (!drawings || !drawings.patchSelected) return;
        if (id === "draw-edit-width") drawings.patchSelected({ width: Number(event.target.value) });
        else drawings.patchSelected({ style: event.target.value });
      });
      bar.addEventListener("click", function (event) {
        var btn = event.target && event.target.closest ? event.target.closest("button") : null;
        if (!btn || !drawings) return;
        if (btn.id === "draw-edit-delete") {
          event.preventDefault();
          if (drawings.removeSelected) drawings.removeSelected();
          else drawings.deleteSelected();
          hideDrawEdit();
          syncSwatch();
        } else if (btn.id === "draw-edit-lock") {
          event.preventDefault();
          var snap = drawings.selectedSnapshot ? drawings.selectedSnapshot() : null;
          if (!snap || !drawings.patchSelected) return;
          drawings.patchSelected({ locked: !snap.locked });
        }
      });
      var grip = bar.querySelector("[data-edit-drag]");
      if (grip) {
        grip.addEventListener("pointerdown", function (event) {
          if (event.button != null && event.button !== 0) return;
          var rect = bar.getBoundingClientRect();
          drawEditDrag = { id: event.pointerId, dx: event.clientX - rect.left, dy: event.clientY - rect.top };
          drawEditPlaced = true;
          try { grip.setPointerCapture(event.pointerId); } catch (err) { /* ignore */ }
          event.preventDefault();
          event.stopPropagation();
        });
        grip.addEventListener("pointermove", function (event) {
          if (!drawEditDrag || drawEditDrag.id !== event.pointerId) return;
          bar.style.left = Math.round(event.clientX - drawEditDrag.dx) + "px";
          bar.style.top = Math.round(event.clientY - drawEditDrag.dy) + "px";
          event.preventDefault();
        });
        function endGrip(event) {
          if (!drawEditDrag || !event || drawEditDrag.id !== event.pointerId) return;
          drawEditDrag = null;
        }
        grip.addEventListener("pointerup", endGrip);
        grip.addEventListener("pointercancel", endGrip);
      }
      return bar;
    }

    function syncDrawEdit() {
      var bar = ensureDrawEdit();
      if (!bar || !drawings || !drawings.selectedSnapshot) {
        hideDrawEdit();
        return;
      }
      var snap = drawings.selectedSnapshot();
      if (!snap) {
        hideDrawEdit();
        return;
      }
      bar.hidden = false;
      var color = /^#[0-9a-fA-F]{6}$/.test(snap.color) ? snap.color : "#2962ff";
      var textColor = /^#[0-9a-fA-F]{6}$/.test(snap.textColor) ? snap.textColor : color;
      var colorInput = $("draw-edit-color");
      var textInput = $("draw-edit-text");
      var label = $("draw-edit-text-value");
      var width = $("draw-edit-width");
      var style = $("draw-edit-style");
      var lock = $("draw-edit-lock");
      var ink = $("draw-edit-bar");
      if (colorInput && document.activeElement !== colorInput) colorInput.value = color;
      if (ink) ink.style.background = colorInput ? colorInput.value : color;
      if (textInput && document.activeElement !== textInput) textInput.value = textColor;
      if (label && document.activeElement !== label && label.value !== (snap.text || "")) label.value = snap.text || "";
      if (width) width.value = String(snap.width >= 1 && snap.width <= 4 ? snap.width : 2);
      if (style) style.value = snap.style === "dashed" || snap.style === "dotted" ? snap.style : "solid";
      if (lock) {
        lock.textContent = snap.locked ? "🔒" : "🔓";
        lock.setAttribute("aria-pressed", snap.locked ? "true" : "false");
        lock.setAttribute("aria-label", snap.locked ? "Unlock" : "Lock");
        lock.title = snap.locked ? "Unlock" : "Lock";
      }
      if (snap.id !== drawEditId) {
        drawEditId = snap.id;
        drawEditPlaced = false;
      }
      if (!drawEditPlaced) {
        placeDrawEdit(bar, snap);
        drawEditPlaced = true;
      }
    }

    function closeDrawMenu() {
      var menu = $("draw-menu");
      if (!menu || menu.hidden) return;
      menu.hidden = true;
    }

    function ensureDrawMenu() {
      var menu = $("draw-menu");
      if (menu) return menu;
      menu = document.createElement("div");
      menu.id = "draw-menu";
      menu.className = "bt-draw-menu";
      menu.hidden = true;
      menu.setAttribute("role", "menu");
      menu.setAttribute("aria-label", "Drawing");
      menu.innerHTML = '<button type="button" role="menuitem" data-draw-act="delete">' + icon("trash") + "<span>Delete</span></button>";
      document.body.appendChild(menu);
      menu.addEventListener("contextmenu", function (event) { event.preventDefault(); });
      menu.addEventListener("click", function (event) {
        var btn = event.target && event.target.closest ? event.target.closest("[data-draw-act]") : null;
        if (!btn || btn.getAttribute("data-draw-act") !== "delete") return;
        event.preventDefault();
        if (drawings) drawings.deleteSelected();
        syncSwatch();
        closeDrawMenu();
      });
      return menu;
    }

    function openDrawMenu(x, y) {
      setMenu(false);
      closeSettings();
      setDrawSheet(false);
      var menu = ensureDrawMenu();
      var pad = 8;
      var left = x;
      var top = y;
      menu.hidden = false;
      menu.style.left = Math.round(left) + "px";
      menu.style.top = Math.round(top) + "px";
      var rect = menu.getBoundingClientRect();
      if (left + rect.width > window.innerWidth - pad) left = window.innerWidth - rect.width - pad;
      if (top + rect.height > window.innerHeight - pad) top = window.innerHeight - rect.height - pad;
      if (left < pad) left = pad;
      if (top < pad) top = pad;
      menu.style.left = Math.round(left) + "px";
      menu.style.top = Math.round(top) + "px";
    }

    function clearHoldTimer() {
      if (hold && hold.timer) {
        clearTimeout(hold.timer);
        hold.timer = 0;
      }
    }

    function finishHold(mode, eventLike) {
      if (!hold || hold.settled) return false;
      hold.settled = true;
      clearHoldTimer();
      var fired = hold.fired;
      var handed = hold.handed;
      var origin = hold.point;
      hold = null;
      if (fired) {
        drawClickGuard = { x: origin.clientX, y: origin.clientY, until: Date.now() + 400 };
        return true;
      }
      if (handed) {
        if (mode === "up" && drawings) {
          drawings.pointerUp(eventLike);
          syncSwatch();
        } else if (mode === "cancel" && drawings) drawings.cancelGesture();
        return true;
      }
      if (mode === "up" && drawings && drawings.pointerDown(origin)) {
        drawings.pointerUp(eventLike);
        syncSwatch();
      } else if (mode === "cancel" && drawings) drawings.cancelGesture();
      return true;
    }

    function holdMoved(x, y) {
      if (!hold || hold.settled || hold.fired || hold.handed) return;
      var dx = x - hold.x;
      var dy = y - hold.y;
      if (dx * dx + dy * dy <= LONG_PRESS_SLOP * LONG_PRESS_SLOP) return;
      hold.handed = true;
      clearHoldTimer();
      if (drawings && drawings.pointerDown(hold.point)) {
        drawings.pointerMove({ clientX: x, clientY: y, button: 0 });
      }
    }

    function armHold(x, y, pointerId, hit) {
      if (hold && !hold.settled) return true;
      hold = {
        id: pointerId,
        x: x,
        y: y,
        hitId: hit.id,
        point: { clientX: x, clientY: y, button: 0 },
        fired: false,
        handed: false,
        settled: false,
        timer: 0
      };
      hold.timer = setTimeout(function () {
        if (!hold || hold.settled || hold.handed || hold.fired) return;
        if (hold.hitId !== hit.id) return;
        hold.fired = true;
        if (!drawings || !drawings.select(hit.id)) return;
        syncSwatch();
        openDrawMenu(hold.x, hold.y);
      }, LONG_PRESS_MS);
      return true;
    }

    function tryArmHold(x, y, pointerId) {
      if (!drawings) return false;
      if (hold && !hold.settled) {
        if (hold.id == null && pointerId != null) hold.id = pointerId;
        return true;
      }
      if (hitLine({ clientX: x, clientY: y })) return false;
      var hit = drawings.hitAt({ clientX: x, clientY: y, button: 0 });
      if (!hit) return false;
      return armHold(x, y, pointerId, hit);
    }

    function holdMatches(event) {
      if (!hold || hold.settled || !event) return false;
      if (hold.id == null) return event.pointerType === "touch";
      return event.pointerId === hold.id;
    }

    function barAtChartX(x) {
      if (!S.chart || !S.painted || !S.painted.length || x == null || !isFinite(x)) return null;
      var logical = null;
      try { logical = S.chart.timeScale().coordinateToLogical(x); } catch (err) { return null; }
      if (logical == null || !isFinite(logical)) return null;
      var idx = Math.round(logical);
      if (idx < 0 || idx >= S.painted.length) return null;
      var row = S.painted[idx];
      if (!row || row.to == null) return null;
      return row;
    }

    function closeChartMenu() {
      var menu = $("chart-context");
      if (menu) menu.hidden = true;
    }

    function placeFixed(menu, x, y) {
      var pad = 8;
      var left = x;
      var top = y;
      menu.hidden = false;
      menu.style.left = Math.round(left) + "px";
      menu.style.top = Math.round(top) + "px";
      var rect = menu.getBoundingClientRect();
      if (left + rect.width > window.innerWidth - pad) left = window.innerWidth - rect.width - pad;
      if (top + rect.height > window.innerHeight - pad) top = window.innerHeight - rect.height - pad;
      if (left < pad) left = pad;
      if (top < pad) top = pad;
      menu.style.left = Math.round(left) + "px";
      menu.style.top = Math.round(top) + "px";
    }

    function pushPriceLock(manual) {
      if (!S.chart) return;
      var lock = priceLock;
      function provider(original) {
        if (lock) return { priceRange: { minValue: lock.from, maxValue: lock.to } };
        return original ? original() : null;
      }
      if (S.candle) {
        try { S.candle.applyOptions({ autoscaleInfoProvider: lock ? provider : autoscale }); } catch (err) { /* ignore */ }
      }
      Object.keys(slots).forEach(function (id) {
        var slot = slots[id];
        if (!slot || slot.chart !== S.chart || slot.type === "volume") return;
        slot.series.forEach(function (series) {
          try { series.applyOptions({ autoscaleInfoProvider: provider }); } catch (err2) { /* ignore */ }
        });
      });
      pineSlots.forEach(function (slot) {
        if (!slot || slot.pane) return;
        try { slot.series.applyOptions({ autoscaleInfoProvider: provider }); } catch (err3) { /* ignore */ }
      });
      try { S.chart.priceScale("right").applyOptions({ autoScale: manual ? false : true }); } catch (err4) { /* ignore */ }
    }

    function releasePriceScale() {
      if (!S.chart) return;
      var auto = true;
      try { auto = S.chart.priceScale("right").options().autoScale !== false; } catch (err) { auto = true; }
      if (!auto && !priceLock) return;
      try { S.chart.priceScale("right").applyOptions({ autoScale: false }); } catch (err2) { /* ignore */ }
      if (!priceLock) return;
      priceLock = null;
      dragProviders = false;
      pushPriceLock(true);
    }

    function releaseMainScale() {
      if (!S.chart) return;
      touchAxisResetAt = Date.now();
      priceLock = null;
      dragProviders = false;
      pushPriceLock();
      try { S.chart.priceScale("right").applyOptions({ autoScale: true }); } catch (err) { /* ignore */ }
      var node = $("chart");
      if (node) node.dataset.priceSpan = "auto";
    }

    function noteUserView() {
      if (!S.chart || rangeLock || seriesBusy) return;
      var range = null;
      try { range = S.chart.timeScale().getVisibleLogicalRange(); } catch (err) { range = null; }
      if (!range || !isFinite(range.from) || !isFinite(range.to) || !(range.to > range.from)) return;
      userView = { from: range.from, to: range.to };
      if (deps.onUserPan) deps.onUserPan();
    }

    function clearUserView() {
      userView = null;
    }

    function userHoldsView() {
      return !!(userView && isFinite(userView.from) && isFinite(userView.to) && userView.to > userView.from);
    }

    function holdView() {
      noteUserView();
    }

    function captureRange() {
      if (!S.chart) return null;
      try {
        var range = S.chart.timeScale().getVisibleLogicalRange();
        if (!range || !isFinite(range.from) || !isFinite(range.to)) return null;
        return { from: range.from, to: range.to };
      } catch (err) { return null; }
    }

    function restoreRange(range) {
      if (!S.chart || !range || !isFinite(range.from) || !isFinite(range.to)) return;
      var prevBusy = seriesBusy;
      seriesBusy = true;
      lockRanges();
      try { S.chart.timeScale().setVisibleLogicalRange({ from: range.from, to: range.to }); } catch (err) { /* ignore */ }
      stampChartRange($("chart"), S.chart);
      Object.keys(panes).forEach(function (kind) {
        var pane = panes[kind];
        if (!pane || !pane.chart || (pane.el && pane.el.hidden)) return;
        try { pane.chart.timeScale().setVisibleLogicalRange({ from: range.from, to: range.to }); } catch (err2) { /* ignore */ }
        stampChartRange(pane.el, pane.chart);
      });
      unlockRanges();
      seriesBusy = prevBusy;
      publishChartView();
    }

    /* Play / Step forward, after the revealed bar moves from prevLatest to
       nextLatest. Indexes are logical bar positions in the range captured
       before the series update. The zoom width stays put: either the window
       does not move, or both edges shift by the same amount. */
    function replayViewport(range, prevLatest, nextLatest) {
      if (!range || !isFinite(range.from) || !isFinite(range.to) || !(range.to > range.from)) return null;
      if (!isFinite(prevLatest) || !isFinite(nextLatest) || !(nextLatest > prevLatest)) return null;
      var from = range.from;
      var to = range.to;
      var width = to - from;
      if (prevLatest > to + 1) return { from: from, to: to };
      var rightBuffer = Math.max(6, Math.round(width * 0.15));
      if (nextLatest <= to - rightBuffer) return { from: from, to: to };
      if (prevLatest >= from && prevLatest <= to + 1 && nextLatest > to - rightBuffer) {
        var shift = nextLatest - (to - rightBuffer);
        if (shift < 1) shift = 1;
        return { from: from + shift, to: to + shift };
      }
      return { from: from, to: to };
    }

    function beginSeriesUpdate() {
      seriesBusy = true;
      lockRanges();
    }

    function endSeriesUpdate() {
      seriesBusy = false;
      unlockRanges();
    }

    function resetChartView() {
      if (!S.chart) return;
      clearUserView();
      priceLock = null;
      dragProviders = false;
      pushPriceLock();
      try { S.chart.priceScale("right").applyOptions({ autoScale: true }); } catch (err) { /* ignore */ }
      Object.keys(panes).forEach(function (key) { releasePaneScale(panes[key]); });
      var count = S.painted && S.painted.length ? S.painted.length : 0;
      if (count < 1) {
        try { S.chart.timeScale().fitContent(); } catch (err2) { /* ignore */ }
      } else {
        var latestIndex = count - 1;
        var from = latestIndex - 85;
        var to = latestIndex + 15;
        if (from < 0) from = 0;
        if (!(to > from)) to = from + 1;
        var prevBusy = seriesBusy;
        seriesBusy = true;
        lockRanges();
        var range = { from: from, to: to };
        try { S.chart.timeScale().setVisibleLogicalRange(range); } catch (err3) { /* ignore */ }
        stampChartRange($("chart"), S.chart);
        Object.keys(panes).forEach(function (key) {
          var pane = panes[key];
          if (!pane || !pane.chart) return;
          try { pane.chart.timeScale().setVisibleLogicalRange(range); } catch (err4) { /* ignore */ }
          stampChartRange(pane.el, pane.chart);
        });
        unlockRanges();
        seriesBusy = prevBusy;
        publishChartView();
      }
      var node = $("chart");
      if (node) node.dataset.priceSpan = "auto";
      if (drawings) drawings.render();
      paintOverlay();
      placeBracketMarks();
    }

    function resetExtraView() {
      if (!extra.chart) return;
      extra.priceLock = null;
      pushExtraLock();
      try { extra.chart.priceScale("right").applyOptions({ autoScale: true }); } catch (err) { /* ignore */ }
      try { extra.chart.timeScale().fitContent(); } catch (err2) { /* ignore */ }
      var node = $("chart-b");
      if (node) node.dataset.priceSpan = "auto";
    }

    function copyText(text) {
      if (!text) return;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).catch(function () { copyTextFallback(text); });
        return;
      }
      copyTextFallback(text);
    }

    function copyTextFallback(text) {
      var area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("aria-hidden", "true");
      document.body.appendChild(area);
      area.select();
      try { document.execCommand("copy"); } catch (err) { /* ignore */ }
      document.body.removeChild(area);
    }

    function cursorUtc() {
      var bar = S.bars && S.bars.length ? S.bars[Math.min(S.cursor || 0, S.bars.length - 1)] : null;
      return bar ? bar.t : Date.now();
    }

    function currentBarColors() {
      var up = barTone(true);
      var down = barTone(false);
      return {
        upBody: up.body,
        upBorder: up.border,
        upWick: up.wick,
        downBody: down.body,
        downBorder: down.border,
        downWick: down.wick
      };
    }

    function fillBarColorForm() {
      var colors = currentBarColors();
      function set(id, value) {
        var el = $(id);
        if (el && /^#[0-9a-fA-F]{6}$/.test(value || "")) el.value = value;
      }
      set("color-up-body", colors.upBody);
      set("color-up-border", colors.upBorder);
      set("color-up-wick", colors.upWick);
      set("color-down-body", colors.downBody);
      set("color-down-border", colors.downBorder);
      set("color-down-wick", colors.downWick);
    }

    function readColorForm() {
      var base = currentBarColors();
      function val(id, fallback) {
        var el = $(id);
        var value = el && el.value ? el.value : fallback;
        return /^#[0-9a-fA-F]{6}$/.test(value) ? value : fallback;
      }
      return {
        upBody: val("color-up-body", base.upBody),
        upBorder: val("color-up-border", base.upBorder),
        upWick: val("color-up-wick", base.upWick),
        downBody: val("color-down-body", base.downBody),
        downBorder: val("color-down-border", base.downBorder),
        downWick: val("color-down-wick", base.downWick)
      };
    }

    function applyBarColors() {
      if (!S.candle) return;
      try { S.candle.applyOptions(mainSeriesOptions().options); } catch (err) { /* ignore */ }
      forceFull = true;
      if (deps.repaint) deps.repaint();
      paintOverlay();
      if (drawings) drawings.render();
    }

    function openBarColors() {
      var dialog = $("bar-color-dialog");
      if (!dialog) return;
      fillBarColorForm();
      if (dialog.showModal && !dialog.open) dialog.showModal();
    }

    function ctxIcon(name) {
      var paths = {
        reset: '<path d="M4 12a8 8 0 1 0 2.2-5.5"/><path d="M4 4v4h4"/>',
        copy: '<rect x="8" y="8" width="10" height="12" rx="1.5"/><path d="M6 16H5.5A1.5 1.5 0 0 1 4 14.5v-9A1.5 1.5 0 0 1 5.5 4h7A1.5 1.5 0 0 1 14 5.5V6"/>',
        paste: '<path d="M8 6h8v14H8z"/><path d="M10 6V4h4v2"/>',
        hline: '<path d="M4 12h16"/><path d="M8 9v6M16 9v6"/>',
        buy: '<path d="M12 19V6"/><path d="M7 11l5-5 5 5"/>',
        sell: '<path d="M12 5v13"/><path d="M7 13l5 5 5-5"/>',
        order: '<rect x="6" y="4" width="12" height="16" rx="1.5"/><path d="M9 9h6M9 13h6M9 17h4"/>',
        lock: '<rect x="6" y="11" width="12" height="8" rx="1.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
        tree: '<path d="M12 4v16M12 9h5M12 15H7"/>',
        profile: '<path d="M5 19V9M10 19V5M15 19v-7M20 19V8"/>',
        trash: '<path d="M5 7h14M9 7V5h6v2M8 7l1 12h6l1-12"/>',
        swap: '<path d="M7 7h11M15 4l3 3-3 3M17 17H6M9 14l-3 3 3 3"/>',
        gear: '<circle cx="12" cy="12" r="3"/><path d="M12 4v2M12 18v2M4 12h2M18 12h2"/>'
      };
      return '<span class="bt-ctx-ico" aria-hidden="true"><svg viewBox="0 0 24 24">' + (paths[name] || "") + "</svg></span>";
    }

    function ctxItem(act, iconName, label, shortcut, extra) {
      return '<button type="button" role="menuitem" data-ctx="' + act + '"' + (extra || "") + ">" +
        ctxIcon(iconName) + '<span class="bt-ctx-label">' + label + "</span>" +
        (shortcut ? "<kbd>" + shortcut + "</kbd>" : "") + "</button>";
    }

    function activePrice() {
      if (hoverPrice != null && isFinite(hoverPrice)) return hoverPrice;
      return deps.marketPrice ? deps.marketPrice() : null;
    }

    function orderKindFor(side, price) {
      var market = deps.marketPrice ? deps.marketPrice() : null;
      if (market == null || price == null || !isFinite(price)) return "limit";
      if (side === "long") return price > market ? "stop" : "limit";
      return price > market ? "limit" : "stop";
    }

    function pasteChart() {
      function apply(text) {
        var n = Number(String(text || "").replace(/,/g, "").trim());
        if (!isFinite(n) || !drawings) return;
        drawings.addHorizontal(n, cursorUtc());
      }
      if (clipPrice != null && isFinite(clipPrice)) {
        apply(String(clipPrice));
        return;
      }
      if (navigator.clipboard && navigator.clipboard.readText) {
        navigator.clipboard.readText().then(apply).catch(function () {});
      }
    }

    function removeIndicators() {
      S.studies = [];
      selectedId = "";
      settingsId = "";
      sync();
      touch();
    }

    function ensureObjectTree() {
      var box = $("object-tree");
      if (box) return box;
      box = document.createElement("div");
      box.id = "object-tree";
      box.className = "bt-object-tree";
      box.hidden = true;
      box.setAttribute("role", "dialog");
      box.setAttribute("aria-label", "Object tree");
      document.body.appendChild(box);
      box.addEventListener("click", function (event) {
        var btn = event.target && event.target.closest ? event.target.closest("[data-tree]") : null;
        if (!btn) return;
        var kind = btn.getAttribute("data-tree");
        if (kind === "study") {
          selectedId = btn.getAttribute("data-id") || "";
          renderLegendStructure();
        } else if (kind === "draw" && drawings && drawings.select) {
          drawings.select(btn.getAttribute("data-id"));
          syncSwatch();
        }
      });
      return box;
    }

    function renderObjectTree() {
      var box = ensureObjectTree();
      var studies = S.studies || [];
      var draws = drawings && drawings.exportItems ? drawings.exportItems() : [];
      var html = "<h3>Indicators</h3>";
      if (!studies.length) html += "<p class=\"bt-menu-note\">No indicators</p>";
      else {
        html += "<ul>";
        studies.forEach(function (study) {
          html += '<li><button type="button" data-tree="study" data-id="' + deps.esc(study.id) + '">' + deps.esc(labelOf(study)) + "</button></li>";
        });
        html += "</ul>";
      }
      html += "<h3>Drawings</h3>";
      if (!draws.length) html += "<p class=\"bt-menu-note\">No drawings</p>";
      else {
        html += "<ul>";
        draws.forEach(function (item) {
          html += '<li><button type="button" data-tree="draw" data-id="' + deps.esc(item.id) + '">' + deps.esc(item.type || "Drawing") + "</button></li>";
        });
        html += "</ul>";
      }
      box.innerHTML = html;
    }

    function toggleObjectTree(x, y) {
      var box = ensureObjectTree();
      var open = box.hidden;
      box.hidden = !open;
      treeGuard = Date.now();
      if (!open) return;
      renderObjectTree();
      placeFixed(box, x || 80, y || 80);
    }

    function runChartAction(act, price) {
      var priced = price != null && isFinite(price);
      if (act === "reset") {
        if (menuOwner === "extra") resetExtraView();
        else resetChartView();
      }
      else if (act === "copy" && priced) {
        clipPrice = price;
        copyText(deps.px ? deps.px(price) : String(price));
      } else if (act === "paste") pasteChart();
      else if (act === "hline" && drawings && priced) drawings.addHorizontal(price, cursorUtc());
      else if (act === "buy" && priced && deps.onContextOrder) deps.onContextOrder("long", price, orderKindFor("long", price));
      else if (act === "sell" && priced && deps.onContextOrder) deps.onContextOrder("short", price, orderKindFor("short", price));
      else if (act === "prefill" && priced && deps.onPrefillOrder) deps.onPrefillOrder(price, orderKindFor("long", price));
      else if (act === "lock") cursorLock = cursorLock == null ? (S.painted && S.hover != null && S.painted[S.hover] ? S.painted[S.hover].time : (S.painted && S.painted.length ? S.painted[S.painted.length - 1].time : null)) : null;
      else if (act === "tree") toggleObjectTree(72, 72);
      else if (act === "profile") toggleProfile();
      else if (act === "remove-ind") removeIndicators();
      else if (act === "remove-draw" && drawings && drawings.clearAll) drawings.clearAll();
      else if (act === "delete" && drawings) drawings.deleteSelected();
      else if (act === "set-tp" && priced && deps.onBracketPrice) deps.onBracketPrice("target", price);
      else if (act === "set-sl" && priced && deps.onBracketPrice) deps.onBracketPrice("stop", price);
      else if (act === "rebracket" && deps.onReaddBracket) deps.onReaddBracket();
      else if (act === "reverse" && deps.onReverse) deps.onReverse();
      else if (act === "colors") openBarColors();
      syncSwatch();
    }

    function ensureChartMenu() {
      var menu = $("chart-context");
      if (menu) return menu;
      menu = document.createElement("div");
      menu.id = "chart-context";
      menu.className = "bt-draw-menu bt-ctx";
      menu.hidden = true;
      menu.setAttribute("role", "menu");
      menu.setAttribute("aria-label", "Chart");
      document.body.appendChild(menu);
      menu.addEventListener("contextmenu", function (event) { event.preventDefault(); });
      menu.addEventListener("click", function (event) {
        var btn = event.target && event.target.closest ? event.target.closest("[data-ctx]") : null;
        if (!btn || btn.disabled) return;
        event.preventDefault();
        event.stopPropagation();
        var act = btn.getAttribute("data-ctx");
        var price = Number(menu.getAttribute("data-price"));
        if (act === "tree") treeGuard = Date.now();
        runChartAction(act, price);
        if (act !== "tree") closeChartMenu();
        else closeChartMenu();
      });
      return menu;
    }

    function positionMenuHtml(price, text) {
      var pos = S.engine && S.engine.position;
      if (!pos || price == null || !isFinite(price)) return "";
      var market = deps.marketPrice ? deps.marketPrice() : null;
      if (market == null || !isFinite(market)) market = pos.entry;
      if (market == null || !isFinite(market) || price === market) {
        if (pos.stop == null || pos.target == null) {
          return ctxItem("rebracket", "order", "Re-add Bracket") + '<div class="bt-ctx-sep" role="separator"></div>';
        }
        return "";
      }
      var long = pos.side !== "short";
      var above = price > market;
      var takeProfit = long ? above : !above;
      var pnl = legPnlText(pos, price);
      var html = "";
      if (takeProfit) {
        var tpVerb = pos.target != null ? "Move Take Profit" : "Add Take Profit";
        html += ctxItem("set-tp", "buy", tpVerb + " @ " + (text || price) + (pnl ? " " + pnl : ""));
      } else {
        var slVerb = pos.stop != null ? "Move Stop Loss" : "Add Stop Loss";
        html += ctxItem("set-sl", "sell", slVerb + " @ " + (text || price) + (pnl ? " " + pnl : ""));
      }
      if (pos.stop == null || pos.target == null) html += ctxItem("rebracket", "order", "Re-add Bracket");
      return html + '<div class="bt-ctx-sep" role="separator"></div>';
    }

    function openChartMenu(x, y, info) {
      menuOwner = info && info.owner === "extra" ? "extra" : "main";
      closeDrawMenu();
      closeFlyout();
      setMenu(false);
      setTypeMenu(false);
      var menu = ensureChartMenu();
      var price = info && info.price;
      var priced = price != null && isFinite(price);
      var text = priced ? (deps.px ? deps.px(price) : String(price)) : "";
      var qty = deps.orderQty ? deps.orderQty() : 1;
      var symbol = deps.orderSymbol ? deps.orderSymbol() : "contract";
      var buyKind = priced ? orderKindFor("long", price) : "limit";
      var sellKind = priced ? orderKindFor("short", price) : "stop";
      var indCount = (S.studies || []).length;
      var drawCount = drawings && drawings.exportItems ? drawings.exportItems().length : 0;
      var html = "";
      if (S.engine && S.engine.position) {
        html += ctxItem("reverse", "swap", "Reverse position");
        html += '<div class="bt-ctx-sep" role="separator"></div>';
      }
      if (info && info.owner !== "extra") html += positionMenuHtml(priced ? price : null, text);
      html += ctxItem("reset", "reset", "Reset chart view", "Alt + R");
      html += '<div class="bt-ctx-sep" role="separator"></div>';
      html += ctxItem("copy", "copy", "Copy price " + (text || ""), "", priced ? "" : " disabled");
      html += ctxItem("paste", "paste", "Paste", "Ctrl + V");
      html += '<div class="bt-ctx-sep" role="separator"></div>';
      html += ctxItem("hline", "hline", "Add horizontal line at " + (text || "price") + "…", "Alt + H", priced ? "" : " disabled");
      html += ctxItem("buy", "buy", "Buy " + qty + " " + deps.esc(symbol) + " @ " + (text || "price") + " " + buyKind, "Alt + Shift + B", priced ? "" : " disabled");
      html += ctxItem("sell", "sell", "Sell " + qty + " " + deps.esc(symbol) + " @ " + (text || "price") + " " + sellKind, "", priced ? "" : " disabled");
      html += ctxItem("prefill", "order", "Add order on " + deps.esc(symbol) + " @ " + (text || "price") + "…", "Shift + T", priced ? "" : " disabled");
      html += '<div class="bt-ctx-sep" role="separator"></div>';
      html += ctxItem("lock", "lock", "Lock vertical cursor line by time", "", cursorLock != null ? ' class="is-on" aria-checked="true"' : "");
      html += '<div class="bt-ctx-sep" role="separator"></div>';
      html += ctxItem("tree", "tree", "Object tree", "");
      html += ctxItem("profile", "profile", "Toggle Session Volume Profile", "");
      html += ctxItem("remove-ind", "trash", "Remove " + indCount + " indicator" + (indCount === 1 ? "" : "s"), "");
      if (drawCount) html += ctxItem("remove-draw", "trash", "Remove " + drawCount + " drawing" + (drawCount === 1 ? "" : "s"), "");
      html += '<div class="bt-ctx-sep" role="separator"></div>';
      html += ctxItem("colors", "gear", "Settings…", "");
      menu.innerHTML = html;
      if (priced) menu.setAttribute("data-price", String(price));
      else menu.removeAttribute("data-price");
      placeFixed(menu, x, y);
    }

    function applyTheme() {
      var look = theme();
      if (S.chart) {
        try { S.chart.applyOptions(chartOptions(look, true, { top: 0.08, bottom: 0.22 })); } catch (err) { /* ignore */ }
      }
      Object.keys(panes).forEach(function (kind) {
        try { panes[kind].chart.applyOptions(chartOptions(look, false, { top: 0.22, bottom: 0.08 })); } catch (err2) { /* ignore */ }
      });
      layoutState.applied = "";
      if (replayLayoutActive()) layoutPanes();
      applyBarColors();
      syncLines();
      if (extra.chart) {
        try { extra.chart.applyOptions(chartOptions(look, true, { top: 0.08, bottom: 0.18 })); } catch (err3) { /* ignore */ }
      }
    }

    function scaleMetricsOf(chart) {
      var margins = { top: 0.08, bottom: 0.22 };
      var scaleW = 0;
      var timeH = 0;
      if (!chart) return { margins: margins, scaleW: scaleW, timeH: timeH };
      try {
        var opts = chart.priceScale("right").options();
        if (opts && opts.scaleMargins) margins = opts.scaleMargins;
        scaleW = chart.priceScale("right").width() || 0;
      } catch (err) { /* chart not ready */ }
      try { timeH = chart.timeScale().height() || 0; } catch (err2) { timeH = 0; }
      return { margins: margins, scaleW: scaleW, timeH: timeH };
    }

    function innerPriceWindow(el, chart, series) {
      if (!el || !chart || !series) return null;
      var box = scaleMetricsOf(chart);
      var paneH = Math.max(1, (el.clientHeight || 1) - (box.timeH || 0));
      var topM = paneH * (Number(box.margins.top) || 0);
      var botM = paneH * (Number(box.margins.bottom) || 0);
      var topPrice = null;
      var botPrice = null;
      try {
        topPrice = series.coordinateToPrice(topM);
        botPrice = series.coordinateToPrice(paneH - botM);
      } catch (err) { return null; }
      if (topPrice == null || botPrice == null || topPrice === botPrice) return null;
      var innerH = Math.max(1, paneH - topM - botM);
      return {
        from: Math.min(topPrice, botPrice),
        to: Math.max(topPrice, botPrice),
        perPx: (topPrice - botPrice) / innerH
      };
    }

    function scaleAroundSpan(span, factor) {
      var mid = (span.from + span.to) / 2;
      var half = Math.max(Math.abs(span.to - span.from) / 2 * factor, Math.abs(mid) * 0.00002 + 0.01);
      return { from: mid - half, to: mid + half };
    }

    function priceSpanNow(el, chart, series, lock) {
      if (lock && lock.to > lock.from) return { from: lock.from, to: lock.to };
      var seeded = innerPriceWindow(el, chart, series);
      if (!seeded) return null;
      return { from: seeded.from, to: seeded.to };
    }

    function zoomTime(chart, factor) {
      if (!chart) return;
      var range = null;
      try { range = chart.timeScale().getVisibleLogicalRange(); } catch (err) { return; }
      if (!range) return;
      var mid = (range.from + range.to) / 2;
      var half = Math.max(2, (range.to - range.from) / 2 * factor);
      try { chart.timeScale().setVisibleLogicalRange({ from: mid - half, to: mid + half }); } catch (err2) { /* ignore */ }
      if (chart === S.chart) noteUserView();
    }

    function scrollTime(chart, dir) {
      if (!chart) return;
      var range = null;
      try { range = chart.timeScale().getVisibleLogicalRange(); } catch (err) { return; }
      if (!range) return;
      var shift = (range.to - range.from) * 0.2 * dir;
      try { chart.timeScale().setVisibleLogicalRange({ from: range.from + shift, to: range.to + shift }); } catch (err2) { /* ignore */ }
      if (chart === S.chart) noteUserView();
    }

    var SWIPE_LOCK_PX = 8;
    var SWIPE_HOLD_MS = 450;

    var stackGlide = null;
    var stackScrollAt = 0;
    var scrollSyncRaf = 0;

    function notePaneScroll() {
      stackScrollAt = performance.now();
    }

    function paneScrollRecent() {
      return performance.now() - stackScrollAt < 200;
    }

    function schedulePaneScrollbar() {
      if (scrollSyncRaf) return;
      scrollSyncRaf = requestAnimationFrame(function () {
        scrollSyncRaf = 0;
        syncPaneScrollbar();
      });
    }

    function clampStackScroll(stack, value) {
      var max = Math.max(0, stack.scrollHeight - stack.clientHeight);
      if (value < 0) return 0;
      if (value > max) return max;
      return value;
    }

    function cancelStackGlide() {
      if (stackGlide && stackGlide.raf) cancelAnimationFrame(stackGlide.raf);
      stackGlide = null;
    }

    /* A mouse-wheel notch is a large pixel delta. A trackpad sends a stream of small ones. */
    function overDesktopScrollbar(event) {
      if (!event || document.body.classList.contains("bt-mobile-replay")) return false;
      var bar = document.getElementById("bt-ind-scrollbar");
      if (!bar || bar.hidden || !bar.classList.contains("is-on")) return false;
      var rect = bar.getBoundingClientRect();
      if (event.clientY < rect.top - 1 || event.clientY > rect.bottom + 1) return false;
      return event.clientX >= rect.right - 14 && event.clientX <= rect.right + 2;
    }

    function wheelIsTrackpad(event) {
      if (!event || event.deltaMode !== 0) return false;
      var dy = Math.abs(event.deltaY || 0);
      var dx = Math.abs(event.deltaX || 0);
      if (dy >= 40 && (Math.round(dy) % 40 === 0 || Math.round(dy) % 100 === 0 || Math.round(dy) % 120 === 0)) return false;
      return dy < 50 && dx < 50;
    }

    function glideStackScroll(stack, target) {
      target = clampStackScroll(stack, target);
      var from = stack.scrollTop;
      if (Math.abs(target - from) < 0.5) {
        stack.scrollTop = target;
        cancelStackGlide();
        return;
      }
      cancelStackGlide();
      var start = performance.now();
      var dur = 160;
      stackGlide = { target: target, raf: 0 };
      function step(now) {
        if (!stackGlide || stackGlide.target !== target) return;
        notePaneScroll();
        var t = (now - start) / dur;
        if (t >= 1) {
          stack.scrollTop = target;
          stackGlide = null;
          return;
        }
        var e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
        stack.scrollTop = from + (target - from) * e;
        stackGlide.raf = requestAnimationFrame(step);
      }
      stackGlide.raf = requestAnimationFrame(step);
    }

    function scrollIndicatorStack(stack, deltaY, event) {
      if (!stack || !deltaY) return;
      notePaneScroll();
      var mobile = document.body.classList.contains("bt-mobile-replay");
      if (mobile || wheelIsTrackpad(event)) {
        cancelStackGlide();
        stack.scrollTop = clampStackScroll(stack, stack.scrollTop + deltaY);
        return;
      }
      var base = stackGlide ? stackGlide.target : stack.scrollTop;
      glideStackScroll(stack, base + deltaY);
    }

    function fitSelectWidth(el) {
      if (!el) return 0;
      var label = el.options && el.options[el.selectedIndex] ? el.options[el.selectedIndex].text : "";
      var cs = getComputedStyle(el);
      var canvas = fitSelectWidth.canvas || (fitSelectWidth.canvas = document.createElement("canvas"));
      var ctx = canvas.getContext("2d");
      ctx.font = "800 11px " + (cs.fontFamily || "sans-serif");
      var text = Math.ceil(ctx.measureText(label || "15m").width);
      var w = Math.max(32, text + 3 + 12 + 2);
      el.style.boxSizing = "border-box";
      el.style.fontSize = "11px";
      el.style.padding = "0 12px 0 3px";
      el.style.width = w + "px";
      el.style.minWidth = w + "px";
      el.style.flex = "0 0 " + w + "px";
      el.style.overflow = "visible";
      el.style.textOverflow = "clip";
      return w;
    }

    function setBarBox(el, w, h) {
      if (!el) return;
      el.style.boxSizing = "border-box";
      el.style.width = w + "px";
      el.style.height = h + "px";
      el.style.minWidth = w + "px";
      el.style.minHeight = h + "px";
      el.style.flex = "0 0 " + w + "px";
    }

    function syncPlayHint() {
      var bar = $("bt-m-play");
      var scroller = $("bt-m-play-scroll");
      if (!bar || !scroller) return;
      var max = scroller.scrollWidth - scroller.clientWidth;
      bar.classList.toggle("is-play-end", max <= 1 || scroller.scrollLeft >= max - 2);
    }

    /* Phone replay bar. Circle and pill sizes are the ones that used to fit
       the whole row, including the timezone and calendar. Those two sit on
       the next snap page, and the width they free becomes even gaps from
       the slider through the pencil. The hint sits past the pencil. */
    function fitMobileReplayBar() {
      if (!fitMobileReplayBar.bound) {
        fitMobileReplayBar.bound = true;
        window.addEventListener("resize", function () { fitMobileReplayBar(); });
      }
      var bar = $("bt-m-play");
      if (!bar || !document.body.classList.contains("bt-mobile-replay")) return;
      var scroller = $("bt-m-play-scroll");
      if (scroller && scroller.getAttribute("data-play-scroll") !== "1") {
        scroller.setAttribute("data-play-scroll", "1");
        scroller.addEventListener("scroll", function () { syncPlayHint(); }, { passive: true });
      }
      var tab = document.getElementById("bt-m-panel-toggle");
      var tabW = tab ? Math.ceil(tab.getBoundingClientRect().width) : 24;
      if (!(tabW > 0)) tabW = 24;
      var hintW = 16;
      var hintGap = 2;
      bar.style.paddingLeft = "4px";
      bar.style.paddingRight = (tabW + 4) + "px";
      var hint = $("bt-m-play-hint");
      if (hint) {
        hint.style.width = hintW + "px";
        hint.style.right = (tabW + 4) + "px";
      }
      var cs = getComputedStyle(bar);
      var full = bar.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      if (!(full > 80)) return;
      var scrollW = Math.max(80, full - hintW - hintGap);
      if (scroller) scroller.style.width = scrollW + "px";
      var readout = $("speed-readout");
      var speed = $("speed");
      if (readout) {
        readout.style.width = "auto";
        readout.style.flex = "0 0 auto";
        readout.style.minWidth = "0";
        readout.style.whiteSpace = "nowrap";
        readout.style.fontFamily = "var(--font)";
        readout.style.fontSize = "14px";
        readout.style.fontWeight = "700";
        readout.style.letterSpacing = "0";
      }
      var readW = readout ? Math.ceil(readout.getBoundingClientRect().width) : 18;
      if (readW < 12) readW = 12;
      var tfW = fitSelectWidth($("step-tf"));
      var tzW = fitSelectWidth($("tz-select"));
      var circleCount = 6;
      function freeSpace(slider, circle, playD) {
        return full - (readW + 4 + slider + circle * circleCount + playD + tfW + tzW);
      }
      var slider = 98;
      var circle = 36;
      var playD = 40;
      var free = freeSpace(slider, circle, playD);
      if (free < 0) {
        slider = Math.max(60, slider + free);
        free = freeSpace(slider, circle, playD);
      }
      if (free < 0) {
        var over = -free;
        var cut = Math.ceil(over / (circleCount + 1));
        circle = Math.max(32, circle - cut);
        playD = Math.max(circle, Math.max(32, playD - cut));
        if (playD > circle + 4) playD = circle + 4;
        free = freeSpace(slider, circle, playD);
      }
      if (free < 0) {
        slider = 60;
        circle = 32;
        playD = 32;
        free = freeSpace(slider, circle, playD);
      }
      if (free < 0) {
        var room = circleCount + 1;
        var cutMore = Math.ceil((-free) / room);
        circle = Math.max(28, 32 - cutMore);
        playD = Math.max(circle, 32 - cutMore);
        free = freeSpace(slider, circle, playD);
      }
      var packed = [$("step-back"), $("reverse-play"), $("step"), $("select-bar"), $("draw-pencil"), $("clock")];
      packed.forEach(function (el) { setBarBox(el, circle, circle); });
      setBarBox($("play"), playD, playD);
      if (speed) {
        speed.style.width = slider + "px";
        speed.style.minWidth = Math.max(60, slider) + "px";
        speed.style.flex = "0 0 " + slider + "px";
        speed.style.maxWidth = "none";
        speed.style.padding = "0";
      }
      var speedWrap = speed && speed.parentNode;
      if (speedWrap && speedWrap.classList && speedWrap.classList.contains("bt-speed")) {
        speedWrap.style.flexDirection = "row";
        speedWrap.style.alignItems = "center";
        speedWrap.style.gap = "4px";
        speedWrap.style.width = "auto";
        speedWrap.style.minWidth = "0";
        speedWrap.style.flex = "0 0 auto";
      }
      var cluster = readW + 4 + slider;
      var visible = cluster + circle * 4 + playD + circle + tfW;
      var gaps = 7;
      var spare = scrollW - visible;
      if (spare < 0 && circle > 26) {
        var shrink = Math.min(circle - 26, Math.ceil(-spare / 6));
        circle -= shrink;
        playD = Math.max(circle, playD - shrink);
        packed.forEach(function (el) { setBarBox(el, circle, circle); });
        setBarBox($("play"), playD, playD);
        visible = cluster + circle * 4 + playD + circle + tfW;
        spare = scrollW - visible;
      }
      var gap = gaps > 0 ? Math.max(0, spare / gaps) : 0;
      var main = $("bt-m-play-main");
      var more = $("bt-m-play-more");
      if (main) {
        main.style.gap = gap + "px";
        main.style.justifyContent = "flex-start";
        main.style.padding = "0";
      }
      if (scroller) scroller.style.gap = gap + "px";
      if (more) {
        more.style.gap = gap + "px";
        more.style.padding = "0";
      }
      syncPlayHint();
    }

    function touchInIndicatorStack(node) {
      var stack = $("pane-stack");
      return !!(stack && node && stack.contains(node) && stack.classList.contains("is-scroll"));
    }

    function onPaneScrollbar(node) {
      return !!(node && node.closest && node.closest(".bt-ind-scrollbar"));
    }

    function pointInPaneScrollbar(x, y) {
      var bar = document.getElementById("bt-ind-scrollbar");
      if (!bar || bar.hidden || !bar.classList.contains("is-on")) return false;
      if (x == null || y == null) return false;
      var rect = bar.getBoundingClientRect();
      return x >= rect.left - 1 && x <= rect.right + 1 && y >= rect.top - 1 && y <= rect.bottom + 1;
    }

    function eventClient(event) {
      var t = event.touches && event.touches[0];
      if (t) return { x: t.clientX, y: t.clientY };
      var c = event.changedTouches && event.changedTouches[0];
      if (c) return { x: c.clientX, y: c.clientY };
      return { x: event.clientX, y: event.clientY };
    }

    /* Overlay scrollbar for the phone indicator stack. The thumb stays under
       the finger: pointer travel maps through the thumb's track range. */
    function ensurePaneScrollbar() {
      var stack = $("pane-stack");
      if (!stack) return null;
      var bar = document.getElementById("bt-ind-scrollbar");
      if (bar) return bar;
      bar = document.createElement("div");
      bar.id = "bt-ind-scrollbar";
      bar.className = "bt-ind-scrollbar";
      bar.hidden = true;
      bar.setAttribute("role", "scrollbar");
      bar.setAttribute("aria-orientation", "vertical");
      bar.setAttribute("aria-label", "Indicator panes");
      bar.setAttribute("aria-controls", "pane-stack");
      bar.setAttribute("aria-hidden", "true");
      var track = document.createElement("div");
      track.className = "bt-ind-scrollbar-track";
      var thumb = document.createElement("div");
      thumb.className = "bt-ind-scrollbar-thumb";
      bar.appendChild(track);
      bar.appendChild(thumb);
      bindPaneScrollbar(bar);
      if (!stack.dataset.paneScrollWatch) {
        stack.dataset.paneScrollWatch = "1";
        stack.addEventListener("scroll", function () {
          notePaneScroll();
          schedulePaneScrollbar();
        }, { passive: true });
      }
      return bar;
    }

    function paneScrollMetrics(stack, bar) {
      var trackH = bar ? bar.clientHeight : (stack ? stack.clientHeight : 0);
      var inset = 3;
      var inner = Math.max(1, trackH - inset * 2);
      var max = stack ? Math.max(0, stack.scrollHeight - stack.clientHeight) : 0;
      var ratio = stack && stack.scrollHeight > 0 ? stack.clientHeight / stack.scrollHeight : 1;
      var thumbH = Math.round(inner * ratio);
      if (thumbH < 16) thumbH = 16;
      if (thumbH > inner) thumbH = inner;
      var room = inner - thumbH;
      var hitH = Math.max(48, thumbH);
      if (hitH > trackH) hitH = trackH;
      return {
        inset: inset,
        max: max,
        thumbH: thumbH,
        hitH: hitH,
        travel: room > 0 ? room : 0
      };
    }

    function syncPaneScrollbar() {
      var stack = $("pane-stack");
      if (!stack) return;
      var mobile = document.body.classList.contains("bt-mobile-replay");
      var desktopReplay = document.body.classList.contains("bt-mode-replay") && !mobile;
      if (!mobile && !desktopReplay) {
        var idle = document.getElementById("bt-ind-scrollbar");
        if (idle) {
          idle.hidden = true;
          idle.classList.remove("is-on");
          idle.setAttribute("aria-hidden", "true");
        }
        return;
      }
      var bar = ensurePaneScrollbar();
      if (!bar) return;
      var host = stack.parentNode;
      if (host && bar.parentNode !== host) host.appendChild(bar);
      var max = stack.scrollHeight - stack.clientHeight;
      var show = !stack.hidden &&
        !stack.classList.contains("is-max-hidden") &&
        !stack.classList.contains("is-fill") &&
        stack.classList.contains("is-scroll") &&
        max > 1;
      bar.classList.toggle("is-on", show);
      bar.hidden = !show;
      bar.setAttribute("aria-hidden", show ? "false" : "true");
      if (!show) return;
      var top = stack.offsetTop;
      if (host && host.getBoundingClientRect && bar.offsetParent !== host) {
        top = stack.getBoundingClientRect().top - host.getBoundingClientRect().top;
      }
      var split = stack.querySelector(".bt-pane-split");
      var splitH = split ? split.offsetHeight : 0;
      var insetTop = splitH + 4;
      var insetBot = 4;
      if (insetTop + insetBot > stack.clientHeight - 48) {
        insetTop = Math.min(insetTop, Math.max(0, Math.floor(stack.clientHeight / 5)));
        insetBot = Math.min(insetBot, 4);
      }
      bar.style.top = Math.round(top + insetTop) + "px";
      bar.style.height = Math.max(1, stack.clientHeight - insetTop - insetBot) + "px";
      bar.style.width = mobile ? "24px" : "14px";
      bar.style.right = "0px";
      var box = paneScrollMetrics(stack, bar);
      var thumbTop = box.inset;
      if (box.max > 0 && box.travel > 0) thumbTop += (stack.scrollTop / box.max) * box.travel;
      var thumb = bar.querySelector(".bt-ind-scrollbar-thumb");
      if (thumb) {
        thumb.style.height = box.thumbH + "px";
        thumb.style.top = Math.round(thumbTop) + "px";
      }
      bar.setAttribute("aria-valuemin", "0");
      bar.setAttribute("aria-valuemax", String(Math.round(box.max)));
      bar.setAttribute("aria-valuenow", String(Math.round(stack.scrollTop)));
    }

    function jumpPaneScrollbar(bar, clientY) {
      var stack = $("pane-stack");
      if (!stack || !bar) return;
      var box = paneScrollMetrics(stack, bar);
      if (!(box.max > 0) || !(box.travel > 0)) return;
      var rect = bar.getBoundingClientRect();
      var y = clientY - rect.top - box.inset - box.thumbH / 2;
      if (y < 0) y = 0;
      if (y > box.travel) y = box.travel;
      cancelStackGlide();
      stack.scrollTop = (y / box.travel) * box.max;
      schedulePaneScrollbar();
    }

    function bindPaneScrollbar(bar) {
      if (!bar || bar.dataset.bound === "1") return;
      bar.dataset.bound = "1";
      var drag = null;
      function halt(event) {
        if (event.cancelable) event.preventDefault();
        event.stopPropagation();
      }
      function thumbHit(barEl, x, y) {
        var thumb = barEl.querySelector(".bt-ind-scrollbar-thumb");
        if (!thumb) return false;
        var rect = thumb.getBoundingClientRect();
        var barRect = barEl.getBoundingClientRect();
        var hitH = Math.max(48, rect.height);
        var mid = (rect.top + rect.bottom) / 2;
        var top = mid - hitH / 2;
        var bot = mid + hitH / 2;
        if (top < barRect.top) {
          bot += barRect.top - top;
          top = barRect.top;
        }
        if (bot > barRect.bottom) {
          top -= bot - barRect.bottom;
          bot = barRect.bottom;
        }
        return x >= barRect.left - 1 && x <= barRect.right + 1 && y >= top - 1 && y <= bot + 1;
      }
      function beginGesture(x, y) {
        if (drag && Date.now() - drag.at < 80) return;
        var stack = $("pane-stack");
        if (!stack || !pointInPaneScrollbar(x, y)) return;
        if (!thumbHit(bar, x, y)) {
          drag = { at: Date.now(), mode: "jump", id: null };
          jumpPaneScrollbar(bar, y);
          return;
        }
        var box = paneScrollMetrics(stack, bar);
        drag = {
          at: Date.now(),
          mode: "drag",
          id: null,
          y: y,
          scroll: stack.scrollTop,
          max: box.max,
          travel: box.travel
        };
        bar.classList.add("is-drag");
      }
      function moveGesture(y) {
        if (!drag || drag.mode !== "drag") return;
        var stack = $("pane-stack");
        if (!stack || !(drag.travel > 0) || !(drag.max > 0)) return;
        cancelStackGlide();
        var next = drag.scroll + (y - drag.y) * (drag.max / drag.travel);
        if (next < 0) next = 0;
        if (next > drag.max) next = drag.max;
        stack.scrollTop = next;
        schedulePaneScrollbar();
      }
      function endGesture() {
        if (!drag) return;
        drag = null;
        bar.classList.remove("is-drag");
        syncPaneScrollbar();
      }
      function claimDown(event) {
        var pt = eventClient(event);
        if (!pointInPaneScrollbar(pt.x, pt.y) && !onPaneScrollbar(event.target)) return;
        halt(event);
        beginGesture(pt.x, pt.y);
        if (event.pointerId != null && drag) drag.id = event.pointerId;
        try { bar.setPointerCapture(event.pointerId); } catch (err) { /* touch may not expose a pointer id yet */ }
      }
      function claimMove(event) {
        if (!drag || drag.mode !== "drag") return;
        if (event.pointerId != null && drag.id != null && event.pointerId !== drag.id && !event.touches) return;
        halt(event);
        var pt = eventClient(event);
        moveGesture(pt.y);
      }
      function claimUp(event) {
        if (!drag) return;
        if (event.pointerId != null && drag.id != null && event.pointerId !== drag.id && !event.changedTouches) return;
        halt(event);
        endGesture();
      }
      /* Document capture runs before pane and canvas listeners, so a chart
         canvas under the thumb cannot start a pan or a scale drag. */
      document.addEventListener("pointerdown", claimDown, true);
      document.addEventListener("pointermove", claimMove, true);
      document.addEventListener("pointerup", claimUp, true);
      document.addEventListener("pointercancel", claimUp, true);
      document.addEventListener("touchstart", claimDown, { capture: true, passive: false });
      document.addEventListener("touchmove", claimMove, { capture: true, passive: false });
      document.addEventListener("touchend", claimUp, { capture: true, passive: false });
      document.addEventListener("touchcancel", claimUp, { capture: true, passive: false });
      bar.addEventListener("pointerdown", claimDown, true);
      bar.addEventListener("pointermove", claimMove, true);
      bar.addEventListener("pointerup", claimUp, true);
      bar.addEventListener("pointercancel", claimUp, true);
      bar.addEventListener("touchstart", claimDown, { capture: true, passive: false });
      bar.addEventListener("touchmove", claimMove, { capture: true, passive: false });
      bar.addEventListener("touchend", claimUp, { capture: true, passive: false });
      bar.addEventListener("touchcancel", claimUp, { capture: true, passive: false });
      bar.addEventListener("wheel", function (event) {
        var stack = $("pane-stack");
        if (stack) scrollIndicatorStack(stack, event.deltaY || 0, event);
        halt(event);
      }, { capture: true, passive: false });
      bar.addEventListener("contextmenu", halt, true);
    }

    function paneStackCanScroll(node, dy) {
      var stack = $("pane-stack");
      if (!stack || !node || !stack.contains(node) || !stack.classList.contains("is-scroll")) return false;
      if (node.closest && node.closest(".bt-pane-split")) return false;
      var max = stack.scrollHeight - stack.clientHeight;
      if (max <= 1) return false;
      if (Math.abs(dy) < 2) return true;
      if (dy > 0 && stack.scrollTop <= 0) return false;
      if (dy < 0 && stack.scrollTop >= max - 1) return false;
      return true;
    }

    function blockIdleChartScroll(event, swipeState) {
      if (!document.body.classList.contains("bt-mobile-replay")) return;
      if (!event.cancelable) return;
      if (onPaneScrollbar(event.target)) {
        event.preventDefault();
        return;
      }
      if (event.touches && event.touches.length > 1) return;
      var t = event.touches && event.touches[0];
      if (!t) return;
      if (event.target && event.target.closest && event.target.closest("input, textarea, select, .bt-settings")) return;
      if (swipeState && (swipeState.mode === "x" || swipeState.mode === "free")) {
        event.preventDefault();
        return;
      }
      event.preventDefault();
    }

    function bindChartPageLock() {
      var host = $("bt-m-chart");
      if (!host || host.getAttribute("data-scroll-lock") === "1") return;
      host.setAttribute("data-scroll-lock", "1");
      var origin = { x: 0, y: 0 };
      host.addEventListener("touchstart", function (event) {
        var t = event.touches && event.touches[0];
        if (!t) return;
        origin.x = t.clientX;
        origin.y = t.clientY;
      }, { capture: true, passive: true });
      host.addEventListener("touchmove", function (event) {
        if (!document.body.classList.contains("bt-mobile-replay")) return;
        if (event.touches && event.touches.length > 1) return;
        var t = event.touches && event.touches[0];
        if (!t || !event.cancelable) return;
        if (event.target && event.target.closest && event.target.closest("input, textarea, select, .bt-settings, .bt-draw-sheet")) return;
        blockIdleChartScroll(event, { x: origin.x, y: origin.y, mode: "pending" });
      }, { capture: true, passive: false });
    }

    function applySwipeScroll(swipe, event) {
      if (!swipe || !swipe.manual || swipe.scrollStart == null) return;
      var stack = $("pane-stack");
      if (!stack) return;
      var max = stack.scrollHeight - stack.clientHeight;
      var next = swipe.scrollStart - (event.clientY - swipe.y);
      if (next < 0) next = 0;
      if (max > 0 && next > max) next = max;
      stack.scrollTop = next;
    }

    function cancelChartSwipe(swipe) {
      if (!swipe || swipe.mode === "done") return;
      swipe.mode = "done";
      if (swipe.timer) clearTimeout(swipe.timer);
      swipe.timer = 0;
    }

    var CROSS_HOLD_MS = 1000;
    var CROSS_SLOP = 8;
    var touchCrossChart = null;

    function touchCrosshairOptions(showHorz, showTime) {
      var dotted = window.LightweightCharts.LineStyle.Dotted;
      var show = document.body.classList.contains("bt-mobile-replay") ? !!showHorz : true;
      var mode = document.body.classList.contains("bt-mobile-replay") && touchCrossChart == null
        ? LightweightCharts.CrosshairMode.Hidden
        : LightweightCharts.CrosshairMode.Normal;
      return {
        mode: mode,
        vertLine: {
          color: "#ffffff",
          width: 1,
          style: dotted,
          visible: true,
          labelVisible: !!showTime,
          labelBackgroundColor: "#14332f"
        },
        horzLine: {
          color: "#ffffff",
          width: 1,
          style: dotted,
          visible: show,
          labelVisible: show,
          labelBackgroundColor: "#14332f"
        }
      };
    }

    function suppressMobileCrosshair(chart) {
      if (!chart || !window.LightweightCharts || !document.body.classList.contains("bt-mobile-replay")) return;
      try { chart.applyOptions({ crosshair: { mode: LightweightCharts.CrosshairMode.Hidden } }); } catch (err) { /* chart gone */ }
    }

    function suppressMobileCrosshairs() {
      if (S.chart) suppressMobileCrosshair(S.chart);
      Object.keys(panes).forEach(function (key) {
        if (panes[key] && panes[key].chart) suppressMobileCrosshair(panes[key].chart);
      });
    }

    function paintTouchCrosshair(chart, showHorz) {
      if (!chart || !window.LightweightCharts) return;
      try { chart.applyOptions({ crosshair: touchCrosshairOptions(showHorz, chart === S.chart) }); } catch (err) { /* chart gone */ }
    }

    function timeForFingerX(chart, x) {
      var logical = null;
      try { logical = chart.timeScale().coordinateToLogical(x); } catch (err) { logical = null; }
      if (logical == null || !isFinite(logical) || !S.painted || !S.painted.length) {
        try { return chart.timeScale().coordinateToTime(x); } catch (err2) { return null; }
      }
      var i0 = Math.floor(logical);
      var frac = logical - i0;
      if (i0 < 0) { i0 = 0; frac = 0; }
      if (i0 >= S.painted.length - 1) return S.painted[S.painted.length - 1].time;
      var t0 = S.painted[i0] && S.painted[i0].time;
      var t1 = S.painted[i0 + 1] && S.painted[i0 + 1].time;
      if (t0 == null) return null;
      if (t1 == null || t1 === t0) return t0;
      return t0 + (t1 - t0) * frac;
    }

    function crossTimeText(time) {
      if (typeof time === "number" && isFinite(time)) {
        var d = new Date(time * 1000);
        function z(n) { return (n < 10 ? "0" : "") + n; }
        return z(d.getUTCHours()) + ":" + z(d.getUTCMinutes());
      }
      if (time && time.year) return time.month + "/" + time.day;
      return String(time == null ? "" : time);
    }

    function placeCrossTimeLabel(el, time, x) {
      if (!el) return;
      var tag = el.querySelector(".bt-cross-time");
      if (!tag) {
        tag = document.createElement("div");
        tag.className = "bt-cross-time";
        el.appendChild(tag);
      }
      tag.textContent = crossTimeText(time);
      tag.style.left = Math.round(x) + "px";
      tag.hidden = false;
    }

    function clearCrossTimeLabels() {
      var labels = document.querySelectorAll(".bt-cross-time");
      for (var i = 0; i < labels.length; i++) {
        if (labels[i].parentNode) labels[i].parentNode.removeChild(labels[i]);
      }
    }

    function moveTouchCrosshair(chart, el, series, clientX, clientY) {
      if (!chart || !el || !series) return null;
      touchCrossChart = chart;
      paintTouchCrosshair(chart, true);
      var rect = el.getBoundingClientRect();
      var x = clientX - rect.left;
      var y = clientY - rect.top;
      var time = timeForFingerX(chart, x);
      var price = null;
      try { price = series.coordinateToPrice(y); } catch (err3) { price = null; }
      if ((price == null || !isFinite(price)) && rect.height > 16) {
        var clamped = Math.max(8, Math.min(rect.height - 8, y));
        try { price = series.coordinateToPrice(clamped); } catch (err4) { price = null; }
      }
      if (time == null || price == null || !isFinite(price)) return null;
      crossLock = true;
      try { chart.setCrosshairPosition(price, time, series); } catch (err5) { crossLock = false; return null; }
      var lineX = null;
      var lineY = null;
      try { lineX = chart.timeScale().timeToCoordinate(time); } catch (err6) { lineX = null; }
      try { lineY = series.priceToCoordinate(price); } catch (err7) { lineY = null; }
      S.hover = timeIndex(S.painted, time);
      if (S.hover == null && S.painted && S.painted.length) {
        var logical = null;
        try { logical = chart.timeScale().coordinateToLogical(x); } catch (err8) { logical = null; }
        if (logical != null && isFinite(logical)) {
          var idx = Math.round(logical);
          if (idx < 0) idx = 0;
          if (idx >= S.painted.length) idx = S.painted.length - 1;
          S.hover = idx;
        }
      }
      renderLegendValues();
      function stampVert(targetChart, targetEl) {
        if (!targetChart || !targetEl) return;
        var lx = null;
        try { lx = targetChart.timeScale().timeToCoordinate(time); } catch (errStamp) { lx = null; }
        if (lx == null || !isFinite(lx)) return;
        var box = targetEl.getBoundingClientRect();
        targetEl.dataset.lineX = String(Math.round(box.left + lx));
        targetEl.dataset.crossVert = "1";
      }
      if (S.chart && S.chart !== chart) {
        paintTouchCrosshair(S.chart, false);
        try { S.chart.setCrosshairPosition(S.candle ? (S.painted[S.hover] ? S.painted[S.hover].close : 0) : 0, time, S.candle); } catch (err9) { /* chart gone */ }
        var mainEl = $("chart");
        if (mainEl) mainEl.dataset.crossHorz = "0";
        stampVert(S.chart, mainEl);
      } else if (S.chart === chart) {
        stampVert(S.chart, el);
      }
      Object.keys(panes).forEach(function (key) {
        var pane = panes[key];
        if (!pane || !pane.chart || !pane.crossSeries) return;
        if (pane.chart === chart) {
          stampVert(pane.chart, pane.el);
          return;
        }
        paintTouchCrosshair(pane.chart, false);
        var study = pane.studyId ? findStudy(pane.studyId) : null;
        try { pane.chart.setCrosshairPosition(crossNumber(study, S.hover), time, pane.crossSeries); } catch (err10) { /* pane gone */ }
        if (pane.el) pane.el.dataset.crossHorz = "0";
        stampVert(pane.chart, pane.el);
      });
      crossLock = false;
      el.dataset.crosshair = String(time) + ":" + Number(price).toFixed(4);
      el.dataset.crossX = String(Math.round(clientX));
      el.dataset.crossY = String(Math.round(clientY));
      el.dataset.crossHorz = "1";
      if (lineX != null && isFinite(lineX)) el.dataset.lineX = String(Math.round(rect.left + lineX));
      if (lineY != null && isFinite(lineY)) el.dataset.lineY = String(Math.round(rect.top + lineY));
      return { time: time, price: price };
    }

    function clearTouchCrosshair(chart, el) {
      touchCrossChart = null;
      crossLock = true;
      if (S.chart) {
        try { S.chart.clearCrosshairPosition(); } catch (err) { /* chart gone */ }
      }
      Object.keys(panes).forEach(function (key) {
        var pane = panes[key];
        if (!pane || !pane.chart) return;
        try { pane.chart.clearCrosshairPosition(); } catch (err2) { /* pane gone */ }
        if (pane.el && pane.el.dataset) {
          delete pane.el.dataset.crosshair;
          delete pane.el.dataset.crossX;
          delete pane.el.dataset.crossY;
          delete pane.el.dataset.lineX;
          delete pane.el.dataset.lineY;
          delete pane.el.dataset.crossHorz;
        }
      });
      crossLock = false;
      clearCrossTimeLabels();
      suppressMobileCrosshairs();
      S.hover = null;
      renderLegendValues();
      if (el && el.dataset) {
        delete el.dataset.crosshair;
        delete el.dataset.crossX;
        delete el.dataset.crossY;
        delete el.dataset.lineX;
        delete el.dataset.lineY;
        delete el.dataset.crossHorz;
      }
      var mainEl = $("chart");
      if (mainEl && mainEl !== el && mainEl.dataset) delete mainEl.dataset.crossHorz;
    }

    function armTouchGesture(pointerId, x, y, onCross) {
      var gesture = { id: pointerId, x: x, y: y, mode: "pending", timer: 0 };
      gesture.timer = setTimeout(function () {
        if (!gesture || gesture.mode !== "pending") return;
        gesture.mode = "cross";
        if (onCross) onCross(gesture);
      }, CROSS_HOLD_MS);
      return gesture;
    }

    function stepTouchGesture(gesture, event) {
      if (!gesture || gesture.mode === "done" || gesture.mode === "cross" || gesture.mode === "pan") return gesture && gesture.mode;
      var dx = event.clientX - gesture.x;
      var dy = event.clientY - gesture.y;
      if (dx * dx + dy * dy < CROSS_SLOP * CROSS_SLOP) return "pending";
      if (gesture.timer) { clearTimeout(gesture.timer); gesture.timer = 0; }
      gesture.mode = "pan";
      return "pan";
    }

    function endTouchGesture(gesture) {
      if (!gesture || gesture.mode === "done") return;
      if (gesture.timer) clearTimeout(gesture.timer);
      gesture.timer = 0;
      gesture.mode = "done";
    }

    function armChartSwipe(event, hooks) {
      var swipe = {
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        mode: "pending",
        manual: false,
        scrollStart: null,
        timer: 0
      };
      swipe.timer = setTimeout(function () {
        if (!swipe || swipe.mode !== "pending") return;
        swipe.mode = "free";
        if (hooks.onFree) hooks.onFree(swipe);
      }, SWIPE_HOLD_MS);
      swipe.hooks = hooks;
      return swipe;
    }

    function stepChartSwipe(swipe, event) {
      if (!swipe || swipe.mode === "done" || swipe.mode === "free" || swipe.mode === "x" || swipe.mode === "y") return swipe && swipe.mode;
      var dx = event.clientX - swipe.x;
      var dy = event.clientY - swipe.y;
      if (dx * dx + dy * dy < SWIPE_LOCK_PX * SWIPE_LOCK_PX) return "pending";
      if (swipe.timer) { clearTimeout(swipe.timer); swipe.timer = 0; }
      swipe.mode = Math.abs(dy) > Math.abs(dx) ? "y" : "x";
      if (swipe.mode === "y") {
        swipe.manual = !touchInIndicatorStack(event.target);
        if (swipe.manual) {
          var stack = $("pane-stack");
          swipe.scrollStart = stack ? stack.scrollTop : 0;
        }
        if (swipe.hooks && swipe.hooks.onVertical) swipe.hooks.onVertical(swipe);
      } else if (swipe.hooks && swipe.hooks.onHorizontal) swipe.hooks.onHorizontal(swipe);
      return swipe.mode;
    }

    function beginChartPan(state, event, el, chart) {
      if (draggingBracketLeg || !chart) return;
      var range = null;
      try { range = chart.timeScale().getVisibleLogicalRange(); } catch (err) { range = null; }
      var tsW = el.clientWidth || 1;
      try {
        var width = chart.timeScale().width();
        if (width > 0) tsW = width;
      } catch (err2) { /* use the plot width */ }
      state.pan = {
        id: event.pointerId,
        button: event.button,
        x: event.clientX,
        y: event.clientY,
        range: range ? { from: range.from, to: range.to } : null,
        price: null,
        perPx: 0,
        tsW: tsW,
        moved: false,
        yArmed: false,
        timeOnly: !!event.timeOnly
      };
      try { el.setPointerCapture(event.pointerId); } catch (err3) { /* ignore */ }
    }

    function moveChartPan(state, event, el, chart, series, commit) {
      if (draggingBracketLeg) return false;
      var pan = state.pan;
      if (!pan || pan.id !== event.pointerId || !chart) return false;
      var dx = event.clientX - pan.x;
      var dy = event.clientY - pan.y;
      if (!pan.moved) {
        if (Math.abs(dx) <= 3 && Math.abs(dy) <= 3) return true;
        pan.moved = true;
        el.style.cursor = "grabbing";
      }
      if (pan.range) {
        var span = pan.range.to - pan.range.from;
        var shift = dx * (span / (pan.tsW || 1));
        try {
          chart.timeScale().setVisibleLogicalRange({
            from: pan.range.from - shift,
            to: pan.range.to - shift
          });
        } catch (err) { /* chart gone */ }
        if (chart === S.chart) noteUserView();
      }
      if (!pan.timeOnly && Math.abs(dy) > 3) {
        if (!pan.yArmed) {
          var seeded = innerPriceWindow(el, chart, series);
          if (seeded) {
            pan.price = { from: seeded.from, to: seeded.to };
            pan.perPx = seeded.perPx;
            pan.yArmed = true;
          }
        }
        if (pan.yArmed && pan.price && pan.perPx) commit(pan.price.from + dy * pan.perPx, pan.price.to + dy * pan.perPx);
      }
      return true;
    }

    function mountFloatNav(plot, owner, actions) {
      if (!plot) return null;
      var bar = plot.querySelector(".bt-floatnav");
      if (!bar) {
        bar = document.createElement("div");
        bar.className = "bt-floatnav";
        bar.setAttribute("data-chart-nav", owner);
        bar.setAttribute("role", "toolbar");
        bar.setAttribute("aria-label", "Chart navigation");
        [["out", "−", "Zoom out"], ["in", "+", "Zoom in"], ["left", "<", "Scroll left"], ["right", ">", "Scroll right"], ["reset", "↺", "Reset chart view"]].forEach(function (item) {
          var btn = document.createElement("button");
          btn.type = "button";
          btn.setAttribute("data-nav", item[0]);
          btn.setAttribute("aria-label", item[2]);
          btn.title = item[2];
          btn.textContent = item[1];
          bar.appendChild(btn);
        });
        bar.addEventListener("pointerdown", function (event) { event.stopPropagation(); });
        bar.addEventListener("click", function (event) {
          var btn = event.target && event.target.closest ? event.target.closest("[data-nav]") : null;
          if (!btn) return;
          event.preventDefault();
          event.stopPropagation();
          var act = btn.getAttribute("data-nav");
          if (actions[act]) actions[act]();
        });
        plot.appendChild(bar);
      }
      return bar;
    }

    function exposeMeasure(el, seriesGetter) {
      if (!el) return;
      el.__btPriceSpan = function (p1, p2) {
        var series = seriesGetter();
        if (!series) return null;
        var a = null;
        var b = null;
        try {
          a = series.priceToCoordinate(p1);
          b = series.priceToCoordinate(p2);
        } catch (err) { return null; }
        if (a == null || b == null) return null;
        return Math.abs(a - b);
      };
    }

    function publishChartView() {
      var node = $("chart");
      if (!node || !S.chart) return;
      try {
        var range = S.chart.timeScale().getVisibleLogicalRange();
        if (range) node.dataset.logicalRange = Number(range.from).toFixed(3) + ":" + Number(range.to).toFixed(3);
      } catch (err) { /* chart not ready */ }
      try {
        var spacing = S.chart.timeScale().options().barSpacing;
        if (spacing != null && isFinite(spacing)) node.dataset.barSpacing = Number(spacing).toFixed(3);
      } catch (err3) { /* scale not ready */ }
      try {
        var box = innerPriceWindow(node, S.chart, S.candle);
        if (box) node.dataset.priceWindow = Number(box.from).toFixed(4) + ":" + Number(box.to).toFixed(4);
      } catch (err2) { /* scale not ready */ }
    }

    function scheduleChartChrome() {
      if (chromeQueued) return;
      chromeQueued = true;
      var raf = window.requestAnimationFrame || function (fn) { return setTimeout(fn, 16); };
      raf(function () {
        chromeQueued = false;
        var dragging = !!(panDrag || scaleDrag || draggingBracketLeg);
        // The time scale already synchronizes panes on range changes.
        // Reproject both canvas layers even during vertical-only drags.
        if (!dragging) syncPaneRanges();
        if (drawings) drawings.render();
        paintOverlay();
        placeBracketMarks();
        publishChartView();
        if (dragging) scheduleChartChrome();
      });
    }

    function bindPointers(el) {
      var pinch = null;
      var timeZoom = null;
      var priceTap = null;
      var swipe = null;
      var touchGesture = null;

      function pinchDistance(touches) {
        var dx = touches[0].clientX - touches[1].clientX;
        var dy = touches[0].clientY - touches[1].clientY;
        return Math.max(1, Math.sqrt(dx * dx + dy * dy));
      }

      function loadedHalf() {
        var bars = S.painted && S.painted.length ? S.painted.length : 200;
        return (bars + 24) / 2;
      }

      function applyTimeSpan(from, to) {
        if (!S.chart || !(to > from)) return;
        try { S.chart.timeScale().setVisibleLogicalRange({ from: from, to: to }); } catch (err) { /* chart gone */ }
        noteUserView();
        scheduleChartChrome();
      }

      function beginPinch(event) {
        if (!S.chart || !event.touches || event.touches.length < 2) return;
        finishHold("cancel");
        cancelChartSwipe(swipe);
        swipe = null;
        if (touchGesture && touchGesture.mode === "cross") clearTouchCrosshair(S.chart, el);
        endTouchGesture(touchGesture);
        touchGesture = null;
        endPan();
        scaleDrag = null;
        timeZoom = null;
        priceTap = null;
        if (drawings && drawings.cancelGesture) drawings.cancelGesture();
        var range = null;
        try { range = S.chart.timeScale().getVisibleLogicalRange(); } catch (err) { range = null; }
        if (!range) return;
        pinch = { dist: pinchDistance(event.touches), from: range.from, to: range.to };
        if (event.cancelable) event.preventDefault();
        event.stopPropagation();
      }

      function movePinch(event) {
        if (!pinch || !S.chart || !event.touches || event.touches.length < 2) return;
        var scale = pinch.dist / pinchDistance(event.touches);
        if (scale < 0.15) scale = 0.15;
        if (scale > 8) scale = 8;
        var mid = (pinch.from + pinch.to) / 2;
        var half = (pinch.to - pinch.from) / 2 * scale;
        if (half < 2) half = 2;
        var cap = loadedHalf();
        if (half > cap) half = cap;
        applyTimeSpan(mid - half, mid + half);
        if (event.cancelable) event.preventDefault();
        event.stopPropagation();
      }

      function beginTimeZoom(event) {
        if (!S.chart) return;
        finishHold("cancel");
        endPan();
        var range = null;
        try { range = S.chart.timeScale().getVisibleLogicalRange(); } catch (err) { range = null; }
        if (!range) return;
        timeZoom = { id: event.pointerId, x: event.clientX, from: range.from, to: range.to };
        try { el.setPointerCapture(event.pointerId); } catch (err2) { /* ignore */ }
      }

      function moveTimeZoom(event) {
        if (!timeZoom || timeZoom.id !== event.pointerId || !S.chart) return false;
        var factor = Math.exp((event.clientX - timeZoom.x) / 220);
        if (factor < 0.15) factor = 0.15;
        if (factor > 8) factor = 8;
        var mid = (timeZoom.from + timeZoom.to) / 2;
        var half = (timeZoom.to - timeZoom.from) / 2 / factor;
        if (half < 2) half = 2;
        var cap = loadedHalf();
        if (half > cap) half = cap;
        applyTimeSpan(mid - half, mid + half);
        return true;
      }

      function touchClaimsChart(point) {
        if (draggingBracketLeg) return true;
        if (hitLine(point)) return true;
        var toolNow = drawings ? drawings.getTool() : "crosshair";
        return toolNow !== "select" && toolNow !== "crosshair";
      }

      el.addEventListener("touchstart", function (event) {
        if (!event.changedTouches || !event.changedTouches.length) return;
        if (event.touches && event.touches.length > 1) {
          beginPinch(event);
          priceTap = null;
          return;
        }
        var t = event.changedTouches[0];
        if (touchClaimsChart(t)) {
          priceTap = null;
          if (event.cancelable) event.preventDefault();
          event.stopPropagation();
          return;
        }
        if (tryArmHold(t.clientX, t.clientY, null)) {
          priceTap = null;
          if (event.cancelable) event.preventDefault();
          event.stopPropagation();
          return;
        }
        var onUi = event.target && event.target.closest && event.target.closest("button, a, input, select, textarea, .bt-floatnav, .bt-legend, .bt-bracket-x, .bt-line-pill");
        if (onUi) return;
        if (!document.body.classList.contains("bt-mobile-replay") || priceAxisHit(t) || timeScaleHit(t)) {
          if (event.cancelable) event.preventDefault();
          event.stopPropagation();
          return;
        }
        /* Price pane does not scroll the page or the indicator stack. */
        if (event.cancelable) event.preventDefault();
      }, { capture: true, passive: false });
      el.addEventListener("touchmove", function (event) {
        if (event.touches && event.touches.length > 1) {
          if (!pinch) beginPinch(event);
          else movePinch(event);
          return;
        }
        if (pinch) return;
        if (hold && !hold.settled) {
          var held = event.changedTouches && event.changedTouches[0];
          if (!held) return;
          holdMoved(held.clientX, held.clientY);
          if (event.cancelable) event.preventDefault();
          event.stopPropagation();
          return;
        }
        if (document.body.classList.contains("bt-mobile-replay")) {
          if (!(event.touches && event.touches.length > 1) && event.cancelable) event.preventDefault();
          blockIdleChartScroll(event, swipe);
        }
        if (swipe && swipe.mode === "pending") return;
        if (swipe && swipe.mode === "y") {
          if (swipe.manual && event.cancelable) {
            event.preventDefault();
            event.stopPropagation();
          } else if (event.cancelable && !paneStackCanScroll(event.target, swipe ? (event.touches && event.touches[0] ? event.touches[0].clientY - swipe.y : 0) : 0)) {
            event.preventDefault();
          }
          return;
        }
        if (priceTap) priceTap.moved = true;
        if (panDrag || scaleDrag || timeZoom || (swipe && (swipe.mode === "x" || swipe.mode === "free"))) {
          if (event.cancelable) event.preventDefault();
          event.stopPropagation();
          return;
        }
        if (draggingBracketLeg) return;
        var toolNow = drawings ? drawings.getTool() : "crosshair";
        if (toolNow !== "select" && toolNow !== "crosshair") return;
        releasePriceScale();
      }, { capture: true, passive: false });
      el.addEventListener("touchend", function (event) {
        if (hold && !hold.settled) return;
        if (!event.changedTouches || !event.changedTouches.length) return;
        if (event.touches && event.touches.length) return;
        var t = event.changedTouches[0];
        if (!priceAxisHit(t) || (priceTap && priceTap.moved)) {
          priceTap = null;
          return;
        }
        var now = Date.now();
        if (priceTap && now - priceTap.t < 320 && Math.abs(t.clientX - priceTap.x) < 28 && Math.abs(t.clientY - priceTap.y) < 28) {
          priceTap = null;
          releaseMainScale();
          return;
        }
        priceTap = { t: now, x: t.clientX, y: t.clientY, moved: false };
      }, { capture: true, passive: true });
      function endOwnedTouch(event) {
        if (pinch && (!event.touches || event.touches.length < 2)) pinch = null;
        if (!hold || hold.settled) return;
        var t = event.changedTouches && event.changedTouches[0];
        if (!t) return;
        finishHold(event.type === "touchcancel" ? "cancel" : "up", { clientX: t.clientX, clientY: t.clientY, button: 0 });
        if (event.cancelable) event.preventDefault();
        event.stopPropagation();
      }
      el.addEventListener("touchend", endOwnedTouch, { capture: true, passive: false });
      el.addEventListener("touchcancel", endOwnedTouch, { capture: true, passive: false });
      function mousePan(event) {
        return !event.pointerType || event.pointerType === "mouse";
      }

      function scaleMetrics() {
        var scaleW = 0;
        var timeH = 0;
        try { scaleW = S.chart.priceScale("right").width() || 0; } catch (err) { scaleW = 0; }
        try { timeH = S.chart.timeScale().height() || 0; } catch (err2) { timeH = 0; }
        var rect = el.getBoundingClientRect();
        if (rect.width > 0 && scaleW > rect.width * 0.4) scaleW = Math.min(72, rect.width);
        if (rect.height > 0 && timeH > rect.height * 0.45) timeH = 28;
        return { scaleW: scaleW, timeH: timeH };
      }

      function chartSurfaceEvent(event) {
        if (!event || !event.target) return false;
        if (event.target.closest && event.target.closest("#bt-m-play")) return false;
        if (el.contains(event.target)) return true;
        var plot = $("plot");
        if (!plot || !plot.contains(event.target)) return false;
        if (event.target.closest && event.target.closest("button, a, input, select, textarea, .bt-floatnav, .bt-legend, .bt-bracket-x, .bt-line-pill")) return false;
        return true;
      }

      function onScaleChrome(event) {
        if (!S.chart) return false;
        var rect = el.getBoundingClientRect();
        var x = event.clientX - rect.left;
        var y = event.clientY - rect.top;
        var box = scaleMetrics();
        if (box.scaleW > 0 && x >= rect.width - box.scaleW && x <= rect.width) return true;
        if (box.timeH > 0 && y >= rect.height - box.timeH && y <= rect.height) return true;
        return false;
      }

      function timeScaleHit(event) {
        if (!S.chart || !event) return false;
        var rect = el.getBoundingClientRect();
        var x = event.clientX - rect.left;
        var y = event.clientY - rect.top;
        var box = scaleMetrics();
        if (!(box.timeH > 0) || y < rect.height - box.timeH || y > rect.height) return false;
        if (box.scaleW > 0 && x >= rect.width - box.scaleW) return false;
        return true;
      }

      function priceAxisHit(event) {
        if (!S.chart || !event) return false;
        var rect = el.getBoundingClientRect();
        var x = event.clientX - rect.left;
        var y = event.clientY - rect.top;
        var box = scaleMetrics();
        if (!(box.scaleW > 0) || x < rect.width - box.scaleW || x > rect.width) return false;
        if (box.timeH > 0 && y >= rect.height - box.timeH) return false;
        return true;
      }

      function currentPriceSpan() {
        return priceSpanNow(el, S.chart, S.candle, priceLock);
      }

      function scaleAround(span, factor) {
        var mid = (span.from + span.to) / 2;
        var half = Math.max(Math.abs(span.to - span.from) / 2 * factor, Math.abs(mid) * 0.00002 + 0.01);
        return { from: mid - half, to: mid + half };
      }

      function armPriceProviders() {
        if (dragProviders) return;
        dragProviders = true;
        function provider() {
          var lock = priceLock;
          if (lock && lock.to > lock.from) return { priceRange: { minValue: lock.from, maxValue: lock.to } };
          return null;
        }
        Object.keys(slots).forEach(function (id) {
          var slot = slots[id];
          if (!slot || slot.chart !== S.chart || slot.type === "volume") return;
          slot.series.forEach(function (series) {
            try { series.applyOptions({ autoscaleInfoProvider: provider }); } catch (err) { /* ignore */ }
          });
        });
        pineSlots.forEach(function (slot) {
          if (!slot || slot.pane) return;
          try { slot.series.applyOptions({ autoscaleInfoProvider: provider }); } catch (err2) { /* ignore */ }
        });
      }

      function commitMainPrice(from, to) {
        if (!(to > from) || !S.chart || !S.candle) return;
        if (!priceLock) priceLock = { from: from, to: to };
        else {
          priceLock.from = from;
          priceLock.to = to;
        }
        armPriceProviders();
        try {
          S.candle.applyOptions({
            autoscaleInfoProvider: function () {
              var lock = priceLock;
              if (lock && lock.to > lock.from) return { priceRange: { minValue: lock.from, maxValue: lock.to } };
              return null;
            }
          });
        } catch (err) { /* chart not ready */ }
        try { S.chart.priceScale("right").applyOptions({ autoScale: true }); } catch (err2) { /* ignore */ }
        var node = $("chart");
        if (node) node.dataset.priceSpan = from.toFixed(4) + ":" + to.toFixed(4);
        scheduleChartChrome();
      }

      function applyPriceSpan(from, to) {
        if (!(to > from) || !S.chart) return;
        priceLock = { from: from, to: to };
        dragProviders = false;
        pushPriceLock();
        var node = $("chart");
        if (node) node.dataset.priceSpan = from.toFixed(4) + ":" + to.toFixed(4);
        try {
          var range = S.chart.timeScale().getVisibleLogicalRange();
          if (range) S.chart.timeScale().setVisibleLogicalRange(range);
        } catch (err) { /* chart not ready */ }
        scheduleChartChrome();
      }

      function beginPriceScale(event) {
        var span = currentPriceSpan();
        if (!span) return;
        scaleDrag = { id: event.pointerId, y: event.clientY, span: span };
        try { el.setPointerCapture(event.pointerId); } catch (err) { /* ignore */ }
        el.style.cursor = "ns-resize";
      }

      function movePriceScale(event) {
        if (!scaleDrag || scaleDrag.id !== event.pointerId) return false;
        var factor = Math.exp((event.clientY - scaleDrag.y) / 180);
        factor = Math.max(0.2, Math.min(8, factor));
        var next = scaleAround(scaleDrag.span, factor);
        applyPriceSpan(next.from, next.to);
        return true;
      }

      // Pointer capture can suppress a native double click on the price canvas.
      var firstClick = null, panStart = 0;
      function beginPan(event) {
        panStart = Date.now();
        var holder = { pan: null };
        beginChartPan(holder, event, el, S.chart);
        panDrag = holder.pan;
      }

      function movePan(event) {
        var holder = { pan: panDrag };
        var handled = moveChartPan(holder, event, el, S.chart, S.candle, commitMainPrice);
        panDrag = holder.pan;
        if (handled && panDrag && panDrag.moved) scheduleChartChrome();
        return handled;
      }

      function endPan(event) {
        if (!panDrag) return false;
        if (event && panDrag.id !== event.pointerId) return false;
        var moved = panDrag.moved;
        var button = panDrag.button;
        panDrag = null;
        if (moved && button === 2) eatMenu = true;
        if (el.style.cursor === "grabbing") el.style.cursor = "";
        return moved;
      }

      function advancePriceTouch(event) {
        if (!touchGesture || event.pointerType !== "touch" || touchGesture.id !== event.pointerId || touchGesture.mode === "done") return false;
        var mode = stepTouchGesture(touchGesture, event);
        if (mode === "pending") return true;
        if (mode === "cross") {
          moveTouchCrosshair(S.chart, el, S.candle, event.clientX, event.clientY);
          if (event.cancelable) event.preventDefault();
          event.stopPropagation();
          return true;
        }
        if (!panDrag || panDrag.id !== event.pointerId) {
          beginPan({
            pointerId: event.pointerId,
            clientX: touchGesture.x,
            clientY: touchGesture.y,
            button: 0,
            timeOnly: false
          });
        }
        return false;
      }

      function wantsChartPan(event) {
        if (draggingBracketLeg) return false;
        if (!mousePan(event) || onScaleChrome(event) || hitLine(event)) return false;
        var toolNow = drawings ? drawings.getTool() : "crosshair";
        if (toolNow === "crosshair" || toolNow === "select") return !(drawings && drawings.hitAt(event));
        return false;
      }

      function holdChartView() {
        if (!S.chart) return;
        try { S.chart.applyOptions({ handleScroll: false, handleScale: false }); } catch (err) { /* chart gone */ }
        try { S.chart.priceScale("right").applyOptions({ autoScale: false }); } catch (err2) { /* scale gone */ }
        if (bracketRange) {
          try { S.chart.timeScale().setVisibleLogicalRange(bracketRange); } catch (err3) { /* ignore */ }
        }
      }

      function applyBracketDrag(event) {
        if (!draggingBracketLeg || !S.drag || !S.engine) return;
        var price = priceAt(event);
        if (price == null || !isFinite(price)) return;
        price = snap(price);
        if (S.drag === "stop") engine.setStop(S.engine, price);
        else if (S.drag === "target") engine.setTarget(S.engine, price);
        else if (S.drag === "pending" && S.engine.pending) {
          S.engine.pending.price = price;
          var orderPrice = $("order-price");
          if (orderPrice && document.activeElement !== orderPrice) orderPrice.value = String(price);
        }
        syncLines();
        holdChartView();
        publishChartView();
        if (deps.onBracketDrag) deps.onBracketDrag();
      }

      function finishBracketDrag(event) {
        if (!S.drag && !draggingBracketLeg) return false;
        S.drag = "";
        draggingBracketLeg = false;
        if (el) el.dataset.bracketDrag = "0";
        var keptRange = bracketRange;
        var keptPrice = bracketPrice;
        var keptLock = bracketPrevLock;
        if (S.chart) {
          try { S.chart.applyOptions(chartGestureOptions()); } catch (err) { /* chart gone */ }
        }
        function pinView() {
          if (!S.chart) return;
          if (keptRange) {
            try { S.chart.timeScale().setVisibleLogicalRange(keptRange); } catch (err2) { /* ignore */ }
          }
          if (keptPrice) {
            applyPriceSpan(keptPrice.from, keptPrice.to);
            try { S.chart.priceScale("right").applyOptions({ autoScale: false }); } catch (err3) { /* ignore */ }
          } else if (keptLock) {
            priceLock = keptLock;
            pushPriceLock();
          }
          publishChartView();
        }
        pinView();
        var raf = window.requestAnimationFrame || function (fn) { return setTimeout(fn, 16); };
        raf(function () { pinView(); });
        bracketRange = null;
        bracketPrice = null;
        bracketPrevLock = null;
        if (event) event.__btBracket = true;
        if (el) el.style.cursor = "";
        if (deps.onBracketEnd) deps.onBracketEnd();
        return true;
      }

      function beginBracketDrag(event, leg) {
        finishHold("cancel");
        endPan();
        scaleDrag = null;
        S.drag = leg;
        draggingBracketLeg = true;
        if (el) el.dataset.bracketDrag = "1";
        bracketRange = null;
        bracketPrice = null;
        bracketPrevLock = priceLock ? { from: priceLock.from, to: priceLock.to } : null;
        if (S.chart) {
          try { bracketRange = S.chart.timeScale().getVisibleLogicalRange(); } catch (err) { bracketRange = null; }
          try {
            var seeded = innerPriceWindow(el, S.chart, S.candle);
            if (seeded) bracketPrice = { from: seeded.from, to: seeded.to };
          } catch (err2) { bracketPrice = null; }
          try { S.chart.applyOptions({ handleScroll: false, handleScale: false }); } catch (err3) { /* chart gone */ }
          try { S.chart.priceScale("right").applyOptions({ autoScale: false }); } catch (err4) { /* scale gone */ }
        }
        try { el.setPointerCapture(event.pointerId); } catch (err4) { /* ignore */ }
        el.style.cursor = "ns-resize";
        event.preventDefault();
        event.stopPropagation();
      }

      document.addEventListener("pointerdown", function (event) {
        if (event.target && event.target.closest && event.target.closest("#bt-m-play")) return;
        if (onPaneScrollbar(event.target) || pointInPaneScrollbar(event.clientX, event.clientY)) {
          if (event.cancelable) event.preventDefault();
          event.stopPropagation();
          return;
        }
        var sheetNode = event.target && event.target.closest
          ? event.target.closest(".bt-m-account-sheet, .bt-m-side, .bt-m-trade, .bt-m-account-body, .bt-sheet-body, .bt-dialog, .bt-ind-modal, dialog")
          : null;
        if (sheetNode) return;
        var pill = pillDragTarget(event);
        if (pill === "button") return;
        if (pill === "stop" || pill === "target" || pill === "pending") {
          if (event.button != null && event.button !== 0) return;
          beginBracketDrag(event, pill);
          return;
        }
        if (pill === "ignore") return;
        if (!chartSurfaceEvent(event)) return;
        if (event.pointerType === "touch") {
          var priorTouches = Object.keys(pointers).length;
          pointers[event.pointerId] = true;
          if (priorTouches >= 1) {
            finishHold("cancel");
            cancelChartSwipe(swipe);
            swipe = null;
            if (touchGesture && touchGesture.mode === "cross") clearTouchCrosshair(S.chart, el);
            endTouchGesture(touchGesture);
            touchGesture = null;
            if (drawings) drawings.cancelGesture();
            endPan();
            scaleDrag = null;
            timeZoom = null;
            return;
          }
        }
        if (event.pointerType !== "touch" && event.ctrlKey) return;
        if (event.button === 0 && priceAxisHit(event)) {
          finishHold("cancel");
          beginPriceScale(event);
          event.preventDefault();
          if (event.pointerType !== "touch") event.stopPropagation();
          return;
        }
        if (event.button === 2) {
          event.stopPropagation();
          return;
        }
        if (event.button != null && event.button !== 0) return;
        pointers[event.pointerId] = true;
        if (Object.keys(pointers).length > 1) {
          finishHold("cancel");
          if (drawings) drawings.cancelGesture();
          endPan();
          scaleDrag = null;
          timeZoom = null;
          return;
        }
        if (event.pointerType === "touch" && timeScaleHit(event)) {
          finishHold("cancel");
          beginTimeZoom(event);
          event.preventDefault();
          event.stopPropagation();
          return;
        }
        if (deps.barPickActive && deps.barPickActive()) {
          finishHold("cancel");
          if (drawings) drawings.cancelGesture();
          var pickRect = el.getBoundingClientRect();
          var picked = barAtChartX(event.clientX - pickRect.left);
          event.preventDefault();
          event.stopPropagation();
          if (picked && deps.onBarPick) deps.onBarPick(picked);
          return;
        }
        var hit = hitLine(event);
        if (hit) {
          beginBracketDrag(event, hit);
          return;
        }
        var toolNow = drawings ? drawings.getTool() : "";
        var cursorMode = toolNow === "select" || toolNow === "crosshair";
        var drawHit = !!(cursorMode && drawings.hitAt(event));
        if (cursorMode && !drawHit) drawings.select("");
        if (!drawHit && event.pointerType === "touch" && tryArmHold(event.clientX, event.clientY, event.pointerId)) {
          event.preventDefault();
          event.stopPropagation();
          try { el.setPointerCapture(event.pointerId); } catch (err2) { /* ignore */ }
          return;
        }
        if (!drawHit && event.pointerType === "touch" && !timeScaleHit(event) && !priceAxisHit(event)) {
          var touchTool = drawings ? drawings.getTool() : "crosshair";
          if ((touchTool === "select" || touchTool === "crosshair") && !hitLine(event)) {
            endTouchGesture(touchGesture);
            touchGesture = armTouchGesture(event.pointerId, event.clientX, event.clientY, function (gesture) {
              moveTouchCrosshair(S.chart, el, S.candle, gesture.x, gesture.y);
            });
            event.preventDefault();
            event.stopPropagation();
            return;
          }
        }
        if (!drawHit && wantsChartPan(event)) {
          beginPan(event);
          event.preventDefault();
          event.stopPropagation();
          return;
        }
        if (drawings && drawings.pointerDown(event)) {
          if (drawings.getTool() !== "text") {
            try { el.setPointerCapture(event.pointerId); } catch (err3) { /* ignore */ }
          }
          event.preventDefault();
          event.stopPropagation();
        }
      }, { capture: true, passive: false });
      el.addEventListener("pointermove", function (event) {
        if (draggingBracketLeg || S.drag) {
          applyBracketDrag(event);
          event.preventDefault();
          event.stopPropagation();
          return;
        }
        if (pinch) return;
        if (timeZoom && timeZoom.id === event.pointerId) {
          moveTimeZoom(event);
          event.preventDefault();
          event.stopPropagation();
          return;
        }
        if (scaleDrag && scaleDrag.id === event.pointerId) {
          movePriceScale(event);
          event.preventDefault();
          event.stopPropagation();
          return;
        }
        if (advancePriceTouch(event)) return;
        if (swipe && event.pointerType === "touch" && swipe.id === event.pointerId && swipe.mode !== "done") {
          var swipeMode = stepChartSwipe(swipe, event);
          if (swipeMode === "pending") return;
          if (swipeMode === "y") {
            applySwipeScroll(swipe, event);
            return;
          }
        }
        if (panDrag && panDrag.id === event.pointerId) {
          movePan(event);
          event.preventDefault();
          event.stopPropagation();
          return;
        }
        if (deps.barPickActive && deps.barPickActive()) {
          el.style.cursor = "crosshair";
          return;
        }
        if (holdMatches(event)) {
          holdMoved(event.clientX, event.clientY);
          if (hold && hold.handed && drawings) drawings.pointerMove(event);
          event.preventDefault();
          event.stopPropagation();
          return;
        }
        if (drawings && drawings.pointerMove(event)) {
          event.preventDefault();
          if (drawings.getTool() === "select") event.stopPropagation();
          el.style.cursor = drawings.cursorFor(event) || "crosshair";
          return;
        }
        var cursor = priceAxisHit(event) ? "ns-resize" : (hitLine(event) ? "ns-resize" : (drawings ? drawings.cursorFor(event) : ""));
        el.style.cursor = cursor;
        var seen = priceAt(event);
        if (seen != null && isFinite(seen)) hoverPrice = seen;
      }, true);
      document.addEventListener("pointerup", function (event) {
        if (event && event.__btBracket) return;
        if (!S.drag) return;
        finishBracketDrag(event);
      }, true);
      document.addEventListener("pointercancel", function (event) {
        if (!S.drag) return;
        finishBracketDrag(event);
      }, true);
      document.addEventListener("pointermove", function (event) {
        if (draggingBracketLeg || S.drag) {
          applyBracketDrag(event);
          if (event.cancelable) event.preventDefault();
          event.stopPropagation();
          return;
        }
        if (timeZoom && timeZoom.id === event.pointerId) {
          moveTimeZoom(event);
          return;
        }
        if (scaleDrag && scaleDrag.id === event.pointerId) {
          movePriceScale(event);
          return;
        }
        if (advancePriceTouch(event)) return;
        if (!panDrag || panDrag.id !== event.pointerId) return;
        movePan(event);
      }, true);
      function endPointer(event) {
        if (event && event.pointerId != null) delete pointers[event.pointerId];
        if (event && touchGesture && touchGesture.id === event.pointerId) {
          if (touchGesture.mode === "cross") clearTouchCrosshair(S.chart, el);
          endTouchGesture(touchGesture);
          touchGesture = null;
        }
        if (event && swipe && swipe.id === event.pointerId) {
          cancelChartSwipe(swipe);
          swipe = null;
        }
        if (event && event.__btBracket) return;
        if (timeZoom && event && timeZoom.id === event.pointerId) {
          timeZoom = null;
          return;
        }
        if (scaleDrag && event && scaleDrag.id === event.pointerId) {
          scaleDrag = null;
          if (el.style.cursor === "ns-resize") el.style.cursor = "";
          return;
        }
        if (panDrag && event && panDrag.id === event.pointerId) {
          var moved = endPan(event);
          var now = Date.now();
          if (!moved && mousePan(event) && event.type === "pointerup" && event.button === 0 && now-panStart < 350) {
            if (firstClick && now-firstClick.t < 360 && Math.abs(event.clientX-firstClick.x)<6 && Math.abs(event.clientY-firstClick.y)<6) {
              firstClick = null;
              onMainDouble(event);
            } else firstClick = {t:now,x:event.clientX,y:event.clientY};
          } else firstClick = null;
          if (moved) {
            event.preventDefault();
            event.stopPropagation();
          }
          return;
        }
        if (S.drag) {
          finishBracketDrag(event);
          return;
        }
        if (event && holdMatches(event)) {
          finishHold(event.type === "pointercancel" ? "cancel" : "up", event);
          event.preventDefault();
          event.stopPropagation();
          return;
        }
        if (drawings) {
          drawings.pointerUp(event);
          syncSwatch();
        }
      }
      el.addEventListener("pointerup", endPointer, true);
      el.addEventListener("pointercancel", endPointer, true);
      var plotHost = $("plot");
      if (plotHost) plotHost.addEventListener("contextmenu", function (event) {
        if (!event.target || el.contains(event.target) || !chartSurfaceEvent(event)) return;
        event.preventDefault();
        event.stopPropagation();
        if (eatMenu) { eatMenu = false; closeChartMenu(); return; }
        openChartMenu(event.clientX, event.clientY, { price: priceAt(event) });
      }, true);
      el.addEventListener("contextmenu", function (event) {
        event.preventDefault();
        event.stopPropagation();
        if (eatMenu) {
          eatMenu = false;
          closeChartMenu();
          return;
        }
        if (hold && !hold.settled) {
          hold.fired = true;
          clearHoldTimer();
        }
        var menuHit = drawings ? drawings.hitAt(event) : null;
        if (menuHit && drawings.select(menuHit.id)) syncSwatch();
        else closeDrawMenu();
        openChartMenu(event.clientX, event.clientY, { price: priceAt(event), hit: menuHit });
      }, true);
      var lastToggle = null;
      function onMainDouble(event) {
        if (!S.chart || !chartSurfaceEvent(event)) return;
        // A pointer pair can also produce a native dblclick.
        if (event.type === "dblclick" && lastToggle && Date.now()-lastToggle.t < 450 &&
            Math.abs(event.clientX-lastToggle.x)<12 && Math.abs(event.clientY-lastToggle.y)<12) {
          lastToggle = null;
          event.preventDefault();
          event.stopPropagation();
          return;
        }
        if (event.target && event.target.closest && event.target.closest("button, a, input, select, textarea, .bt-legend, .bt-floatnav, .bt-pane-legend, .bt-max-badge")) return;
        var zone = axisZone(S.chart, el, event);
        if (zone.onPrice) {
          event.preventDefault();
          event.stopPropagation();
          if (event.pointerType === "touch" || (touchAxisResetAt && Date.now() - touchAxisResetAt < 700)) releaseMainScale();
          else resetChartView();
          return;
        }
        if (zone.onTime) return;
        if (drawingBlocksMaximize()) return;
        event.preventDefault();
        event.stopPropagation();
        if (event.type !== "dblclick") lastToggle = { t: Date.now(), x: event.clientX, y: event.clientY };
        applyMaximize({ what: "plot", id: "a" });
      }
      (plotHost || el).addEventListener("dblclick", onMainDouble, true);
      bindDoubleTap(el, onMainDouble);
      watchUserGesture(el);
      function onWheel(event) {
        if (draggingBracketLeg) {
          event.preventDefault();
          event.stopPropagation();
          return;
        }
        closeDrawMenu();
        closeChartMenu();
        if (priceAxisHit(event)) {
          var span = currentPriceSpan();
          if (!span) return;
          event.preventDefault();
          event.stopPropagation();
          var steps = (event.deltaY || 0) / 100;
          if (!steps) return;
          var factor = Math.pow(1.15, steps);
          factor = Math.max(0.25, Math.min(6, factor));
          var next = scaleAround(span, factor);
          applyPriceSpan(next.from, next.to);
          return;
        }
        if (!chartSurfaceEvent(event) && !el.contains(event.target)) return;
        var delta = (event.deltaY || 0) / 100;
        if (!delta) return;
        event.preventDefault();
        event.stopPropagation();
        zoomTime(S.chart, Math.max(0.25, Math.min(6, Math.pow(1.15, delta))));
      }
      el.addEventListener("wheel", onWheel, { capture: true, passive: false });
      var plot = $("plot");
      if (plot && plot !== el) plot.addEventListener("wheel", onWheel, { capture: true, passive: false });
    }

    function timeIndex(list, stamp) {
      if (!list || !list.length || stamp == null) return null;
      var lo = 0;
      var hi = list.length - 1;
      while (lo <= hi) {
        var mid = (lo + hi) >> 1;
        if (list[mid].time === stamp) return mid;
        if (list[mid].time < stamp) lo = mid + 1;
        else hi = mid - 1;
      }
      return null;
    }

    function syncPaneRanges() {
      if (!S.chart || rangeLock || seriesBusy) return;
      var range = null;
      try { range = S.chart.timeScale().getVisibleLogicalRange(); } catch (err) { return; }
      if (!range) return;
      syncLogicalRange(S.chart, range);
    }

    function alignScales() {
      if (!S.chart) return;
      var width = 0;
      try { width = S.chart.priceScale("right").width() || 0; } catch (err) { width = 0; }
      Object.keys(panes).forEach(function (kind) {
        try {
          var paneWidth = panes[kind].chart.priceScale("right").width() || 0;
          if (paneWidth > width) width = paneWidth;
        } catch (err2) { /* ignore */ }
      });
      if (!(width > 0)) return;
      var target = Math.ceil(width);
      if (target > 120) target = 72;
      try { S.chart.priceScale("right").applyOptions({ minimumWidth: target }); } catch (err3) { /* ignore */ }
      Object.keys(panes).forEach(function (kind) {
        try { panes[kind].chart.priceScale("right").applyOptions({ minimumWidth: target }); } catch (err4) { /* ignore */ }
      });
    }

    function crossNumber(study, idx) {
      if (!study) return 0;
      var point = idx == null ? null : cachedDisplay(study, idx);
      if (study.type === "rsi") return typeof point === "number" ? point : 50;
      if (extraStudy(study.type)) return Array.isArray(point) ? point[0] || 0 : typeof point === "number" ? point : 0;
      if (study.type === "macd") return point && point.macd != null ? point.macd : 0;
      if (study.type === "dmi") {
        if (point && point.adx != null) return point.adx;
        if (point && point.plus != null) return point.plus;
      }
      return 0;
    }

    function desktopCrosshairStyle(chart, showHorz) {
      if (!chart || !window.LightweightCharts || document.body.classList.contains("bt-mobile-replay")) return;
      var dotted = LightweightCharts.LineStyle.Dotted;
      try {
        chart.applyOptions({
          crosshair: {
            mode: LightweightCharts.CrosshairMode.Normal,
            vertLine: {
              color: "#ffffff",
              width: 1,
              style: dotted,
              visible: true,
              labelVisible: chart === S.chart,
              labelBackgroundColor: "#14332f"
            },
            horzLine: {
              color: "#ffffff",
              width: 1,
              style: dotted,
              visible: !!showHorz,
              labelVisible: !!showHorz,
              labelBackgroundColor: "#14332f"
            }
          }
        });
      } catch (err) { /* chart gone */ }
    }

    function stampCrossLine(chart, el, time, showHorz) {
      if (!el) return;
      el.dataset.crossHorz = showHorz ? "1" : "0";
      el.dataset.crossVert = time != null ? "1" : "0";
      if (time == null || !chart) {
        delete el.dataset.lineX;
        return;
      }
      var lx = null;
      try { lx = chart.timeScale().timeToCoordinate(time); } catch (err) { lx = null; }
      if (lx != null && isFinite(lx)) {
        var box = el.getBoundingClientRect();
        el.dataset.lineX = String(Math.round(box.left + lx));
      }
    }

    function syncCrosshair(param, source) {
      crossLock = true;
      var time = param && param.time != null ? param.time : null;
      var desktop = !document.body.classList.contains("bt-mobile-replay");
      function paint(chart, el, series, price, active) {
        if (!chart) return;
        var showHorz = !!(active && time != null);
        if (desktop && el) {
          var styleKey = (showHorz ? "h" : "") + (chart === S.chart ? "t" : "");
          if (el.dataset.crossStyle !== styleKey) {
            desktopCrosshairStyle(chart, showHorz);
            el.dataset.crossStyle = styleKey;
          }
        }
        if (time == null || !series) {
          try { chart.clearCrosshairPosition(); } catch (err) { /* chart gone */ }
          if (desktop) stampCrossLine(chart, el, null, false);
          return;
        }
        if (!active) {
          try { chart.setCrosshairPosition(price, time, series); } catch (err2) { /* chart gone */ }
        }
        if (desktop) stampCrossLine(chart, el, time, active);
      }
      var row = S.hover != null && S.painted ? S.painted[S.hover] : null;
      var activeChart = pointerChart || source;
      if (S.chart && S.candle) {
        paint(S.chart, $("chart"), S.candle, row ? row.close : 0, activeChart === S.chart);
      }
      Object.keys(panes).forEach(function (key) {
        var pane = panes[key];
        if (!pane || !pane.chart) return;
        var study = pane.studyId ? findStudy(pane.studyId) : null;
        paint(pane.chart, pane.el, pane.crossSeries, crossNumber(study, S.hover), activeChart === pane.chart);
      });
      var release = function () { crossLock = false; };
      if (typeof queueMicrotask === "function") queueMicrotask(release);
      else setTimeout(release, 0);
    }

    function chartTypeById(id) {
      for (var i = 0; i < CHART_TYPES.length; i++) if (CHART_TYPES[i].id === id) return CHART_TYPES[i];
      return CHART_TYPES[0];
    }

    function datasetKey() {
      return (S.meta && S.meta.id) || "bars";
    }

    function stableSize(rows, memo, mult) {
      var id = datasetKey();
      if (memo.id === id && memo.size > 0) return memo.size;
      var sample = rows.slice(0, Math.min(40, rows.length));
      var ranges = [];
      sample.forEach(function (row) {
        var span = row.high - row.low;
        if (span > 0) ranges.push(span);
      });
      ranges.sort(function (a, b) { return a - b; });
      var mid = ranges.length ? ranges[Math.floor(ranges.length / 2)] : 1;
      var size = mid * (mult || 1);
      if (!(size > 0)) size = 1;
      var mag = Math.pow(10, Math.floor(Math.log10(size)));
      var step = mag / 2 || 1;
      size = Math.max(step, Math.round(size / step) * step);
      memo.id = id;
      memo.size = size;
      return size;
    }

    function heikinRows(rows) {
      var out = [];
      var prevO = null;
      var prevC = null;
      rows.forEach(function (row) {
        var close = (row.open + row.high + row.low + row.close) / 4;
        var open = prevO == null ? (row.open + row.close) / 2 : (prevO + prevC) / 2;
        var high = Math.max(row.high, open, close);
        var low = Math.min(row.low, open, close);
        out.push({ time: row.time, open: open, high: high, low: low, close: close, volume: row.volume, to: row.to });
        prevO = open;
        prevC = close;
      });
      return out;
    }

    function renkoRows(rows) {
      if (!rows.length) return [];
      var brick = stableSize(rows, brickMemo, 2);
      var level = Math.round(rows[0].close / brick) * brick;
      var last = null;
      return rows.map(function (row) {
        var start = level;
        var guard = 0;
        while (row.close >= level + brick && guard < 400) { level += brick; guard++; }
        while (row.close <= level - brick && guard < 400) { level -= brick; guard++; }
        if (level !== start) {
          var open = level > start ? level - brick : level + brick;
          last = { open: open, high: Math.max(open, level), low: Math.min(open, level), close: level };
        }
        var brickBar = last || { open: level, high: level, low: level, close: level };
        return { time: row.time, open: brickBar.open, high: brickBar.high, low: brickBar.low, close: brickBar.close, volume: row.volume, to: row.to };
      });
    }

    function rangeRows(rows) {
      if (!rows.length) return [];
      var size = stableSize(rows, rangeMemo, 1.5);
      var open = rows[0].open;
      var high = open;
      var low = open;
      var last = null;
      return rows.map(function (row) {
        high = Math.max(high, row.high);
        low = Math.min(low, row.low);
        var guard = 0;
        while (high - low >= size && guard < 40) {
          var up = row.close >= open;
          var close = up ? open + size : open - size;
          last = { open: open, high: Math.max(open, close), low: Math.min(open, close), close: close };
          open = close;
          high = Math.max(open, row.high);
          low = Math.min(open, row.low);
          guard++;
        }
        var bar = last && high - low < size
          ? last
          : { open: open, high: high, low: low, close: row.close };
        return { time: row.time, open: bar.open, high: bar.high, low: bar.low, close: bar.close, volume: row.volume, to: row.to };
      });
    }

    function volumeScale(rows) {
      return rows.map(function (row, index) {
        var start = Math.max(0, index - 20);
        var acc = 0;
        var count = 0;
        for (var i = start; i < index; i++) {
          acc += rows[i].volume > 0 ? rows[i].volume : 0;
          count++;
        }
        var vol = row.volume > 0 ? row.volume : 0;
        var avg = count ? acc / count : (vol || 1);
        var rel = avg > 0 ? vol / avg : 1;
        return Math.max(0.35, Math.min(2.4, rel));
      });
    }

    function displayOf(rows) {
      if (displayId === "heikin") return heikinRows(rows);
      if (displayId === "renko") return renkoRows(rows);
      if (displayId === "range") return rangeRows(rows);
      return rows.map(function (row) {
        return { time: row.time, open: row.open, high: row.high, low: row.low, close: row.close, volume: row.volume, to: row.to };
      });
    }

    function seriesKind() {
      if (displayId === "bars" || displayId === "high-low") return "bar";
      if (displayId === "line" || displayId === "line-markers" || displayId === "step" || displayId === "columns" || displayId === "hlc-area") return "line";
      if (displayId === "area") return "area";
      if (displayId === "baseline") return "baseline";
      return "candle";
    }

    function toSeriesPoint(row, rel) {
      var look = theme();
      var up = row.close >= row.open;
      var tone = barTone(up);
      var kind = seriesKind();
      if (kind === "line") {
        var value = displayId === "hlc-area" ? row.close : row.close;
        return { time: row.time, value: value };
      }
      if (kind === "area" || kind === "baseline") return { time: row.time, value: row.close };
      if (displayId === "high-low") {
        return {
          time: row.time,
          open: up ? row.low : row.high,
          high: row.high,
          low: row.low,
          close: up ? row.high : row.low,
          color: tone.body
        };
      }
      if (displayId === "candles" || displayId === "hollow" || displayId === "bars") {
        return { time: row.time, open: row.open, high: row.high, low: row.low, close: row.close };
      }
      if (kind === "bar") {
        return { time: row.time, open: row.open, high: row.high, low: row.low, close: row.close, color: tone.body };
      }
      var body = tone.body;
      var edge = tone.border;
      var wick = tone.wick;
      if (displayId === "hollow" && up) body = look.bg;
      if (displayId === "volume-candles") {
        var alpha = Math.max(0.28, Math.min(1, 0.22 + (rel || 1) * 0.38));
        body = withAlpha(tone.body, alpha);
        edge = tone.border;
        wick = tone.wick;
      }
      return {
        time: row.time,
        open: row.open,
        high: row.high,
        low: row.low,
        close: row.close,
        color: body,
        borderColor: edge,
        wickColor: wick
      };
    }

    function autoscale(original) {
      if (priceLock) return { priceRange: { minValue: priceLock.from, maxValue: priceLock.to } };
      var res = original();
      if (!res || !res.priceRange) return res;
      var pos = S.engine && S.engine.position;
      var expand = displayId === "hlc-area";
      if (!pos && !expand) return res;
      var range = res.priceRange;
      var min = typeof range.minValue === "function" ? range.minValue() : range.minValue;
      var max = typeof range.maxValue === "function" ? range.maxValue() : range.maxValue;
      if (pos) {
        [pos.entry, pos.stop, pos.target].forEach(function (price) {
          if (price == null || !isFinite(price)) return;
          if (price < min) min = price;
          if (price > max) max = price;
        });
      }
      if (expand) {
        sourceRows.forEach(function (row) {
          if (row.high > max) max = row.high;
          if (row.low < min) min = row.low;
        });
      }
      var pad = Math.max((max - min) * 0.08, Math.abs(max) * 0.0008);
      if (typeof range.minValue === "function") return { priceRange: { minValue: min - pad, maxValue: max + pad } };
      range.minValue = min - pad;
      range.maxValue = max + pad;
      return res;
    }

    function mainSeriesOptions() {
      var look = theme();
      var kind = seriesKind();
      var common = {
        priceLineVisible: true,
        lastValueVisible: true,
        priceFormat: { type: "price", precision: 2, minMove: 0.01 },
        autoscaleInfoProvider: autoscale
      };
      var upTone = barTone(true);
      var downTone = barTone(false);
      if (kind === "candle") {
        var hollow = displayId === "hollow";
        return {
          kind: kind,
          options: Object.assign(common, {
            upColor: hollow ? look.bg : upTone.body,
            downColor: downTone.body,
            borderVisible: true,
            borderUpColor: upTone.border,
            borderDownColor: downTone.border,
            wickUpColor: upTone.wick,
            wickDownColor: downTone.wick
          })
        };
      }
      if (kind === "bar") {
        return {
          kind: kind,
          options: Object.assign(common, {
            upColor: upTone.body,
            downColor: downTone.body,
            thinBars: true,
            openVisible: displayId !== "high-low"
          })
        };
      }
      var stepType = (LightweightCharts.LineType && LightweightCharts.LineType.WithSteps != null)
        ? LightweightCharts.LineType.WithSteps
        : 1;
      if (kind === "area") {
        return {
          kind: kind,
          options: Object.assign(common, {
            lineColor: look.accent,
            topColor: withAlpha(look.accent, 0.28),
            bottomColor: withAlpha(look.accent, 0.02),
            lineWidth: 2
          })
        };
      }
      if (kind === "baseline") {
        return {
          kind: kind,
          options: Object.assign(common, {
            baseValue: { type: "price", price: sourceRows.length ? sourceRows[0].close : 0 },
            topLineColor: look.up,
            bottomLineColor: look.down,
            topFillColor1: withAlpha(look.up, 0.28),
            topFillColor2: withAlpha(look.up, 0.02),
            bottomFillColor1: withAlpha(look.down, 0.02),
            bottomFillColor2: withAlpha(look.down, 0.22),
            lineWidth: 2
          })
        };
      }
      return {
        kind: kind,
        options: Object.assign(common, {
          color: look.accent,
          lineWidth: 2,
          lineType: displayId === "step" ? stepType : 0,
          lineVisible: displayId !== "columns",
          pointMarkersVisible: displayId === "line-markers",
          crosshairMarkerVisible: true
        })
      };
    }

    function addMainSeries() {
      var spec = mainSeriesOptions();
      var options = spec.options;
      if (spec.kind === "candle") S.candle = S.chart.addCandlestickSeries(options);
      else if (spec.kind === "bar") S.candle = S.chart.addBarSeries(options);
      else if (spec.kind === "area") S.candle = S.chart.addAreaSeries(options);
      else if (spec.kind === "baseline") S.candle = S.chart.addBaselineSeries(options);
      else S.candle = S.chart.addLineSeries(options);
      candleKind = spec.kind;
    }

    function clearPriceLines() {
      if (!S.lines) S.lines = {};
      S.lines.entry = null;
      S.lines.stop = null;
      S.lines.target = null;
      S.lines.pending = null;
    }

    function mountMain() {
      if (!S.chart) return;
      clearPriceLines();
      if (S.candle) {
        try { S.chart.removeSeries(S.candle); } catch (err) { /* already gone */ }
        S.candle = null;
      }
      addMainSeries();
      applyPriceFormat();
    }

    function dataMode(id) {
      var name = id || displayId;
      if (name === "heikin") return "heikin";
      if (name === "line" || name === "line-markers" || name === "step" || name === "columns" || name === "hlc-area" || name === "area" || name === "baseline") return "line";
      if (name === "candles" || name === "hollow" || name === "bars") return "ohlc";
      return "custom";
    }

    /* Keyed by window start, window end, timeframe, and bar count.
       The last bar is part of the key so a forming candle does not reuse a stale map. */
    function windowSeriesKey(rows) {
      var win = S.barWindow || {};
      var last = rows && rows.length ? rows[rows.length - 1] : null;
      var tail = last ? last.time + ":" + last.open + ":" + last.high + ":" + last.low + ":" + last.close : "0";
      return (win.from == null ? "" : win.from) + "|" + (win.to == null ? "" : win.to) + "|" + (S.tf || "") + "|" + (S.bars ? S.bars.length : 0) + "|" + (rows ? rows.length : 0) + "|" + tail;
    }

    function ensureSeriesCache(rows) {
      var key = windowSeriesKey(rows);
      if (!seriesCache || seriesCache.key !== key) seriesCache = { key: key };
      return seriesCache;
    }

    function ohlcPoints(rows) {
      var cache = ensureSeriesCache(rows);
      if (cache.ohlc) return cache.ohlc;
      var out = new Array(rows.length);
      for (var i = 0; i < rows.length; i++) {
        var row = rows[i];
        out[i] = { time: row.time, open: row.open, high: row.high, low: row.low, close: row.close };
      }
      cache.ohlc = out;
      return out;
    }

    function linePoints(rows) {
      var cache = ensureSeriesCache(rows);
      if (cache.line) return cache.line;
      var out = new Array(rows.length);
      for (var i = 0; i < rows.length; i++) out[i] = { time: rows[i].time, value: rows[i].close };
      cache.line = out;
      return out;
    }

    function heikinPoints(rows) {
      var cache = ensureSeriesCache(rows);
      if (cache.heikinPoints) return cache.heikinPoints;
      var built = heikinRows(rows);
      var points = new Array(built.length);
      for (var i = 0; i < built.length; i++) {
        var row = built[i];
        points[i] = { time: row.time, open: row.open, high: row.high, low: row.low, close: row.close };
      }
      cache.heikinRows = built;
      cache.heikinPoints = points;
      return points;
    }

    function volumeShifted(rows, up, down, offset, upOn, downOn) {
      var out = [];
      var last = -1;
      var off = offset | 0;
      for (var i = 0; i < rows.length; i++) {
        var src = i - off;
        if (src < 0 || src >= rows.length) continue;
        var row = rows[src];
        if (rows[i].time <= last) continue;
        last = rows[i].time;
        var rising = row.close >= row.open;
        if (rising && !upOn) continue;
        if (!rising && !downOn) continue;
        out.push({ time: rows[i].time, value: row.volume, color: rising ? up : down });
      }
      return out;
    }

    function volumePoints(rows, up, down) {
      var cache = ensureSeriesCache(rows);
      var colorKey = up + "|" + down;
      if (cache.volume && cache.volumeKey === colorKey) return cache.volume;
      var out = new Array(rows.length);
      for (var i = 0; i < rows.length; i++) {
        var row = rows[i];
        out[i] = { time: row.time, value: row.volume, color: row.close >= row.open ? up : down };
      }
      cache.volume = out;
      cache.volumeKey = colorKey;
      return out;
    }

    function priceReusable(rows) {
      var mode = dataMode();
      if (!S.candle || candleKind !== seriesKind() || mode === "custom" || priceMode !== mode || !priceKey) return false;
      return priceKey === windowSeriesKey(rows || []);
    }

    function rememberPrice(rows) {
      priceMode = dataMode();
      priceKey = windowSeriesKey(rows || sourceRows || []);
    }

    function seriesPayload(rows) {
      sourceRows = rows || [];
      var mode = dataMode();
      if (mode === "ohlc") {
        displayRows = sourceRows;
        return ohlcPoints(sourceRows);
      }
      if (mode === "line") {
        displayRows = sourceRows;
        return linePoints(sourceRows);
      }
      if (mode === "heikin") {
        var cache = ensureSeriesCache(sourceRows);
        if (!cache.heikinPoints) heikinPoints(sourceRows);
        displayRows = cache.heikinRows || [];
        return cache.heikinPoints || [];
      }
      displayRows = displayOf(sourceRows);
      var rels = displayId === "volume-candles" ? volumeScale(sourceRows) : null;
      return displayRows.map(function (row, index) {
        return toSeriesPoint(row, rels ? rels[index] : 1);
      });
    }

    function paintPrice(rows, incremental) {
      if (!S.chart) return false;
      ensureMainKind();
      if (!S.candle) return false;
      if (!incremental && !forceFull && priceReusable(rows)) {
        try { S.candle.applyOptions(mainSeriesOptions().options); } catch (errOpt) { /* series replaced */ }
        return true;
      }
      var heavy = displayId === "heikin" || displayId === "renko" || displayId === "range" || displayId === "volume-candles";
      var prevLast = sourceRows.length ? sourceRows[sourceRows.length - 1] : null;
      var nextLast = rows && rows.length ? rows[rows.length - 1] : null;
      var forward = !!(prevLast && nextLast && nextLast.time >= prevLast.time);
      if (incremental && !forceFull && !heavy && forward) {
        var last = nextLast;
        var mapped = { time: last.time, open: last.open, high: last.high, low: last.low, close: last.close, volume: last.volume, to: last.to };
        if (last.time === prevLast.time) {
          sourceRows[sourceRows.length - 1] = last;
          displayRows[displayRows.length - 1] = mapped;
        } else {
          sourceRows = sourceRows.concat([last]);
          displayRows = displayRows.concat([mapped]);
        }
        try {
          S.candle.update(toSeriesPoint(mapped, 1));
          if (displayId === "baseline" && sourceRows.length) {
            S.candle.applyOptions({ baseValue: { type: "price", price: sourceRows[0].close } });
          }
          seriesCache = null;
          rememberPrice(sourceRows);
          return true;
        } catch (err) { /* the series needs a full upload */ }
      }
      var data = seriesPayload(rows);
      var full = !incremental || forceFull || !data.length;
      forceFull = false;
      if (!full) {
        try {
          S.candle.update(data[data.length - 1]);
          if (displayId === "baseline" && sourceRows.length) {
            S.candle.applyOptions({ baseValue: { type: "price", price: sourceRows[0].close } });
          }
          seriesCache = null;
          rememberPrice(sourceRows);
          return true;
        } catch (err) { full = true; }
      }
      try { S.candle.setData(data); } catch (err2) { /* keep the previous frame */ }
      if (displayId === "baseline" && sourceRows.length) {
        try { S.candle.applyOptions({ baseValue: { type: "price", price: sourceRows[0].close } }); } catch (err3) { /* ignore */ }
      }
      rememberPrice(sourceRows.length ? sourceRows : rows);
      return false;
    }

    function overlayContext() {
      var el = $("style-layer");
      var plot = $("plot");
      if (!el || !plot) return null;
      var dpr = window.devicePixelRatio || 1;
      var w = plot.clientWidth;
      var h = plot.clientHeight;
      if (!(w > 0) || !(h > 0)) return null;
      var pw = Math.floor(w * dpr);
      var ph = Math.floor(h * dpr);
      if (el.width !== pw || el.height !== ph) {
        el.width = pw;
        el.height = ph;
        el.style.width = w + "px";
        el.style.height = h + "px";
      }
      var ctx = el.getContext("2d");
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      return { ctx: ctx, w: w, h: h };
    }

    function barX(time) {
      try { return S.chart.timeScale().timeToCoordinate(time); } catch (err) { return null; }
    }

    function priceY(price) {
      if (!S.candle || price == null || !isFinite(price)) return null;
      try { return S.candle.priceToCoordinate(price); } catch (err) { return null; }
    }

    function visibleRowSpan(rows) {
      var from = 0;
      var to = rows.length - 1;
      if (!S.chart || !rows.length) return { from: from, to: to };
      var range = null;
      try { range = S.chart.timeScale().getVisibleLogicalRange(); } catch (err) { range = null; }
      if (!range) return { from: from, to: to };
      from = Math.max(0, Math.floor(range.from) - 1);
      to = Math.min(rows.length - 1, Math.ceil(range.to) + 1);
      if (to < from) return { from: 0, to: -1 };
      return { from: from, to: to };
    }

    function paintHlc(ctx) {
      if (displayId !== "hlc-area" || !displayRows.length) return;
      var span = visibleRowSpan(displayRows);
      if (span.to < span.from) return;
      ctx.beginPath();
      var started = false;
      for (var i = span.from; i <= span.to; i++) {
        var row = displayRows[i];
        var x = barX(row.time);
        var y = priceY(row.high);
        if (x == null || y == null) continue;
        if (!started) { ctx.moveTo(x, y); started = true; }
        else ctx.lineTo(x, y);
      }
      if (!started) return;
      for (var j = span.to; j >= span.from; j--) {
        var lowX = barX(displayRows[j].time);
        var lowY = priceY(displayRows[j].low);
        if (lowX == null || lowY == null) continue;
        ctx.lineTo(lowX, lowY);
      }
      ctx.closePath();
      ctx.fillStyle = withAlpha(theme().accent, 0.18);
      ctx.fill();
    }

    function paintColumns(ctx, height) {
      if (displayId !== "columns" || !displayRows.length) return;
      var timeH = 28;
      try { timeH = S.chart.timeScale().height() || 28; } catch (err) { timeH = 28; }
      var bottom = (height - timeH) * 0.76;
      var look = theme();
      var width = 0;
      if (displayRows.length > 1) {
        var a = barX(displayRows[0].time);
        var b = barX(displayRows[Math.min(displayRows.length - 1, 8)].time);
        if (a != null && b != null) width = Math.abs(b - a) / Math.min(8, displayRows.length - 1);
      }
      var colW = Math.max(2, Math.min(14, (width || 6) * 0.72));
      var span = visibleRowSpan(displayRows);
      for (var ci = span.from; ci <= span.to; ci++) {
        var row = displayRows[ci];
        var x = barX(row.time);
        var y = priceY(row.close);
        if (x == null || y == null) continue;
        var top = Math.min(y, bottom);
        var h = Math.max(1, bottom - top);
        ctx.fillStyle = row.close >= row.open ? withAlpha(look.up, 0.85) : withAlpha(look.down, 0.8);
        ctx.fillRect(x - colW / 2, top, colW, h);
      }
    }

    function sessionOf(row) {
      if (!row || row.to == null || !S.bars || !S.bars[row.to] || !engine.sessionKey) return "";
      return engine.sessionKey(S.bars[row.to].t, S.vwapMode || "globex");
    }

    function paintProfile(ctx, width) {
      if (!profileOn || !displayRows.length || !S.candle) return;
      var range = null;
      try { range = S.chart.timeScale().getVisibleLogicalRange(); } catch (err) { range = null; }
      var from = range ? Math.max(0, Math.floor(range.from)) : 0;
      var to = range ? Math.min(displayRows.length - 1, Math.ceil(range.to)) : displayRows.length - 1;
      var visible = [];
      for (var i = from; i <= to; i++) if (displayRows[i]) visible.push(displayRows[i]);
      if (!visible.length) return;
      var key = sessionOf(visible[visible.length - 1]);
      var session = key ? visible.filter(function (row) { return sessionOf(row) === key; }) : visible;
      if (session.length < 2) session = visible;
      var min = Infinity;
      var max = -Infinity;
      session.forEach(function (row) {
        var hi = row.high != null ? row.high : row.close;
        var lo = row.low != null ? row.low : row.close;
        if (hi > max) max = hi;
        if (lo < min) min = lo;
      });
      if (!(max > min)) {
        max += 0.5;
        min -= 0.5;
      }
      var buckets = 24;
      var step = (max - min) / buckets;
      var hist = [];
      for (var b = 0; b < buckets; b++) hist.push(0);
      session.forEach(function (row) {
        var vol = row.volume > 0 ? row.volume : 1;
        var hi = row.high != null ? row.high : row.close;
        var lo = row.low != null ? row.low : row.close;
        var i0 = Math.max(0, Math.min(buckets - 1, Math.floor((lo - min) / step)));
        var i1 = Math.max(0, Math.min(buckets - 1, Math.floor((Math.max(lo, hi) - min) / step)));
        if (i1 < i0) i1 = i0;
        var share = vol / (i1 - i0 + 1);
        for (var k = i0; k <= i1; k++) hist[k] += share;
      });
      var peak = 0;
      var poc = 0;
      hist.forEach(function (value, index) {
        if (value > peak) { peak = value; poc = index; }
      });
      if (!(peak > 0)) return;
      var scaleW = 64;
      try {
        var measured = S.chart.priceScale("right").width();
        if (measured > 24 && measured < width * 0.4) scaleW = measured;
      } catch (err2) { scaleW = 64; }
      var right = width - scaleW - 8;
      var maxW = Math.max(48, Math.min(140, right * 0.36));
      var look = theme();
      hist.forEach(function (value, index) {
        var yTop = priceY(min + (index + 1) * step);
        var yBot = priceY(min + index * step);
        if (yTop == null || yBot == null) return;
        var top = Math.min(yTop, yBot);
        var barH = Math.max(2, Math.abs(yBot - yTop) - 1);
        var w = Math.max(4, (value / peak) * maxW);
        ctx.fillStyle = index === poc ? withAlpha(look.accent, 0.72) : withAlpha(look.accent, 0.34);
        ctx.fillRect(right - w, top, w, barH);
      });
    }

    function paintPineShade(ctx, width, height) {
      if (!pineFrame || !pineFrame.rows) return;
      var rows = pineFrame.rows;
      var backgrounds = pineFrame.backgrounds || [];
      var barColors = pineFrame.barColors || [];
      var timeH = 28;
      try { timeH = S.chart.timeScale().height() || 28; } catch (err) { timeH = 28; }
      var plotH = Math.max(0, height - timeH);
      var step = 6;
      if (rows.length > 1) {
        var x0 = barX(rows[0].time);
        var x1 = barX(rows[Math.min(rows.length - 1, 8)].time);
        if (x0 != null && x1 != null && rows.length > 1) step = Math.abs(x1 - x0) / Math.min(8, rows.length - 1);
      }
      var colW = Math.max(1, step);
      var shadeSpan = visibleRowSpan(rows);
      for (var i = shadeSpan.from; i <= shadeSpan.to; i++) {
        if (!backgrounds[i]) continue;
        var x = barX(rows[i].time);
        if (x == null) continue;
        ctx.fillStyle = backgrounds[i];
        ctx.fillRect(x - colW / 2, 0, colW, plotH);
      }
      (pineFrame.absolutes || []).forEach(function (mark) {
        var x = barX(mark.time);
        var y = priceY(mark.price);
        if (x == null || y == null) return;
        ctx.fillStyle = mark.color || "#0f5c56";
        ctx.beginPath();
        ctx.arc(x, y, 4, 0, Math.PI * 2);
        ctx.fill();
      });
      for (var b = shadeSpan.from; b <= shadeSpan.to; b++) {
        if (!barColors[b]) continue;
        var bx = barX(rows[b].time);
        var high = priceY(rows[b].high);
        var low = priceY(rows[b].low);
        if (bx == null || high == null || low == null) continue;
        var top = Math.min(high, low);
        var bh = Math.max(2, Math.abs(low - high));
        ctx.fillStyle = barColors[b];
        ctx.fillRect(bx - Math.max(1, colW * 0.28), top, Math.max(2, colW * 0.56), bh);
      }
    }

    function tradeCandle(time) {
      var rows = displayRows;
      if (!rows || !rows.length || time == null) return null;
      var lo = 0;
      var hi = rows.length - 1;
      while (lo <= hi) {
        var mid = (lo + hi) >> 1;
        var t = rows[mid].time;
        if (t === time) return rows[mid];
        if (t < time) lo = mid + 1;
        else hi = mid - 1;
      }
      return null;
    }

    function tradeBarGap() {
      var rows = displayRows;
      if (!rows || rows.length < 2 || !S.chart) return 24;
      var range = null;
      try { range = S.chart.timeScale().getVisibleLogicalRange(); } catch (err) { range = null; }
      var i0 = 0;
      if (range && isFinite(range.from)) i0 = Math.max(0, Math.min(rows.length - 2, Math.round(range.from)));
      var x0 = barX(rows[i0].time);
      var x1 = barX(rows[i0 + 1].time);
      if (x0 == null || x1 == null) return 24;
      return Math.abs(x1 - x0);
    }

    function tradeNum(value) {
      if (value == null || !isFinite(Number(value))) return "";
      return Number(value).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }

    function tradeMoney(value) {
      if (value == null || !isFinite(Number(value))) return "";
      var n = Number(value);
      return (n < 0 ? "-" : "") + "$" + Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }

    function tradeMarkerColor(mark) {
      if (mark && mark.loss) return "#ff5d5d";
      if (mark && mark.win) return "#3dbe86";
      return "#d5e2ea";
    }

    function tradeHits(box, placed) {
      for (var i = 0; i < placed.length; i++) {
        var other = placed[i];
        if (box.x < other.x + other.w && box.x + box.w > other.x && box.y < other.y + other.h && box.y + box.h > other.y) return true;
      }
      return false;
    }

    function paintTradeChip(ctx, text, x, y, color, anchor, placed, force, bounds) {
      var fontPx = bounds.mobile ? 10 : 11;
      ctx.font = "700 " + fontPx + "px " + (bounds.font || "sans-serif");
      var tw = Math.ceil(ctx.measureText(text).width);
      var padX = 4;
      var w = tw + padX * 2;
      var h = fontPx + 6;
      var left = x;
      var top = y;
      if (anchor === "below") { left = x - w / 2; top = y; }
      else if (anchor === "above") { left = x - w / 2; top = y - h; }
      else if (anchor === "left") { left = x - w; top = y - h / 2; }
      else { left = x; top = y - h / 2; }
      if (left < 4) left = 4;
      if (left + w > bounds.right) left = Math.max(4, bounds.right - w);
      if (top < 2) top = 2;
      var volumeLine = bounds.bottom * 0.68;
      if (top + h > volumeLine) top = Math.max(2, volumeLine - h);
      if (top + h > bounds.bottom) top = Math.max(2, bounds.bottom - h);
      var box = { x: left, y: top, w: w, h: h };
      if (!force && tradeHits(box, placed)) return false;
      ctx.save();
      ctx.beginPath();
      var r = 4;
      ctx.moveTo(left + r, top);
      ctx.arcTo(left + w, top, left + w, top + h, r);
      ctx.arcTo(left + w, top + h, left, top + h, r);
      ctx.arcTo(left, top + h, left, top, r);
      ctx.arcTo(left, top, left + w, top, r);
      ctx.closePath();
      ctx.fillStyle = "rgba(12, 16, 20, 0.92)";
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = color;
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.textBaseline = "middle";
      ctx.fillText(text, left + padX, top + h / 2 + 0.5);
      ctx.restore();
      placed.push(box);
      return true;
    }

    function paintTradeArrow(ctx, x, tipY, pointingUp, color, hot, mobile) {
      var s = (mobile ? 12 : 15) + (hot ? 4 : 0);
      ctx.beginPath();
      if (pointingUp) {
        ctx.moveTo(x, tipY);
        ctx.lineTo(x - s * 0.62, tipY + s);
        ctx.lineTo(x + s * 0.62, tipY + s);
      } else {
        ctx.moveTo(x, tipY);
        ctx.lineTo(x - s * 0.62, tipY - s);
        ctx.lineTo(x + s * 0.62, tipY - s);
      }
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
      ctx.lineWidth = hot ? 2 : 1.25;
      ctx.strokeStyle = hot ? "#ffffff" : "rgba(8, 12, 16, 0.9)";
      ctx.stroke();
      return s;
    }

    function paintTradeMarks(ctx, width, height) {
      if (!tradeMarks.length || !S.chart || !S.candle) return;
      var now = Date.now();
      var hotId = tradeHighlight && tradeHighlight.until > now ? tradeHighlight.id : "";
      var mobile = document.body.classList.contains("bt-mobile-replay");
      var showLabels = tradeBarGap() >= (mobile ? 8 : 10);
      var scaleW = 64;
      var timeH = 28;
      try {
        var measured = S.chart.priceScale("right").width();
        if (measured > 20 && measured < width * 0.45) scaleW = measured;
      } catch (err) { scaleW = 64; }
      try { timeH = S.chart.timeScale().height() || 28; } catch (err2) { timeH = 28; }
      var bounds = {
        right: Math.max(40, width - scaleW - 6),
        bottom: Math.max(20, height - timeH - 4),
        mobile: mobile,
        font: theme().font
      };
      var placed = [];
      var drawn = [];
      ctx.save();
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      for (var i = 0; i < tradeMarks.length; i++) {
        var mark = tradeMarks[i];
        var hot = !!(hotId && mark.id === hotId);
        var long = mark.side !== "short";
        var x1 = mark.entry != null && mark.entryChart != null ? barX(mark.entryChart) : null;
        var y1 = mark.entry != null ? priceY(mark.entry) : null;
        var x2 = mark.exit != null && mark.exitChart != null ? barX(mark.exitChart) : null;
        var y2 = mark.exit != null ? priceY(mark.exit) : null;
        var exitColor = tradeMarkerColor(mark);
        var entryCandle = tradeCandle(mark.entryChart);
        var exitCandle = tradeCandle(mark.exitChart);
        var entryTip = null;
        var entrySize = 0;
        if (x1 != null) {
          var wick = entryCandle ? priceY(long ? entryCandle.low : entryCandle.high) : null;
          var base = wick != null ? wick : y1;
          if (base != null) {
            entryTip = long ? base + 6 : base - 6;
            entrySize = paintTradeArrow(ctx, x1, entryTip, long, long ? "#2fdb8a" : "#ff4d4d", hot, mobile);
          }
        }
        var exitTip = null;
        var exitSize = 0;
        if (x2 != null) {
          var exitWick = exitCandle ? priceY(long ? exitCandle.high : exitCandle.low) : null;
          var exitBase = exitWick != null ? exitWick : y2;
          if (exitBase != null) {
            exitTip = long ? exitBase - 6 : exitBase + 6;
            exitSize = paintTradeArrow(ctx, x2, exitTip, !long, exitColor, hot, mobile);
          }
        }
        drawn.push({
          mark: mark,
          hot: hot,
          long: long,
          x1: x1,
          x2: x2,
          y2: y2,
          exitColor: exitColor,
          entryTip: entryTip,
          entrySize: entrySize,
          exitTip: exitTip,
          exitSize: exitSize,
          entryCandle: entryCandle,
          exitCandle: exitCandle
        });
      }
      if (showLabels) {
        function tagOne(item, force) {
          var sideWord = item.long ? "Long" : "Short";
          var qty = item.mark.contracts > 0 ? item.mark.contracts : 1;
          var entryColor = item.long ? "#2fdb8a" : "#ff4d4d";
          var volumeTop = bounds.bottom * 0.74;
          if (item.x1 != null && item.entryTip != null && item.mark.entry != null) {
            var entryText = sideWord + " " + qty + " @ " + tradeNum(item.mark.entry);
            var entryY = item.long ? item.entryTip + item.entrySize + 3 : item.entryTip - item.entrySize - 3;
            var entryAnchor = item.long ? "below" : "above";
            var entryX = item.x1;
            if ((item.long && entryY > volumeTop) || (!item.long && entryY < 8)) {
              entryAnchor = item.x1 + 120 > bounds.right ? "left" : "right";
              entryX = entryAnchor === "left" ? item.x1 - 8 : item.x1 + 8;
              entryY = item.long ? item.entryTip + item.entrySize * 0.45 : item.entryTip - item.entrySize * 0.45;
            }
            paintTradeChip(ctx, entryText, entryX, entryY, entryColor, entryAnchor, placed, force, bounds);
          }
          if (item.x2 != null && item.exitTip != null && item.mark.exit != null) {
            var exitText = "Exit " + tradeNum(item.mark.exit) + " " + tradeMoney(item.mark.pnl);
            var exitY = item.long ? item.exitTip - item.exitSize - 3 : item.exitTip + item.exitSize + 3;
            var exitAnchor = item.long ? "above" : "below";
            var exitX = item.x2;
            if ((!item.long && exitY > volumeTop) || (item.long && exitY < 8)) {
              exitAnchor = item.x2 + 120 > bounds.right ? "left" : "right";
              exitX = exitAnchor === "left" ? item.x2 - 8 : item.x2 + 8;
              exitY = item.long ? item.exitTip - item.exitSize * 0.45 : item.exitTip + item.exitSize * 0.45;
            }
            paintTradeChip(ctx, exitText, exitX, exitY, item.exitColor, exitAnchor, placed, force, bounds);
          }
        }
        for (var h = 0; h < drawn.length; h++) if (drawn[h].hot) tagOne(drawn[h], true);
        for (var n = 0; n < drawn.length; n++) if (!drawn[n].hot) tagOne(drawn[n], false);
      }
      ctx.restore();
    }

    function setTradeMarks(marks) {
      tradeMarks = Array.isArray(marks) ? marks : [];
      if (!seriesBusy && S.chart) paintOverlay();
    }

    function highlightTrade(id) {
      if (tradeHighlight.timer) clearTimeout(tradeHighlight.timer);
      tradeHighlight = { id: id == null ? "" : String(id), until: Date.now() + 1400, timer: 0 };
      if (S.chart) paintOverlay();
      var token = tradeHighlight.id;
      tradeHighlight.timer = setTimeout(function () {
        if (tradeHighlight.id !== token) return;
        tradeHighlight = { id: "", until: 0, timer: 0 };
        if (S.chart) paintOverlay();
      }, 1450);
    }

    function paintSessions(ctx,w,h){
      if(!S.studies || !S.bars || !S.candle)return;
      S.studies.forEach(function(study){
        if(study.type!=="sessionHL" || !studyShown(study))return;
        var slot=slots[study.id],p=study.params;
        if(!slot || !slot.levels || !slot.rows.length || slot.cursor!==S.cursor)return;
        var scale=S.chart.timeScale(),right=scale.width()||w,spacing=scale.options().barSpacing;
        function pos(index){
          var a=0,b=slot.view.length-1;
          if(index<slot.view[0].from)return -20;
          while(a<b){var mid=(a+b)>>1;if(slot.view[mid].to<index)a=mid+1;else b=mid;}
          return slot.rows[a]?barX(slot.rows[a].time):null;
        }
        var tail=barX(slot.rows[slot.rows.length-1].time);
        if(tail==null)return;
        ctx.save();ctx.beginPath();ctx.rect(0,0,right,h);ctx.clip();
        var used=[],boundaries=new Set();
        slot.levels.forEach(function(r,k){
          if(p.markers)[r.start,r.end].forEach(function(i){
            if(i==null||boundaries.has(i)||!S.bars[i])return;
            boundaries.add(i);
            var x=pos(i),bar=S.bars[i];if(x==null||x<0)return;
            var marker=plotById(study,"marker");if(!marker.visible)return;
            ctx.strokeStyle=marker.color;ctx.lineWidth=marker.width;
            ctx.setLineDash(marker.style==="solid"?[]:marker.style==="dashed"?[6,4]:[2,3]);
            ctx.beginPath();ctx.moveTo(x,p.markers===2?0:priceY(bar.h)-3);
            ctx.lineTo(x,p.markers===2?h:priceY(bar.l)+3);ctx.stroke();
          });
          ["high","low"].forEach(function(key){
            var plot=plotById(study,key+k);if(!plot.visible)return;
            var x=pos(p.extreme?r[key+"At"]:r.start),y=priceY(r[key]);
            var hit=r[key+"Break"],end=p.extendMode===0?right:tail+p.reach*spacing;
            if(p.extendMode===2 && hit!=null)end=pos(hit);
            if(x==null||y==null||end==null||end<0||x>right)return;
            ctx.strokeStyle=plot.color;ctx.lineWidth=plot.width;ctx.setLineDash(plot.style==="solid"?[]:plot.style==="dashed"?[6,4]:[2,3]);
            ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(Math.max(x+3,Math.min(right,end)),y);ctx.stroke();
            if(!p.labels)return;
            var name=plot.label+(plot.lastValue?" "+deps.px(r[key]):"");
            ctx.setLineDash([]);ctx.font="600 "+p.font+"px system-ui";ctx.textAlign="right";ctx.textBaseline="middle";
            var width=ctx.measureText(name).width,tx=Math.min(right-4,Math.max(width+4,end-3)),dir=key==="high"?-1:1;
            var ty=y+dir*(p.font/2+4);
            while(used.some(function(q){return Math.abs(ty-q[0])<p.font+2 && Math.abs(tx-q[1])<width;}))ty+=dir*(p.font+3);
            used.push([ty,tx]);ctx.lineWidth=3;ctx.strokeStyle=theme().bg||"#182127";ctx.strokeText(name,tx,ty);
            ctx.fillStyle=plot.color;ctx.fillText(name,tx,ty);
          });
        });
        ctx.restore();
      });
    }
    var sessionClocks = null;
    var regionHours = [[540, 900], [480, 990], [570, 960]];

    function periodBoxes(study, view, rows) {
      var p = study.params;
      var regional = study.type === "tradingsessions";
      var groups = regional ? 3 : 1;
      var open = new Array(groups);
      var boxes = [];
      var previous = null;
      var period = p.boxPeriod || 0;
      if (!period && !regional) {
        var tf = engine.TIMEFRAMES.find(function (item) { return item.id === S.tf; });
        var duration = tf ? tf.ms : 60000;
        period = duration < 60000 ? 4 : duration < 86400000 ? 1 : duration < 604800000 ? 2 : 3;
      }
      if (regional && !sessionClocks) sessionClocks = ["Asia/Tokyo", "Europe/London", "America/New_York"].map(function (zone) {
        return new Intl.DateTimeFormat("en-GB", { timeZone: zone, day: "numeric", year: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
      });
      for (var i = 0; i < view.length; i++) {
        var bar = view[i];
        if (!rows[i] || !Number.isFinite(bar.t)) continue;
        for (var j = 0; j < groups; j++) {
          var key;
          if (regional) {
            if (!p["session" + j]) continue;
            var parts = {};
            sessionClocks[j].formatToParts(new Date(bar.t)).forEach(function (part) { parts[part.type] = Number(part.value); });
            var minute = parts.hour * 60 + parts.minute;
            if (minute < regionHours[j][0] || minute >= regionHours[j][1]) {
              open[j] = null;
              continue;
            }
            key = Date.UTC(parts.year, parts.month - 1, parts.day);
          } else if (period === 4) {
            key = Math.floor(bar.t / 7200000);
          } else {
            var sessionDay = Number(engine.sessionKey(bar.t, "globex")) + 86400000;
            var date = new Date(sessionDay);
            key = period === 1 ? sessionDay : period === 2
              ? Math.floor((sessionDay + 3 * 86400000) / 604800000)
              : date.getUTCFullYear() * 12 + date.getUTCMonth();
          }
          var box = open[j];
          if (!box || box.key !== key) {
            if (!regional && box) previous = box.close;
            box = { key: key, group: j, first: rows[i].time, last: rows[i].time, open: bar.o, close: bar.c, high: bar.h, low: bar.l, sum: 0, count: 0, previous: previous };
            open[j] = box;
            boxes.push(box);
          }
          box.last = rows[i].time;
          box.close = bar.c;
          box.high = Math.max(box.high, bar.h);
          box.low = Math.min(box.low, bar.l);
          box.sum += bar.c;
          box.count++;
        }
      }
      return boxes.slice(-500);
    }

    function paintPeriodBoxes(ctx, w, h) {
      if (!S.candle) return;
      var halfBar = S.chart.timeScale().options().barSpacing / 2 || 1;
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, S.chart.timeScale().width() || w, h);
      ctx.clip();
      (S.studies || []).forEach(function (study) {
        var slot = slots[study.id];
        if (!slot || !slot.boxes || !studyShown(study)) return;
        var regional = study.type === "tradingsessions";
        var p = study.params;
        slot.boxes.forEach(function (box) {
          var plot = study.plots[regional ? box.group : box.close >= box.open ? 0 : 1];
          if (!plot || plot.visible === false) return;
          var first = barX(box.first);
          var last = barX(box.last);
          if (first == null || last == null || last + halfBar < 0 || first - halfBar > w) return;
          var x = first - halfBar;
          var width = Math.max(1, last - first + 2 * halfBar);
          function rectangle(high, low, opacity) {
            var top = priceY(high), bottom = priceY(low);
            if (top == null || bottom == null) return;
            ctx.fillStyle = withAlpha(plot.color, opacity);
            ctx.strokeStyle = plot.color;
            ctx.lineWidth = 1;
            ctx.fillRect(x, top, width, Math.max(1, bottom - top));
            ctx.strokeRect(x, top, width, Math.max(1, bottom - top));
          }
          var mode = p.boxRange || 0;
          if (!regional && mode === 1) rectangle(Math.max(box.open, box.close), Math.min(box.open, box.close), 0.14);
          else if (!regional && mode === 3 && box.previous != null) rectangle(Math.max(box.previous, box.high), Math.min(box.previous, box.low), 0.14);
          else rectangle(box.high, box.low, 0.12);
          if (!regional && mode === 2) rectangle(Math.max(box.open, box.close), Math.min(box.open, box.close), 0.26);
          if (!regional) return;
          var y = priceY(box.high);
          if (y != null) {
            ctx.font = "11px system-ui";
            ctx.fillStyle = plot.color;
            ctx.fillText(plot.label + (p.showRange ? " · " + deps.px(box.high - box.low) : ""), Math.max(2, x + 3), y - 4);
          }
          if (p.showAverage && box.count) {
            var average = priceY(box.sum / box.count);
            if (average == null) return;
            ctx.strokeStyle = plot.color;
            ctx.setLineDash([3, 3]);
            ctx.beginPath();
            ctx.moveTo(x, average);
            ctx.lineTo(x + width, average);
            ctx.stroke();
            ctx.setLineDash([]);
          }
        });
      });
      ctx.restore();
    }

    function automaticTrendlines(study, view, rows) {
      var p = study.params;
      var start = Math.max(0, view.length - 5000);
      var bars = view.slice(start);
      if (bars.length < 15) return [];
      var atr = engine.atr(bars, 14);
      var radii = p.lineSize === 1 ? [5] : p.lineSize === 2 ? [25] : [25, 5];
      var candidates = [];
      function pivots(radius, side) {
        var key = side === 1 ? "h" : "l";
        var output = [];
        for (var i = radius; i < bars.length - radius; i++) {
          var price = bars[i][key];
          var tied = false;
          for (var j = i - radius; j <= i + radius; j++) {
            if (j === i) continue;
            if ((bars[j][key] - price) * side > 0 || (bars[j][key] === price && j < i)) {
              tied = true;
              break;
            }
          }
          if (!tied) output.push({ index: i, price: price, side: side });
        }
        return output;
      }
      [1, -1].forEach(function (side) {
        var minor = pivots(3, side);
        radii.forEach(function (radius) {
          var raw = pivots(radius, side).slice(-60);
          var opposite = pivots(radius, -side);
          for (var i = 1; i < raw.length; i++) {
            for (var j = Math.max(0, i - 10); j < i; j++) {
              var left = raw[j], right = raw[i];
              var span = right.index - left.index;
              var leftAtr = atr[left.index], rightAtr = atr[right.index];
              if (!(leftAtr > 0 && rightAtr > 0)) continue;
              var size = radius === 25 ? 5 : 2;
              if (!opposite.some(function (point) {
                return point.index > left.index && point.index < right.index && Math.abs(point.price - left.price) > size * leftAtr;
              })) continue;
              var slope = (right.price - left.price) / span;
              var tolerance = (leftAtr + rightAtr) / 4;
              function at(index) { return left.price + slope * (index - left.index); }
              if (raw.slice(j + 1, i).some(function (pivot) { return (pivot.price - at(pivot.index)) * side > tolerance; })) continue;
              var touches = minor.filter(function (pivot) {
                return pivot.index >= left.index && pivot.index <= right.index && Math.abs(pivot.price - at(pivot.index)) <= tolerance;
              }).length;
              var stop = Math.min(bars.length - 1, right.index + 2 * span);
              var beyond = 0;
              for (var k = right.index + 1; k <= stop; k++) {
                beyond = (bars[k].c - at(k)) * side > 0 ? beyond + 1 : 0;
                if (beyond >= (p.breakout || 3)) { stop = k; break; }
              }
              candidates.push({ first: left.index, second: right.index, end: stop, from: left.price, middle: right.price,
                to: at(stop), side: side, radius: radius, touches: touches, slope: slope, tolerance: tolerance });
            }
          }
        });
      });
      candidates.sort(function (a, b) {
        return b.radius - a.radius || b.touches - a.touches || (b.end - b.first) - (a.end - a.first) || Math.abs(b.slope) - Math.abs(a.slope);
      });
      var selected = [];
      candidates.some(function (line) {
        var overlaps = selected.some(function (other) {
          if (line.side !== other.side) return false;
          var left = Math.max(line.first, other.first);
          var right = Math.min(line.second, other.second);
          if (right - left <= 0.3 * (line.second - line.first)) return false;
          var center = (left + right) / 2;
          return Math.abs(line.from + (center - line.first) * line.slope - other.from - (center - other.first) * other.slope) <= Math.max(line.tolerance, other.tolerance);
        });
        if (!overlaps && rows[start + line.first] && rows[start + line.end] && rows[start + line.second]) {
          selected.push(line);
          line.x1 = rows[start + line.first].time;
          line.x2 = rows[start + line.end].time;
          line.xPivot = rows[start + line.second].time;
        }
        return selected.length >= 12;
      });
      return selected;
    }

    function computeKeyLevels(study) {
      var bars = S.bars || [];
      var last = Math.min(S.cursor, bars.length - 1);
      if (last < 0 || !bars[last]) return [];
      var p = study.params;
      function key(t) {
        var session = Number(engine.sessionKey(t, "globex")) + 86400000;
        var date = new Date(session);
        if (p.anchor === 1) return Math.floor((session + 3 * 86400000) / 604800000);
        if (p.anchor === 2) return date.getUTCFullYear() * 12 + date.getUTCMonth();
        return session;
      }
      var groups = [];
      var recentKey = null;
      for (var i = last; i >= 0; i--) {
        var bar = bars[i];
        var stamp = key(bar.t);
        if (stamp !== recentKey) {
          if (groups.length === 2) break;
          groups.push({ rows: [], open: bar.o, close: bar.c, high: bar.h, low: bar.l, t: bar.t });
          recentKey = stamp;
        }
        var group = groups[groups.length - 1];
        group.rows.push(bar);
        group.open = bar.o;
        group.t = bar.t;
        group.high = Math.max(group.high, bar.h);
        group.low = Math.min(group.low, bar.l);
      }
      var levels = [];
      groups.forEach(function (group, groupIndex) {
        var rows = Math.max(2, Math.min(100, Math.round(p.profileRows) || 24));
        var step = (group.high - group.low) / rows;
        var vol = Array.from({ length: rows }, function () { return 0; });
        if (step > 0) group.rows.forEach(function (bar) {
          if (!(bar.v > 0)) return;
          var first = Math.max(0, Math.min(rows - 1, Math.floor((bar.l - group.low) / step)));
          var last = Math.max(first, Math.min(rows - 1, Math.floor((bar.h - group.low) / step)));
          var share = bar.v / (last - first + 1);
          for (var i = first; i <= last; i++) vol[i] += share;
        });
        var total = vol.reduce(function (sum, item) { return sum + item; }, 0);
        var prices = [null, null, null, group.open, group.high, group.low, group.close];
        if (total > 0) {
          var poc = 0;
          for (var i = 1; i < vol.length; i++) if (vol[i] > vol[poc]) poc = i;
          var lo = poc, hi = poc, area = vol[poc];
          var target = total * (p.areaPercent || 70) / 100;
          while (area < target && (lo > 0 || hi < vol.length - 1)) {
            if (lo === 0 || (hi < vol.length - 1 && vol[hi + 1] >= vol[lo - 1])) area += vol[++hi];
            else area += vol[--lo];
          }
          prices[0] = group.low + (poc + 0.5) * step;
          prices[1] = group.low + (hi + 1) * step;
          prices[2] = group.low + lo * step;
        }
        prices.forEach(function (price, i) {
          if (price != null) levels.push({ t: group.t, price: price, plot: i, previous: groupIndex === 1 });
        });
      });
      return levels;
    }

    function paintKeyLevels(ctx, width) {
      (S.studies || []).forEach(function (study) {
        var slot = slots[study.id];
        if (!slot || !slot.keyLevels || !studyShown(study)) return;
        var right = S.chart.timeScale().width() || width;
        ctx.save();
        slot.keyLevels.forEach(function (level) {
          var p = study.plots[level.plot];
          if (!p || p.visible === false) return;
          var y = priceY(level.price);
          if (y == null || !Number.isFinite(y)) return;
          var from = 0;
          var painted = S.painted || [];
          for (var i = 0; i < painted.length; i++) {
            if (painted[i].time * 1000 < level.t) continue;
            from = Math.max(0, barX(painted[i].time) || 0);
            break;
          }
          ctx.lineWidth = p.width;
          ctx.strokeStyle = p.color;
          ctx.setLineDash(level.previous || p.style === "dashed" ? [5, 4] : p.style === "dotted" ? [2, 3] : []);
          ctx.beginPath();
          ctx.moveTo(from, y);
          ctx.lineTo(right, y);
          ctx.stroke();
          ctx.fillStyle = p.color;
          ctx.font = "10px system-ui";
          ctx.textAlign = "right";
          ctx.fillText((level.previous ? "Prev " : "") + p.label, right - 4, y - 3);
        });
        ctx.restore();
      });
    }

    function paintAutoTrendlines(ctx, width, height) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, S.chart.timeScale().width() || width, height);
      ctx.clip();
      (S.studies || []).forEach(function (study) {
        var slot = slots[study.id];
        if (!slot || !slot.trendlines || !studyShown(study)) return;
        slot.trendlines.forEach(function (line) {
          var plot = study.plots[line.side === 1 ? 0 : 1];
          if (!plot || plot.visible === false) return;
          var x1 = barX(line.x1), x2 = barX(line.x2);
          var y1 = priceY(line.from), y2 = priceY(line.to);
          if (x1 == null || x2 == null || y1 == null || y2 == null) return;
          ctx.strokeStyle = plot.color;
          ctx.lineWidth = plot.width;
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();
          if (!study.params.showPivots) return;
          var xp = barX(line.xPivot), yp = priceY(line.middle);
          ctx.fillStyle = plot.color;
          ctx.beginPath();
          ctx.arc(x1, y1, 3, 0, Math.PI * 2);
          if (xp != null && yp != null) {
            ctx.moveTo(xp + 3, yp);
            ctx.arc(xp, yp, 3, 0, Math.PI * 2);
          }
          ctx.fill();
        });
      });
      ctx.restore();
    }

    function paintHistoricalContext(ctx, width, height) {
      (S.studies || []).forEach(function (study) {
        var slot = slots[study.id];
        var context = slot && slot.context;
        if (!context || !studyShown(study) || !context.values.length) return;
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, S.chart.timeScale().width() || width, height);
        ctx.clip();
        if (study.type === "moonphases") {
          var half = S.chart.timeScale().options().barSpacing / 2 || 1;
          context.values.forEach(function (point, i) {
            var row = context.rows[i];
            if (!point || !row) return;
            var x = barX(row.time);
            var plot = study.plots[point.phase];
            if (!plot || plot.visible === false || x == null || x + half < 0 || x - half > width) return;
            ctx.fillStyle = withAlpha(plot.color, 0.075);
            ctx.fillRect(x - half, 0, 2 * half, height);
            if (!point.marked) return;
            var level = priceY(point.high);
            if (level == null) return;
            ctx.beginPath();
            ctx.arc(x, level - 9, 4, 0, 2 * Math.PI);
            ctx.fillStyle = point.phase ? "#e7e5dc" : "#202430";
            ctx.fill();
            ctx.strokeStyle = plot.color;
            ctx.stroke();
          });
          ctx.restore();
          return;
        }
        var current = context.values[context.values.length - 1];
        if (!current) {
          ctx.restore();
          return;
        }
        if (study.type === "annualseasonals") {
          var byYear = new Map();
          var daily = current.daily.concat(current.current);
          daily.forEach(function (item) {
            var date = new Date(item.t);
            var year = date.getUTCFullYear();
            var begin = Date.UTC(year, 0, 1);
            var elapsed = (item.t - begin) / (Date.UTC(year + 1, 0, 1) - begin);
            var points = byYear.get(year);
            if (!points) {
              points = { base: item.c, values: [] };
              byYear.set(year, points);
            }
            if (points.base > 0) points.values.push([elapsed, 100 * (item.c / points.base - 1)]);
          });
          var paths = Array.from(byYear.entries()).slice(-Math.min(5, study.params.years || 3));
          var w = Math.min(440, width - 28);
          var h = Math.min(160, height - 30);
          if (!paths.length || w < 120 || h < 50) {
            ctx.restore();
            return;
          }
          var values = paths.flatMap(function (path) { return path[1].values.map(function (point) { return point[1]; }); });
          var bottom = Math.min.apply(null, values.concat(0));
          var top = Math.max.apply(null, values.concat(0));
          var spread = Math.max(1, top - bottom);
          var x = Math.max(8, width - w - 16);
          var y = 14;
          ctx.fillStyle = theme().bg || "#182127";
          ctx.fillRect(x, y, w, h);
          paths.forEach(function (path, i) {
            var plot = study.plots[i];
            if (!plot || plot.visible === false) return;
            ctx.strokeStyle = plot.color;
            ctx.fillStyle = plot.color;
            ctx.font = "10px system-ui";
            ctx.fillText(String(path[0]), x + 8 + i * 40, y + 14);
            ctx.beginPath();
            path[1].values.forEach(function (point, index) {
              var px = x + 8 + point[0] * (w - 16);
              var py = y + 20 + (h - 28) * (top - point[1]) / spread;
              if (index) ctx.lineTo(px, py); else ctx.moveTo(px, py);
            });
            ctx.stroke();
          });
          ctx.restore();
          return;
        }
        if (study.type === "performance") {
          var labels = ["1D", "5D", "1M", "3M", "6M", "YTD", "1Y"];
          var cell = Math.min(62, Math.floor((width - 16) / labels.length));
          if (cell > 22) {
            ctx.font = "10px system-ui";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            var start = Math.max(4, width - cell * labels.length - 12);
            current.forEach(function (value, i) {
              var x = start + cell * i;
              ctx.fillStyle = theme().bg || "#182127";
              ctx.fillRect(x, 14, cell, 36);
              ctx.fillStyle = theme().ink;
              ctx.fillText(labels[i], x + cell / 2, 22);
              if (!Number.isFinite(value)) return;
              var plot = study.plots[value >= 0 ? 0 : 1];
              if (!plot || plot.visible === false) return;
              ctx.fillStyle = withAlpha(plot.color, Math.min(0.85, 0.25 + Math.abs(value) / 15));
              ctx.fillRect(x, 30, cell - 1, 18);
              ctx.fillStyle = theme().ink;
              ctx.fillText(value.toFixed(1) + "%", x + cell / 2, 39);
            });
          }
          ctx.restore();
          return;
        }
        var byYear = new Map();
        current.history.forEach(function (item) {
          var year = Math.floor(item.period / 12);
          var row = byYear.get(year) || new Array(12);
          row[item.period % 12] = item.change;
          byYear.set(year, row);
        });
        var recent = Array.from(byYear.entries()).slice(-Math.max(1, Math.floor((height - 64) / 18) - 3));
        var currentYear = Math.floor(current.period / 12);
        if (current.change != null) {
          var active = byYear.get(currentYear) || new Array(12);
          active[current.period % 12] = current.change;
          if (!byYear.has(currentYear)) recent.push([currentYear, active]);
        }
        var tableWidth = Math.min(width - 12, 700);
        if (tableWidth < 220) {
          ctx.restore();
          return;
        }
        var cell = tableWidth / 13;
        var rowHeight = 18;
        var startX = Math.max(6, width - tableWidth - 16);
        var startY = 16;
        var months = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
        ctx.fillStyle = theme().bg || "#182127";
        ctx.fillRect(startX, startY, tableWidth, (recent.length + 2) * rowHeight);
        ctx.font = "10px system-ui";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        function label(text, col, row) {
          ctx.fillStyle = theme().ink;
          ctx.fillText(text, startX + (col + 0.5) * cell, startY + (row + 0.5) * rowHeight, cell - 2);
        }
        function number(value, col, row) {
          if (!Number.isFinite(value)) return;
          var plot = study.plots[value >= 0 ? 0 : 1];
          if (plot.visible === false) return;
          ctx.fillStyle = withAlpha(plot.color, Math.min(0.8, 0.2 + Math.abs(value) / 16));
          ctx.fillRect(startX + col * cell, startY + row * rowHeight, cell - 1, rowHeight - 1);
          label(value.toFixed(1) + "%", col, row);
        }
        months.forEach(function (month, i) { label(month, i + 1, 0); });
        recent.forEach(function (entry, i) {
          label(String(entry[0]), 0, i + 1);
          entry[1].forEach(function (value, col) { number(value, col + 1, i + 1); });
        });
        label("Avg", 0, recent.length + 1);
        months.forEach(function (_, i) {
          var values = current.history.filter(function (item) { return item.period % 12 === i; });
          if (values.length) number(values.reduce(function (sum, item) { return sum + item.change; }, 0) / values.length, i + 1, recent.length + 1);
        });
        ctx.restore();
      });
    }

    function paintOverlay() {
      var box = overlayContext();
      if (!box || !S.chart) return;
      paintPineShade(box.ctx, box.w, box.h);
      paintHlc(box.ctx);
      paintColumns(box.ctx, box.h);
      paintSessions(box.ctx,box.w,box.h);
      paintPeriodBoxes(box.ctx,box.w,box.h);
      paintHistoricalContext(box.ctx,box.w,box.h);
      paintAutoTrendlines(box.ctx,box.w,box.h);
      paintKeyLevels(box.ctx,box.w);
      paintProfile(box.ctx, box.w);
      paintTradeMarks(box.ctx, box.w, box.h);
    }

    function updateTypeButton() {
      var meta = chartTypeById(displayId);
      var label = $("chart-type-label");
      var iconHost = $("chart-type-icon");
      var btn = $("chart-type-btn");
      if (label) label.textContent = meta.name;
      if (iconHost) iconHost.innerHTML = icon(meta.icon);
      if (btn) {
        btn.title = meta.name;
        btn.setAttribute("aria-label", "Chart type, " + meta.name);
      }
      var menu = $("chart-type-menu");
      if (!menu) return;
      menu.querySelectorAll("[data-chart-type]").forEach(function (item) {
        var on = item.getAttribute("data-chart-type") === displayId;
        item.classList.toggle("is-on", on);
        item.setAttribute("aria-checked", on ? "true" : "false");
      });
      var toggle = $("chart-profile-toggle");
      if (toggle) {
        toggle.classList.toggle("is-on", profileOn);
        toggle.setAttribute("aria-pressed", profileOn ? "true" : "false");
      }
    }

    function renderTypeMenu() {
      var menu = $("chart-type-menu");
      if (!menu) return;
      var html = '<button type="button" class="bt-type-toggle" id="chart-profile-toggle" aria-pressed="false">' +
        icon("ctype-profile") + "<span>Session Volume Profile</span></button>";
      html += '<div class="bt-type-rule" role="separator"></div>';
      var group = "";
      CHART_TYPES.forEach(function (item) {
        if (item.group !== group) {
          if (group) html += '<div class="bt-type-rule" role="separator"></div>';
          group = item.group;
        }
        html += '<button type="button" role="menuitemradio" data-chart-type="' + item.id + '" aria-checked="false">' +
          icon(item.icon) + "<span>" + item.name + "</span></button>";
      });
      menu.innerHTML = html;
      updateTypeButton();
    }

    function setTypeMenu(open) {
      var menu = $("chart-type-menu");
      var btn = $("chart-type-btn");
      if (!menu || !btn) return;
      if (open && (!menu.childNodes || !menu.childNodes.length)) renderTypeMenu();
      menu.hidden = !open;
      btn.setAttribute("aria-expanded", open ? "true" : "false");
      if (open) {
        var moreSheet = $("bt-m-more-sheet");
        if (moreSheet) moreSheet.hidden = true;
        var moreBtn = $("bt-m-more");
        if (moreBtn) moreBtn.setAttribute("aria-expanded", "false");
        var indMenu = $("ind-menu");
        if (indMenu && indMenu !== menu) indMenu.hidden = true;
        var indBtn = $("ind-btn");
        if (indBtn) indBtn.setAttribute("aria-expanded", "false");
        updateTypeButton();
        placeBarMenu(menu, btn);
      }
    }

    function queuePref(key, value) {
      prefQueue[key] = value == null ? "" : String(value);
      if (prefTimer) return;
      var arm = function () {
        prefTimer = setTimeout(flushPrefs, 0);
      };
      if (window.requestAnimationFrame) window.requestAnimationFrame(arm);
      else arm();
    }

    function flushPrefs() {
      if (prefTimer) {
        clearTimeout(prefTimer);
        prefTimer = 0;
      }
      var keys = Object.keys(prefQueue);
      if (!keys.length) return;
      keys.forEach(function (key) {
        try { window.localStorage.setItem(key, prefQueue[key]); } catch (err) { /* ignore */ }
        delete prefQueue[key];
      });
    }

    if (window.addEventListener) window.addEventListener("pagehide", flushPrefs);

    function ensureMainKind() {
      if (!S.chart) return;
      var kind = seriesKind();
      if (!S.candle || candleKind !== kind) {
        mountMain();
        candleKind = kind;
        forceFull = true;
        styleDirty = false;
        return;
      }
      if (styleDirty) {
        try { S.candle.applyOptions(mainSeriesOptions().options); } catch (err) { /* series replaced */ }
        if (dataMode() === "custom" || priceMode !== dataMode()) forceFull = true;
      }
      candleKind = kind;
      styleDirty = false;
    }

    function styleRows() {
      if (S.painted && S.painted.length) return S.painted;
      return sourceRows || [];
    }

    function applyChartStyle() {
      if (!S.chart) return;
      var kept = null;
      try { kept = S.chart.timeScale().getVisibleLogicalRange(); } catch (err) { kept = null; }
      var rows = styleRows();
      var reuse = priceReusable(rows);
      styleDirty = true;
      forceFull = !reuse;
      if (reuse) {
        try { S.candle.applyOptions(mainSeriesOptions().options); } catch (err2) { /* series replaced */ }
        styleDirty = false;
        forceFull = false;
        applyPriceFormat();
      } else paintPrice(rows, false);
      if (kept) {
        try { S.chart.timeScale().setVisibleLogicalRange(kept); } catch (err3) { /* ignore */ }
      }
      paintOverlay();
      if (drawings) drawings.render();
      if (window.requestAnimationFrame) requestAnimationFrame(paintOverlay);
    }

    function commitDisplay(id) {
      var started = (window.performance && performance.now) ? performance.now() : Date.now();
      displayId = id;
      queuePref("tsc-bt-chart-type", id);
      updateTypeButton();
      if (S.chart) applyChartStyle();
      if (deps.onChartType) deps.onChartType();
      var elapsed = ((window.performance && performance.now) ? performance.now() : Date.now()) - started;
      if (!window.__btPerf) window.__btPerf = {};
      window.__btPerf.styleMs = Math.round(elapsed * 10) / 10;
    }

    function setDisplay(id) {
      if (!chartTypeById(id) || !CHART_TYPES.some(function (item) { return item.id === id; })) return;
      if (id === displayId) {
        setTypeMenu(false);
        return;
      }
      setTypeMenu(false);
      if (deps.busyChange) deps.busyChange(function () { commitDisplay(id); });
      else commitDisplay(id);
    }

    function toggleProfile() {
      profileOn = !profileOn;
      try { window.localStorage.setItem("tsc-bt-svp", profileOn ? "1" : "0"); } catch (err) { /* ignore */ }
      updateTypeButton();
      paintOverlay();
      if (window.requestAnimationFrame) requestAnimationFrame(paintOverlay);
    }

    function ensureChart() {
      if (S.chart || !window.LightweightCharts) return;
      var el = $("chart");
      if (!el) return;
      var look = theme();
      var width = el.clientWidth || (el.parentNode && el.parentNode.clientWidth) || 800;
      var height = el.clientHeight || 520;
      var options = chartOptions(look, true, { top: 0.08, bottom: 0.22 });
      options.width = width;
      options.height = height;
      S.chart = LightweightCharts.createChart(el, options);
      mountMain();
      S.volume = S.chart.addHistogramSeries({
        priceFormat: { type: "volume" },
        priceScaleId: "",
        priceLineVisible: false,
        lastValueVisible: false
      });
      S.volume.priceScale().applyOptions({ scaleMargins: { top: 0.78, bottom: 0 } });
      if (window.ResizeObserver) {
        new ResizeObserver(function () {
          if (layoutState.dragging) return;
          var w = el.clientWidth;
          var h = el.clientHeight;
          if (w > 0 && h > 0) {
            try { S.chart.applyOptions({ width: w, height: h }); } catch (err) { /* ignore */ }
            try { S.chart.resize(w, h); } catch (err2) { /* ignore */ }
          }
          refreshPanes();
          if (drawings) drawings.render();
          paintOverlay();
          alignScales();
          placeBracketMarks();
        }).observe(el);
        watchPaneHost();
      }
      function notifyVisibleRange() {
        if (!deps.onVisibleRange || rangeNotify) return;
        var raf = window.requestAnimationFrame || function (fn) { return setTimeout(fn, 16); };
        rangeNotify = raf(function () {
          rangeNotify = 0;
          if (!S.chart || S.painting) return;
          var range = null;
          try { range = S.chart.timeScale().getVisibleLogicalRange(); } catch (err) { range = null; }
          if (range) deps.onVisibleRange(range);
        });
      }
      S.chart.timeScale().subscribeVisibleLogicalRangeChange(function () {
        if (rangeLock || seriesBusy) return;
        var range = null;
        try { range = S.chart.timeScale().getVisibleLogicalRange(); } catch (err) { range = null; }
        if (range) syncLogicalRange(S.chart, range);
        notifyVisibleRange();
        (S.studies || []).forEach(function (study) {
          if (study.type === "visibleavg") refreshVisibleAverage(study, S.painted);
        });
        if (panDrag || scaleDrag) {
          scheduleChartChrome();
          return;
        }
        closeDrawMenu();
        scheduleChartChrome();
      });
      el.addEventListener("pointermove", function () { pointerChart = S.chart; });
      S.chart.subscribeCrosshairMove(function (param) {
        if (crossLock) return;
        if (pointerChart && pointerChart !== S.chart) return;
        if (document.body.classList.contains("bt-mobile-replay")) {
          if (!touchCrossChart && param && param.time != null) {
            crossLock = true;
            try { S.chart.clearCrosshairPosition(); } catch (errHide) { /* chart gone */ }
            crossLock = false;
          }
          if (touchCrossChart === S.chart && param && param.time != null) {
            S.hover = timeIndex(S.painted, param.time);
            renderLegendValues();
          }
          return;
        }
        if (cursorLock != null && S.candle && param) {
          var price = null;
          try {
            var row = S.painted && S.hover != null ? S.painted[S.hover] : null;
            price = row ? row.close : (deps.marketPrice ? deps.marketPrice() : null);
          } catch (err) { price = null; }
          if (price != null) {
            crossLock = true;
            try { S.chart.setCrosshairPosition(price, cursorLock, S.candle); } catch (err2) { /* ignore */ }
            crossLock = false;
          }
        }
        S.hover = cursorLock != null ? timeIndex(S.painted, cursorLock) : (param && param.time != null ? timeIndex(S.painted, param.time) : null);
        hoverParam = param;
        if (hoverQueued) return;
        var raf = window.requestAnimationFrame || function (fn) { return setTimeout(fn, 16); };
        hoverQueued = raf(function () {
          hoverQueued = 0;
          renderLegendValues();
          syncCrosshair(hoverParam, S.chart);
        });
      });
      bindPointers(el);
      bindChartPageLock();
      mountFloatNav($("plot"), "a", {
        out: function () { zoomTime(S.chart, 1.25); },
        in: function () { zoomTime(S.chart, 0.8); },
        left: function () { scrollTime(S.chart, -1); },
        right: function () { scrollTime(S.chart, 1); },
        reset: function () { resetChartView(); }
      });
      exposeMeasure(el, function () { return S.candle; });
      initDrawings();
      sync();
      applyPriceFormat();
      el.__btPriceY = function (price) {
        try { return S.candle.priceToCoordinate(Number(price)); } catch (err) { return null; }
      };
      el.__btView = function () {
        var price = null;
        var range = null;
        try { price = S.candle.coordinateToPrice((el.clientHeight || 1) / 2); } catch (err) { price = null; }
        try { range = S.chart.timeScale().getVisibleLogicalRange(); } catch (err2) { range = null; }
        return {
          price: price,
          from: range ? range.from : null,
          to: range ? range.to : null,
          autoScale: (function () {
            try { return S.chart.priceScale("right").options().autoScale; } catch (err3) { return null; }
          })()
        };
      };
    }

    function applyPriceFormat() {
      if (!S.candle) return;
      var inst = deps.instrumentById(S.settings.instrument);
      var tick = inst && inst.tick > 0 ? inst.tick : 0.01;
      var text = String(tick);
      var prec = text.indexOf(".") === -1 ? 0 : text.split(".")[1].length;
      S.candle.applyOptions({ priceFormat: { type: "price", precision: prec, minMove: tick } });
    }

    function recenterReplayPrice(step) {
      var cursor = S.cursor;
      var advanced = lastCenterCursor != null && cursor !== lastCenterCursor;
      lastCenterCursor = cursor;
      if (!step || !advanced || !S.chart || !S.candle || panDrag || scaleDrag || draggingBracketLeg) return;
      var node = $("chart");
      var row = sourceRows[sourceRows.length - 1];
      var displayed = displayRows[displayRows.length - 1];
      if (!node || !row || !displayed || !isFinite(row.close) || !node.clientHeight) return;

      try {
        var timeScale = S.chart.timeScale();
        var x = timeScale.timeToCoordinate(displayed.time);
        var box = scaleMetricsOf(S.chart);
        var height = node.clientHeight - box.timeH;
        if (height <= 0 || x == null || x < 0 || x > node.clientWidth - box.scaleW) return;
        var y = S.candle.priceToCoordinate(row.close);
        if (y == null || !isFinite(y) || (y >= 0 && y <= height)) return;

        var span = priceSpanNow(node, S.chart, S.candle, priceLock);
        var midpoint = S.candle.coordinateToPrice(height / 2);
        if (!span || midpoint == null || !isFinite(midpoint) || !(span.to > span.from)) return;
        var shift = row.close - midpoint;
        var from = span.from + shift;
        var to = span.to + shift;
        if (!isFinite(from) || !isFinite(to) || !(to > from)) return;

        priceLock = { from: from, to: to };
        dragProviders = false;
        pushPriceLock();
        node.dataset.priceSpan = from.toFixed(4) + ":" + to.toFixed(4);
        publishChartView();
      } catch (err) { /* chart is between renders */ }
    }

    function afterPaint(light) {
      recenterReplayPrice(light);
      if (light) {
        renderLegendValues();
        if (drawings) drawings.render();
        paintOverlay();
        return;
      }
      syncPaneRanges();
      if (drawings) drawings.render();
      paintOverlay();
      renderLegendValues();
      if (window.requestAnimationFrame) requestAnimationFrame(function () { alignScales(); paintOverlay(); });
      else alignScales();
    }

    function bindChrome() {
      if (bound) return;
      bound = true;
      initDrawings();
      buildToolbar();
      renderTypeMenu();
      refreshTf();
      refreshMeta();
      var colorForm = $("bar-color-form");
      if (colorForm) {
        colorForm.addEventListener("input", function (event) {
          if (!event.target || event.target.type !== "color") return;
          saveBarColors(readColorForm());
          applyBarColors();
        });
      }
      if ($("bar-color-reset")) $("bar-color-reset").addEventListener("click", function () {
        saveBarColors(null);
        fillBarColorForm();
        applyBarColors();
      });
      if ($("bar-color-close")) $("bar-color-close").addEventListener("click", function () {
        var dialog = $("bar-color-dialog");
        if (dialog && dialog.close) dialog.close();
      });
      document.addEventListener("click", function (event) {
        var hist = event.target && event.target.closest ? event.target.closest("[data-hist]") : null;
        if (hist) {
          event.preventDefault();
          event.stopPropagation();
          if (!hist.disabled) {
            var act = hist.getAttribute("data-hist");
            if (act === "undo") {
              if (deps.onUndo) deps.onUndo();
              else if (drawings && drawings.undo) drawings.undo();
            } else if (act === "redo") {
              if (deps.onRedo) deps.onRedo();
              else if (drawings && drawings.redo) drawings.redo();
            }
            syncHistory();
          }
          return;
        }
        var menu = $("chart-context");
        if (menu && !menu.hidden && !menu.contains(event.target)) closeChartMenu();
        var tree = $("object-tree");
        if (!tree || tree.hidden) return;
        if (Date.now() - treeGuard < 400) return;
        if (tree.contains(event.target)) return;
        tree.hidden = true;
      });
      document.addEventListener("keydown", function (event) {
        if (event.key === "Escape") {
          var drawBar = $("toolbar");
          if (drawBar && drawBar.classList.contains("is-open")) {
            setDrawSheet(false);
            closeFlyout();
          }
          closeChartMenu();
          var tree = $("object-tree");
          if (tree) tree.hidden = true;
          if (drawings && drawings.select) drawings.select("");
          hideDrawEdit();
        }
        var tag = event.target && event.target.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || (event.target && event.target.isContentEditable)) return;
        var key = event.key || "";
        if ((event.ctrlKey || event.metaKey) && !event.altKey && (deps.onUndo || drawings)) {
          var low = key.toLowerCase();
          var undoKey = low === "z" && !event.shiftKey;
          var redoKey = low === "y" || (low === "z" && event.shiftKey);
          if (undoKey || redoKey) {
            event.preventDefault();
            if (undoKey) {
              if (deps.onUndo) deps.onUndo();
              else if (drawings && drawings.undo) drawings.undo();
            } else if (deps.onRedo) deps.onRedo();
            else if (drawings && drawings.redo) drawings.redo();
            syncHistory();
            return;
          }
        }
        if (event.altKey && !event.shiftKey && !event.ctrlKey && !event.metaKey && key.toLowerCase() === "r") {
          event.preventDefault();
          resetChartView();
          return;
        }
        var price = activePrice();
        if (event.altKey && !event.shiftKey && !event.ctrlKey && !event.metaKey && key.toLowerCase() === "h") {
          event.preventDefault();
          runChartAction("hline", price);
          return;
        }
        if (event.altKey && event.shiftKey && !event.ctrlKey && !event.metaKey && key.toLowerCase() === "b") {
          event.preventDefault();
          runChartAction("buy", price);
          return;
        }
        if (!event.altKey && event.shiftKey && !event.ctrlKey && !event.metaKey && key.toLowerCase() === "t") {
          event.preventDefault();
          runChartAction("prefill", price);
          return;
        }
        if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && key.toLowerCase() === "v") {
          pasteChart();
        }
      });
      var typeBtn = $("chart-type-btn");
      if (typeBtn) {
        typeBtn.addEventListener("click", function (event) {
          event.stopPropagation();
          var menu = $("chart-type-menu");
          setTypeMenu(!menu || menu.hidden);
        });
      }
      var typeMenu = $("chart-type-menu");
      if (typeMenu) {
        typeMenu.addEventListener("click", function (event) {
          event.stopPropagation();
          var pick = event.target.closest ? event.target.closest("[data-chart-type]") : null;
          if (pick) {
            setDisplay(pick.getAttribute("data-chart-type"));
            return;
          }
          var toggle = event.target.closest ? event.target.closest("#chart-profile-toggle") : null;
          if (toggle) toggleProfile();
        });
      }
      var tfs = $("tf-buttons");
      if (tfs) {
        tfs.addEventListener("click", function (event) {
          var btn = event.target.closest ? event.target.closest("[data-tf]") : null;
          if (!btn) return;
          $("tf").value = btn.getAttribute("data-tf");
          $("tf").dispatchEvent(new Event("change"));
        });
      }
      var ind = $("ind-btn");
      if (ind) ind.addEventListener("click", function () { setMenu($("ind-menu").hidden); });
      var search = $("ind-search");
      if (search) {
        search.addEventListener("input", function () { renderCatalog(search.value); });
        search.addEventListener("keydown", function (event) {
          if (event.isComposing || (event.key !== "ArrowDown" && event.key !== "Enter")) return;
          var first = list && list.querySelector("[data-add]");
          if (!first || (event.key === "Enter" && !indicatorSearchText(search.value))) return;
          event.preventDefault();
          event.stopPropagation();
          if (event.key === "Enter") first.click();
          else first.focus();
        });
      }
      var list = $("ind-list");
      var indMenu = $("ind-menu");
      if (indMenu) {
        indMenu.addEventListener("keydown", function (event) {
          if (!list || (event.key !== "ArrowDown" && event.key !== "ArrowUp")) return;
          var options = Array.from(list.querySelectorAll("[data-add]"));
          var index = options.indexOf(event.target);
          if (index < 0) return;
          event.preventDefault();
          event.stopPropagation();
          if (event.key === "ArrowUp" && index === 0 && search) search.focus();
          else {
            var next = options[index + (event.key === "ArrowDown" ? 1 : -1)];
            if (next) next.focus();
          }
        });
        indMenu.addEventListener("click", function (event) {
          var category = event.target.closest ? event.target.closest("[data-ind-category]") : null;
          if (category && indMenu.contains(category)) {
            indicatorCategory = category.getAttribute("data-ind-category");
            renderCatalog(search ? search.value : "");
            return;
          }
          var btn = event.target.closest ? event.target.closest("[data-add]") : null;
          if (!btn || !list || !list.contains(btn)) return;
          var type = btn.getAttribute("data-add");
          var restoreFocus = document.activeElement === btn;
          addStudy(type);
          renderCatalog(search ? search.value : "");
          if (restoreFocus) {
            var next = list.querySelector('[data-add="' + type + '"]');
            if (next) next.focus();
          }
        });
      }
      document.addEventListener("click", function (event) {
        if (swallowClick) {
          swallowClick = false;
          event.preventDefault();
          event.stopPropagation();
          return;
        }
        var btn = event.target && event.target.closest ? event.target.closest("[data-act]") : null;
        if (!btn || !inStudyChrome(btn) || btn.disabled) return;
        var act = btn.getAttribute("data-act");
        if (act === "legend-fold") {
          event.preventDefault();
          toggleLegendFold();
          return;
        }
        if (act === "settings-close") {
          event.preventDefault();
          closeSettings();
          return;
        }
        var id = btn.getAttribute("data-id");
        if (act === "select") {
          event.preventDefault();
          if (selectedId === id) {
            selectedId = "";
            if (settingsId === id) closeSettings();
          } else {
            selectedId = id;
            if (settingsId && settingsId !== id) closeSettings();
          }
          paintSelection();
          return;
        }
        if (act === "eye") toggleStudy(id);
        else if (act === "x") removeStudy(id);
        else if (act === "gear") openIndicatorModal(id);
        else if (act === "pane-up" || act === "pane-down") {
          event.preventDefault();
          event.stopPropagation();
          moveStudyPane(id, act === "pane-up" ? -1 : 1);
        }
      });
      function legendStudyTarget(event) {
        var row = event.target && event.target.closest ? event.target.closest(".bt-leg[data-study]") : null;
        if (!row || !inStudyChrome(row)) return null;
        if (event.target.closest && event.target.closest("[data-act='eye'], [data-act='x'], [data-act='gear'], [data-act='pane-up'], [data-act='pane-down']")) return null;
        return row;
      }
      document.addEventListener("dblclick", function (event) {
        var row = legendStudyTarget(event);
        if (!row) return;
        event.preventDefault();
        event.stopPropagation();
        openIndicatorModal(row.getAttribute("data-study"));
      });
      var legTap = null;
      var legPrev = null;
      document.addEventListener("pointerdown", function (event) {
        if (!event.pointerType || event.pointerType === "mouse") return;
        var row = event.target && event.target.closest ? event.target.closest(".bt-leg[data-study]") : null;
        if (!row) { legTap = null; return; }
        legTap = { id: event.pointerId, x: event.clientX, y: event.clientY, t: Date.now(), moved: false, row: row };
      }, true);
      document.addEventListener("pointermove", function (event) {
        if (!legTap || legTap.id !== event.pointerId) return;
        if (Math.abs(event.clientX - legTap.x) > 10 || Math.abs(event.clientY - legTap.y) > 10) legTap.moved = true;
      }, true);
      document.addEventListener("pointerup", function (event) {
        if (!legTap || legTap.id !== event.pointerId) return;
        var tap = legTap;
        legTap = null;
        if (tap.moved || Date.now() - tap.t > 220) { legPrev = null; return; }
        if (!legendStudyTarget(event)) { legPrev = null; return; }
        if (legPrev && legPrev.row === tap.row && Date.now() - legPrev.t < 340 && Math.abs(event.clientX - legPrev.x) < 28 && Math.abs(event.clientY - legPrev.y) < 28) {
          legPrev = null;
          event.preventDefault();
          event.stopPropagation();
          openIndicatorModal(tap.row.getAttribute("data-study"));
          return;
        }
        legPrev = { t: Date.now(), x: event.clientX, y: event.clientY, row: tap.row };
      }, true);
      var tools = $("toolbar");
      if (tools) {
        tools.addEventListener("click", function (event) {
          if (swallowClick) {
            swallowClick = false;
            event.preventDefault();
            event.stopPropagation();
            return;
          }
          var btn = event.target.closest ? event.target.closest("button") : null;
          if (!btn || !tools.contains(btn)) return;
          if (btn.getAttribute("data-flyout")) {
            openFlyout(btn.getAttribute("data-flyout"), btn.parentNode || btn);
            return;
          }
          if (btn.classList.contains("bt-rail-main")) {
            selectTool(btn.getAttribute("data-tool"));
            closeFlyout();
            return;
          }
          if (btn.getAttribute("data-tool")) {
            selectTool(btn.getAttribute("data-tool"));
            closeFlyout();
            return;
          }
          var action = btn.getAttribute("data-action");
          if (!drawings || !action) return;
          runDrawAction(action);
        });
      }
      var swatch = $("draw-color");
      if (swatch) {
        swatch.addEventListener("input", function () {
          if (drawings) drawings.setColor(swatch.value);
        });
      }
      var toggle = $("draw-toggle");
      if (toggle) {
        toggle.addEventListener("click", function () {
          if (document.body.classList.contains("bt-mobile-replay")) {
            var sheet = $("draw-sheet");
            setDrawSheet(!(sheet && !sheet.hidden));
            return;
          }
          setDrawSheet(!$("toolbar").classList.contains("is-open"));
        });
      }
      var pencil = $("draw-pencil");
      if (pencil) {
        pencil.addEventListener("click", function (event) {
          event.preventDefault();
          event.stopPropagation();
          var sheet = $("draw-sheet");
          setDrawSheet(!(sheet && !sheet.hidden));
        });
      }
      document.addEventListener("click", function (event) {
        if (drawClickGuard) {
          var guard = drawClickGuard;
          drawClickGuard = null;
          var gdx = event.clientX - guard.x;
          var gdy = event.clientY - guard.y;
          if (Date.now() <= guard.until && gdx * gdx + gdy * gdy <= 400) {
            event.preventDefault();
            event.stopPropagation();
            return;
          }
        }
        if (!swallowClick) return;
        swallowClick = false;
        event.preventDefault();
        event.stopPropagation();
      }, true);
      window.addEventListener("scroll", function () { closeDrawMenu(); }, true);
      document.addEventListener("pointerdown", function (event) {
        var target = event.target;
        if (!target || !target.closest) return;
        var drawMenu = $("draw-menu");
        var inDrawMenu = !!(drawMenu && !drawMenu.hidden && drawMenu.contains(target));
        if (drawMenu && !drawMenu.hidden && !inDrawMenu) closeDrawMenu();
        var fly = $("draw-flyout");
        var inFly = !!(fly && !fly.hidden && (fly.contains(target) || (target.closest && target.closest("[data-flyout], .bt-rail-main"))));
        if (fly && !fly.hidden && !inFly) closeFlyout();
        var drawBar = $("toolbar");
        var drawToggle = $("draw-toggle");
        var drawSheet = $("draw-sheet");
        var pencilBtn = $("draw-pencil");
        if (document.body.classList.contains("bt-mobile-replay") && drawSheet && !drawSheet.hidden) {
          var inDrawSheet = drawSheet.contains(target) || (pencilBtn && (target === pencilBtn || pencilBtn.contains(target))) || (drawToggle && (target === drawToggle || drawToggle.contains(target))) || (fly && !fly.hidden && fly.contains(target));
          if (!inDrawSheet) setDrawSheet(false);
        } else if (document.body.classList.contains("bt-mobile-replay") && drawBar && drawBar.classList.contains("is-open")) {
          var inLegacy = drawBar.contains(target) || (drawToggle && (target === drawToggle || drawToggle.contains(target))) || (pencilBtn && (target === pencilBtn || pencilBtn.contains(target))) || (fly && !fly.hidden && fly.contains(target));
          if (!inLegacy) setDrawSheet(false);
        }
        if (inDrawMenu) return;
        if (settingsCloseTarget(target)) {
          event.preventDefault();
          event.stopPropagation();
          armSwallow();
          closeSettings();
          return;
        }
        var menu = $("ind-menu");
        var indBtn = $("ind-btn");
        var inMenu = !!(menu && (menu.contains(target) || target === indBtn || (indBtn && indBtn.contains(target))));
        if (menu && !menu.hidden && !inMenu) setMenu(false);
        var typeMenu = $("chart-type-menu");
        var typeBtn = $("chart-type-btn");
        var inType = !!(typeMenu && (typeMenu.contains(target) || target === typeBtn || (typeBtn && typeBtn.contains(target))));
        if (typeMenu && !typeMenu.hidden && !inType) setTypeMenu(false);
        if (inStudyChrome(target)) return;
        var hadSettings = !!settingsId;
        if (selectedId) {
          selectedId = "";
          paintSelection();
        }
        if (hadSettings) {
          closeSettings();
          event.stopPropagation();
        }
      }, true);
      renderLegendStructure();
    }

    function clearPineLines() {
      pineLines.forEach(function (item) {
        try { item.series.removePriceLine(item.line); } catch (err) { /* series already replaced */ }
      });
      pineLines = [];
    }

    function dropPineSlot(slot) {
      try { slot.chart.removeSeries(slot.series); } catch (err) { /* already gone */ }
    }

    function pineLineWidth(width) {
      var n = Math.round(Number(width) || 2);
      if (!(n >= 1)) n = 1;
      if (n > 4) n = 4;
      return n;
    }

    function setPineScripts(list) {
      pineScripts = Array.isArray(list) ? list : [];
      pineMemoKey = "";
    }

    function pineScriptKey() {
      var parts = [];
      pineScripts.forEach(function (script) {
        if (!script) return;
        parts.push((script.id || "") + ":" + (script.enabled === false ? "0" : "1") + ":" + (script.source || ""));
      });
      return parts.join("~");
    }

    function pineBars(candles) {
      var out = new Array(candles.length);
      for (var i = 0; i < candles.length; i++) {
        var candle = candles[i];
        out[i] = {
          t: candle.t,
          o: candle.o,
          h: candle.h,
          l: candle.l,
          c: candle.c,
          v: candle.v == null ? 0 : candle.v
        };
      }
      return out;
    }

    function stepPine(all, rows) {
      if (!pineSlots.length || !rows.length || pineMemoKey !== pineScriptKey()) return false;
      var pine = window.TscPine;
      if (!pine || !pine.run) return false;
      var tail = all.length > 1000 ? all.slice(all.length - 1000) : all;
      var bars = pineBars(tail);
      var last = rows[rows.length - 1];
      var ok = false;
      pineScripts.forEach(function (script) {
        if (!script || script.enabled === false || !script.source) return;
        var result;
        try { result = pine.run(script.source, bars, { inputs: script.inputs || {} }); }
        catch (err) { return; }
        if (!result) return;
        (result.plots || []).forEach(function (plot, index) {
          var key = (script.id || result.scriptId || "script") + ":" + index;
          var slot = null;
          for (var s = 0; s < pineSlots.length; s++) if (pineSlots[s].key === key) slot = pineSlots[s];
          if (!slot) return;
          var values = plot.values || [];
          var value = values.length ? values[values.length - 1] : null;
          try {
            if (value == null || !isFinite(value)) slot.series.update({ time: last.time });
            else slot.series.update({ time: last.time, value: value });
            ok = true;
          } catch (err2) { /* series needs a full upload */ }
        });
      });
      return ok;
    }

    function paintPine(all, view, rows, incremental) {
      if (!S.chart || !S.candle) return;
      rows = rows || [];
      var activeScript = false;
      for (var s = 0; s < pineScripts.length; s++) {
        var item = pineScripts[s];
        if (item && item.enabled !== false && item.source) { activeScript = true; break; }
      }
      if (!activeScript) {
        if (pineSlots.length || pineLines.length) {
          pineSlots.forEach(dropPineSlot);
          pineSlots = [];
          clearPineLines();
          pinePaneOn = false;
          dropPane("pine");
          try { S.candle.setMarkers([]); } catch (err0) { /* series replaced */ }
          pineFrame = null;
          var emptyLegend = $("pine-legend");
          if (emptyLegend) emptyLegend.innerHTML = "";
        }
        return;
      }
      if (incremental && stepPine(all || [], rows)) return;
      var outputs = [];
      var pine = window.TscPine;
      var ranLength = all ? all.length : 0;
      if (pine && pine.run && pineScripts.length) {
        var source = all || [];
        var bars = pineBars(source);
        pineScripts.forEach(function (script) {
          if (!script || script.enabled === false || !script.source) return;
          try {
            var result = pine.run(script.source, bars, { inputs: script.inputs || {} });
            if (result) {
              result.scriptId = script.id || "";
              outputs.push(result);
            }
          } catch (err) { /* a script must not stop the replay */ }
        });
      }
      var offset = Math.max(0, ranLength - rows.length);
      function sliceValues(values) {
        var src = values || [];
        if (!offset) return src;
        return src.slice(offset, offset + rows.length);
      }
      pineMemoKey = pineScriptKey();
      pinePaneOn = false;
      var keep = {};
      function slotByKey(key) {
        for (var i = 0; i < pineSlots.length; i++) if (pineSlots[i].key === key) return pineSlots[i];
        return null;
      }
      outputs.forEach(function (result) {
        (result.plots || []).forEach(function (plot, index) {
          var pane = plot.overlay === false;
          var key = (result.scriptId || "script") + ":" + index;
          if (pane) pinePaneOn = true;
          var slot = slotByKey(key);
          if (slot && slot.pane !== pane) {
            dropPineSlot(slot);
            pineSlots = pineSlots.filter(function (item) { return item !== slot; });
            slot = null;
          }
          if (!slot) {
            var target = pane ? ensurePane("pine").chart : S.chart;
            var series = createLine(target, plot.color || "#0f5c56", pineLineWidth(plot.width));
            try { series.applyOptions({ title: plot.title || "" }); } catch (err) { /* title is optional */ }
            slot = { key: key, series: series, pane: pane, chart: target };
            pineSlots.push(slot);
          } else {
            try {
              slot.series.applyOptions({
                color: plot.color || "#0f5c56",
                lineWidth: pineLineWidth(plot.width),
                title: plot.title || ""
              });
            } catch (err2) { /* series was replaced with the chart type */ }
          }
          keep[key] = true;
          try { writeSeries(slot.series, overlayPoints(rows, sliceValues(plot.values)), false); } catch (err3) { /* series was rebuilt */ }
        });
      });
      pineSlots = pineSlots.filter(function (slot) {
        if (keep[slot.key]) return true;
        dropPineSlot(slot);
        return false;
      });
      if (!pinePaneOn) dropPane("pine");
      clearPineLines();
      outputs.forEach(function (result) {
        (result.hlines || []).forEach(function (line) {
          if (line.price == null || !isFinite(line.price)) return;
          var pane = line.overlay === false;
          var host = S.candle;
          if (pane) {
            pinePaneOn = true;
            var paneSlot = null;
            for (var i = 0; i < pineSlots.length; i++) if (pineSlots[i].pane) paneSlot = pineSlots[i];
            if (!paneSlot) {
              var series = createLine(ensurePane("pine").chart, "rgba(15,92,86,0)", 1);
              paneSlot = { key: (result.scriptId || "script") + ":hline", series: series, pane: true, chart: ensurePane("pine").chart };
              pineSlots.push(paneSlot);
              keep[paneSlot.key] = true;
            }
            host = paneSlot.series;
          }
          try {
            var priceLine = host.createPriceLine({
              price: line.price,
              color: line.color || "#5c6773",
              lineWidth: 1,
              lineStyle: LightweightCharts.LineStyle.Dashed,
              axisLabelVisible: true,
              title: line.title || ""
            });
            pineLines.push({ series: host, line: priceLine });
          } catch (err) { /* chart not ready */ }
        });
      });
      var markers = [];
      var absolutes = [];
      outputs.forEach(function (result) {
        (result.shapes || []).forEach(function (shape) {
          var flags = sliceValues(shape.values);
          var prices = sliceValues(shape.prices);
          var style = String(shape.style || "");
          var location = String(shape.location || "");
          var marker = "circle";
          if (/arrowup|triangleup|labelup/i.test(style)) marker = "arrowUp";
          else if (/arrowdown|triangledown|labeldown/i.test(style)) marker = "arrowDown";
          else if (/square|diamond/i.test(style)) marker = "square";
          var position = /belowbar/i.test(location) ? "belowBar" : "aboveBar";
          for (var i = 0; i < rows.length; i++) {
            if (!flags[i]) continue;
            if (/absolute/i.test(location) && prices[i] != null) {
              absolutes.push({ time: rows[i].time, price: prices[i], color: shape.color });
              continue;
            }
            markers.push({
              time: rows[i].time,
              position: position,
              color: shape.color || "#0f5c56",
              shape: marker
            });
          }
        });
      });
      markers.sort(function (a, b) { return a.time - b.time; });
      try { S.candle.setMarkers(markers); } catch (err) { /* this series has no markers */ }
      var backgrounds = new Array(rows.length);
      var barColors = new Array(rows.length);
      outputs.forEach(function (result) {
        var bg = sliceValues(result.backgrounds);
        var colors = sliceValues(result.barColors);
        for (var i = 0; i < rows.length; i++) {
          if (bg[i]) backgrounds[i] = bg[i];
          if (colors[i]) barColors[i] = colors[i];
        }
      });
      pineFrame = { rows: rows, backgrounds: backgrounds, barColors: barColors, absolutes: absolutes };
      var legend = $("pine-legend");
      if (legend) {
        var html = "";
        outputs.forEach(function (result) {
          if (result.overlay === false) return;
          (result.plots || []).forEach(function (plot) {
            var last = null;
            var values = plot.values || [];
            for (var i = values.length - 1; i >= 0; i--) {
              if (values[i] != null && isFinite(values[i])) { last = values[i]; break; }
            }
            html += '<div class="bt-leg"><span class="bt-leg-name">' + deps.esc(plot.title || result.title || "Script") +
              '</span><span class="bt-leg-val" style="color:' + deps.esc(plot.color || "") + '">' +
              (last == null ? "—" : deps.px(last)) + "</span></div>";
          });
        });
        legend.innerHTML = html;
      }
      refreshPanes();
    }

    var extra = {
      open: false,
      mode: "split",
      tf: "1m",
      type: "candles",
      studies: ["volume"],
      chart: null,
      series: null,
      volume: null,
      overlays: {},
      kind: "",
      fitted: false,
      priceLock: null,
      gestures: false
    };

    function pushExtraLock() {
      if (!extra.series) return;
      function provider(original) {
        var lock = extra.priceLock;
        if (lock && lock.to > lock.from) return { priceRange: { minValue: lock.from, maxValue: lock.to } };
        return original ? original() : null;
      }
      try { extra.series.applyOptions({ autoscaleInfoProvider: provider }); } catch (err) { /* ignore */ }
      try { extra.chart.priceScale("right").applyOptions({ autoScale: true }); } catch (err2) { /* ignore */ }
    }

    function commitExtraPrice(from, to) {
      if (!(to > from) || !extra.chart) return;
      extra.priceLock = { from: from, to: to };
      pushExtraLock();refreshMirror();
      var node = $("chart-b");
      if (node) node.dataset.priceSpan = from.toFixed(4) + ":" + to.toFixed(4);
    }

    function bindExtraGestures() {
      var el = $("chart-b");
      if (!el || extra.gestures) return;
      extra.gestures = true;
      var state = { pan: null, scale: null };
      var eat = false;
      exposeMeasure(el, function () { return extra.series; });
      el.__btView = function () {
        var price = null;
        var range = null;
        try { price = extra.series.coordinateToPrice((el.clientHeight || 1) / 2); } catch (err) { price = null; }
        try { range = extra.chart.timeScale().getVisibleLogicalRange(); } catch (err2) { range = null; }
        return {
          price: price,
          from: range ? range.from : null,
          to: range ? range.to : null
        };
      };
      mountFloatNav($("plot-b"), "b", {
        out: function () { zoomTime(extra.chart, 1.25); },
        in: function () { zoomTime(extra.chart, 0.8); },
        left: function () { scrollTime(extra.chart, -1); },
        right: function () { scrollTime(extra.chart, 1); },
        reset: function () { resetExtraView(); }
      });

      function onPriceAxis(event) {
        if (!extra.chart) return false;
        var rect = el.getBoundingClientRect();
        var box = scaleMetricsOf(extra.chart);
        var x = event.clientX - rect.left;
        var y = event.clientY - rect.top;
        if (!(box.scaleW > 0) || x < rect.width - box.scaleW) return false;
        if (box.timeH > 0 && y >= rect.height - box.timeH) return false;
        return true;
      }

      function onTimeAxis(event) {
        if (!extra.chart) return false;
        var rect = el.getBoundingClientRect();
        var box = scaleMetricsOf(extra.chart);
        return box.timeH > 0 && (event.clientY - rect.top) >= rect.height - box.timeH;
      }

      document.addEventListener("pointerdown", function (event) {
        if (!extra.chart || !event.target || !el.contains(event.target)) return;
        if (event.button === 0 && onPriceAxis(event)) {
          var span = priceSpanNow(el, extra.chart, extra.series, extra.priceLock);
          if (!span) return;
          state.scale = { id: event.pointerId, y: event.clientY, span: span };
          try { el.setPointerCapture(event.pointerId); } catch (err) { /* ignore */ }
          el.style.cursor = "ns-resize";
          event.preventDefault();
          event.stopPropagation();
          return;
        }
        if (event.button === 2) {
          event.stopPropagation();
          return;
        }
        if (event.button != null && event.button !== 0) return;
        if (onTimeAxis(event) || onPriceAxis(event)) return;
        beginChartPan(state, event, el, extra.chart);
        event.preventDefault();
        event.stopPropagation();
      }, { capture: true, passive: false });

      function onMove(event) {
        if (state.scale && state.scale.id === event.pointerId) {
          var factor = Math.exp((event.clientY - state.scale.y) / 180);
          factor = Math.max(0.2, Math.min(8, factor));
          var next = scaleAroundSpan(state.scale.span, factor);
          commitExtraPrice(next.from, next.to);
          event.preventDefault();
          return;
        }
        if (!state.pan || state.pan.id !== event.pointerId) return;
        moveChartPan(state, event, el, extra.chart, extra.series, commitExtraPrice);
        event.preventDefault();
      }
      el.addEventListener("pointermove", onMove, true);
      document.addEventListener("pointermove", onMove, true);

      function endPointer(event) {
        if (state.scale && event && state.scale.id === event.pointerId) {
          state.scale = null;
          if (el.style.cursor === "ns-resize") el.style.cursor = "";
          return;
        }
        if (!state.pan || !event || state.pan.id !== event.pointerId) return;
        var moved = state.pan.moved;
        var button = state.pan.button;
        state.pan = null;
        if (moved && button === 2) eat = true;
        if (el.style.cursor === "grabbing") el.style.cursor = "";
        if (moved) {
          event.preventDefault();
          event.stopPropagation();
        }
      }
      el.addEventListener("pointerup", endPointer, true);
      el.addEventListener("pointercancel", endPointer, true);
      el.addEventListener("contextmenu", function (event) {
        event.preventDefault();
        event.stopPropagation();
        if (eat) { eat = false; closeChartMenu(); return; }
        var price = null;
        if (extra.series) {
          var rect = el.getBoundingClientRect();
          try { price = extra.series.coordinateToPrice(event.clientY - rect.top); } catch (err) { price = null; }
        }
        openChartMenu(event.clientX, event.clientY, { price: price, owner: "extra" });
      }, true);
      el.addEventListener("dblclick", function (event) {
        if (event.target && event.target.closest && event.target.closest("button, a, input, select, textarea, .bt-floatnav, .bt-max-badge")) return;
        if (onPriceAxis(event)) {
          event.preventDefault();
          event.stopPropagation();
          resetExtraView();
          return;
        }
        if (onTimeAxis(event)) return;
        if (drawingBlocksMaximize()) return;
        event.preventDefault();
        event.stopPropagation();
        applyMaximize({ what: "tile", id: "b" });
      });
      el.addEventListener("wheel", function (event) {
        closeChartMenu();
        if (onPriceAxis(event)) {
          var span = priceSpanNow(el, extra.chart, extra.series, extra.priceLock);
          if (!span) return;
          event.preventDefault();
          event.stopPropagation();
          var steps = (event.deltaY || 0) / 100;
          if (!steps) return;
          var factor = Math.max(0.25, Math.min(6, Math.pow(1.15, steps)));
          var next = scaleAroundSpan(span, factor);
          commitExtraPrice(next.from, next.to);
          return;
        }
        if (onTimeAxis(event)) return;
        var delta = (event.deltaY || 0) / 100;
        if (!delta) return;
        event.preventDefault();
        event.stopPropagation();
        zoomTime(extra.chart, Math.max(0.25, Math.min(6, Math.pow(1.15, delta))));
      }, { capture: true, passive: false });
      el.addEventListener("pointermove", function (event) {
        if (state.pan || state.scale) return;
        el.style.cursor = onPriceAxis(event) ? "ns-resize" : "";
      });
    }

    function extraKind(id) {
      if (id === "bars" || id === "high-low") return "bar";
      if (id === "area" || id === "hlc-area" || id === "baseline") return "area";
      if (id === "line" || id === "line-markers" || id === "step" || id === "columns") return "line";
      return "candle";
    }

    function mountExtraSeries() {
      if (!extra.chart) return;
      var look = theme();
      var kind = extraKind(extra.type);
      if (extra.series) {
        try { extra.chart.removeSeries(extra.series); } catch (err) { /* gone */ }
        extra.series = null;
      }
      Object.keys(extra.overlays).forEach(function (key) {
        try { extra.chart.removeSeries(extra.overlays[key]); } catch (err2) { /* gone */ }
      });
      extra.overlays = {};
      if (extra.volume) {
        try { extra.chart.removeSeries(extra.volume); } catch (err3) { /* gone */ }
        extra.volume = null;
      }
      if (kind === "bar") extra.series = extra.chart.addBarSeries({ upColor: look.up, downColor: look.down, thinBars: false });
      else if (kind === "line") extra.series = extra.chart.addLineSeries({ color: look.accent, lineWidth: 2 });
      else if (kind === "area") extra.series = extra.chart.addAreaSeries({ lineColor: look.accent, topColor: withAlpha(look.accent, 0.28), bottomColor: withAlpha(look.accent, 0.02), lineWidth: 2 });
      else extra.series = extra.chart.addCandlestickSeries({ upColor: look.up, downColor: look.down, borderUpColor: look.up, borderDownColor: look.down, wickUpColor: look.up, wickDownColor: look.down });
      extra.kind = kind;
      if (extra.studies.indexOf("volume") !== -1) {
        extra.volume = extra.chart.addHistogramSeries({ priceFormat: { type: "volume" }, priceScaleId: "", priceLineVisible: false, lastValueVisible: false });
        extra.volume.priceScale().applyOptions({ scaleMargins: { top: 0.78, bottom: 0 } });
      }
      extra.fitted = false;
      pushExtraLock();
    }

    function ensureExtra() {
      if (!extra.open || extra.chart || !window.LightweightCharts) return;
      var el = $("chart-b");
      if (!el) return;
      var look = theme();
      var width = el.clientWidth || 320;
      var height = el.clientHeight || 240;
      var options = chartOptions(look, true, { top: 0.08, bottom: 0.18 });
      options.width = width;
      options.height = height;
      extra.chart = LightweightCharts.createChart(el, options);
      extra.chart.timeScale().subscribeVisibleLogicalRangeChange(refreshMirror);
      mountExtraSeries();
      bindExtraGestures();
      if (window.ResizeObserver) {
        new ResizeObserver(function () {
          var w = el.clientWidth;
          var h = el.clientHeight;
          if (w > 0 && h > 0 && extra.chart) extra.chart.resize(w, h);
          refreshMirror();
        }).observe(el);
      }
    }

    function closeExtra() {
      if (extra.chart) {
        try { extra.chart.remove(); } catch (err) { /* gone */ }
      }
      if(mirror)mirror.previewItems([]);
      mirrorRows=[];
      extra.chart = null;
      extra.series = null;
      extra.volume = null;
      extra.overlays = {};
      extra.kind = "";
      extra.fitted = false;
    }

    function configureSecondary(opts) {
      opts = opts || {};
      var wasOpen = extra.open;
      var prevTf = extra.tf;
      var prevType = extra.type;
      extra.open = !!opts.open;
      extra.mode = opts.mode === "tabs" ? "tabs" : "split";
      if (opts.tf) extra.tf = opts.tf;
      if (opts.type) extra.type = opts.type;
      if (Array.isArray(opts.studies)) extra.studies = opts.studies.slice();
      if (!extra.open) {
        closeExtra();
        return;
      }
      ensureExtra();
      var wantVol = extra.studies.indexOf("volume") !== -1;
      if (extra.chart && (extraKind(extra.type) !== extra.kind || wantVol !== !!extra.volume || (wasOpen && prevType !== extra.type))) mountExtraSeries();
      if (prevTf !== extra.tf) extra.fitted = false;
      var node = $("chart-b");
      if (node && node.clientWidth > 0 && extra.chart) extra.chart.resize(node.clientWidth, node.clientHeight || 200);
    }

    function paintSecondary(bars, cursor) {
      if (!extra.open) return;
      ensureExtra();
      if (!extra.chart || !extra.series) return;
      var list = bars || [];
      var end = list.length ? Math.max(0, Math.min(cursor == null ? list.length - 1 : cursor, list.length - 1)) : -1;
      var tfMs = engine.timeframeMs(extra.tf || "1m");
      var win = S.barWindow;
      if (win && win.to != null && win.to >= 0 && win.to < end) end = win.to;
      var origin = win && win.warmupFrom != null ? win.warmupFrom : Math.max(0, end - 25000);
      if (end >= 0 && origin > end) origin = Math.max(0, end - 25000);
      var candles;
      if (extra.candles && extra.tfMs === tfMs && extra.bars === list && extra.origin === origin && extra.cursor != null && end >= extra.cursor) {
        candles = engine.extendAggregate(list, extra.candles, end, tfMs);
      } else if (extra.candles && extra.tfMs === tfMs && extra.bars === list && extra.origin === origin && end < extra.cursor) {
        candles = engine.trimAggregate(list, extra.candles, end, tfMs);
      } else {
        candles = end >= 0 ? engine.aggregate(list, origin, end, tfMs) : [];
      }
      extra.candles = candles;
      extra.cursor = end;
      extra.origin = origin;
      extra.tfMs = tfMs;
      extra.bars = list;
      var plottedAt = win && window.TscChartWindow ? window.TscChartWindow.plottedOffset(candles, win.from) : 0;
      if (plottedAt > 0) candles = candles.slice(plottedAt);
      var stepped = extra.painted === (extra.candles ? extra.candles.length : 0) || extra.painted + 1 === (extra.candles ? extra.candles.length : 0);
      var grew = stepped && extra.painted != null && candles.length === (extra.rowCount || 0) + 1;
      var rows = [];
      var last = -1;
      candles.forEach(function (c) {
        var t = deps.time && deps.time.chartTime ? deps.time.chartTime(c.t) : Math.floor(c.t / 1000);
        if (t <= last) t = last + 60;
        last = t;
        rows.push({ time: t, open: c.o, high: c.h, low: c.l, close: c.c, volume: c.v });
      });
      var kind = extra.kind;
      var data = rows.map(function (row) {
        if (kind === "line" || kind === "area") return { time: row.time, value: row.close };
        return { time: row.time, open: row.open, high: row.high, low: row.low, close: row.close };
      });
      var look = theme();
      var updated = false;
      if (grew && data.length) {
        try {
          extra.series.update(data[data.length - 1]);
          if (extra.volume && rows.length) {
            var vol = rows[rows.length - 1];
            extra.volume.update({
              time: vol.time,
              value: vol.volume || 0,
              color: vol.close >= vol.open ? withAlpha(look.up, 0.45) : withAlpha(look.down, 0.45)
            });
          }
          updated = true;
        } catch (errUp) { updated = false; }
      }
      if (!updated) {
        try { extra.series.setData(data); } catch (err) { /* keep the last frame */ }
        if (extra.volume) {
          try {
            extra.volume.setData(rows.map(function (row) {
              return { time: row.time, value: row.volume || 0, color: row.close >= row.open ? withAlpha(look.up, 0.45) : withAlpha(look.down, 0.45) };
            }));
          } catch (err2) { /* ignore */ }
        }
      }
      extra.painted = extra.candles ? extra.candles.length : 0;
      extra.rowCount = rows.length;
      mirrorRows=rows;refreshMirror();
      paintExtraOverlays(rows);
      if (!extra.fitted && rows.length) {
        extra.fitted = true;
        try {
          extra.chart.timeScale().setVisibleLogicalRange({ from: Math.max(0, rows.length - 80), to: rows.length + 3 });
        } catch (err3) { /* ignore */ }
      }
      var label = $("tv-symbol-b");
      var main = $("tv-symbol");
      if (label && main) label.textContent = (main.textContent || "Chart") + " · " + (extra.tf || "1m");
    }

    function paintExtraOverlays(rows) {
      if (!extra.chart) return;
      function lineFor(key, color) {
        if (!extra.overlays[key]) extra.overlays[key] = extra.chart.addLineSeries({ color: color, lineWidth: 2, priceLineVisible: false, lastValueVisible: false });
        return extra.overlays[key];
      }
      ["vwap", "ema"].forEach(function (key) {
        if (extra.studies.indexOf(key) === -1 && extra.overlays[key]) {
          try { extra.chart.removeSeries(extra.overlays[key]); } catch (err) { /* gone */ }
          delete extra.overlays[key];
        }
      });
      if (extra.studies.indexOf("ema") !== -1 && rows.length) {
        var closes = rows.map(function (row) { return row.close; });
        var values = engine.ema(closes, 20);
        var points = [];
        rows.forEach(function (row, i) {
          if (values[i] == null || !isFinite(values[i])) return;
          points.push({ time: row.time, value: values[i] });
        });
        try { lineFor("ema", "#9a6b12").setData(points); } catch (err2) { /* ignore */ }
      }
      if (extra.studies.indexOf("vwap") !== -1 && rows.length) {
        var pv = 0;
        var vol = 0;
        var points = [];
        rows.forEach(function (row) {
          var typical = (row.high + row.low + row.close) / 3;
          var v = row.volume > 0 ? row.volume : 1;
          pv += typical * v;
          vol += v;
          if (vol > 0) points.push({ time: row.time, value: pv / vol });
        });
        try { lineFor("vwap", theme().accent).setData(points); } catch (err3) { /* ignore */ }
      }
    }

    function studySig(study) {
      return study.type + "|" + paramsSignature(study);
    }

    function lookSig(study) {
      var plots = (study.plots || []).map(function (plot) {
        return [plot.id, plot.visible === false ? 0 : 1, plot.color, plot.width, plot.style, plot.priceLine ? 1 : 0, plot.lastValue === false ? 0 : 1, plot.colorDown || ""].join(":");
      }).join(",");
      var tf = study.timeframes || {};
      var tfSig = Object.keys(tf).sort().map(function (key) { return key + (tf[key] === false ? "0" : "1"); }).join("");
      return [(study.visible !== false) ? 1 : 0, study.color, study.color2, study.color3, study.signalColor, study.fillOpacity, plots, tfSig].join("|");
    }

    function sameStudyLook(a, b) {
      return lookSig(a) === lookSig(b);
    }

    function restoreIndicators(list) {
      var incoming = [];
      (list || []).forEach(function (raw) {
        var study = normalize(raw);
        if (study) incoming.push(study);
      });
      var prev = S.studies || [];
      var used = {};
      var plan = {};
      var next = incoming.map(function (study) {
        var sig = studySig(study);
        var match = null;
        var i;
        for (i = 0; i < prev.length; i++) {
          if (used[prev[i].id]) continue;
          if (prev[i].id === study.id && studySig(prev[i]) === sig) { match = prev[i]; break; }
        }
        if (!match) {
          for (i = 0; i < prev.length; i++) {
            if (used[prev[i].id]) continue;
            if (studySig(prev[i]) === sig) { match = prev[i]; break; }
          }
        }
        if (match) {
          used[match.id] = true;
          study.id = match.id;
          plan[study.id] = sameStudyLook(match, study) ? "keep" : "style";
          return study;
        }
        plan[study.id] = "compute";
        return study;
      });
      var unchanged = next.length === prev.length && Object.keys(used).length === prev.length;
      if (unchanged) {
        for (var n = 0; n < next.length; n++) {
          if (plan[next[n].id] !== "keep") unchanged = false;
          if (!prev[n] || prev[n].id !== next[n].id) unchanged = false;
        }
      }
      pendingStudyPlan = plan;
      if (unchanged) return plan;
      S.studies = next;
      settingsId = "";
      selectedId = "";
      sync();
      return plan;
    }

    function setChartType(id, opts) {
      opts = opts || {};
      if (!id || !chartTypeById(id) || !CHART_TYPES.some(function (item) { return item.id === id; })) return;
      if (id === displayId && !opts.force) {
        updateTypeButton();
        return;
      }
      displayId = id;
      queuePref("tsc-bt-chart-type", id);
      updateTypeButton();
      if (!opts.keepMenu) setTypeMenu(false);
      if (!S.chart) return;
      if (opts.deferPaint) {
        var rows = styleRows();
        if (priceReusable(rows)) {
          try { S.candle.applyOptions(mainSeriesOptions().options); } catch (err) { /* series replaced */ }
          styleDirty = false;
          forceFull = false;
          applyPriceFormat();
        } else {
          styleDirty = true;
          forceFull = true;
        }
        return;
      }
      applyChartStyle();
    }

    function fit() {
      if (!S.chart) return;
      var el = $("chart");
      if (!el) return;
      var w = el.clientWidth;
      var h = el.clientHeight;
      if (w > 0 && h > 0) S.chart.resize(w, h);
      watchPaneHost();
      refreshPanes();
      if (extra.chart) {
        var host = $("chart-b");
        if (host && host.clientWidth > 0) extra.chart.resize(host.clientWidth, host.clientHeight || h);
      }
      if (drawings) drawings.render();
      paintOverlay();
      placeBracketMarks();
    }

    return {
      ensureChart: ensureChart,
      paintPrice: paintPrice,
      paintOverlay: paintOverlay,
      setTradeMarks: setTradeMarks,
      highlightTrade: highlightTrade,
      holdView: holdView,
      paintStudies: paintStudies,
      paintPine: paintPine,
      setPineScripts: setPineScripts,
      fit: fit,
      userHoldsView: userHoldsView,
      clearUserView: clearUserView,
      captureRange: captureRange,
      restoreRange: restoreRange,
      replayViewport: replayViewport,
      beginSeriesUpdate: beginSeriesUpdate,
      endSeriesUpdate: endSeriesUpdate,
      afterPaint: afterPaint,
      syncLines: syncLines,
      sync: sync,
      bindChrome: bindChrome,
      defaultStudies: defaultStudies,
      studiesFromSession: studiesFromSession,
      captureIndicators: captureIndicators,
      restoreIndicators: restoreIndicators,
      invalidateStudies: function () { studyMemo = {}; seriesFeed = {}; },
      getChartType: function () { return displayId; },
      setChartType: setChartType,
      exportDrawings: function () { return drawings && drawings.exportItems ? drawings.exportItems() : []; },
      importDrawings: function (items, opts) { if (drawings && drawings.importItems) drawings.importItems(items || [], opts); },
      syncHistory: syncHistory,
      vwapOn: vwapOn,
      refreshTf: refreshTf,
      refreshMeta: refreshMeta,
      applyPriceFormat: applyPriceFormat,
      onDataset: function (id) {
        lastCenterCursor = null;
        brickMemo.id = "";
        brickMemo.size = 0;
        rangeMemo.id = "";
        rangeMemo.size = 0;
        studyMemo = {};
        seriesFeed = {};
        seriesCache = null;
        priceMode = "";
        priceKey = "";
        volumeStamp = "";
        pendingStudyPlan = null;
        extra.candles = null;
        extra.cursor = -1;
        if (drawings) drawings.setDataset(id || "");
      },
      closeDrawSheet: function () { setDrawSheet(false); },
      applyTheme: applyTheme,
      resetChartView: resetChartView,
      configureSecondary: configureSecondary,
      paintSecondary: paintSecondary,
      secondaryState: function () {
        return { open: extra.open, mode: extra.mode, tf: extra.tf, type: extra.type, studies: extra.studies.slice() };
      },
      closeOverlays: function () {
        closeDrawMenu();
        closeChartMenu();
        closeFlyout();
        setMenu(false);
        setTypeMenu(false);
        closeSettings();
        selectedId = "";
        paintSelection();
        setDrawSheet(false);
        if (drawings) drawings.cancel();
        document.querySelectorAll("[data-tool]").forEach(function (btn) {
          var on = btn.getAttribute("data-tool") === "select";
          btn.classList.toggle("is-on", on);
          btn.setAttribute("aria-pressed", on ? "true" : "false");
        });
        applyGesture();
      },
      deleteSelected: function () {
        var removed = drawings ? drawings.deleteSelected() : false;
        if (removed) closeDrawMenu();
        return removed;
      },
      exportDrawings: function () { return drawings ? drawings.exportItems() : []; },
      importDrawings: function (items, opts) { if (drawings) drawings.importItems(items || [], opts); }
    };
  }

  return { create: create, sessionRange: sessionRange };
});
