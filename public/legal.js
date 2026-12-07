const initial = new URLSearchParams(location.search).get('lang');
const language = initial==='kk'?'kk':'ru';
document.documentElement.lang=language;
document.querySelectorAll('article[lang]').forEach(article=>{article.hidden=article.lang!==language;});
document.title=document.querySelector('article:not([hidden]) h1').textContent+' · Densaulyq';
