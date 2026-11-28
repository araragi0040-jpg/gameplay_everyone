import { tapGame } from './tap.js';
import { voteGame } from './vote.js';
import { tetrisGame } from './tetris.js';
// 新しいゲームはここへimportして配列に追加してください。
// ゲーム共通インターフェース：id,icon,title,subtitle,info,host(room),player(room,uid)
export const games = [tapGame, voteGame, tetrisGame];
export const findGame = id => games.find(g=>g.id===id) || games[0];
