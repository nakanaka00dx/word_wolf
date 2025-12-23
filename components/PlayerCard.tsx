
import React from 'react';
import { Player, Role } from '../types';
import { ROLE_LABELS } from '../constants';

interface PlayerCardProps {
  player: Player;
  isUser: boolean;
  showRole?: boolean;
  onSelect?: (playerId: string) => void;
  disabled?: boolean;
}

const PlayerCard: React.FC<PlayerCardProps> = ({ player, isUser, showRole, onSelect, disabled }) => {
  return (
    <div 
      onClick={() => !disabled && onSelect?.(player.id)}
      className={`relative p-4 rounded-xl border-2 transition-all duration-300 flex flex-col items-center gap-2 group
        ${!player.isAlive ? 'opacity-50 grayscale bg-slate-900 border-slate-800' : 'bg-slate-800 border-slate-700 hover:border-indigo-500 cursor-pointer'}
        ${isUser ? 'ring-2 ring-indigo-400' : ''}
        ${disabled ? 'cursor-not-allowed opacity-80' : ''}
      `}
    >
      <div className="relative">
        <img 
          src={player.avatar} 
          alt={player.name} 
          className="w-16 h-16 rounded-full object-cover border-2 border-slate-600 group-hover:border-indigo-400"
        />
        {!player.isAlive && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/60 rounded-full">
            <span className="text-red-500 font-bold text-sm">死亡</span>
          </div>
        )}
      </div>
      
      <div className="text-center">
        <h3 className="font-bold text-slate-100 truncate w-24">{player.name}</h3>
        {isUser && <span className="text-[10px] text-indigo-400 font-semibold tracking-wider">あなた</span>}
        {showRole && (
          <p className={`text-xs font-bold ${player.role === Role.WEREWOLF ? 'text-red-400' : 'text-emerald-400'}`}>
            {ROLE_LABELS[player.role]}
          </p>
        )}
      </div>
    </div>
  );
};

export default PlayerCard;
