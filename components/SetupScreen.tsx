
import React, { useState } from 'react';

interface SetupScreenProps {
  onStart: (name: string) => void;
}

const SetupScreen: React.FC<SetupScreenProps> = ({ onStart }) => {
  const [name, setName] = useState('');

  return (
    <div className="min-h-screen flex items-center justify-center bg-[url('https://picsum.photos/1920/1080?grayscale&blur=5')] bg-cover bg-center">
      <div className="absolute inset-0 bg-slate-950/80"></div>
      
      <div className="relative z-10 max-w-md w-full p-8 bg-slate-900/90 rounded-2xl border border-slate-700 shadow-2xl backdrop-blur-md">
        <div className="text-center mb-8">
          <h1 className="text-5xl font-serif font-bold text-slate-100 mb-2">人狼村の影</h1>
          <p className="text-slate-400">Geminiが支配する、心理戦の村へようこそ</p>
        </div>

        <div className="space-y-6">
          <div>
            <label className="block text-sm font-medium text-slate-300 mb-2">
              あなたの名前を入力してください
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="村人A"
              className="w-full px-4 py-3 bg-slate-800 border border-slate-600 rounded-lg text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all"
            />
          </div>

          <button
            onClick={() => name && onStart(name)}
            disabled={!name}
            className="w-full py-4 bg-indigo-600 hover:bg-indigo-500 disabled:bg-slate-700 disabled:cursor-not-allowed text-white font-bold rounded-lg transition-colors shadow-lg shadow-indigo-500/20"
          >
            物語を始める
          </button>
        </div>

        <div className="mt-8 text-center text-xs text-slate-500">
          Powered by Gemini 3 Flash
        </div>
      </div>
    </div>
  );
};

export default SetupScreen;
