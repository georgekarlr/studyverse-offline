/** Decorative CSS-based dimensional sphere; contains no interaction or remote media. */
export function HoloOrb({variant='consumer'}:{variant?:'consumer'|'creator'}){
 return <div className={'holo-orb-scene holo-orb-scene--'+variant} aria-hidden="true">
  <div className="holo-orb-shadow"/><div className="holo-orb-halo"/>
  <div className="holo-orb-ring holo-orb-ring--outer"/>
  <div className="holo-orb-ring holo-orb-ring--tilted"/>
  <div className="holo-orb-core"><div className="holo-orb-core-glint"/><div className="holo-orb-inner"/></div>
  <div className="holo-orb-satellite holo-orb-satellite--one"/>
  <div className="holo-orb-satellite holo-orb-satellite--two"/>
  <div className="holo-orb-satellite holo-orb-satellite--three"/>
 </div>;
}
