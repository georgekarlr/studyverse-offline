import {useSyncExternalStore} from 'react';
import {deviceFullscreenController} from './deviceFullscreenState';

export function useDeviceFullscreen() {
  const state = useSyncExternalStore(deviceFullscreenController.subscribe,deviceFullscreenController.getSnapshot,deviceFullscreenController.getSnapshot);
  return {...state,toggle:deviceFullscreenController.toggle};
}
