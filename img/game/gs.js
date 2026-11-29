/* GS: game shell. Tags each level slide so gs.css can lay it out as a game screen:
   full-height scene, floating HUD, dialogue box, a journal you can close.
   It only adds classes and one toggle button per journal; it never moves nodes,
   so the deck's own code (3D, regia, game engine) keeps working.
   Usage: gsInit('off') in module 3, gsInit('lab') in module 2. */
(function(){
  var SCENE='.ws-3d,.b2-3d,.at-view,.afg-view,.py-view,.px-board,.bs,.ar-stage';
  function tag(sec){
    if(sec.dataset.gs) return; sec.dataset.gs='1';
    var sc=sec.querySelector(SCENE); if(!sc) { sec.classList.add('gs-page'); return; }
    // the level container is the child of the section that holds the scene
    var box=sc; while(box.parentElement && box.parentElement!==sec) box=box.parentElement;
    if(box===sec||!box.parentElement){ sec.classList.add('gs-page'); return; }
    var cols=[].filter.call(box.children,function(c){return c.nodeType===1});
    if(cols.length!==2){ sec.classList.add('gs-page'); return; }
    var sceneCol=cols[0].contains(sc)?cols[0]:cols[1];
    var panel=sceneCol===cols[0]?cols[1]:cols[0];
    sec.classList.add('gs-play'); box.classList.add('gs-box');
    sceneCol.classList.add('gs-scene'); panel.classList.add('gs-panel');
    sc.classList.add('gs-view');
    var b=document.createElement('button');
    b.type='button'; b.className='gs-tab'; b.setAttribute('aria-expanded','true');
    b.setAttribute('aria-label','Chiudi o apri il diario');
    b.innerHTML='<span>Diario</span>';
    b.onclick=function(){
      var shut=sec.classList.toggle('gs-shut');
      b.setAttribute('aria-expanded',String(!shut));
      // let the 3D resize to the new width
      setTimeout(function(){window.dispatchEvent(new Event('resize'))},360);
    };
    box.appendChild(b);
  }
  window.gsInit=function(theme){
    document.body.classList.add('gs','gs-'+theme);
    [].forEach.call(document.querySelectorAll('section.slide.ux'),tag);
    // slides built later by the deck's own code
    var queued=false;
    new MutationObserver(function(){
      if(queued) return; queued=true;
      requestAnimationFrame(function(){
        queued=false;
        [].forEach.call(document.querySelectorAll('section.slide.ux:not([data-gs])'),tag);
      });
    }).observe(document.body,{childList:true,subtree:true});
  };
})();
