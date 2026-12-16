'use strict';
// Browser zoom is origin-scoped: setting it before navigation may be lost
// when the first real document commits, especially on Windows.
function viewportZoom(width,height) {
  return Math.max(0.5,Math.min(1,width/1360,height/820));
}
function attachDesktopViewport(win, allowed=()=>true) {
  let lastAuto=null;
  const wc=win.webContents;
  function fit(initial=false) {
    if(win.isDestroyed()||wc.isDestroyed()||!allowed(wc.getURL()))return;
    const [width,height]=win.getContentSize();
    if(width<=0||height<=0)return;
    const current=wc.getZoomFactor();
    const next=viewportZoom(width,height);
    // Preserve deliberate View-menu zoom unless it would fall back to
    // the mobile/tablet layout. Refit automatically after native resizing.
    const auto=lastAuto===null||Math.abs(current-lastAuto)<0.025;
    if(initial||auto||width/current<1120||height/current<620) {
      if(Math.abs(current-next)>0.005)wc.setZoomFactor(next);
      lastAuto=next;
    }
  }
  wc.on('did-navigate',()=>fit(true));
  wc.on('dom-ready',()=>fit(true));
  wc.on('did-finish-load',()=>fit(true));
  win.on('ready-to-show',()=>fit(true));
  win.on('resize',()=>fit(false));
  return ()=>fit(true);
}
module.exports={viewportZoom,attachDesktopViewport};
