// Same-origin callback supports an opener and a state-scoped BroadcastChannel.
export function onRequestGet(){
  const nonce=crypto.randomUUID().replace(/-/g,'');
  const script=`
    const params=new URLSearchParams(location.search);
    const state=params.get('state'),code=params.get('code'),error=params.get('error');
    history.replaceState(null,'',location.pathname);
    const status=document.getElementById('status');
    if(!state||state.length>8192){status.textContent='Missing authorization state. Return to StudyVerse and request access again.';}
    else{
      const payload={type:'STUDYVERSE_GITHUB_IMPORT',state,code,error};
      let channel,interval,timeout,finished=false;
      function finish(ok){
        if(finished)return;finished=true;clearInterval(interval);clearTimeout(timeout);
        status.textContent=ok?'GitHub permission confirmed. Return to StudyVerse.':'Authorization was not completed. Return to StudyVerse to see the error and retry.';
        channel?.close();
        if(ok){try{window.close();}catch{}}
      }
      function receive(message){if(message?.type==='STUDYVERSE_GITHUB_RESULT'&&message.state===state&&typeof message.ok==='boolean')finish(message.ok);}
      window.addEventListener('message',event=>{if(event.origin===location.origin&&event.source===window.opener)receive(event.data);});
      if(typeof BroadcastChannel!=='undefined'){try{channel=new BroadcastChannel('studyverse-github-auth:'+state);channel.onmessage=event=>receive(event.data);}catch{}}
      function send(){if(finished)return;try{channel?.postMessage(payload);}catch{}try{window.opener?.postMessage(payload,location.origin);}catch{}}
      status.textContent=error||!code?'GitHub did not grant access. Return to StudyVerse for details.':'Waiting for StudyVerse to verify GitHub permission. Keep this window open.';
      send();interval=setInterval(send,1000);timeout=setTimeout(()=>finish(false),120000);
    }
  `;
  const html='<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>GitHub authorization</title><main><h1>StudyVerse GitHub authorization</h1><p id="status" role="status">Returning authorization to StudyVerse…</p><p>You can close this window and return to the original application if authorization fails.</p></main><script nonce="'+nonce+'">'+script+'</script></html>';
  return new Response(html,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; script-src 'nonce-"+nonce+"'; base-uri 'none'; frame-ancestors 'none'",'X-Content-Type-Options':'nosniff'}});
}
