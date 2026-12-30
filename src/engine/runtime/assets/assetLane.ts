interface Options {signal?:AbortSignal; priority?:string}
interface Context {background?:boolean; pump?:(()=>void)|null}
interface Capacity {
  check(signal?:AbortSignal):void;
  background(opts?:Options):boolean;
  contexts:WeakMap<AbortSignal,Context>;
  cleanup:Set<()=>void>;
  parallelism():number;
  budget():number;
}
interface Job {
  opts?:Options;
  bytes:number;
  run():unknown;
  resolve(value:unknown):void;
  reject(reason:unknown):void;
  detach():void;
}

// One bounded lane owns the reservation from the start of a read to the
// end of its decode. Jobs keep metadata only until a slot becomes available.
export function assetLane(capacity:Capacity,maxQueued=16,parallel=false) {
  const waiting:Job[]=[];
  let active=0,reserved=0,closed=false;
  function start(job:Job) {
    job.detach();
    active++;
    reserved+=job.bytes;
    Promise.resolve().then(()=>{
      capacity.check(job.opts?.signal);
      return job.run();
    }).then(job.resolve,job.reject).finally(()=>{
      active--;
      reserved-=job.bytes;
      pump();
    });
  }
  function pump() {
    if (closed || !waiting.length) return;
    const limit=parallel ? capacity.parallelism() : 1;
    while (active<limit && waiting.length) {
      const index=Math.max(0,waiting.findIndex(job=>!capacity.background(job.opts)));
      const job=waiting[index];
      // Always allow one oversized bitmap to run on its own.
      if (active && (reserved+job.bytes>capacity.budget() ||
          (capacity.background(job.opts) && active>=limit/2))) break;
      waiting.splice(index,1);
      start(job);
    }
  }
  capacity.cleanup.add(()=>{
    closed=true;
    for (const job of waiting.splice(0)) {
      job.detach();
      job.reject(Error('Asset runtime disposed.'));
    }
  });
  function enqueue<T>(opts:Options|undefined,run:()=>T|Promise<T>,bytes=0):Promise<T> {
    return new Promise((resolve,reject)=>{
      const signal=opts?.signal;
      capacity.check(signal);
      if (closed) throw Error('Asset runtime disposed.');
      if (waiting.length>=maxQueued) {
        // Only displace unstarted work. A second caller may have promoted
        // the original prefetch, so check its current priority.
        let index=capacity.background(opts) ? -1 : waiting.length-1;
        while (index>=0 && !capacity.background(waiting[index].opts)) index--;
        if (index<0) throw Error('Too many pending loads. Load the scene in stages.');
        const [optional]=waiting.splice(index,1);
        optional.detach();
        optional.reject(Error('Background load displaced by a required asset.'));
      }
      const work=signal && capacity.contexts.get(signal);
      if (work?.background) work.pump=pump;
      const job:Job={opts,run,bytes,resolve,reject,detach(){
        if (work?.pump===pump) work.pump=null;
        signal?.removeEventListener('abort',cancel);
      }};
      function cancel() {
        const index=waiting.indexOf(job);
        if (index<0) return;
        waiting.splice(index,1);
        job.detach();
        reject(Error('Asset loading stopped.'));
        pump();
      }
      waiting.push(job);
      signal?.addEventListener('abort',cancel,{once:true});
      pump();
    });
  }
  enqueue.queued=()=>waiting.length;
  enqueue.active=()=>active;
  return enqueue;
}
