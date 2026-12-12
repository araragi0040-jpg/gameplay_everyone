import { tapGame } from './tap.js';
import { voteGame } from './vote.js';
import { tetrisGame } from './tetris.js';
import {tetrisBattleGame} from './tetris-battle.js';
import {ogiriGame} from './ogiri.js';
import {eraserGame} from './eraser.js?v=00110';
import {blackjackGame} from './blackjack.js?v=00119';
import {sortGame} from './sort.js';
import {repairGame} from './repair.js';
// 新しいゲームはここへimportして配列に追加してください。
// ゲーム共通インターフェース：id,icon,title,subtitle,info,host(room),player(room,uid)
export const games = [tapGame, voteGame, ogiriGame, eraserGame, sortGame, repairGame, blackjackGame, tetrisBattleGame, tetrisGame];
export const findGame = id => games.find(g=>g.id===id) || games[0];
