// The asset broker and the SDK also run independently. Embed the same
// constant-time queue in each scope. Only unprotected entries are linked.
export const idleListSource = (measureBytes:boolean) => String.raw`
  function idleList(){
    let first=null,last=null;
    ${measureBytes ? 'let bytes=0;' : ''}
    function remove(item){
      ${measureBytes ? 'bytes-=item.byteLength;' : ''}
      if (item.previous) item.previous.next=item.next;
      else first=item.next;
      if (item.next) item.next.previous=item.previous;
      else last=item.previous;
      item.queue=item.next=item.previous=null;
    }
    function touch(item){
      if (item===last) return;
      item.queue?.remove(item);
      ${measureBytes ? 'bytes+=item.byteLength;' : ''}
      item.queue=list;
      item.previous=last;
      item.next=null;
      if (last) last.next=item;
      else first=item;
      last=item;
    }
    const list={get first(){return first;},${measureBytes ? 'get bytes(){return bytes;},' : ''}
      touch,remove,clear(){first=last=null;${measureBytes ? 'bytes=0;' : ''}}};
    return list;
  }
`;
