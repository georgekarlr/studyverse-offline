import {createContext,useContext,useEffect,useState} from 'react';
import {validId,type PublishedApi,type StudyItem} from './published-api';
import {safePrivateStorageUrl} from './private-storage-url';

export const MediaApi=createContext<PublishedApi|null>(null);

function Asset({id,image,alt}:{id:string;image:boolean;alt:string}){
  const api=useContext(MediaApi);
  const [url,setUrl]=useState<string|null>();
  const [attempt,setAttempt]=useState(0);
  useEffect(()=>{
    let live=true;
    setUrl(undefined);
    api?.asset(id,image?'preview':'download').then(result=>{
      if(live)setUrl(safePrivateStorageUrl(image?result.preview_url:result.download_url));
    }).catch(()=>{if(live)setUrl(null)});
    return ()=>{live=false};
  },[api,id,image,attempt]);
  if(url===undefined)return <span role="status">Loading attachment…</span>;
  if(!url)return <button type="button" className="sv-btn sv-btn-secondary"
    onClick={event=>{event.stopPropagation();setAttempt(n=>n+1)}}>Retry attachment</button>;
  return image?<img src={url} referrerPolicy="no-referrer" className="mx-auto max-h-96 max-w-full rounded-xl object-contain"
    alt={alt} onError={()=>setUrl(null)}/>:<a className="sv-btn sv-btn-secondary" href={url} target="_blank" rel="noopener noreferrer">Open attachment</a>;
}
export function StudyItemImage({assetId,alt}:{assetId:unknown;alt:unknown}){
  return validId(assetId)?<Asset key={assetId} id={assetId} image alt={typeof alt==='string'&&alt.trim()?alt:'Study illustration'}/>:null;
}

export function StudyMediaActivity({item,onResponseChange,disabled,userResponse}:{
  item:StudyItem;onResponseChange:(answer:unknown)=>void;disabled?:boolean;userResponse?:unknown
}){
  const {content}=item;
  const video=typeof content.video_id==='string'&&/^[\w-]{11}$/.test(content.video_id)
    ?'https://www.youtube.com/watch?v='+content.video_id:null;
  const url=video??content.url??content.watch_url??content.youtube_url;
  const id=content.asset_id;
  const label=typeof content.label==='string'?content.label:'Study resource';
  return <div className="space-y-4">
    <h2>{label}</h2>
    {validId(id)?<Asset id={id} image={item.item_type==='diagram'} alt={label}/>:
      typeof url==='string'&&!studyExternalFileLinkIssues(url).length?
      <a className="sv-btn sv-btn-secondary" href={url} target="_blank" rel="noopener noreferrer">Open resource</a>:
      <p>Resource unavailable</p>}
    <div><button className="sv-btn sv-btn-secondary" aria-pressed={!!userResponse} disabled={disabled}
      onClick={()=>onResponseChange(userResponse?null:{completed:true})}>{userResponse?'Reviewed':'Mark reviewed'}</button></div>
  </div>;
}

/** Match the Worker's public HTTPS external-file metadata policy before
 * autosave. This never fetches or follows a URL: links remain untrusted
 * metadata, and the Worker is the final authority.
 */
export function studyExternalFileLinkIssues(input:unknown):string[]{
 if(typeof input!=='string'||input.length<12||input.length>2048||
    input!==input.trim()||/[\u0000-\u001f\u007f]/.test(input))
  return ['Provide a complete HTTPS file link (up to 2,048 characters).'];
 let url:URL;
 try{url=new URL(input)}
 catch{return ['Provide a valid HTTPS file link.']}
 if(url.protocol!=='https:'||url.username||url.password||url.port)
  return ['Use HTTPS without credentials or a custom port.'];
 const host=url.hostname.toLowerCase().replace(/\.$/,'');
 if(!host.includes('.')||host.startsWith('[')||host.includes(':')||
    /^\d+\.\d+\.\d+\.\d+$/.test(host)||
    /(^|\.)(localhost|local|internal|test|invalid|lan)$/.test(host)||
    host==='0.0.0.0'||host.endsWith('.home.arpa')||host.endsWith('.onion'))
  return ['Use a public HTTPS file link; local, private and IP-based addresses are not supported.'];
 if(input.includes('\\'))return ['Remove backslashes from the file link.'];
 return [];
}
