/* GX: game experience layer (see gx.css). It never moves or rewrites the deck's own nodes:
   - the objective bar READS the regia box (.qd) and the fault strip (.fq), which stay hidden in the page;
   - a question found in the bench panel is MIRRORED into a centred dialog; a click in the dialog
     clicks the same button in the panel, so the level's own code runs unchanged.
   Usage: gxInit() after gsInit(). */
(function(){
  var S={id:'',cmd:'',key:'',seen:{},peek:false,src:null,html:''};
  var Q=function(r,s){return r?r.querySelector(s):null};
  var T=function(e){return e?e.textContent.replace(/\s+/g,' ').trim():''};

  function cur(){
    var id=typeof glSlide==='function'?glSlide():'';
    if(!id){var c=document.querySelector('section.slide.current');id=c?c.id:''}
    return id?document.getElementById(id):null;
  }

  /* ---------- 1 · the objective bar ---------- */
  function bar(sec){
    var hd=Q(sec,':scope > .ux-hd');if(!hd)return;
    var o=Q(hd,'.gx-obj');
    if(!o){o=document.createElement('div');o.className='gx-obj';o.setAttribute('role','status');o.setAttribute('aria-live','polite');
      o.innerHTML='<i class="gx-av" aria-hidden="true"></i><div class="gx-tx"><p class="gx-k"></p><p class="gx-c"></p><p class="gx-s"></p></div><div class="gx-st"><span></span><i><b></b></i></div>';
      hd.insertBefore(o,hd.firstChild)}
    sec.classList.remove('gs-shut');
    [].forEach.call(hd.children,function(c){if(!c.classList.contains('gx-obj')&&!c.classList.contains('gm-slot'))c.classList.add('gx-old')});
    var qd=Q(sec,':scope > .qd'),kick=Q(hd,'.ux-kick');
    var who=qd?Q(qd,'.qd-who'):null,cls=who?(who.className.match(/qd-(rita|giulia|ai)/)||[])[1]||'rita':'rita';
    var name=T(Q(qd,'.qd-who b'))||'Rita Ghedini';
    var say=T(Q(qd,'.qd-say')),cmd=T(Q(qd,'.qd-c')),step=T(Q(qd,'.qd-k'));
    var wait=/In attesa/.test(step),fin=/Livello finito/.test(step);
    /* the fault this level repairs: the kicker without the strip */
    var k='';if(kick){var c=kick.cloneNode(true),f=Q(c,'.fq');if(f)f.remove();k=T(c)}
    var dots='';[].forEach.call(kick?kick.querySelectorAll('.fq > span:not(.fq-n)'):[],function(s){dots+='<i class="'+(s.classList.contains('ok')?'ok':s.classList.contains('on')?'on':'')+'"></i>'});
    var m=step.match(/passo (\d+) di (\d+)/i),pc=m?Math.round((+m[1]-1)/(+m[2])*100):fin?100:0;
    o.classList.toggle('wait',wait);o.classList.toggle('fin',fin);
    Q(o,'.gx-av').className='gx-av '+cls;
    Q(o,'.gx-k').innerHTML=(k?'<b>'+esc(k)+'</b>':'')+(dots?'<span class="gx-f" aria-hidden="true">'+dots+'</span>':'')+'<span class="gx-who">'+esc(name)+'</span>';
    if(S.cmd!==cmd){S.cmd=cmd;o.classList.remove('new');void o.offsetWidth;o.classList.add('new')}
    var ce=Q(o,'.gx-c'),se=Q(o,'.gx-s');ce.textContent=cmd||'Guardate il proiettore';ce.title=cmd;se.textContent=say;se.title=say;
    /* safety net: inside one slide the bar may grow, never shrink, so the 3D below does not jump */
    if(S.hid!==sec.id){S.hid=sec.id;S.h=0;o.style.minHeight=''}
    var h=o.offsetHeight;if(h>S.h){S.h=h;o.style.minHeight=h+'px'}
    Q(o,'.gx-st span').textContent=wait?'In attesa':fin?'Livello finito':m?'Passo '+m[1]+' di '+m[2]:'';
    Q(o,'.gx-st b').style.width=pc+'%';
  }
  function esc(s){return String(s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}

  /* ---------- 2 · questions become a dialog ---------- */
  function shown(e){return !!(e&&e.isConnected&&e.offsetParent!==null)}
  function questions(sec){
    var out=[];
    [].forEach.call(sec.querySelectorAll('.e1-q:not(.e1-lock)'),function(e){if(e.querySelector('button'))out.push(e)});
    [].forEach.call(sec.querySelectorAll('.gm-opts'),function(e){out.push(e.parentElement)});
    [].forEach.call(sec.querySelectorAll('.bb-ch'),function(e){if(e.querySelector('[onclick^="bbYN"]'))out.push(e)});
    return out.filter(shown);
  }
  function qkey(sec,e){return sec.id+'|'+T(Q(e,'.e1-qq,.bb-q,h3,.e1-k')).slice(0,140)}
  function answered(e){return !!e.querySelector('button.ok,.gm-opt.ok')}
  function dlg(){
    var d=document.getElementById('gxDlg');if(d)return d;
    d=document.createElement('div');d.id='gxDlg';d.className='gx-dlg';d.hidden=true;
    d.innerHTML='<div class="gx-box" role="dialog" aria-modal="true" aria-labelledby="gxH"><p class="gx-dk" id="gxDk">Domanda · conta la prima risposta</p><h2 class="gx-h" id="gxH"></h2><div class="gx-q" id="gxQ"></div>'+
      '<div class="gx-ft"><button type="button" class="gx-b" id="gxPeek">Guardate la scena</button><span class="gx-sp"></span><button type="button" class="gx-b go" id="gxGo" hidden>Continua</button></div></div>'+
      '<button type="button" class="gx-b go gx-chip" id="gxBack">Torna alla domanda</button>';
    document.body.appendChild(d);
    d.querySelector('#gxPeek').onclick=function(){S.peek=true;d.classList.add('peek')};
    d.querySelector('#gxBack').onclick=function(){S.peek=false;d.classList.remove('peek');focusFirst()};
    d.querySelector('#gxGo').onclick=function(){S.seen[S.key]=1;close()};
    /* a click on a copied button clicks the real one */
    d.querySelector('#gxQ').addEventListener('click',function(ev){
      var b=ev.target.closest('button');if(!b||!S.src)return;ev.preventDefault();
      var i=[].indexOf.call(this.querySelectorAll('button'),b),real=S.src.querySelectorAll('button')[i];
      if(real&&!real.disabled){real.click();setTimeout(tick,60)}
    });
    document.addEventListener('keydown',function(ev){
      if(d.hidden||d.classList.contains('peek')||ev.altKey||ev.ctrlKey||ev.metaKey)return;
      var n='abcd'.indexOf(ev.key.toLowerCase());if(n<0)n='1234'.indexOf(ev.key);
      if(n>=0){var bs=d.querySelectorAll('#gxQ button');if(bs[n]&&!bs[n].disabled){bs[n].click();ev.preventDefault();ev.stopPropagation()}}
      else if(ev.key==='Enter'&&!d.querySelector('#gxGo').hidden){d.querySelector('#gxGo').click();ev.preventDefault();ev.stopPropagation()}
    },true);
    return d;
  }
  function focusFirst(){var b=document.querySelector('#gxQ button:not([disabled])')||document.getElementById('gxGo');if(b&&!b.hidden)try{b.focus({preventScroll:true})}catch(e){}}
  function close(){var d=dlg();d.hidden=true;d.classList.remove('peek');S.src=null;S.html='';S.peek=false}
  function mirror(src){
    var d=dlg(),q=d.querySelector('#gxQ');
    if(S.html!==src.innerHTML){
      S.html=src.innerHTML;var c=src.cloneNode(true);
      [].forEach.call(c.querySelectorAll('[id]'),function(x){x.removeAttribute('id')});
      [].forEach.call(c.querySelectorAll('[onclick]'),function(x){x.removeAttribute('onclick')});
      q.innerHTML='';q.appendChild(c);
      d.querySelector('#gxH').textContent=T(Q(src,'.e1-qq,.bb-q'))||T(Q(src,'h3,.e1-k'));
    }
    var ok=answered(src);d.querySelector('#gxGo').hidden=!ok;
    d.querySelector('#gxDk').textContent=ok?'Risposta giusta':'Domanda · conta la prima risposta';
  }
  function questionsTick(sec){
    var d=dlg(),qd=Q(sec,':scope > .qd'),wait=/In attesa/.test(T(Q(qd,'.qd-k')));
    var list=wait?[]:questions(sec),src=null,key='';
    for(var i=0;i<list.length;i++){var k=qkey(sec,list[i]);if(!S.seen[k]){src=list[i];key=k;break}}
    /* a question already answered when it first appears (reloaded page) is not asked again */
    if(src&&key!==S.key&&answered(src)){S.seen[key]=1;src=null}
    if(!src){if(!d.hidden)close();S.key='';return}
    var fresh=key!==S.key||d.hidden;S.key=key;S.src=src;mirror(src);
    if(fresh){d.hidden=false;if(!S.peek)d.classList.remove('peek');focusFirst()}
  }

  /* ---------- the loop ---------- */
  function tick(){
    var sec=cur();
    if(!sec||!sec.classList.contains('gs-play')){if(S.id){var d=document.getElementById('gxDlg');if(d&&!d.hidden)close();S.id=''}return}
    if(sec.id!==S.id){S.id=sec.id;S.cmd='';close()}
    bar(sec);questionsTick(sec);
  }
  window.gxInit=function(){document.body.classList.add('gx');window.addEventListener('resize',function(){S.hid='';});setInterval(tick,300);tick()};
})();
