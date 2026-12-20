import React, { createContext, useCallback, useContext, useRef, useState } from 'react';
import type { StudyPlatformSettings } from '../../engine/studyPlatform';

type PlatformState = {
  settings: StudyPlatformSettings;
  update: (patch: Partial<StudyPlatformSettings>) => void;
  read: () => StudyPlatformSettings;
};

const PlatformContext = createContext<PlatformState | null>(null);
export const useStudyPlatform = () => useContext(PlatformContext);

// Keep live changes above per-question sandboxes and repeat rounds. A stable
// reader lets checkpoint writers capture preferences without restarting a game.
export function StudyPlatformProvider({ initial, children }: {
  initial: StudyPlatformSettings;
  children: React.ReactNode;
}) {
  const [settings, setSettings] = useState(initial);
  const latest = useRef(initial);
  const read = useCallback(() => latest.current, []);
  const update = useCallback((patch: Partial<StudyPlatformSettings>) => {
    latest.current = { ...latest.current, ...patch };
    setSettings(latest.current);
  }, []);
  return <PlatformContext.Provider value={{ settings, update, read }}>
    {children}
  </PlatformContext.Provider>;
}
