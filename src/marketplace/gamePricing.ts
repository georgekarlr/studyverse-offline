import type {PublicationMetadata} from './domain';

export type GamePricing = PublicationMetadata['pricing'];

/** Parse the seller's decimal text directly into centavos without float rounding. */
export function parsePesoPrice(text:string):number|null {
 const match=/^([0-9]+)(?:\.([0-9]{1,2}))?$/.exec(text.trim());
 if(!match)return null;
 const amount=Number(match[1]+(match[2]??'').padEnd(2,'0'));
 return Number.isSafeInteger(amount)&&amount>0?amount:null;
}

export function pesoInputValue(amountMinor:number):string {
 if(!Number.isSafeInteger(amountMinor)||amountMinor<=0)return '';
 const digits=String(amountMinor).padStart(3,'0');
 return digits.slice(0,-2)+'.'+digits.slice(-2);
}

export function pricingLabel(pricing:GamePricing):string {
 if(pricing.kind==='free')return 'Free';
 const [pesos,cents]=pesoInputValue(pricing.amountMinor).split('.');
 if(!pesos||pricing.currency!=='PHP')return 'Paid';
 return 'Paid · ₱'+Number(pesos).toLocaleString('en-PH')+'.'+cents;
}

export function normalizeGamePricing(pricing:GamePricing):GamePricing {
 if(pricing?.kind==='free')return {kind:'free'};
 if(pricing?.kind!=='paid'||pricing.currency!=='PHP'||!Number.isSafeInteger(pricing.amountMinor)||pricing.amountMinor<1)
  throw new Error('Enter a positive price in PHP with up to two decimal places.');
 return {kind:'paid',currency:'PHP',amountMinor:pricing.amountMinor};
}
