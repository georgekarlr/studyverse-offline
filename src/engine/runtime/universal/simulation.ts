// These functions are also serialized into isolated guest modules. Keep
// them self-contained so that no module bindings cross the sandbox.
export function createFixedStep(stepFn:(dt:number)=>void,
  options?:{fixedDt?:number;maxSubSteps?:number;maxFrameDt?:number}) {
  if (typeof stepFn!=='function') throw Error('createFixedStep requires a step callback.');
  const fixedDt=Math.max(1/240,Math.min(0.1,Number(options?.fixedDt)||1/60));
  const maxSubSteps=Math.max(1,Math.min(12,Math.floor(Number(options?.maxSubSteps)||4)));
  const maxFrameDt=Math.max(fixedDt,Math.min(0.25,Number(options?.maxFrameDt)||0.1));
  // Repeated subtraction can leave a whole step a few machine epsilons short.
  const boundary=fixedDt-Number.EPSILON*8;
  let accumulator=0;
  return Object.freeze({
    fixedDt,
    update(dt:number) {
      accumulator+=Math.max(0,Math.min(maxFrameDt,Number(dt)||0));
      let steps=0;
      while (accumulator>=boundary && steps<maxSubSteps) {
        stepFn(fixedDt);
        accumulator-=fixedDt;
        steps++;
      }
      if (steps>=maxSubSteps && accumulator>=fixedDt) accumulator%=fixedDt;
      if (accumulator<0 || accumulator>=boundary) accumulator=0;
      return steps;
    },
    reset(){accumulator=0;},
    getAlpha(){return accumulator/fixedDt;},
  });
}

export function createSettings(defaults:Record<string,unknown>,
  normalizers?:Record<string,(value:unknown,fallback:unknown)=>unknown>) {
  const base={...defaults};
  const listeners=new Set<(state:Record<string,unknown>)=>void>();
  let current:Record<string,unknown>;
  const settings={
    get(){return {...current};},
    update(patch:Record<string,unknown>){
      const source={...current,...patch};
      const values:Record<string,unknown>={};
      for (const k of Object.keys(base)) {
        const value=Object.hasOwn(source,k) ? source[k] : base[k];
        const normalize=normalizers?.[k];
        if (typeof normalize==='function') values[k]=normalize(value,base[k]);
        else if (typeof base[k]==='number') {
          const number=Number(value);
          values[k]=Number.isFinite(number) ? number : base[k];
        } else if (typeof base[k]==='boolean') values[k]=Boolean(value);
        else values[k]=value===undefined ? base[k] : value;
      }
      current=values;
      const snapshot=settings.get();
      for (const listener of [...listeners]) listener(snapshot);
      return settings.get();
    },
    reset(){return settings.update(base);},
    subscribe(listener:(state:Record<string,unknown>)=>void) {
      if (typeof listener!=='function') throw Error('Settings subscriber must be a function.');
      listeners.add(listener);
      listener(settings.get());
      return ()=>{listeners.delete(listener);};
    }
  };
  settings.reset();
  return Object.freeze(settings);
}
