import React, { createContext, useCallback, useContext, useRef, useState } from 'react';
import { gamePreferences, type GamePreferences, type StudyPlatformSettings } from '../../engine/studyPlatform';

type PlatformState = {
  owner: string;
  settings: StudyPlatformSettings;
  update: (id: string, preferences: GamePreferences) => void;
  read: () => StudyPlatformSettings;
};

const PlatformContext = createContext<PlatformState | null>(null);
export const useStudyPlatform = () => useContext(PlatformContext);

// Keep live changes above per-question sandboxes and repeat rounds. A stable
// reader lets checkpoint writers capture preferences without restarting a game.
export function StudyPlatformProvider({ owner, initial, children }: {
  owner: string;
  initial: StudyPlatformSettings;
  children: React.ReactNode;
}) {
  const [settings, setSettings] = useState(initial);
  const latest = useRef(initial);
  const read = useCallback(() => latest.current, []);
  const update = useCallback((id: string, preferences: GamePreferences) => {
    const games = (latest.current.games ?? []).filter(game => game.id !== id);
    games.push({id, preferences: gamePreferences(preferences)});
    latest.current = { ...latest.current, games };
    setSettings(latest.current);
  }, []);
  return <PlatformContext.Provider value={{ owner, settings, update, read }}>
    {children}
  </PlatformContext.Provider>;
}
