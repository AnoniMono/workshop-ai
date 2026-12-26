/* DZ — accesso docenti.
   Le presentazioni aperte senza codice di classe (?classe=) e fuori dalle pagine dei telefoni
   chiedono il codice personale del docente. Il server (supabase/docenti.sql) lo controlla e
   risponde con un accesso di 12 ore per questo PC; solo con quello il database accetta le
   scritture del docente (slide della classe, via ai livelli, voti sul proiettore).
   Ogni minuto la pagina dice al server modulo, classe e slide: è il registro degli utilizzi.
   Va caricato nel <head>, prima degli script della presentazione. Globali: DZ, dzHdr. */
(function(){
  var API='https://ylkwwzvhqfwirxqlufai.supabase.co',
      KEY='eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inlsa3d3enZocWZ3aXJ4cWx1ZmFpIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTE0ODM2NDIsImV4cCI6MjEwNzA1OTY0Mn0.xoVNs-_mo5ZV95M32emmxZMSWk1ZMI_lPecDmbuuIK0',
      LS='dzSess',
      /* parametri delle pagine dei ragazzi: PC della classe e telefoni */
      STU=['classe','vota','gioca','disegna','gatti','crea','studio','etica','stanza'];
  var q;try{q=new URLSearchParams(location.search)}catch(e){q={has:function(){return false}}}
  var student=STU.some(function(p){return q.has(p)});

  function sess(){try{var s=JSON.parse(localStorage.getItem(LS)||'null');if(s&&s.tok&&s.exp>Date.now())return s}catch(e){}return null}
  function drop(){try{localStorage.removeItem(LS)}catch(e){}}
  window.dzHdr=function(){var s=!student&&sess();return s?{'x-docente':s.tok}:{}};
  function rpc(fn,body){
    return fetch(API+'/rest/v1/rpc/'+fn,{method:'POST',cache:'no-store',
      headers:{apikey:KEY,Authorization:'Bearer '+KEY,'Content-Type':'application/json'},body:JSON.stringify(body||{})})
      .then(function(r){return r.text().then(function(t){var d=null;try{d=t?JSON.parse(t):null}catch(e){}return{ok:r.ok,status:r.status,data:d}})},
            function(){return{net:true}})}

  window.DZ={student:student,session:sess,logout:logout};
  if(student)return;

  var hub=/docente(-[a-z0-9]+)?\.html$/.test(location.pathname);
  /* moduli: ogni codice apre solo quelli scelti da Martina (s.modules; senza elenco = tutti) */
  var MODNO={'ai-workshop.html':1,'bioinformatica.html':2,'stampa-3d-robotica.html':3},
      cur=hub?null:(MODNO[(location.pathname.split('/').pop()||'').toLowerCase()]||null);
  function can(s){return !cur||!s||!s.modules||s.modules.indexOf(cur)>=0}
  var doc=document.documentElement,s0=sess(),denied=!!s0&&!can(s0),locked=!s0||denied;
  if(locked)doc.classList.add('dz-lock');

  /* ---------------------------------------------------------------- aspetto --- */
  var css=
  'html.dz-lock,html.dz-lock body{overflow:hidden!important}'+
  'html.dz-lock body>*:not(#dzLock){visibility:hidden!important}'+
  '#dzLock{--v:#5B21B6;--v1:#E6DEF7;--ink:#16111F;--soft:#4A4458;--or:#FF8A3D;--or7:#C2410C;--err:#B3261E;'+
    'position:fixed;inset:0;z-index:2147483000;overflow-y:auto;background:#FAF8FC;color:var(--ink);'+
    'font:400 1rem/1.6 Manrope,"Segoe UI",Arial,sans-serif;-webkit-font-smoothing:antialiased;text-align:left}'+
  '#dzLock *{box-sizing:border-box}#dzLock [hidden]{display:none!important}'+
  '#dzLock .dz-in{min-height:100%;display:grid;grid-template-rows:auto 1fr auto;gap:clamp(24px,5vh,56px);padding:clamp(20px,3.5vh,40px) 5vw clamp(16px,2.5vh,28px)}'+
  '#dzLock .dz-top{display:flex;align-items:center;gap:14px}'+
  '#dzLock .dz-top img{width:48px;height:48px;display:block}'+
  '#dzLock .dz-top b{display:block;font:800 1.25rem/1.05 Manrope,sans-serif;letter-spacing:-.02em}'+
  '#dzLock .dz-top small{display:block;margin-top:4px;font:500 .8rem/1.2 "JetBrains Mono",Consolas,monospace;color:var(--v)}'+
  '#dzLock main{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,.62fr);gap:clamp(32px,6vw,120px);align-items:start;align-self:center;border-top:1px solid var(--v1);padding-top:clamp(28px,5vh,56px)}'+
  '#dzLock section{max-width:40rem}'+
  '#dzLock .dz-tag{margin:0 0 16px;font:700 .82rem/1 "JetBrains Mono",Consolas,monospace;letter-spacing:.06em;text-transform:uppercase;color:var(--or7)}'+
  '#dzLock h1{margin:0 0 clamp(24px,4vh,40px);font:800 clamp(2.1rem,4.2vw,4.2rem)/1.03 Manrope,sans-serif;letter-spacing:-.04em;text-wrap:balance;color:var(--ink)}'+
  '#dzLock .dz-lead{margin:0 0 clamp(24px,4vh,40px);font-size:clamp(1.02rem,1.2vw,1.2rem);color:var(--soft);max-width:32em}'+
  '#dzLock label{display:block;margin:0 0 8px;font:700 .82rem/1.2 "JetBrains Mono",Consolas,monospace;letter-spacing:.04em;text-transform:uppercase;color:var(--soft)}'+
  '#dzLock .dz-row{display:flex;gap:12px;flex-wrap:wrap;align-items:stretch}'+
  '#dzLock input,#dzLock textarea{font:500 1.05rem/1.4 Manrope,sans-serif;color:var(--ink);background:#fff;border:1.5px solid #8A8299;border-radius:6px;padding:10px 14px;min-height:48px;width:100%}'+
  '#dzLock textarea{min-height:88px;resize:vertical}'+
  '#dzLock ::placeholder{color:#A39DB0;opacity:1}'+
  '#dzLock #dzC{flex:1 1 15em;width:auto;font:700 clamp(1.3rem,2vw,1.7rem)/1 "JetBrains Mono",Consolas,monospace;letter-spacing:.12em;text-transform:uppercase;padding:12px 16px;min-height:60px}'+
  '#dzLock input:focus-visible,#dzLock textarea:focus-visible,#dzLock button:focus-visible,#dzLock a:focus-visible{outline:3px solid var(--v);outline-offset:2px}'+
  '#dzLock .dz-go{min-height:60px;padding:0 28px;border:0;border-radius:6px;background:var(--ink);color:#fff;font:800 1.05rem/1 Manrope,sans-serif;cursor:pointer;transition:background-color .15s ease}'+
  '#dzLock .dz-go:hover{background:var(--v)}'+
  '#dzLock .dz-go[disabled]{opacity:.6;cursor:progress}'+
  '#dzLock .dz-msg{min-height:1.6em;margin:12px 0 0;font-weight:600;color:var(--err)}'+
  '#dzLock .dz-msg.ok{color:#14532D}'+
  '#dzLock .dz-off{margin-top:4px;min-height:44px;padding:0 16px;border:1.5px solid var(--ink);border-radius:6px;background:transparent;color:var(--ink);font:700 .95rem/1 Manrope,sans-serif;cursor:pointer}'+
  '#dzLock aside{display:grid;gap:28px;padding-top:6px}'+
  '#dzLock aside div{border-left:3px solid var(--or);padding-left:18px}'+
  '#dzLock aside h2{margin:0 0 6px;font:800 1.15rem/1.25 Manrope,sans-serif;letter-spacing:-.01em;color:var(--ink)}'+
  '#dzLock aside p{margin:0;color:var(--soft)}'+
  '#dzLock .dz-link{display:inline-flex;align-items:center;min-height:44px;padding:0;border:0;background:none;color:var(--v);font:700 1rem/1.2 Manrope,sans-serif;text-decoration:underline;text-underline-offset:3px;cursor:pointer}'+
  '#dzLock .dz-grid{display:grid;grid-template-columns:1fr;gap:16px;max-width:560px}'+
  '#dzLock .dz-grid .w{grid-column:1/-1}'+
  '#dzLock a.dz-go{display:inline-flex;align-items:center;justify-content:center;text-decoration:none}'+
  '#dzLock .dz-mods{margin:0;padding:0;border:0;display:flex;flex-direction:column;gap:2px}'+
  '#dzLock .dz-mods legend{margin:0 0 8px;padding:0;font:700 .82rem/1.2 "JetBrains Mono",Consolas,monospace;letter-spacing:.04em;text-transform:uppercase;color:var(--soft)}'+
  '#dzLock .dz-mods label{display:flex;align-items:center;gap:12px;min-height:44px;margin:0;font:600 1.02rem/1.3 Manrope,sans-serif;letter-spacing:0;text-transform:none;color:var(--ink);cursor:pointer}'+
  '#dzLock .dz-mods input{width:22px;height:22px;min-height:0;margin:0;padding:0;accent-color:var(--v);flex:none}'+
  '#dzLock footer{font:500 .8rem/1.5 "JetBrains Mono",Consolas,monospace;color:#6B6480;max-width:60em}'+
  '@media (max-width:820px){#dzLock main{grid-template-columns:1fr}#dzLock aside{border-top:1px solid var(--v1);padding-top:28px}}'+
  '@media (max-width:520px){#dzLock .dz-grid{grid-template-columns:1fr}#dzLock .dz-go{flex:1 1 100%}}'+
  '@media (prefers-reduced-motion:reduce){#dzLock .dz-go{transition:none}}';
  function addCss(){if(document.getElementById('dzCss'))return;var s=document.createElement('style');s.id='dzCss';s.textContent=css;(document.head||doc).appendChild(s);
    if(!document.getElementById('mcFonts')){var l=document.createElement('link');l.id='mcFonts';l.rel='stylesheet';
      l.href='https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;700;800&family=JetBrains+Mono:wght@500;700&display=swap';(document.head||doc).appendChild(l)}}
  if(locked)addCss();

  function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
  function fmt(v){var c=v.toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,12);return c.replace(/(.{4})(?=.)/g,'$1-')}

  /* -------------------------------------------------- schermata d'accesso --- */
  var box=null,why='';
  function lock(msg){why=msg||'';locked=true;doc.classList.add('dz-lock');addCss();
    if(document.body)build();else document.addEventListener('DOMContentLoaded',build)}
  function relock(msg){if(box){box.remove();box=null}denied=false;lock(msg)}
  /* il codice è valido ma non apre questo modulo */
  function buildDenied(){box=document.createElement('div');box.id='dzLock';box.setAttribute('role','dialog');box.setAttribute('aria-modal','true');box.setAttribute('aria-labelledby','dzT');
    var s=sess()||{};
    box.innerHTML='<div class="dz-in">'+
      '<header class="dz-top"><img src="img/brand/mc/mc-symbol.svg" width="48" height="48" alt=""><span><b>martina cesarini</b><small>&gt; workshop di intelligenza artificiale</small></span></header>'+
      '<main><section><h1 id="dzT">Questo codice non apre questo modulo</h1>'+
        '<div class="dz-row"><a class="dz-go" id="dzHub" href="docente.html">Torna ai moduli</a><button type="button" class="dz-link" id="dzX">Esci · '+esc(s.name||'')+'</button></div>'+
      '</section></main><footer>Gli accessi vengono registrati.</footer></div>';
    document.body.appendChild(box);document.getElementById('dzX').onclick=logout;
    window.addEventListener('keydown',guard,true);window.addEventListener('keyup',guard,true);
    setTimeout(function(){document.getElementById('dzHub').focus()},50)}
  function build(){if(box)return;if(denied){buildDenied();return}box=document.createElement('div');box.id='dzLock';box.setAttribute('role','dialog');box.setAttribute('aria-modal','true');box.setAttribute('aria-labelledby','dzT');
    box.innerHTML=
    '<div class="dz-in">'+
      '<header class="dz-top"><img src="img/brand/mc/mc-symbol.svg" width="48" height="48" alt=""><span><b>martina cesarini</b><small>&gt; workshop di intelligenza artificiale</small></span></header>'+
      '<main>'+
        '<section id="dzA">'+
          '<h1 id="dzT">Scrivi il tuo codice docente</h1>'+
          '<form id="dzF" novalidate><label for="dzC">Codice docente</label>'+
            '<div class="dz-row"><input id="dzC" name="codice" autocomplete="off" autocapitalize="characters" spellcheck="false" inputmode="text" maxlength="14" placeholder="ABCD-EFGH-JKLM" aria-describedby="dzE">'+
            '<button class="dz-go" id="dzB">Entra</button></div>'+
            '<p class="dz-msg" id="dzE" role="status" aria-live="polite"></p></form>'+
        '</section>'+
        '<section id="dzR" hidden>'+
          '<h2 id="dzRT" style="margin:0 0 clamp(24px,4vh,40px);font:800 clamp(1.9rem,3.4vw,3.2rem)/1.05 Manrope,sans-serif;letter-spacing:-.035em">Chiedi un codice docente</h2>'+
          '<form id="dzQ" novalidate><div class="dz-grid">'+
            '<div class="w"><label for="dzN">Nome e cognome</label><input id="dzN" autocomplete="name" maxlength="80" required></div>'+
            '<div class="w"><label for="dzM">Email</label><input id="dzM" type="email" autocomplete="email" maxlength="120" required></div>'+
            '<div class="w"><fieldset class="dz-mods"><legend>Moduli che ti servono</legend>'+
              '<label><input type="checkbox" name="dzMod" value="1">1 · Intelligenza artificiale</label>'+
              '<label><input type="checkbox" name="dzMod" value="2">2 · Bioinformatica</label>'+
              '<label><input type="checkbox" name="dzMod" value="3">3 · Stampa 3D e robotica</label></fieldset></div>'+
            '<div class="w dz-row"><button class="dz-go" id="dzQB">Invia la richiesta</button><button type="button" class="dz-link" id="dzBack">Ho già un codice</button></div>'+
          '</div><p class="dz-msg" id="dzQE" role="status" aria-live="polite"></p></form>'+
        '</section>'+
        '<aside>'+
          '<div id="dzAsR"><h2>Non hai un codice?</h2><button type="button" class="dz-link" id="dzGoR">Chiedi un codice</button></div>'+
          '<div><h2>Sei uno studente?</h2><a class="dz-link" href="./">Vai alla pagina della classe</a></div>'+
        '</aside>'+
      '</main>'+
      '<footer>Gli accessi vengono registrati.</footer>'+
    '</div>';
    document.body.appendChild(box);
    var $=function(i){return document.getElementById(i)},c=$('dzC'),e=$('dzE'),b=$('dzB');
    if(why)e.textContent=why;
    c.addEventListener('input',function(){var p=c.selectionStart===c.value.length;c.value=fmt(c.value);if(p)c.selectionStart=c.selectionEnd=c.value.length});
    $('dzF').addEventListener('submit',function(ev){ev.preventDefault();var v=c.value.replace(/-/g,'');e.className='dz-msg';
      if(v.length!==12){e.textContent='Il codice ha 12 caratteri.';c.focus();return}
      b.disabled=true;b.textContent='Controllo…';e.textContent='';
      rpc('dz_login',{p_code:v}).then(function(r){b.disabled=false;b.textContent='Entra';
        if(r.net){e.textContent='Nessuna connessione.';offline();return}
        if(!r.ok){e.textContent='Errore del server ('+r.status+'). Riprova.';return}
        if(!r.data||!r.data.tok){e.textContent='Codice non valido.';c.focus();c.select();return}
        try{localStorage.setItem(LS,JSON.stringify(r.data))}catch(x){e.textContent='Apri la presentazione in una finestra normale, non privata.';return}
        e.className='dz-msg ok';e.textContent='Ciao, '+r.data.name+'. Apro la presentazione…';location.reload()})});
    function show(req){$('dzA').hidden=req;$('dzR').hidden=!req;$('dzAsR').hidden=req;(req?$('dzN'):c).focus()}
    $('dzGoR').addEventListener('click',function(){show(true)});
    $('dzBack').addEventListener('click',function(){show(false)});
    $('dzQ').addEventListener('submit',function(ev){ev.preventDefault();var m=$('dzQE'),qb=$('dzQB');m.className='dz-msg';
      var n=$('dzN').value.trim(),em=$('dzM').value.trim(),
          md=[].slice.call(box.querySelectorAll('input[name=dzMod]:checked')).map(function(i){return +i.value});
      if(n.length<2){m.textContent='Scrivi nome e cognome.';$('dzN').focus();return}
      if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)){m.textContent='Controlla l’indirizzo email.';$('dzM').focus();return}
      qb.disabled=true;qb.textContent='Invio…';
      rpc('dz_request',{p_name:n,p_school:null,p_email:em,p_note:null,p_modules:md.length?md:null}).then(function(r){qb.disabled=false;qb.textContent='Invia la richiesta';
        if(r.net){m.textContent='Nessuna connessione.';return}
        if(!r.ok){m.textContent=r.data&&r.data.message==='troppe'?'Troppe richieste in attesa. Riprova più tardi.':'Richiesta non inviata.';return}
        $('dzQ').reset();m.className='dz-msg ok';m.textContent='Richiesta inviata.'})});
    /* i tasti non arrivano alla presentazione che sta sotto */
    window.addEventListener('keydown',guard,true);window.addEventListener('keyup',guard,true);
    ['keydown','keyup','keypress'].forEach(function(t){box.addEventListener(t,function(ev){ev.stopPropagation()})});
    setTimeout(function(){c.focus()},50)}
  function guard(ev){if(!locked||!box||box.contains(ev.target))return;ev.stopImmediatePropagation();ev.preventDefault();
    if(ev.type==='keydown'){var c=document.getElementById('dzC'),a=document.getElementById('dzA');if(c&&a&&!a.hidden)c.focus()}}
  /* senza rete la classe non si collega comunque: si può usare la presentazione solo su questo schermo */
  function offline(){if(document.getElementById('dzOff'))return;var e=document.getElementById('dzE'),o=document.createElement('button');o.type='button';o.id='dzOff';o.className='dz-off';
    o.textContent='Usa la presentazione senza rete';o.title='I PC e i telefoni dei ragazzi non si collegano';
    o.addEventListener('click',function(){unlock()});e.parentNode.appendChild(o)}
  function unlock(){locked=false;doc.classList.remove('dz-lock');window.removeEventListener('keydown',guard,true);window.removeEventListener('keyup',guard,true);if(box){box.remove();box=null}}

  function logout(){var s=sess();drop();var go=function(){location.reload()};if(s)rpc('dz_logout',{p_tok:s.tok}).then(go,go);else go()}

  if(locked){if(document.body)build();else document.addEventListener('DOMContentLoaded',build);if(!denied)return}

  /* moduli aggiornati dal server: Martina può cambiarli mentre l'accesso è aperto */
  function hubCards(){if(!hub)return;var s=sess();
    [].forEach.call(document.querySelectorAll('a.mod'),function(a){var n=MODNO[a.getAttribute('href')];
      a.style.display=n&&s&&s.modules&&s.modules.indexOf(n)<0?'none':''})}
  function refresh(){var s=sess();if(!s)return;rpc('dz_me',{p_tok:s.tok}).then(function(r){if(!r.ok)return;
    if(r.data===null){drop();relock('Accesso chiuso. Scrivi di nuovo il codice.');return}
    var was=can(s);s.modules=r.data.modules;try{localStorage.setItem(LS,JSON.stringify(s))}catch(e){}
    hubCards();if(cur&&was!==can(s))location.reload()})}
  document.addEventListener('DOMContentLoaded',hubCards);
  window.addEventListener('load',function(){setTimeout(refresh,1000);setInterval(refresh,60000)});
  if(denied)return

  /* ------------------------------------------------- accesso valido: registro --- */
  function mod(){if(hub)return '';var f=location.pathname.split('/').pop()||'';return /\.html$/.test(f)?f:''}
  function ping(){var s=sess();if(!s){lock('L’accesso di 12 ore è finito: scrivi di nuovo il codice.');return}
    var room='',slide=null;try{if(typeof window.vtRoom==='function')room=window.vtRoom()}catch(e){}
    try{slide=typeof window.pkIdx==='function'?window.pkIdx():(parseInt(location.hash.slice(1),10)||null)}catch(e){}
    rpc('dz_ping',{p_tok:s.tok,p_module:mod(),p_room:room||'',p_slide:slide}).then(function(r){
      if(r.ok&&r.data===false){drop();relock('Accesso chiuso. Scrivi di nuovo il codice.')}
      else if(r.ok&&r.data===null)refresh()})}
  window.addEventListener('load',function(){setTimeout(ping,2500);setInterval(ping,60000)});

  /* chi è collegato ed «Esci»: nell'indice della presentazione e nella pagina dei moduli */
  function who(){var s=sess();if(!s)return;
    var m=document.getElementById('menu');
    if(m&&!document.getElementById('dzOut')){var b=document.createElement('button');b.type='button';b.id='dzOut';b.onclick=logout;
      b.style.cssText='align-self:flex-start;display:inline-flex;align-items:center;gap:.55em;min-height:44px;margin:0 0 1.1rem;padding:0 1.1em;border:1.5px solid rgba(255,255,255,.4);border-radius:999px;background:transparent;color:#fff;font:inherit;font-size:1rem;font-weight:600;cursor:pointer';
      b.innerHTML='<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/></svg>Esci · '+esc(s.name);
      var h=document.getElementById('rmHub'),h3=m.querySelector('h3');
      if(h&&h.nextSibling)m.insertBefore(b,h.nextSibling);else if(h3)m.insertBefore(b,h3);else m.appendChild(b)}
    var w=document.querySelector('[data-dz-who]');
    if(w&&!w.firstChild){w.innerHTML='<span>'+esc(s.name)+'</span><button type="button">Esci</button>';w.querySelector('button').onclick=logout}}
  document.addEventListener('DOMContentLoaded',function(){setTimeout(who,600)});
})();
