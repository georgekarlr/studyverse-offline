import type {BinaryWorkBudget} from './binary-validation-budget.ts';

/** Before JSON.parse, bound nesting and lexical value/key tokens without
 * allocating a parsed tree. JSON.parse remains the grammar authority. */
export function parseBudgetedJson(text:string,budget:BinaryWorkBudget,maxEntries=250000):unknown{
 let depth=0,entries=0;
 function token(){
  if(++entries>maxEntries)throw new Error('JSON token budget exceeded.');
  budget.charge('jsonEntries',1);
 }
 for(let at=0;at<text.length;){
  const c=text[at++];
  if(c===' '||c==='\t'||c==='\n'||c==='\r'||c===','||c===':')continue;
  if(c==='{'||c==='['){
   token();
   if(++depth>65)throw new Error('JSON nesting budget exceeded.');
  }else if(c==='}'||c===']'){
   if(--depth<0)throw new Error('Invalid JSON nesting.');
  }else if(c==='"'){
   token();let closed=false;
   while(at<text.length){
    const ch=text[at++];
    if(ch==='\\'){if(at>=text.length)break;at++;}
    else if(ch==='"'){closed=true;break;}
   }
   if(!closed)throw new Error('Invalid JSON string.');
  }else{
   token();
   // Scan primitive tokens once; syntax and numeric grammar are checked
   // by JSON.parse. Delimiters are not swallowed into the primitive.
   while(at<text.length&&!/[\s,:\[\]{}"]/.test(text[at]))at++;
  }
 }
 if(depth!==0)throw new Error('Invalid JSON nesting.');
 return JSON.parse(text);
}
