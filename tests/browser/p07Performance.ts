// Synthetic software-browser observations, not device capacity or GPU FPS.
// Keep metrics independent of application/runtime code and of pass criteria.
export type TimingSample={framework:string;format:'source'|'compiled';operation:string;ms:number};
export class AdventurePerformanceProbe{
  private samples:TimingSample[]=[];
  private sizes:Array<{framework:string;artifactBytes:number}>=[];
  private libraryBytes=0;
  record(framework:string,format:TimingSample['format'],operation:string,start:number,end=performance.now()){
    const ms=end-start;
    if(!Number.isFinite(ms)||ms<0)throw Error('Invalid timing observation: '+operation);
    this.samples.push({framework,format,operation,ms:Math.round(ms*100)/100});
  }
  artifact(framework:string,html:string){this.sizes.push({framework,artifactBytes:new TextEncoder().encode(html).byteLength});}
  backup(raw:string){this.libraryBytes=new TextEncoder().encode(raw).byteLength;}
  report(){
    const groups=new Map<string,number[]>();
    for(const s of this.samples){const k=[s.framework,s.format,s.operation].join('/');const g=groups.get(k)??[];g.push(s.ms);groups.set(k,g);}
    const timings=[...groups].map(([key,values])=>{
      const a=[...values].sort((x,y)=>x-y),mid=Math.floor(a.length/2);
      return {key,n:a.length,medianMs:a.length%2?a[mid]:Math.round((a[mid-1]+a[mid])*50)/100,worstMs:a[a.length-1],samplesMs:a};
    });
    return {scope:'disposable Chromium, 390x540 viewport, seven canonical items, growing synthetic IndexedDB library; first mount plus interrupted-delivery and Continue mounts; frame polling excluded from startup via onStarted callback',sizes:this.sizes,libraryBytes:this.libraryBytes,timings};
  }
}
