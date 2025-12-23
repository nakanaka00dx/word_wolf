
import { Role } from './types';

export const INITIAL_PLAYER_COUNT = 8;

export const ROLE_LABELS: Record<Role, string> = {
  [Role.VILLAGER]: '村人',
  [Role.WEREWOLF]: '人狼',
  [Role.SEER]: '占い師',
  [Role.BODYGUARD]: '狩人',
  [Role.MADMAN]: '狂人',
};

export const ROLE_DESCRIPTIONS: Record<Role, string> = {
  [Role.VILLAGER]: '特別な能力はありませんが、議論で人狼を見つけ出します。',
  [Role.WEREWOLF]: '夜に一人を襲撃します。村人になりすまして生き残りましょう。',
  [Role.SEER]: '夜に一人を占い、その人が「人狼」か「人間」か知ることができます。',
  [Role.BODYGUARD]: '夜に一人を守ることができます。自分自身を守ることはできません。',
  [Role.MADMAN]: '人間ですが、人狼の味方です。議論を混乱させましょう。',
};

export const AI_NAMES = [
  "アキラ", "ベニ", "チヒロ", "ダイスケ", "エリ", "フジ", "ゲン", "ハナ", "イチロー", "ジュン"
];

export const PERSONALITIES = [
  "論理的で冷静沈着",
  "情熱的で直感的",
  "少し臆病で周りに流されやすい",
  "攻撃的で疑り深い",
  "お調子者で冗談を好む",
  "寡黙だが観察眼が鋭い"
];
