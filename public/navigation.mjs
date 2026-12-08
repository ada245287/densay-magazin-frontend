const routes = {home:'/',catalog:'/catalog',cart:'/cart',favorites:'/favorites',login:'/login'};
export function productLink(id) {return '/product/'+encodeURIComponent(id);}
export function readView(url) {
  if(url.pathname.startsWith('/product/')) {
    try{return {view:'product',id:decodeURIComponent(url.pathname.slice(9))};}catch{return {view:'catalog'};}
  }
  const view=Object.keys(routes).find(key=>routes[key]===url.pathname)||'home';
  return {view};
}
export function viewPath(view,id){return view==='product'?productLink(id):routes[view]||'/';}
