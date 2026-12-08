const aliases = {'ё':'е','ә':'а','ғ':'г','қ':'к','ң':'н','ө':'о','ұ':'у','ү':'у','һ':'х','і':'и'};
const words = value => String(value??'').normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu)||[];
const fold = word => word.replace(/[ёәғқңөұүһі]/gu,letter=>aliases[letter]);
const kazakhSearchTerms = {пельмени:'тұшпара',манты:'манты',молоко:'сүт',творог:'сүзбе',сыр:'ірімшік',хлеб:'нан',яйца:'жұмыртқа',мёд:'бал'};

// Restricted Damerau–Levenshtein includes one adjacent transposition.
function distance(a,b) {
  let previous=Array.from({length:b.length+1},(_,index)=>index), earlier;
  for(let i=1;i<=a.length;i++){
    const current=[i];
    for(let j=1;j<=b.length;j++){
      current[j]=Math.min(current[j-1]+1,previous[j]+1,previous[j-1]+Number(a[i-1]!==b[j-1]));
      if(i>1&&j>1&&a[i-1]===b[j-2]&&a[i-2]===b[j-1])current[j]=Math.min(current[j],earlier[j-2]+1);
    }
    earlier=previous;previous=current;
  }
  return previous[b.length];
}
export function indexProducts(products) {
  return products.map(product=>({product,names:[...new Set([product.name,product.nameKk,...words(product.name).filter(word=>Object.hasOwn(kazakhSearchTerms,word)).map(word=>kazakhSearchTerms[word])])].map(value=>{
    const terms=words(value);return {text:terms.join(' '),terms,folded:terms.map(fold)};
  })}));
}
export function searchProducts(index,query) {
  const terms=words(query).slice(0,12).map(term=>term.slice(0,40));
  if(!terms.length)return index.map(entry=>entry.product);
  const text=terms.join(' ');
  const folded=terms.map(fold);
  const ranked=[];
  for(const {product,names} of index){
    let score=Infinity;
    for(const name of names){
      if(name.text===text){score=0;break;}
      if(name.text.startsWith(text)){score=Math.min(score,1);continue;}
      if(name.text.includes(text)){score=Math.min(score,2);continue;}
      let cost=0;
      for(let i=0;i<folded.length;i++){
        const term=folded[i], tolerance=term.length<4?0:term.length<8?1:2;
        let best=Infinity;
        for(const candidate of name.folded){
          if(candidate===term)best=Math.min(best,0);
          else if(candidate.startsWith(term))best=Math.min(best,1);
          else if(tolerance && !/\d/.test(term+candidate) && Math.abs(candidate.length-term.length)<=tolerance){
            const edits=distance(candidate,term);
            if(edits<=tolerance)best=Math.min(best,edits*2);
          }
        }
        cost+=best;
      }
      score=Math.min(score,10+cost);
    }
    if(Number.isFinite(score))ranked.push({product,score});
  }
  return ranked.sort((a,b)=>a.score-b.score).map(entry=>entry.product);
}
