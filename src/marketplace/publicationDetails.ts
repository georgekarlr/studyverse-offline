import {normalizeGamePricing} from './gamePricing';
import type {PublicationInput} from './api';

type Details=PublicationInput['metadata'];
function bounded(value:string,label:string,max:number,singleLine=false):string{
 const text=value.normalize('NFC').trim();
 if(!text||Array.from(text).length>max||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(text)||
    (singleLine&&/[\r\n\t]/.test(text)))throw new Error(label+' is required or exceeds its allowed format.');
 return text;
}
/** Mirror existing Worker video-link rules; no fetching arbitrary hosts. */
export function canonicalPublicationVideo(value:string):string{
 if(!value.trim()||value.length>500)throw new Error('Enter a valid YouTube gameplay video URL.');
 let url:URL;
 try{url=new URL(value.trim());}catch{throw new Error('Enter a valid YouTube gameplay video URL.');}
 if(url.protocol!=='https:'||url.username||url.password||url.port)throw new Error('Use an HTTPS YouTube video URL.');
 const host=['www.youtube.com','youtube.com','m.youtube.com','youtube-nocookie.com','www.youtube-nocookie.com'].includes(url.hostname);
 const short=['youtu.be','www.youtu.be'].includes(url.hostname);
 const path=url.pathname.split('/').filter(Boolean);
 let id:string|undefined;
 if(short&&path.length===1)id=path[0];
 else if(host&&path.length===1&&path[0]==='watch')id=url.searchParams.get('v')??undefined;
 else if(host&&path.length===2&&['embed','shorts','live'].includes(path[0]))id=path[1];
 if(!id||!/^[A-Za-z0-9_-]{11}$/.test(id))throw new Error('Choose an individual YouTube video.');
 return 'https://www.youtube.com/watch?v='+id;
}

/** Validate and normalize before freezing a durable network intent. The Worker
 * remains the authority. This prevents locally detectable invalid fields from
 * locking an otherwise editable preparation.
 */
export function normalizePublicationDetails(value:Details):Details{
 if(value.visibility!=='private'&&value.visibility!=='public')throw new Error('Choose a visibility.');
 const pricing=normalizeGamePricing(value.pricing);
 if(pricing.kind==='paid'&&value.visibility!=='private')throw new Error('Choose Only me for a paid game while checkout is unavailable.');
 return {...normalizeListingFields(value),visibility:value.visibility,pricing,
  versionLabel:bounded(value.versionLabel,'Version',80,true),releaseNotes:bounded(value.releaseNotes,'Release notes',6000)};
}

export function normalizeListingFields(value:Pick<Details,'title'|'description'|'tags'|'youtubeUrl'>){
 if(value.tags.length<1||value.tags.length>12)throw new Error('Enter 1 to 12 tags.');
 const tags=value.tags.map(t=>bounded(t,'Tag',40,true));
 if(new Set(tags.map(t=>t.toLowerCase())).size!==tags.length)throw new Error('Tags must be unique.');
 return {title:bounded(value.title,'Title',120,true),description:bounded(value.description,'Description',12000),
  tags,youtubeUrl:canonicalPublicationVideo(value.youtubeUrl)};
}
