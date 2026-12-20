import React from 'react';
import {useStudyPlatform} from '../player/StudyPlatform';
import {Clock,Menu} from 'lucide-react';
import {formatRemainingTime} from '../../engine/studySessionHelpers';

interface Props {
  label:string;
  description:string;
  itemNumber?:number;
  total?:number;
  remainingSeconds?:number;
  onOpen:()=>void;
}

/** Shared compact trigger. Each host owns its own dialog and pause policy. */
export function FloatingGameMenu({label,description,itemNumber,total,remainingSeconds,onOpen}:Props){
  const settings=useStudyPlatform()?.settings;
  return <button type="button" className="immersive-game-menu" data-side={settings?.menuSide} aria-label={label+'. '+description} onClick={onOpen}>
    <Menu size={19} aria-hidden="true"/>
    {settings?.showProgress!==false&&itemNumber!==undefined&&total!==undefined&&<span aria-hidden="true" className="tabular-nums">{itemNumber}/{total}</span>}
    {remainingSeconds!==undefined&&<span aria-hidden="true" className="tabular-nums flex items-center gap-1"><Clock size={12}/>{formatRemainingTime(remainingSeconds)}</span>}
  </button>;
}
