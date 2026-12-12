/**
 * Bugger Bridge bots — one call to bid, one call to pick a card.
 *
 * Bidding: simulation search (aiLogic.calculateAIBid). ~100ms for a 13-card hand.
 * Card play: the trained model (nn/model.js) at 4-player tables, which decides
 * in under 1ms; the simulation search (aiLogic.searchAICard, ~100-150ms) at
 * 3-player tables, if no model is loaded, or if the model errors.
 *
 * Works with core/rules.js BuggerGame, or with any game object you adapt to
 * the same fields (see botContext() there).
 */

import { calculateAIBid, searchAICard, selectAICard } from "./aiLogic.js";
import { chooseCardWithModel } from "./nn/model.js";

/**
 * @param {import("../core/rules.js").BuggerGame} game
 * @param {string} playerId  must be game.currentBidder
 * @param {{ budget?: number }} opts  budget ≈ simulated card plays (default 20000, the live setting)
 */
export function chooseBotBid(game, playerId, opts = {}) {
  const isLast = game.bidIndex === game.biddingOrder.length - 1;
  const bid = calculateAIBid(
    game.hands[playerId].slice(),
    game.cardsThisRound,
    game.trump,
    { ...game.bids }, // must be in bidding order
    game.players.length,
    isLast,
    null, // DB "learning" estimate: not needed, see doc
    { budget: opts.budget ?? 20000 },
  );
  // Belt and braces: never hand the engine an illegal bid
  const allowed = game.allowedBids(playerId);
  if (allowed.includes(bid)) return bid;
  return allowed.slice().sort((a, b) => Math.abs(a - bid) - Math.abs(b - bid) || a - b)[0];
}

/**
 * @param {import("../core/rules.js").BuggerGame} game
 * @param {string} playerId  must be game.currentPlayer
 * @param {{ model?: object|null, budget?: number }} opts  model from nn/load.js or nn/model.js parseModel()
 */
export function chooseBotCard(game, playerId, opts = {}) {
  const hand = game.hands[playerId];
  const trick = game.currentTrick;
  const trump = game.trump;
  const ctx = game.botContext(playerId);
  const bid = game.bids[playerId] ?? 0;
  const won = game.tricksWon[playerId] ?? 0;

  let card = null;
  if (opts.model) {
    try {
      card = chooseCardWithModel(opts.model, hand, trick, trump, ctx); // null at 3-player tables
    } catch (err) {
      console.error("bb play model failed, using search:", err?.message);
      card = null;
    }
  }
  if (!card) card = searchAICard(hand, trick, trump, bid, won, ctx, { budget: opts.budget ?? 20000 });
  if (!card) card = selectAICard(hand, trick, trump, bid, won, null, ctx);

  // Never hand the engine an illegal card
  const legal = game.legalCardsFor(playerId);
  return legal.find((c) => c.suit === card?.suit && c.rank === card?.rank) || legal[0];
}
