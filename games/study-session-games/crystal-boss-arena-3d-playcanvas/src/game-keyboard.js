import {Keyboard} from 'playcanvas';

// Forward the original event synchronously so each game can respect focus,
// native button activation, modifier keys and its own action bindings.
export function bindKeyboard(signal,down,up,target=window){
  const keyboard=new Keyboard(target);
  keyboard.on('keydown',input=>down(input.event));
  if(up)keyboard.on('keyup',input=>up(input.event));
  function dispose(){
    keyboard.off();
    keyboard.detach();
    signal?.removeEventListener('abort',dispose);
  }
  if(signal?.aborted)dispose();
  else signal?.addEventListener('abort',dispose,{once:true});
  return dispose;
}
