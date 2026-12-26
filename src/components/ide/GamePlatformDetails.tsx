import {Globe,Monitor,Smartphone} from 'lucide-react';
import {platformDetails,WEB_TARGET,type GameTargetPlatform} from '../../marketplace/gamePlatform';

export function GamePlatformBadge({target}:{target?:GameTargetPlatform}){
 if(!target)return null;
 return <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-indigo-500/10 px-2.5 py-1 text-xs font-semibold text-indigo-700 dark:text-indigo-200">
  <Globe size={14} aria-hidden="true"/><span className="sr-only">Platform </span>{platformDetails[target].label}
 </span>;
}

export function GamePlatformDetails(){
 const details=platformDetails[WEB_TARGET];
 return <section aria-label="Platform and operating systems" className="holo-card-subtle space-y-3 rounded-2xl p-4 text-sm">
  <div className="flex flex-wrap items-center justify-between gap-2">
   <h4 className="font-semibold">Platform &amp; OS</h4><GamePlatformBadge target={WEB_TARGET}/>
  </div>
  <p>Web is selected automatically. Players open your game in {details.player}.</p>
  <dl className="grid gap-3 sm:grid-cols-2">
   {([['Desktop',Monitor,details.desktop],['Mobile & tablet',Smartphone,details.mobile]] as const).map(([label,Icon,systems])=>
    <div key={label} className="space-y-1">
     <dt className="flex items-center gap-1.5 text-xs font-semibold"><Icon size={15} aria-hidden="true"/>{label}</dt>
     <dd className="text-xs leading-5 text-slate-600 dark:text-slate-300">{systems}</dd>
    </div>
   )}
  </dl>
  <p className="text-xs leading-5 text-slate-600 dark:text-slate-300">These are examples. Other operating systems can use compatible browsers. Graphics and controls depend on the device. Native builds are not available yet.</p>
 </section>;
}
