/* MC: Martina Cesarini brand layer. mcInit() loads the brand fonts and turns the bar's
   copyright line into the signature (symbol + name). Safe to call more than once. */
(function(){
  window.mcInit=function(){
    if(!document.getElementById('mcFonts')){
      var l=document.createElement('link');
      l.id='mcFonts';l.rel='stylesheet';
      l.href='https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;700;800&family=JetBrains+Mono:wght@500;700&display=swap';
      document.head.appendChild(l);
    }
    var cr=document.querySelector('#nav .nav-cr');
    if(cr&&!cr.classList.contains('mc-sign')){
      cr.classList.add('mc-sign');
      cr.setAttribute('aria-label','© 2026 Martina Cesarini');
      cr.innerHTML='<img src="img/brand/mc/mc-symbol.svg" alt="" width="32" height="32">'+
        '<span><b>martina cesarini</b><small>© 2026 · materiale didattico</small></span>';
    }
    var bn=document.querySelector('#nav .brand-nav');
    if(bn&&!bn.querySelector('.mc-per')){
      var s=document.createElement('small');s.className='mc-per';s.textContent='per';
      bn.insertBefore(s,bn.firstChild);
    }
  };
})();
