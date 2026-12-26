import {createContext, useContext} from 'react';

// Only set after the workspace navigation guard has accepted the transition.
// The library consumes it after selecting Owned Games and loading its cards.
export interface GameUpdateFocus {
  publicationId: string;
  complete: () => void;
}
export const GameUpdateContext = createContext<GameUpdateFocus | null>(null);
export const useGameUpdateFocus = () => useContext(GameUpdateContext);
