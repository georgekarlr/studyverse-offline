import {useId} from 'react';
import type {PublicationMetadata} from '../../marketplace/domain';
import {parsePesoPrice,pesoInputValue,type GamePricing} from '../../marketplace/gamePricing';

type Listing=Pick<PublicationMetadata,'pricing'|'visibility'>;
type Props={
 value:Listing;
 onChange:(value:Listing)=>void;
 field:string;
};

export function GamePricingFields({value,onChange,field}:Props){
 const {pricing,visibility}=value;
 const changePrice=(next:GamePricing)=>onChange({pricing:next,visibility:next.kind==='paid'?'private':visibility});
 const group=useId();
 const paid=pricing.kind==='paid';
 return <fieldset className="space-y-2">
  <legend className="text-xs font-medium">Pricing</legend>
  <div className="grid grid-cols-2 gap-2">
   {(['free','paid'] as const).map(kind=><label key={kind} className={'flex min-h-11 items-center gap-2 rounded-xl border px-3 text-sm font-medium '+(pricing.kind===kind
    ?'border-indigo-500 bg-indigo-500/10 dark:border-indigo-400':'border-slate-300 dark:border-slate-700')}>
    <input type="radio" className="accent-indigo-600" name={group} value={kind} checked={pricing.kind===kind}
     onChange={()=>changePrice(kind==='free'?{kind:'free'}:{kind:'paid',currency:'PHP',amountMinor:0})}/>
    {kind==='free'?'Free':'Paid'}
   </label>)}
  </div>
  {paid&&<div className="space-y-1">
   <label className="block text-xs font-medium">Price (PHP)
    <input type="text" inputMode="decimal" autoComplete="off" required placeholder="99.00" className={field}
     aria-describedby={group+'-hint'} defaultValue={pesoInputValue(pricing.amountMinor)}
     onChange={event=>{
      const amountMinor=parsePesoPrice(event.currentTarget.value);
      event.currentTarget.setCustomValidity(amountMinor===null?'Enter a positive PHP price with up to two decimal places.':'');
      changePrice({kind:'paid',currency:'PHP',amountMinor:amountMinor??0});
     }}/>
   </label>
   <p id={group+'-hint'} className="text-xs">Enter at least ₱0.01 with up to two decimal places.</p>
  </div>}
  <label className="block text-xs font-medium">Visibility
   <select className={field} disabled={paid} value={visibility}
    onChange={event=>onChange({pricing,visibility:event.target.value==='public'?'public':'private'})}>
    <option value="private">Only me</option><option value="public">Public</option>
   </select>
  </label>
  <p role="status" className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
   {paid?'Paid games are private while checkout is unavailable. If this game is public, saving will remove it from the marketplace. Existing players keep access.'
    :visibility==='public'?'Members can get this game for free in Marketplace → Offline Games.':'Only me keeps your game out of the public marketplace.'}
  </p>
 </fieldset>;
}
