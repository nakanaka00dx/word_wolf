
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Player, Role, Phase, GameState, GameMessage } from './types';
import { INITIAL_PLAYER_COUNT, AI_NAMES, PERSONALITIES, ROLE_LABELS, ROLE_DESCRIPTIONS } from './constants';
import { geminiService } from './services/geminiService';
import SetupScreen from './components/SetupScreen';
import PlayerCard from './components/PlayerCard';

const App: React.FC = () => {
  const [gameState, setGameState] = useState<GameState | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [selectedTargetId, setSelectedTargetId] = useState<string | null>(null);
  const [chatInput, setChatInput] = useState('');
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTo({
        top: scrollRef.current.scrollHeight,
        behavior: 'smooth'
      });
    }
  }, [gameState?.messages]);

  const addMessage = (sender: string, content: string, type: GameMessage['type'], isPrivate: boolean = false) => {
    setGameState(prev => {
      if (!prev) return null;
      return {
        ...prev,
        messages: [...prev.messages, { sender, content, type, isPrivate }]
      };
    });
  };

  const handleStartGame = async (userName: string) => {
    setIsProcessing(true);
    
    const roles = [
      Role.WEREWOLF, Role.WEREWOLF, 
      Role.SEER, Role.BODYGUARD, 
      Role.VILLAGER, Role.VILLAGER, Role.VILLAGER, Role.VILLAGER
    ].sort(() => Math.random() - 0.5);

    const players: Player[] = roles.map((role, i) => {
      const isUser = i === 0;
      return {
        id: `p-${i}`,
        name: isUser ? userName : AI_NAMES[i - 1],
        role: role,
        isAI: !isUser,
        isAlive: true,
        avatar: `https://picsum.photos/seed/${isUser ? userName : AI_NAMES[i - 1]}/100/100`,
        personality: isUser ? undefined : PERSONALITIES[Math.floor(Math.random() * PERSONALITIES.length)]
      };
    });

    const initialNarration = "静かな村に、一抹の不穏な影が落ちました。人狼の伝説が今、現実になろうとしています。";
    const initialMessage = await geminiService.generateNarration(initialNarration);

    setGameState({
      players,
      messages: [{ sender: "ナレーター", content: initialMessage, type: 'narration' }],
      currentPhase: Phase.ROLE_REVEAL,
      dayCount: 1,
      winner: null,
      logs: []
    });
    
    setIsProcessing(false);
  };

  const handleSendMessage = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!gameState || !chatInput.trim() || isProcessing) return;

    const user = gameState.players.find(p => !p.isAI)!;
    const messageContent = chatInput.trim();
    setChatInput('');
    
    addMessage(user.name, messageContent, 'chat');
    setIsProcessing(true);

    try {
      const reactions = await geminiService.generateDiscussion(gameState, messageContent);
      reactions.forEach(r => {
        const sender = gameState.players.find(p => p.id === r.senderId)?.name || "NPC";
        addMessage(sender, r.content, 'chat');
      });
    } catch (error) {
      console.error("Failed to get AI reaction", error);
    } finally {
      setIsProcessing(false);
    }
  };

  const nextPhase = useCallback(async () => {
    if (!gameState || isProcessing) return;
    setIsProcessing(true);

    const { currentPhase, players } = gameState;
    const user = players.find(p => !p.isAI)!;

    try {
      if (currentPhase === Phase.ROLE_REVEAL) {
        setGameState(prev => ({ ...prev!, currentPhase: Phase.NIGHT_START }));
        const narration = await geminiService.generateNarration("太陽が沈み、恐ろしい夜が始まります。人狼たちは獲物を求め、役職を持つ者たちは闇の中で動き出します。");
        addMessage("ナレーター", narration, 'narration');
        setGameState(prev => ({ ...prev!, currentPhase: Phase.NIGHT_ACTION }));
        setIsProcessing(false);
        return;
      } 
      else if (currentPhase === Phase.NIGHT_ACTION) {
        const aiActions = await geminiService.decideNightActions(gameState);
        
        let killTargetId = aiActions.targetId;
        let guardTargetId = aiActions.guardTargetId;
        let seerTargetId = aiActions.seerTargetId;

        if (user.isAlive) {
          if (user.role === Role.WEREWOLF) killTargetId = selectedTargetId || killTargetId;
          if (user.role === Role.BODYGUARD) guardTargetId = selectedTargetId || guardTargetId;
          if (user.role === Role.SEER) seerTargetId = selectedTargetId || seerTargetId;
        }

        if (user.isAlive && user.role === Role.SEER && seerTargetId) {
          const target = players.find(p => p.id === seerTargetId);
          const isWolf = target?.role === Role.WEREWOLF;
          addMessage("システム", `占い結果: ${target?.name}は「${isWolf ? '人狼' : '人間'}」でした。`, 'system', true);
        }

        const isProtected = killTargetId && killTargetId === guardTargetId;
        const killedPlayer = isProtected ? null : players.find(p => p.id === killTargetId);
        
        let killedName = "昨夜は誰も殺されませんでした。";
        if (killedPlayer) {
          killedName = `${killedPlayer.name}が翌朝、無残な姿で発見されました。`;
          setGameState(prev => ({
            ...prev!,
            players: prev!.players.map(p => p.id === killedPlayer.id ? { ...p, isAlive: false } : p)
          }));
        }

        const narration = await geminiService.generateNarration(`朝が来ました。${killedName}`);
        addMessage("ナレーター", narration, 'narration');
        
        setGameState(prev => ({ ...prev!, currentPhase: Phase.DAY_DISCUSSION }));

        setTimeout(async () => {
          const comments = await geminiService.generateDiscussion(gameState);
          comments.forEach(c => {
            const sender = players.find(p => p.id === c.senderId)?.name || "NPC";
            addMessage(sender, c.content, 'chat');
          });
          setIsProcessing(false);
        }, 800);
        return; 
      }
      else if (currentPhase === Phase.DAY_DISCUSSION) {
        setGameState(prev => ({ ...prev!, currentPhase: Phase.DAY_VOTING }));
      }
      else if (currentPhase === Phase.DAY_VOTING) {
        const npcVotes = await geminiService.decideVotes(gameState);
        const votes: Record<string, number> = {};
        
        Object.values(npcVotes).forEach(targetId => {
          votes[targetId] = (votes[targetId] || 0) + 1;
        });

        if (selectedTargetId) {
          votes[selectedTargetId] = (votes[selectedTargetId] || 0) + 1;
        }

        let maxVotes = 0;
        let votedOutId: string | null = null;
        Object.entries(votes).forEach(([id, count]) => {
          if (count > maxVotes) {
            maxVotes = count;
            votedOutId = id;
          }
        });

        const votedOutPlayer = players.find(p => p.id === votedOutId);
        if (votedOutPlayer) {
          addMessage("ナレーター", `${votedOutPlayer.name}が村人の投票により処刑されました。`, 'narration');
          setGameState(prev => ({
            ...prev!,
            players: prev!.players.map(p => p.id === votedOutPlayer.id ? { ...p, isAlive: false } : p)
          }));
        } else {
          addMessage("ナレーター", "投票が割れ、処刑は行われませんでした。", 'narration');
        }

        setGameState(prev => {
          const alive = prev!.players.filter(p => p.isAlive);
          const wolvesAlive = alive.filter(p => p.role === Role.WEREWOLF).length;
          const humansAlive = alive.length - wolvesAlive;

          if (wolvesAlive === 0) {
            return { ...prev!, currentPhase: Phase.GAME_OVER, winner: 'VILLAGERS' };
          } else if (wolvesAlive >= humansAlive) {
            return { ...prev!, currentPhase: Phase.GAME_OVER, winner: 'WEREWOLVES' };
          }
          return { ...prev!, dayCount: prev!.dayCount + 1, currentPhase: Phase.ROLE_REVEAL };
        });
      }
    } catch (error) {
      console.error("Game loop error", error);
    } finally {
      setIsProcessing(false);
      setSelectedTargetId(null);
    }
  }, [gameState, isProcessing, selectedTargetId]);

  if (!gameState) {
    return <SetupScreen onStart={handleStartGame} />;
  }

  const user = gameState.players.find(p => !p.isAI)!;
  const isUserAlive = user.isAlive;
  const otherWerewolf = user.role === Role.WEREWOLF 
    ? gameState.players.find(p => p.role === Role.WEREWOLF && p.id !== user.id)
    : null;

  const showTargetSelection = isUserAlive && (gameState.currentPhase === Phase.NIGHT_ACTION || gameState.currentPhase === Phase.DAY_VOTING);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans">
      <header className="px-6 py-4 bg-slate-900/80 backdrop-blur-md border-b border-slate-800 flex justify-between items-center sticky top-0 z-40">
        <div className="flex items-center gap-6">
          <h1 className="text-2xl font-serif font-bold text-indigo-400 tracking-tight">人狼村の影</h1>
          <div className="flex items-center gap-3">
            <span className="px-3 py-1 bg-slate-800 rounded-full text-xs font-bold text-slate-300">DAY {gameState.dayCount}</span>
            <span className="text-xs font-medium text-slate-500 uppercase tracking-widest">{gameState.currentPhase}</span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex -space-x-2">
            {gameState.players.filter(p => p.isAlive).map(p => (
              <img key={p.id} src={p.avatar} className="w-8 h-8 rounded-full border-2 border-slate-900 object-cover" title={p.name} />
            ))}
          </div>
          <span className="ml-2 text-xs font-bold text-emerald-400">{gameState.players.filter(p => p.isAlive).length}人 生存</span>
        </div>
      </header>

      <main className="flex-1 overflow-hidden flex flex-col lg:flex-row max-w-[1600px] mx-auto w-full h-full p-4 gap-4">
        
        {/* Left: Player Status Sidebar */}
        <div className="hidden lg:flex w-72 flex-col gap-3 overflow-y-auto pr-2">
          <h2 className="text-[10px] font-bold text-slate-500 uppercase tracking-widest px-2 mb-1">村の生存状況</h2>
          {gameState.players.map(p => (
            <div key={p.id} className={`flex items-center gap-3 p-3 rounded-xl border transition-all ${!p.isAlive ? 'bg-slate-900/50 border-slate-800/50 opacity-40 grayscale' : 'bg-slate-900 border-slate-800 shadow-sm'}`}>
              <div className="relative">
                <img src={p.avatar} className="w-10 h-10 rounded-full border border-slate-700" />
                {!p.isAlive && <div className="absolute inset-0 bg-red-500/20 rounded-full flex items-center justify-center text-[8px] font-bold text-red-500">死亡</div>}
              </div>
              <div className="flex-1 overflow-hidden">
                <div className="text-sm font-bold truncate">{p.name}</div>
                <div className="text-[9px] text-slate-500 flex items-center gap-1">
                  {p.id === user.id ? 'あなた' : (p.isAI ? 'NPC' : '')}
                  {(!p.isAlive || gameState.currentPhase === Phase.GAME_OVER) && (
                    <span className={`font-bold ${p.role === Role.WEREWOLF ? 'text-red-400' : 'text-emerald-400'}`}>• {ROLE_LABELS[p.role]}</span>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Center: Main Game Area (Chat & Actions) */}
        <div className="flex-1 flex flex-col bg-slate-900/50 rounded-2xl border border-slate-800 overflow-hidden shadow-2xl relative">
          
          {/* Messages Area */}
          <div ref={scrollRef} className="flex-1 overflow-y-auto p-6 space-y-6 scroll-smooth">
            {gameState.messages.map((m, i) => (
              <div key={i} className={`flex flex-col ${m.type === 'narration' ? 'items-center text-center' : (m.sender === user.name ? 'items-end' : 'items-start')}`}>
                {m.type === 'narration' ? (
                  <div className="italic text-slate-300 py-6 px-10 border-y border-slate-800/50 w-full bg-slate-800/10 text-sm leading-relaxed max-w-2xl rounded-2xl">
                    {m.content}
                  </div>
                ) : m.type === 'system' ? (
                  <div className={`px-4 py-2 text-[11px] font-bold tracking-widest rounded-full uppercase ${m.isPrivate ? 'text-rose-400 bg-rose-500/10 border border-rose-500/20' : 'text-indigo-400 bg-indigo-500/10'}`}>
                    {m.isPrivate && '🔒 '}{m.content}
                  </div>
                ) : (
                  <div className={`flex gap-3 max-w-[80%] ${m.sender === user.name ? 'flex-row-reverse' : 'flex-row'}`}>
                    {m.sender !== user.name && (
                      <img src={gameState.players.find(p => p.name === m.sender)?.avatar} className="w-8 h-8 rounded-full flex-shrink-0 mt-1" />
                    )}
                    <div className={`group flex flex-col ${m.sender === user.name ? 'items-end' : 'items-start'}`}>
                      <div className="text-[10px] font-bold text-slate-500 mb-1 px-1">{m.sender}</div>
                      <div className={`rounded-2xl px-4 py-2.5 shadow-sm text-sm leading-relaxed ${m.sender === user.name ? 'bg-indigo-600 text-white rounded-tr-none' : 'bg-slate-800 text-slate-200 rounded-tl-none'}`}>
                        {m.content}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* Integrated Action Area */}
          <div className="p-4 bg-slate-900 border-t border-slate-800 shadow-[0_-10px_30px_rgba(0,0,0,0.3)]">
            
            {/* Target Selection Grid (Visible when active) */}
            {showTargetSelection && (
              <div className="mb-4 animate-in fade-in slide-in-from-bottom-2 duration-300">
                <div className="flex items-center justify-between mb-2 px-1">
                  <span className="text-[10px] font-bold text-indigo-400 uppercase tracking-widest">
                    {gameState.currentPhase === Phase.NIGHT_ACTION ? '夜のアクション対象を選択' : '処刑対象に投票'}
                  </span>
                  {selectedTargetId && (
                    <span className="text-[10px] font-bold text-slate-400">
                      選択中: <span className="text-slate-100">{gameState.players.find(p => p.id === selectedTargetId)?.name}</span>
                    </span>
                  )}
                </div>
                <div className="flex gap-2 overflow-x-auto pb-2 scrollbar-hide">
                  {gameState.players.filter(p => p.isAlive && p.id !== user.id).map(p => (
                    <button
                      key={p.id}
                      onClick={() => setSelectedTargetId(p.id)}
                      className={`flex-shrink-0 flex flex-col items-center gap-1 p-2 rounded-xl border-2 transition-all ${selectedTargetId === p.id ? 'bg-indigo-600/20 border-indigo-500 scale-105' : 'bg-slate-800/50 border-slate-700 hover:border-slate-500'}`}
                    >
                      <img src={p.avatar} className="w-10 h-10 rounded-full object-cover" />
                      <span className="text-[10px] font-bold whitespace-nowrap">{p.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Input & Main Buttons */}
            {gameState.currentPhase === Phase.DAY_DISCUSSION && isUserAlive ? (
              <form onSubmit={handleSendMessage} className="flex flex-col gap-3">
                <div className="flex gap-2">
                  <input 
                    type="text"
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder="怪しい人を問い詰める、あるいは推理を披露する..."
                    className="flex-1 bg-slate-800 border border-slate-700 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all placeholder:text-slate-600"
                  />
                  <button type="submit" disabled={isProcessing || !chatInput.trim()} className="bg-indigo-600 hover:bg-indigo-500 disabled:bg-slate-800 px-6 rounded-xl transition-all shadow-lg shadow-indigo-600/20 flex items-center justify-center">
                    <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="22" y1="2" x2="11" y2="13"></line><polygon points="22 2 15 22 11 13 2 9 22 2"></polygon></svg>
                  </button>
                </div>
                <button type="button" onClick={nextPhase} disabled={isProcessing} className="w-full py-2.5 bg-slate-800 hover:bg-slate-700 rounded-xl text-[10px] font-black tracking-[0.2em] text-slate-400 transition-all uppercase border border-slate-700">
                  投票フェーズへ進む
                </button>
              </form>
            ) : (
              <div className="flex flex-col gap-2">
                {gameState.currentPhase === Phase.ROLE_REVEAL && (
                  <button onClick={nextPhase} disabled={isProcessing} className="w-full py-4 bg-indigo-600 hover:bg-indigo-500 rounded-2xl text-sm font-bold tracking-widest transition-all shadow-xl shadow-indigo-600/30">夜へと進む</button>
                )}
                {gameState.currentPhase === Phase.NIGHT_ACTION && (
                  <button 
                    onClick={nextPhase} 
                    disabled={isProcessing || (isUserAlive && (user.role === Role.WEREWOLF || user.role === Role.SEER || user.role === Role.BODYGUARD) && !selectedTargetId)} 
                    className="w-full py-4 bg-indigo-600 hover:bg-indigo-500 disabled:bg-slate-800 rounded-2xl text-sm font-bold tracking-widest transition-all"
                  >
                    {isUserAlive && (user.role === Role.WEREWOLF || user.role === Role.SEER || user.role === Role.BODYGUARD) ? "行動を確定させる" : "朝を待つ"}
                  </button>
                )}
                {gameState.currentPhase === Phase.DAY_VOTING && (
                  <button 
                    onClick={nextPhase}
                    disabled={isProcessing || (isUserAlive && !selectedTargetId)}
                    className="w-full py-4 bg-red-600 hover:bg-red-500 disabled:bg-slate-800 rounded-2xl text-sm font-bold tracking-widest transition-all shadow-xl shadow-red-600/20"
                  >
                    {isUserAlive ? "投票を実行する" : "投票結果を待つ"}
                  </button>
                )}
                {gameState.currentPhase === Phase.GAME_OVER && (
                  <div className="space-y-4 py-2">
                    <h2 className={`text-2xl font-serif font-bold text-center ${gameState.winner === 'WEREWOLVES' ? 'text-red-500' : 'text-emerald-500'}`}>
                      {gameState.winner === 'WEREWOLVES' ? '人狼チームの勝利' : '村人チームの勝利'}
                    </h2>
                    <button onClick={() => window.location.reload()} className="w-full py-4 bg-white text-slate-950 rounded-2xl text-sm font-bold hover:bg-slate-200 transition-all shadow-xl">新たな物語を始める</button>
                  </div>
                )}
                {!isUserAlive && gameState.currentPhase !== Phase.GAME_OVER && (
                  <div className="py-2 text-center text-[11px] font-bold text-red-500/80 uppercase tracking-widest">あなたは幽霊として議論を見守っています</div>
                )}
              </div>
            )}
          </div>
        </div>
      </main>

      {/* Role HUD */}
      {!gameState.currentPhase.includes('GAME_OVER') && (
        <div className="fixed bottom-6 right-6 p-5 bg-slate-900/90 border border-slate-700 rounded-3xl min-w-[280px] shadow-2xl backdrop-blur-xl z-50 border-l-8 border-l-indigo-600 flex flex-col gap-2">
          <div className="flex justify-between items-start">
            <div className="flex flex-col">
              <span className="text-[10px] font-bold text-indigo-400 uppercase tracking-[0.2em] opacity-80">YOUR ROLE</span>
              <h2 className="text-xl font-bold">{ROLE_LABELS[user.role]}</h2>
            </div>
            <div className={`w-3 h-3 rounded-full ${isUserAlive ? 'bg-emerald-500 shadow-[0_0_10px_rgba(16,185,129,0.5)] animate-pulse' : 'bg-red-500'}`}></div>
          </div>
          <p className="text-[11px] text-slate-400 leading-snug">{ROLE_DESCRIPTIONS[user.role]}</p>
          {otherWerewolf && isUserAlive && (
            <div className="mt-2 pt-3 border-t border-slate-800 flex items-center gap-2">
              <span className="text-[9px] font-black text-rose-500 bg-rose-500/10 px-2 py-0.5 rounded uppercase">共犯者</span>
              <span className="text-xs font-bold text-slate-200">{otherWerewolf.name}</span>
            </div>
          )}
        </div>
      )}

      {/* Processing Overlay */}
      {isProcessing && (
        <div className="fixed inset-0 bg-slate-950/40 backdrop-blur-[4px] z-[100] flex items-center justify-center pointer-events-none">
          <div className="bg-slate-900/95 p-8 rounded-[40px] border border-slate-700/50 flex flex-col items-center gap-6 shadow-[0_0_100px_rgba(0,0,0,0.5)] animate-in fade-in zoom-in duration-500">
            <div className="relative w-16 h-16">
              <div className="absolute inset-0 border-4 border-indigo-500/20 rounded-full"></div>
              <div className="absolute inset-0 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin"></div>
            </div>
            <div className="flex flex-col items-center">
              <p className="text-indigo-400 text-sm font-bold tracking-[0.3em] uppercase">Processing</p>
              <p className="text-slate-500 text-[10px] mt-1">Gemini is thinking...</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;
