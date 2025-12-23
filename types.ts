
export enum Role {
  VILLAGER = 'VILLAGER',
  WEREWOLF = 'WEREWOLF',
  SEER = 'SEER',
  BODYGUARD = 'BODYGUARD',
  MADMAN = 'MADMAN'
}

export enum Phase {
  SETUP = 'SETUP',
  ROLE_REVEAL = 'ROLE_REVEAL',
  NIGHT_START = 'NIGHT_START',
  NIGHT_ACTION = 'NIGHT_ACTION',
  DAY_DISCUSSION = 'DAY_DISCUSSION',
  DAY_VOTING = 'DAY_VOTING',
  GAME_OVER = 'GAME_OVER'
}

export interface Player {
  id: string;
  name: string;
  role: Role;
  isAI: boolean;
  isAlive: boolean;
  avatar: string;
  personality?: string;
}

export interface GameMessage {
  sender: string;
  content: string;
  type: 'narration' | 'chat' | 'system' | 'action';
  isPrivate?: boolean; // If true, only the user sees this in the UI
}

export interface GameState {
  players: Player[];
  messages: GameMessage[];
  currentPhase: Phase;
  dayCount: number;
  winner: 'VILLAGERS' | 'WEREWOLVES' | null;
  logs: string[];
}
