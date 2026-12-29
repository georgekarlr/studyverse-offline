// The asset broker and the SDK also run independently. Embed the same
// constant-time queue in each scope. Only unprotected entries are linked.
export const IDLE_LIST_SOURCE = String.raw`
  function idleList(){
    let first=null,last=null;
    function remove(item){
      if (item.previous) item.previous.next=item.next;
      else first=item.next;
      if (item.next) item.next.previous=item.previous;
      else last=item.previous;
      item.queue=item.next=item.previous=null;
    }
    function touch(item){
      if (item===last) return;
      item.queue?.remove(item);
      item.queue=list;
      item.previous=last;
      item.next=null;
      if (last) last.next=item;
      else first=item;
      last=item;
    }
    const list={get first(){return first;},touch,remove,clear(){first=last=null;}};
    return list;
  }
`;
