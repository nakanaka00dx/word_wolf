
import { GoogleGenAI, Type } from "@google/genai";
import { GameState, Player, Role, Phase } from "../types";

const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

export const geminiService = {
  /**
   * Generates game narration for a specific event
   */
  async generateNarration(context: string): Promise<string> {
    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: `あなたは人狼ゲームのナレーターです。以下の状況に基づいて、プレイヤーを没入させるような日本語のナレーションを短く（100文字程度）生成してください。絶対にプレイヤーID（p-0など）は使わず、名前を使ってください。\n\n状況: ${context}`,
      config: {
        temperature: 0.8,
      }
    });
    return response.text || "静寂が村を包みます。";
  },

  /**
   * Generates AI player comments for the discussion phase.
   * NPCs only know their own roles (and fellow wolves if applicable).
   */
  async generateDiscussion(gameState: GameState, userMessage?: string): Promise<{ senderId: string, content: string }[]> {
    const aliveAI = gameState.players.filter(p => p.isAlive && p.isAI);
    const deadPlayers = gameState.players.filter(p => !p.isAlive).map(p => p.name);
    if (aliveAI.length === 0) return [];

    const publicLog = gameState.messages
      .filter(m => !m.isPrivate)
      .slice(-15)
      .map(m => `${m.sender}: ${m.content}`)
      .join('\n');

    const prompt = `
      人狼ゲームの議論フェーズです。
      生存プレイヤー: ${gameState.players.filter(p => p.isAlive).map(p => p.name).join(', ')}
      既に死亡したプレイヤー: ${deadPlayers.length > 0 ? deadPlayers.join(', ') : 'なし'}
      
      各NPCの情報（秘密）:
      ${aliveAI.map(p => `- ${p.name}: 役職は${p.role}。性格は${p.personality}。${p.role === Role.WEREWOLF ? `仲間の人狼は${gameState.players.filter(w => w.role === Role.WEREWOLF).map(w => w.name).join('と')}です。` : ''}`).join('\n')}

      現在の公開ログ:\n${publicLog}
      ${userMessage ? `直前のユーザーの発言: "${userMessage}"` : "議論をリードしてください。"}

      【重要ルール】
      1. 発言内で「p-0」のようなIDは絶対に使わず、必ず「名前」で呼んでください。
      2. NPCは自分の役職に忠実に振る舞ってください。人狼はバレないように嘘をつき、村人を疑わせてください。
      3. ユーザーの役職はNPCには知らされていません（ユーザーが自らカミングアウトしない限り）。
      4. 返信は自然な口調の日本語で行ってください。

      JSON形式で返してください。
    `;

    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              senderId: { type: Type.STRING, description: "発言するNPCのID（p-0形式）" },
              content: { type: Type.STRING, description: "発言内容。IDは含めず名前を使うこと。" }
            },
            required: ["senderId", "content"]
          }
        }
      }
    });

    try {
      const data = JSON.parse(response.text || "[]");
      return data.filter((item: any) => aliveAI.some(p => p.id === item.senderId));
    } catch (e) {
      return [];
    }
  },

  /**
   * Decides NPC actions during the night.
   * Enforces strategic and aggressive werewolf behavior.
   */
  async decideNightActions(gameState: GameState): Promise<{ targetId?: string, seerTargetId?: string, guardTargetId?: string }> {
    const alivePlayers = gameState.players.filter(p => p.isAlive);
    const wolves = gameState.players.filter(p => p.role === Role.WEREWOLF);
    
    const prompt = `
      人狼ゲームの夜フェーズです。
      人狼チーム: ${wolves.map(w => w.name).join(', ')}
      生存者リスト: ${alivePlayers.map(p => `${p.name} (ID: ${p.id}, 役職: ${p.role})`).join(', ')}
      
      【戦略指示】
      人狼は「必ず」誰かを殺害してください。躊躇は不要です。
      もっとも脅威となる村人（占い師の可能性が高い者、議論をリードしている者）を優先的に狙ってください。
      
      AIが操作する役職（人狼、占い師、狩人）の今夜の行動IDを決定してください。
      JSON形式: { "targetId": "襲撃先ID", "seerTargetId": "占い先ID", "guardTargetId": "護衛先ID" }
    `;

    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            targetId: { type: Type.STRING, description: "人狼の襲撃先ID" },
            seerTargetId: { type: Type.STRING, description: "占い師の占い先ID" },
            guardTargetId: { type: Type.STRING, description: "狩人の護衛先ID" }
          }
        }
      }
    });

    return JSON.parse(response.text || "{}");
  },

  /**
   * Decides NPC votes based on the actual discussion content.
   */
  async decideVotes(gameState: GameState): Promise<Record<string, string>> {
    const publicLog = gameState.messages
      .filter(m => !m.isPrivate && m.type === 'chat')
      .slice(-20)
      .map(m => `${m.sender}: ${m.content}`)
      .join('\n');

    const prompt = `
      人狼ゲームの投票フェーズです。
      これまでの議論ログ:\n${publicLog}
      
      生存者（投票対象）: ${gameState.players.filter(p => p.isAlive).map(p => `${p.name} (ID: ${p.id})`).join(', ')}
      
      各NPCの投票先を、議論の内容（誰を疑っていたか）に基づいて決定してください。
      人狼は仲間に投票せず、村人に票を集めるように動いてください。
      
      JSON形式: { "NPCのID": "投票先のID" }
    `;

    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: prompt,
      config: {
        responseMimeType: "application/json"
      }
    });

    try {
      return JSON.parse(response.text || "{}");
    } catch (e) {
      return {};
    }
  }
};
