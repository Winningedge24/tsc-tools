/* The Rift. Cloud-owned cosmetics; desktop only. The renderer never determines
   rewards, prices or ownership and never spends locally cached credits. */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) { module.exports = api; return; }
  if (!root.document || !root.document.documentElement.classList.contains("tsc-desktop")) return;
  api.mount(root);
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";
  var BASE = "https://uerrtweedpjnputjvjub.supabase.co/storage/v1/object/public/rift-art/";
  var ID = /^[a-z0-9-]{1,80}$/;
  var FILES = ["frame","ornament","avatar","preview"];
  function asset(item, kind) {
    if (!item || !ID.test(item.id) || !FILES.includes(kind) || !Number.isInteger(item.asset_version) || item.asset_version < 1) return "";
    return BASE + item.id + "/v" + item.asset_version + "/" + kind + ".webp";
  }
  // Founders retain stable ownership IDs; the displayed name may change.
  var FOUNDERS=["cosmic-huss","67-glitch","black-diamond","liquidated","sakura","starlight-muse","dink-dynasty"];
  // 1-of-1 Husbando / Waifu Profile Picture collection (avatar-only; independent from dashboard skins).
  var PFP_IDS=[
    "pfp-sakura-scalper",
    "pfp-neko-bull-girl",
    "pfp-drive-thru-waifu",
    "pfp-matcha-maid-trader",
    "pfp-kitsune-market-spirit",
    "pfp-sleepy-3am-kawaii",
    "pfp-boba-arcade-girl",
    "pfp-diamond-princess",
    "pfp-shiba-hoodie-cutie",
    "pfp-moon-witch-trader",
    "pfp-fries-in-the-bag",
    "pfp-this-is-fine-trader",
    "pfp-3am-chart-zombie",
    "pfp-bought-the-exact-top",
    "pfp-praying-at-support",
    "pfp-100x-leverage-panic",
    "pfp-unbreakable-diamond-hands",
    "pfp-cup-ramen-whale",
    "pfp-money-printer-go-brrr",
    "pfp-exit-liquidity-salute"
  ];
  function isPfp(item) { return !!(item && ID.test(item.id) && (PFP_IDS.includes(item.id) || item.drop_id === "meme-pfps")); }
  function pfpAsset(item, size) {
    var s = size || "512";
    if (!isPfp(item) || !Number.isInteger(item.asset_version) || item.asset_version < 1 || (s !== "512" && s !== "160")) return "";
    return BASE + "pfps/" + item.id + "/v" + item.asset_version + "/avatar-" + s + ".webp";
  }
  function dashboardSkin(item) { return !!(item && FOUNDERS.includes(item.id) && item.asset_version===1); }
  function displayName(item) { return item.id==="starlight-muse"?"Waifu":item.name; }
  function skinArt(item,kind) { return dashboardSkin(item)&&(["wallpaper-hq","widget-frame","preview-hq"].includes(kind)||(kind==="title"&&item.id==="liquidated"))?BASE+item.id+"/v1/"+kind+".webp":""; }
  function wallpaper(item) { return skinArt(item,"wallpaper-hq"); }
  function appearance(value) { return {premium:!value||value.premium!==false,animated:!value||value.animated!==false}; }
  function previewAsset(item) { if (isPfp(item)) return pfpAsset(item,"512"); return skinArt(item,"preview-hq")||asset(item,"preview"); }
  function validItem(item) {
    return !!(item && typeof item.name === "string" && asset(item, "frame") && /^#[0-9a-f]{6}$/i.test(item.accent));
  }
  function canDraw(state, pending) {
    return !!(state && state.enabled && Number(state.remaining)>0 && Number.isInteger(state.price) &&
      state.price>=0 && Number(state.credits)>=state.price && !pending);
  }
  function mergePage(before, next) {
    var map = new Map((before || []).map(function (v) { return [v.id,v]; }));
    (next || []).forEach(function (v) { if (validItem(v)) map.set(v.id,v); });
    return Array.from(map.values());
  }
  // Applies or restores a 1-of-1 Rift PFP across TradePortal avatar images
  // without altering the user's equipped dashboard skin, borders, or avatar frame.
  function applyPfp(doc, item) {
    if (!doc || !doc.documentElement) return;
    var html = doc.documentElement;
    var active = !!(item && isPfp(item) && validItem(item));
    if (active) {
      html.classList.add("tp-rift-pfp-equipped");
      html.dataset.riftPfp = item.id;
      var imgs = doc.querySelectorAll(".site-auth-avatar, .site-profile-avatar, .vision-avatar-img");
      imgs.forEach(function (img) {
        var url = pfpAsset(item, img.classList.contains("vision-avatar-img") ? "512" : "160");
        if (!url) return;
        if (img.dataset.riftPfpApplied !== "1") {
          img.dataset.riftOrigSrc = img.getAttribute("src") || "";
          img.dataset.riftOrigHidden = img.hidden ? "1" : "0";
          img.dataset.riftPfpApplied = "1";
        }
        if (img.getAttribute("src") !== url) img.setAttribute("src", url);
        img.hidden = false;
        img.classList.add("rift-pfp-img");
      });
      doc.querySelectorAll(".vision-avatar-mark").forEach(function (mark) {
        if (mark.dataset.riftPfpMark !== "1") {
          mark.dataset.riftOrigHidden = mark.hidden ? "1" : "0";
          mark.dataset.riftPfpMark = "1";
        }
        mark.hidden = true;
      });
    } else {
      html.classList.remove("tp-rift-pfp-equipped");
      delete html.dataset.riftPfp;
      doc.querySelectorAll('[data-rift-pfp-applied="1"]').forEach(function (img) {
        var origSrc = img.dataset.riftOrigSrc || "";
        if (origSrc) img.setAttribute("src", origSrc); else img.removeAttribute("src");
        img.hidden = img.dataset.riftOrigHidden === "1";
        img.classList.remove("rift-pfp-img");
        delete img.dataset.riftPfpApplied;
        delete img.dataset.riftOrigSrc;
        delete img.dataset.riftOrigHidden;
      });
      doc.querySelectorAll('[data-rift-pfp-mark="1"]').forEach(function (mark) {
        mark.hidden = mark.dataset.riftOrigHidden === "1";
        delete mark.dataset.riftPfpMark;
        delete mark.dataset.riftOrigHidden;
      });
    }
  }
  function mount(win) {
    var doc=win.document, html=doc.documentElement, $=function(id){return doc.getElementById(id)};
    if(win.__tpRift) return; win.__tpRift=true;
    var shop=!!$("rift-collection"), state=null, auth=null, epoch=0, busy=false, syncing=false, activeSync=0, syncSerial=0;
    var pageMode="collection", activeDrop="founders", result=null, revealing=false, revealTimer=null;
    var pendingId=null, pendingPfpId=null, pendingUid=null;
    var previewing=false, previewTimer=null;
    var equippedId=null, equippedVersion=null, frame=null, ornament=null, avatarObserver=null, activeAvatar=null;
    var channel=null, lastSync=0, catalogMore=false, ownedMore=false;
    var skinMotion=null,skinTitle=null,appearanceSaving=false;
    try { channel=new win.BroadcastChannel("tp-rift-account"); } catch (_) {}
    function node(tag,cls,txt) { var n=doc.createElement(tag);if(cls)n.className=cls;if(txt!=null)n.textContent=txt;return n; }
    function message(text) { if(shop) $("rift-status").textContent=text||""; }
    function same(session) { return !!auth && auth.user.id===session.uid && epoch===session.epoch; }
    function session() { return auth ? {uid:auth.user.id,epoch:epoch,client:auth.client}:null; }
    function rpc(s,name,params) {
      return Promise.resolve(s.client.rpc(name,params)).then(function(res){
        if(res.error) { var err=new Error(res.error.message||"The Rift could not connect");err.code=res.error.code;throw err; }
        if(!res.data) throw new Error("The Rift returned an empty response");
        return res.data;
      });
    }
    function syncBalance(data,s) {
      if(same(s) && win.TscCredits && Number.isInteger(data.credits)) win.TscCredits.syncFromServer(data.credits,data.bank_returned,s.uid);
    }
    function broadcast() { if(channel&&auth) channel.postMessage({uid:auth.user.id}); }
    function readPending(uid, drop) {
      var key = (drop === "meme-pfps" ? "tp-rift-pfp-pending:" : "tp-rift-pending:") + uid;
      try { var id=win.sessionStorage.getItem(key); return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id||"") ? id : null; } catch (_) { return null; }
    }
    function setPending(uid, id, drop) {
      pendingUid=uid;
      if (drop === "meme-pfps") pendingPfpId = id; else pendingId = id;
      var key = (drop === "meme-pfps" ? "tp-rift-pfp-pending:" : "tp-rift-pending:") + uid;
      try { if(id) win.sessionStorage.setItem(key,id);else win.sessionStorage.removeItem(key); } catch (_) {}
    }
    function currentPending() { return activeDrop === "meme-pfps" ? pendingPfpId : pendingId; }
    function currentDropState() {
      if (!state) return null;
      if (activeDrop === "meme-pfps") {
        var p = state.pfp || {};
        return {
          credits: state.credits,
          enabled: !!p.enabled,
          remaining: Number(p.remaining || 0),
          price: Number.isInteger(p.price) ? p.price : 30,
          equipped: p.equipped || null,
          catalog: p.catalog || [],
          inventory: p.inventory || []
        };
      }
      return state;
    }
    function clearVisuals() {
      html.classList.remove("tp-rift-equipped","tp-rift-skin","tp-rift-liquidated","tp-rift-premium","tp-rift-animated");["--rift-accent","--rift-frame","--rift-wallpaper","--rift-widget-frame"].forEach(function(v){html.style.removeProperty(v);});
      delete html.dataset.riftSkin;
      if(skinMotion)skinMotion.remove();skinMotion=null;
      if(skinTitle)skinTitle.remove();skinTitle=null;
      if(frame) frame.remove();frame=null;
      if(ornament) ornament.remove();ornament=null;
      if(activeAvatar) { activeAvatar.classList.remove("rift-avatar-equipped");activeAvatar.style.removeProperty("--rift-avatar");activeAvatar=null; }
      equippedId=null;equippedVersion=null;
    }
    function applyAppearance(item) {
      var prefs=appearance(state&&state.appearance);
      html.classList.toggle("tp-rift-premium",prefs.premium);
      html.classList.toggle("tp-rift-animated",prefs.animated);
      if(prefs.premium)html.style.setProperty("--rift-widget-frame",'url("'+skinArt(item,"widget-frame")+'")');
      else html.style.removeProperty("--rift-widget-frame");
      if(prefs.animated&&!skinMotion){
        skinMotion=node("div","rift-skin-motion");skinMotion.setAttribute("aria-hidden","true");
        skinMotion.append(node("div","rift-smoke"),node("div","rift-lava-glow"),node("div","rift-embers"));
        doc.body.prepend(skinMotion);
      }else if(!prefs.animated&&skinMotion){skinMotion.remove();skinMotion=null;}
    }
    function decorate(item) {
      if(!validItem(item)||isPfp(item)) { clearVisuals();return; }
      if(equippedId===item.id&&equippedVersion===item.asset_version) { if(dashboardSkin(item))applyAppearance(item);attachArtwork(item);return; }
      clearVisuals();
      equippedId=item.id;equippedVersion=item.asset_version;
      html.classList.add("tp-rift-equipped");
      html.style.setProperty("--rift-accent",item.accent);
      if(dashboardSkin(item)) {
        html.classList.add("tp-rift-skin");
        html.dataset.riftSkin=item.id;
        if(item.id==="liquidated")html.classList.add("tp-rift-liquidated");
        html.style.setProperty("--rift-wallpaper",'url("'+wallpaper(item)+'")'+(item.id==="liquidated"?',url("'+BASE+'liquidated/v1/wallpaper.webp")':""));
        applyAppearance(item);
      }else{
        html.style.setProperty("--rift-frame",'url("'+asset(item,"frame")+'")');
        frame=node("div","rift-equipped-frame");frame.setAttribute("aria-hidden","true");doc.body.appendChild(frame);
      }
      attachArtwork(item);
    }
    function attachArtwork(item) {
      // The character is only in the dashboard greeting's own flex safe zone.
      // Third-party trading panes and chart drawing controls are untouched.
      var host=doc.querySelector(".tp-cc-hello");
      if(dashboardSkin(item)){
        var titleHost=host||doc.querySelector("#site-menu .tsc-workstation-brand");
        if(titleHost&&(!skinTitle||!skinTitle.isConnected||skinTitle.parentNode!==titleHost)){
          if(skinTitle)skinTitle.remove();
          skinTitle=node("div","rift-skin-title"+(host?"":" rift-skin-title-compact"));
          if(item.id==="liquidated"){
            var titleImg=node("img");titleImg.alt="Liquidated 1/1";titleImg.decoding="async";titleImg.src=skinArt(item,"title");
            skinTitle.appendChild(titleImg);
          }else{
            skinTitle.append(node("span","rift-skin-title-text",displayName(item)),node("span","rift-skin-title-edition","1/1"));
          }
          titleHost.appendChild(skinTitle);
        }
      }
      if(host&&!dashboardSkin(item)&&(!ornament||!ornament.isConnected)) {
        ornament=node("img","rift-equipped-ornament");ornament.alt="";ornament.decoding="async";ornament.src=asset(item,"ornament");host.appendChild(ornament);
      }
      var avatar=doc.querySelector(".site-auth-chip");
      if(avatar&&avatar!==activeAvatar) {
        if(activeAvatar){activeAvatar.classList.remove("rift-avatar-equipped");activeAvatar.style.removeProperty("--rift-avatar");}
        activeAvatar=avatar;avatar.classList.add("rift-avatar-equipped");avatar.style.setProperty("--rift-avatar",'url("'+asset(item,"avatar")+'")');
      }
    }
    // Dashboard and sign-in chip may be inserted after the auth event; no polling.
    if(typeof win.MutationObserver==="function") {
      avatarObserver=new win.MutationObserver(function(){
        if(state&&state.equipped&&validItem(state.equipped)) attachArtwork(state.equipped);
        if(state&&state.pfp&&state.pfp.equipped&&validItem(state.pfp.equipped)) applyPfp(doc,state.pfp.equipped);
      });
      avatarObserver.observe(doc.body,{childList:true,subtree:true});
    }
    function showTab(tab) {
      if(previewing)stopPreview();
      pageMode=tab;
      $("rift-collection").hidden=tab!=="collection";$("rift-inventory").hidden=tab!=="inventory";
      var bar=$("rift-drop-bar"); if(bar) bar.hidden=tab!=="collection";
      doc.querySelectorAll("[data-rift-tab]").forEach(function(b){b.setAttribute("aria-pressed",String(b.dataset.riftTab===tab));});
      render();
    }
    function selectDrop(drop) {
      if(previewing)stopPreview();
      if(revealing||busy)return;
      activeDrop=drop==="meme-pfps"?"meme-pfps":"founders";
      doc.querySelectorAll("[data-rift-drop]").forEach(function(b){b.setAttribute("aria-pressed",String(b.dataset.riftDrop===activeDrop));});
      render();
    }
    function card(item,owned,pfpMode) {
      var isP = !!pfpMode || isPfp(item);
      var el=node("article","rift-item"+(isP?" rift-item-pfp":""));
      if(isP) el.style.setProperty("--item-accent",item.accent);
      var pic=node("img","rift-preview");
      pic.alt=displayName(item)+(isP?" 1-of-1 profile pic":" cosmetic preview");pic.loading="lazy";pic.decoding="async";
      if(item.published!==false||owned) pic.src=previewAsset(item);
      if(isP){
        var ring=node("div","rift-pfp-ring");
        ring.appendChild(pic);
        el.appendChild(ring);
      }else{
        el.appendChild(pic);
      }
      var details=node("div","rift-item-details"),title=node("strong","rift-item-name",displayName(item)),label=node("span","rift-edition",isP?"1/1 PFP":(item.exclusive?"1/1":"Standard"));
      details.append(title,label);
      if(isP && item.edition) details.appendChild(node("span","rift-pfp-subtitle",item.edition));
      el.appendChild(details);
      if(owned) {
        var eq=isP ? (state&&state.pfp&&state.pfp.equipped&&state.pfp.equipped.id===item.id) : (state&&state.equipped&&state.equipped.id===item.id);
        var b=node("button","rift-secondary",eq?"Equipped":(isP?"Equip PFP":"Equip"));
        b.type="button";b.disabled=!!eq||busy||appearanceSaving;
        b.addEventListener("click",function(){ if(isP) equipPfp(item.id); else equip(item.id); });
        el.appendChild(b);
      }else{
        var text=item.owned?"Owned by you":item.claimed?"Claimed":item.published?"Available":"Coming soon";
        el.appendChild(node("small","rift-item-status",text));
      }
      return el;
    }
    function render() {
      if(!shop) return;
      var s=state||{};
      var ds=currentDropState()||{};
      var isPfpDrop=activeDrop==="meme-pfps";
      var pend=currentPending();
      $("rift-balance").textContent=state?String(s.credits):"—";
      $("rift-remaining").textContent=state?String(isPfpDrop?ds.remaining:s.remaining):"—";
      $("rift-retrieve").textContent=pend?"Recover retrieval":(
        isPfpDrop
          ? ("Retrieve profile pic · "+(state?ds.price:30)+" credits")
          : ("Retrieve cosmetic · "+(state?s.price:30)+" credits")
      );
      $("rift-retrieve").disabled=busy||appearanceSaving||revealing||previewing||!auth||!(pend||canDraw(isPfpDrop?ds:state,false));
      $("rift-preview").disabled=busy||revealing||previewing;
      $("rift-skip").hidden=!revealing&&!previewing;
      $("rift-unequip").disabled=busy||appearanceSaving||!s.equipped;
      var unequipPfpBtn=$("rift-unequip-pfp");
      if(unequipPfpBtn) unequipPfpBtn.disabled=busy||appearanceSaving||!(s.pfp&&s.pfp.equipped);
      var controls=$("rift-appearance"),prefs=appearance(s.appearance);
      controls.hidden=!auth||!dashboardSkin(s.equipped);
      $("rift-premium").checked=prefs.premium;$("rift-animated").checked=prefs.animated;
      $("rift-premium").disabled=$("rift-animated").disabled=busy||appearanceSaving;
      $("rift-hint").textContent=pend?"An earlier retrieval may have completed. Recover it before starting another.":
        (!ds.enabled&&state?"The collection will open when artwork is published.":
          (isPfpDrop?"One random 1-of-1 Husbando / Waifu profile pic. Equips as your avatar — does not change your dashboard skin.":"One random eligible collectible. Equal odds; no duplicates. Earned credits only."));
      var heading=$("rift-collection-heading");
      if(heading) heading.textContent=isPfpDrop?"Husbando / Waifu Collection (1/1)":"1-of-1 Collection";
      var note=$("rift-collection-note");
      if(note) note.hidden=!isPfpDrop;
      var catalog=$("rift-catalog"),inv=$("rift-owned"),invPfps=$("rift-owned-pfps");
      catalog.replaceChildren();inv.replaceChildren();if(invPfps)invPfps.replaceChildren();
      catalog.classList.toggle("rift-pfp-list",isPfpDrop);
      (isPfpDrop?(ds.catalog||[]):(s.catalog||[])).filter(validItem).forEach(function(item){catalog.appendChild(card(item,false,isPfpDrop));});
      (s.inventory||[]).filter(validItem).forEach(function(item){inv.appendChild(card(item,true,false));});
      if(!inv.childNodes.length) inv.appendChild(node("p","rift-empty",auth?"No dashboard cosmetics yet.":"Sign in to view your inventory."));
      if(invPfps){
        ((s.pfp&&s.pfp.inventory)||[]).filter(validItem).forEach(function(item){invPfps.appendChild(card(item,true,true));});
        if(!invPfps.childNodes.length) invPfps.appendChild(node("p","rift-empty",auth?"No 1-of-1 profile pics yet.":"Sign in to view your profile pics."));
      }
      $("rift-more-catalog").hidden=isPfpDrop||!catalogMore;$("rift-more-owned").hidden=!ownedMore;
    }
    async function refresh(force,more) {
      if(!auth||syncing||appearanceSaving||(!force && Date.now()-lastSync<5000)) return;
      var s=session(),serial=++syncSerial;syncing=true;activeSync=serial;
      try {
        var params={p_full:shop};
        if(more==="catalog") params.p_catalog_after=(state.catalog.slice(-1)[0]||{}).id||"";
        if(more==="owned") params.p_owned_after=(state.inventory.slice(-1)[0]||{}).id||"";
        var data=await rpc(s,"rift_state",params);
        if(!same(s)||serial!==activeSync) return;
        if(shop) {
          var old=state||{};
          if(more==="catalog") { catalogMore=data.catalog.length===50;data.catalog=mergePage(old.catalog,data.catalog);data.inventory=old.inventory||[]; }
          else if(more==="owned"){ownedMore=data.inventory.length===50;data.inventory=mergePage(old.inventory,data.inventory);data.catalog=old.catalog||[];}
          else {catalogMore=data.catalog.length===50;ownedMore=data.inventory.length===50;}
        }
        state=data;lastSync=Date.now();syncBalance(data,s);
        decorate(data.equipped);
        applyPfp(doc,data.pfp&&data.pfp.equipped);
        render();
        var ds=currentDropState();
        if(shop&&!busy&&!revealing&&!previewing) message(ds&&ds.enabled?"": "The Rift is being prepared. No credits can be spent yet.");
      } catch(e) {
        if(same(s)&&serial===activeSync) { if(shop) message("Cloud collection unavailable. Retry when connected."); }
      } finally { if(activeSync===serial) syncing=false; }
    }
    function authChanged(detail) {
      var next=detail&&detail.user&&detail.user.id&&detail.client?{user:detail.user,client:detail.client}:null;
      if(auth&&next&&auth.user.id===next.user.id&&auth.client===next.client) { refresh(false); return; }
      if(previewing)stopPreview();
      epoch++;activeSync=++syncSerial;syncing=false;auth=next;state=null;lastSync=0;busy=false;appearanceSaving=false;revealing=false;result=null;
      pendingId=null;pendingPfpId=null;pendingUid=null;catalogMore=false;ownedMore=false;
      if(revealTimer) win.clearTimeout(revealTimer);revealTimer=null;
      clearVisuals();
      applyPfp(doc,null);
      if(shop) {
        $("rift-portal").classList.remove("is-drawing","is-revealing","is-pfp-reveal");
        $("rift-reward").style.removeProperty("background-image");
        ["rift-result","rift-confirm"].forEach(function(id){if($(id).open)$(id).close();});
        if(auth){
          pendingId=readPending(auth.user.id,"founders");
          pendingPfpId=readPending(auth.user.id,"meme-pfps");
          pendingUid=auth.user.id;
          message("Syncing your collection…");
        }
        else message("Sign in to retrieve or equip cosmetics.");
        render();
      }
      if(auth) refresh(true);
    }
    function confirmDraw() {
      if(busy||appearanceSaving||revealing||previewing||!auth) return;
      if(currentPending()) { draw(); return; }
      var ds=currentDropState();
      if(!canDraw(ds,false)) return;
      var noun=activeDrop==="meme-pfps"?"1-of-1 Husbando / Waifu profile pic":"available cosmetic";
      $("rift-confirm-copy").textContent="Spend "+ds.price+" earned credits for one random "+noun+". "+ds.remaining+" eligible item"+(ds.remaining===1?"":"s")+". Each has equal odds; an owned collectible cannot be drawn again.";
      $("rift-confirm").showModal();
    }
    function motionReduced(){try{return win.matchMedia("(prefers-reduced-motion: reduce)").matches;}catch(_){return false;}}
    // An entirely local, clearly labelled preview never invokes any credit,
    // draw, inventory, or equip RPC, even when the drop is closed or signed out.
    function startPreview(){
      if(!shop||busy||revealing||previewing||pageMode!=="collection")return;
      var isPfpDrop=activeDrop==="meme-pfps";
      var ds=currentDropState();
      var item=(ds&&ds.catalog||[]).find(function(x){return validItem(x)&&x.published;})||
        (isPfpDrop
          ? {id:"pfp-diamond-princess",drop_id:"meme-pfps",name:"Diamond Princess",edition:"Waifu \u00b7 Unbreakable Grip",accent:"#7dd3fc",asset_version:1}
          : {id:"cosmic-huss",name:"Cosmic Huss",edition:"The Celestial King",accent:"#b66afa",asset_version:1});
      var portal=$("rift-portal"),rewardEl=$("rift-reward");
      previewing=true;
      portal.style.setProperty("--reveal-accent",item.accent);
      portal.dataset.theme=item.id;
      portal.classList.toggle("is-pfp-reveal",isPfpDrop);
      portal.classList.add("is-drawing");
      message("Animation preview · no credits spent or collectible awarded.");
      render();
      function showPreviewReward(){
        if(!previewing)return;
        portal.classList.remove("is-drawing");
        portal.classList.add("is-revealing");
        rewardEl.style.backgroundImage='url("'+previewAsset(item)+'")';
        previewTimer=win.setTimeout(stopPreview,3000);
      }
      if(motionReduced()||doc.hidden)showPreviewReward();
      else previewTimer=win.setTimeout(showPreviewReward,1200);
    }
    function stopPreview(){
      if(!previewing)return;
      if(previewTimer)win.clearTimeout(previewTimer);previewTimer=null;previewing=false;
      $("rift-portal").classList.remove("is-drawing","is-revealing","is-pfp-reveal");
      $("rift-reward").style.removeProperty("background-image");
      message("Preview complete · no credits spent or collectible awarded.");
      render();
    }
    function reveal(item) {
      result=item;revealing=true;
      var portal=$("rift-portal");
      portal.style.setProperty("--reveal-accent",item.accent);
      portal.dataset.theme=item.id;
      portal.classList.toggle("is-pfp-reveal",isPfp(item));
      portal.classList.remove("is-drawing");
      portal.classList.add("is-revealing");
      var rewardEl=$("rift-reward");rewardEl.style.backgroundImage='url("'+previewAsset(item)+'")';
      render();
      if(motionReduced()||doc.hidden) finishReveal();
      else revealTimer=win.setTimeout(finishReveal,2600);
    }
    function finishReveal(){
      if(!revealing||!result) return;
      if(revealTimer)win.clearTimeout(revealTimer);revealTimer=null;revealing=false;
      $("rift-portal").classList.remove("is-drawing","is-revealing","is-pfp-reveal");
      $("rift-reward").style.removeProperty("background-image");
      var isP=isPfp(result);
      $("rift-result").classList.toggle("is-pfp",isP);
      $("rift-result-name").textContent=displayName(result);$("rift-result-edition").textContent=result.edition;
      $("rift-result-rarity").textContent=isP?"1/1 · Profile Pic":(result.exclusive?"1/1 · Exclusive":"Collectible");
      $("rift-result-id").textContent="Ownership ID: "+result.ownership_id;
      $("rift-result-image").src=previewAsset(result);
      $("rift-equip-result").textContent=isP?"Equip as Profile Pic":"Equip";
      $("rift-result").style.setProperty("--reveal-accent",result.accent);
      if(!$("rift-result").open)$("rift-result").showModal();
      render();
    }
    async function draw(){
      var s=session();
      var drop=activeDrop;
      var ds=currentDropState();
      var pend=currentPending();
      if(!s||busy||revealing||previewing||(!pend&&!canDraw(ds,false)))return;
      var request=pendingUid===s.uid&&pend?pend:win.crypto.randomUUID();
      setPending(s.uid,request,drop);busy=true;var started=Date.now();
      if($("rift-confirm").open)$("rift-confirm").close();
      $("rift-portal").classList.toggle("is-pfp-reveal",drop==="meme-pfps");
      $("rift-portal").classList.add("is-drawing");message("Retrieving from the cloud…");render();
      try {
        var data=drop==="meme-pfps"
          ? await rpc(s,"rift_draw_pfp",{p_request_id:request})
          : await rpc(s,"rift_draw",{p_request_id:request});
        if(!same(s))return;
        if(!validItem(data.item)||!data.item.ownership_id)throw new Error("Invalid receipt; recover retrieval.");
        setPending(s.uid,null,drop);syncBalance(data,s);
        if(!motionReduced()&&!doc.hidden&&Date.now()-started<1200)await new Promise(function(resolve){win.setTimeout(resolve,1200-(Date.now()-started));});
        if(!same(s))return;
        if(state){
          state.credits=data.credits;
          if(isPfp(data.item)){
            state.pfp=state.pfp||{};
            state.pfp.inventory=mergePage(state.pfp.inventory,[data.item]);
          }else{
            state.inventory=mergePage(state.inventory,[data.item]);
          }
        }
        busy=false;message(isPfp(data.item)?"1-of-1 profile pic registered to your account.":"Collectible registered to your account.");broadcast();reveal(data.item);
        activeSync=++syncSerial;syncing=false;refresh(true);
      }catch(e){
        if(!same(s))return;
        // Explicit business rejection is safe to discard; uncertain transport
        // failures retain the exact UUID and never start a second paid draw.
        if(e.code==="P0001") setPending(s.uid,null,drop);
        $("rift-portal").classList.remove("is-drawing","is-pfp-reveal");
        message(e.code==="P0001"?e.message:"Connection interrupted. Use Recover retrieval to safely retry.");
        busy=false;render();if(e.code==="P0001") refresh(true);
      }
    }
    async function equip(id) {
      var s=session();if(!s||busy||appearanceSaving)return;
      busy=true;render();
      try {
        var data=await rpc(s,"rift_equip",{p_cosmetic_id:id});
        if(!same(s))return;
        if(state){state.equipped=data.equipped;state.appearance=data.appearance;}else state=data;
        decorate(data.equipped);broadcast();
        if(shop&&$("rift-result").open)$("rift-result").close();
        message(id?"Cosmetic equipped across your desktop sessions.":"Default interface restored.");
        activeSync=++syncSerial;syncing=false;refresh(true);
      }catch(e){if(same(s))message(e.message||"Could not equip cosmetic.");}
      finally{if(same(s)){busy=false;render();}}
    }
    async function equipPfp(id) {
      var s=session();if(!s||busy||appearanceSaving)return;
      busy=true;render();
      try {
        var data=await rpc(s,"rift_equip_pfp",{p_cosmetic_id:id});
        if(!same(s))return;
        if(state){state.pfp=Object.assign({},state.pfp||{},data.pfp||{},{equipped:data.pfp&&data.pfp.equipped||null});}else state=data;
        applyPfp(doc,data.pfp&&data.pfp.equipped);broadcast();
        if(shop&&$("rift-result").open)$("rift-result").close();
        message(id?"1-of-1 profile pic equipped across your desktop sessions.":"Default profile picture restored.");
        activeSync=++syncSerial;syncing=false;refresh(true);
      }catch(e){if(same(s))message(e.message||"Could not equip profile pic.");}
      finally{if(same(s)){busy=false;render();}}
    }
    async function saveAppearance() {
      var s=session();if(!s||busy||appearanceSaving||!state||!dashboardSkin(state.equipped))return;
      var prefs={p_premium:$("rift-premium").checked,p_animated:$("rift-animated").checked};
      appearanceSaving=true;activeSync=++syncSerial;syncing=false;render();
      try {
        var data=await rpc(s,"rift_set_appearance",prefs);
        if(!same(s))return;
        state.appearance=appearance(data);decorate(state.equipped);broadcast();
        message("Appearance saved across your desktop sessions.");
      }catch(e){if(same(s))message("Appearance could not be saved. Please try again.");}
      finally{if(same(s)){appearanceSaving=false;render();}}
    }
    if(shop) {
      $("rift-premium").addEventListener("change",saveAppearance);
      $("rift-animated").addEventListener("change",saveAppearance);
      $("rift-portal").style.setProperty("--portal-art",'url("'+BASE+'portal/v1/backdrop.webp")');
      $("rift-hand").src=BASE+"portal/v1/hand.webp";
      for(var i=0;i<18;i++){var p=node("i");p.style.setProperty("--angle",(i*137.5%360)+"deg");p.style.setProperty("--delay",(i%6)*70+"ms");p.style.setProperty("--travel",(70+i%5*25)+"px");$("rift-particles").appendChild(p);}
      $("rift-retrieve").addEventListener("click",confirmDraw);
      $("rift-confirm-draw").addEventListener("click",draw);
      $("rift-cancel").addEventListener("click",function(){$("rift-confirm").close();});
      $("rift-preview").addEventListener("click",startPreview);
      $("rift-skip").addEventListener("click",function(){if(previewing)stopPreview();else finishReveal();});
      $("rift-save").addEventListener("click",function(){$("rift-result").close();showTab("inventory");});
      $("rift-equip-result").addEventListener("click",function(){if(result){ if(isPfp(result)) equipPfp(result.id); else equip(result.id); }});
      $("rift-unequip").addEventListener("click",function(){equip(null);});
      var unequipPfpBtn=$("rift-unequip-pfp");
      if(unequipPfpBtn) unequipPfpBtn.addEventListener("click",function(){equipPfp(null);});
      $("rift-more-catalog").addEventListener("click",function(){refresh(true,"catalog");});
      $("rift-more-owned").addEventListener("click",function(){refresh(true,"owned");});
      doc.querySelectorAll("[data-rift-tab]").forEach(function(b){b.addEventListener("click",function(){if(!revealing)showTab(b.dataset.riftTab);});});
      doc.querySelectorAll("[data-rift-drop]").forEach(function(b){b.addEventListener("click",function(){selectDrop(b.dataset.riftDrop);});});
      render();
    }
    doc.addEventListener("tsc-auth",function(e){authChanged(e.detail);});
    if(win.__tscAuth)authChanged(win.__tscAuth);else if(shop)message("Connecting to your account…");
    win.addEventListener("focus",function(){refresh(true);});
    win.addEventListener("pageshow",function(){refresh(true);});
    function updateMotionVisibility(){html.classList.toggle("rift-motion-paused",doc.hidden);}
    updateMotionVisibility();
    doc.addEventListener("visibilitychange",function(){updateMotionVisibility();if(doc.hidden&&previewing)stopPreview();if(doc.hidden&&revealing)finishReveal();else if(!doc.hidden)refresh(true);});
    if(channel)channel.onmessage=function(e){if(auth&&e.data&&e.data.uid===auth.user.id)refresh(true);};
    // Poll only while visible, allowing another computer's equipped change to appear.
    var interval=win.setInterval(function(){if(!doc.hidden)refresh(false);},30000);
    win.addEventListener("pagehide",function(e){
      if(e.persisted)return;
      win.clearInterval(interval);if(revealTimer)win.clearTimeout(revealTimer);if(previewTimer)win.clearTimeout(previewTimer);if(channel)channel.close();if(avatarObserver)avatarObserver.disconnect();
    });
  }
  return {asset:asset,validItem:validItem,canDraw:canDraw,mergePage:mergePage,dashboardSkin:dashboardSkin,wallpaper:wallpaper,skinArt:skinArt,appearance:appearance,previewAsset:previewAsset,PFP_IDS:PFP_IDS,isPfp:isPfp,pfpAsset:pfpAsset,applyPfp:applyPfp,mount:mount};
});
