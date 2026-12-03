import { useEffect, useState, useSyncExternalStore } from 'react';
import {
  getPwaRegistrationState,
  subscribePwaRegistrationState,
} from '../pwa/pwaRegistration';

export function useOnlineStatus(): boolean {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return isOnline;
}

export function usePwaStatus() {
  return useSyncExternalStore(
    subscribePwaRegistrationState,
    getPwaRegistrationState,
    getPwaRegistrationState
  );
}
