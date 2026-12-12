/**
 * Bugger Bridge — rules engine with no server, socket, database or UI code.
 *
 * Same rules, order of play and scoring as pink-arcade's server/bugger/bugger.js,
 * pulled out into one class so another app can host the game however it likes
 * (Socket.IO, WebSockets, a REST API, or entirely in the browser).
 *
 *   const game = new BuggerGame([{ id: "user-1", name: "Sam" }, { id: "ai-1", name: "Bot", isAI: true }, ...]);
 *   game.startRound();
 *   game.placeBid(game.currentBidder, 2);
 *   game.playCard(game.currentPlayer, { suit: "Hearts", rank: "Q" });
 *   ...
 *   if (game.phase === "roundOver") game.nextRound();
 *
 * Every action returns { ok: true, ... } or { ok: false, error }. Nothing throws
 * on a bad move, so you can pass player input straight in.
 */

export const SUITS = ["Hearts", "Diamonds", "Clubs", "Spades"];
export const RANKS = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"];
/** Trump for round i is TRUMP_CYCLE[i % 5] */
export const TRUMP_CYCLE = ["Spades", "Hearts", "Diamonds", "Clubs", "No Trump"];
export const NO_TRUMP = "No Trump";
export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 4;

const RV = Object.fromEntries(RANKS.map((r, i) => [r, i]));
const HAND_SUIT_ORDER = { Spades: 0, Hearts: 1, Diamonds: 2, Clubs: 3 };

export const rankValue = (rank) => RV[rank];
export const sameCard = (a, b) => !!a && !!b && a.suit === b.suit && a.rank === b.rank;
export const cardKey = (c) => `${c.suit}|${c.rank}`;

export function getTrump(roundIndex) {
  return TRUMP_CYCLE[roundIndex % TRUMP_CYCLE.length];
}

/** Cards per player each round: max down to 1, (players-1) extra 1-card rounds, then back up to max. */
export function buildRoundSequence(playerCount) {
  const max = Math.floor(52 / playerCount);
  const seq = [];
  for (let i = max; i >= 1; i--) seq.push(i);
  for (let i = 1; i < playerCount; i++) seq.push(1);
  for (let i = 2; i <= max; i++) seq.push(i);
  return seq;
}

/** Player ids in bidding order: starts left of the dealer, dealer bids last. Dealer = roundIndex % n. */
export function biddingOrder(playerIds, roundIndex) {
  const n = playerIds.length;
  const dealer = roundIndex % n;
  const order = [];
  for (let i = 1; i <= n; i++) order.push(playerIds[(dealer + i) % n]);
  return order;
}

export function shuffledDeck(rng = Math.random) {
  const deck = [];
  for (const suit of SUITS) for (const rank of RANKS) deck.push({ suit, rank });
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

/** Display order used by the original client: Spades, Hearts, Diamonds, Clubs, low to high. */
export function sortHand(cards) {
  return cards.sort((a, b) => (HAND_SUIT_ORDER[a.suit] - HAND_SUIT_ORDER[b.suit]) || (RV[a.rank] - RV[b.rank]));
}

/** Must follow the led suit if you can; otherwise anything goes (no obligation to trump). */
export function legalCards(hand, trick) {
  const lead = trick[0]?.card.suit;
  const follow = lead ? hand.filter((c) => c.suit === lead) : [];
  return follow.length ? follow : hand;
}

/** trick: [{ playerId, card }] in play order. Highest trump wins, else highest of the led suit. */
export function trickWinner(trick, trump) {
  let w = trick[0];
  for (const p of trick) {
    if (p.card.suit === w.card.suit && RV[p.card.rank] > RV[w.card.rank]) w = p;
    else if (p.card.suit === trump && w.card.suit !== trump) w = p;
  }
  return w.playerId;
}

/** Exact bid: 10 + tricks. Missed (over or under): 1 point per trick. */
export function roundScore(bid, tricks) {
  return tricks === bid ? 10 + tricks : tricks;
}

/** The "bugger" rule: the last bidder may not make the bids total the number of cards. */
export function isHookedBid(bidsSoFarTotal, bid, cardsThisRound, isLastBidder) {
  return isLastBidder && bidsSoFarTotal + bid === cardsThisRound;
}

export class BuggerGame {
  /**
   * @param {Array<{id: string, name?: string, isAI?: boolean}>} players  in seating order (3 or 4)
   * @param {{ rng?: () => number }} opts  rng only affects dealing (seed it for reproducible games)
   */
  constructor(players, opts = {}) {
    if (!Array.isArray(players) || players.length < MIN_PLAYERS || players.length > MAX_PLAYERS) {
      throw new Error(`Bugger Bridge needs ${MIN_PLAYERS}-${MAX_PLAYERS} players`);
    }
    for (const p of players) {
      // The bots read bids in insertion order (Object.keys). JS sorts integer-like
      // keys ("12") numerically, which would silently scramble that order.
      if (typeof p.id !== "string" || /^\d+$/.test(p.id)) {
        throw new Error(`player id must be a non-numeric string (got ${JSON.stringify(p.id)}); prefix it, e.g. "user-12"`);
      }
    }
    if (new Set(players.map((p) => p.id)).size !== players.length) throw new Error("duplicate player id");

    this.rng = opts.rng || Math.random;
    this.players = players.map((p) => ({ id: p.id, name: p.name || p.id, isAI: !!p.isAI }));
    this.roundSequence = buildRoundSequence(players.length);
    this.roundIndex = 0;
    this.scores = Object.fromEntries(this.players.map((p) => [p.id, 0]));
    this.history = []; // one entry per finished round (for the scoresheet)
    this.phase = "waiting"; // waiting | bidding | playing | roundOver | gameOver
    this._resetRound();
  }

  _resetRound() {
    this.hands = {};
    this.buried = [];
    this.bids = {};
    this.tricksWon = Object.fromEntries(this.players.map((p) => [p.id, 0]));
    this.biddingOrder = [];
    this.bidIndex = 0;
    this.playOrder = [];
    this.turnIndex = 0;
    this.currentTrick = [];
    this.lastTrick = null;
    this.trickNumber = 0;
    // Public info the bots use
    this.playedThisRound = []; // every card played this round, in order (incl. the current trick)
    this.knownVoids = {}; // { playerId: { suit: true } } — shown out of a suit
    this.playedBy = {}; // { playerId: [cards] }
  }

  get playerIds() { return this.players.map((p) => p.id); }
  get totalRounds() { return this.roundSequence.length; }
  get cardsThisRound() { return this.roundSequence[this.roundIndex] ?? 0; }
  get trump() { return getTrump(this.roundIndex); }
  get dealerId() { return this.players[this.roundIndex % this.players.length].id; }
  get currentBidder() { return this.phase === "bidding" ? this.biddingOrder[this.bidIndex] : null; }
  get currentPlayer() { return this.phase === "playing" ? this.playOrder[this.turnIndex] : null; }
  /** Whoever has to act now (bidder or player), or null */
  get toAct() { return this.currentBidder || this.currentPlayer; }

  player(id) { return this.players.find((p) => p.id === id); }

  /** Deal the current round and open bidding. */
  startRound() {
    if (this.phase !== "waiting" && this.phase !== "roundOver") return { ok: false, error: "Round already in progress" };
    if (this.roundIndex >= this.totalRounds) return { ok: false, error: "Game is over" };
    this._resetRound();
    const deck = shuffledDeck(this.rng);
    const n = this.cardsThisRound;
    for (const p of this.players) this.hands[p.id] = sortHand(deck.splice(0, n));
    this.buried = deck; // shown on the scoresheet after the round
    this.biddingOrder = biddingOrder(this.playerIds, this.roundIndex);
    this.phase = "bidding";
    return { ok: true, round: this.roundIndex + 1, cards: n, trump: this.trump, firstBidder: this.biddingOrder[0] };
  }

  /** Bids that `playerId` may legally make right now (handy for the bid buttons). */
  allowedBids(playerId) {
    if (this.phase !== "bidding" || this.currentBidder !== playerId) return [];
    const isLast = this.bidIndex === this.biddingOrder.length - 1;
    const sum = Object.values(this.bids).reduce((a, b) => a + b, 0);
    const out = [];
    for (let b = 0; b <= this.cardsThisRound; b++) if (!isHookedBid(sum, b, this.cardsThisRound, isLast)) out.push(b);
    return out;
  }

  placeBid(playerId, bid) {
    if (this.phase !== "bidding") return { ok: false, error: "Not bidding right now" };
    if (playerId !== this.currentBidder) return { ok: false, error: "Not your turn to bid" };
    const cards = this.cardsThisRound;
    if (!Number.isInteger(bid) || bid < 0 || bid > cards) return { ok: false, error: `Bid must be a whole number from 0 to ${cards}` };
    const isLast = this.bidIndex === this.biddingOrder.length - 1;
    const sum = Object.values(this.bids).reduce((a, b) => a + b, 0);
    if (isHookedBid(sum, bid, cards, isLast)) return { ok: false, error: `Total bids can't equal ${cards}` };

    this.bids[playerId] = bid; // insertion order = bidding order (the bots rely on this)
    if (Object.keys(this.bids).length === this.players.length) {
      this.playOrder = [...this.biddingOrder]; // first bidder leads the first trick
      this.turnIndex = 0;
      this.phase = "playing";
      return { ok: true, biddingComplete: true, firstPlayer: this.playOrder[0] };
    }
    this.bidIndex++;
    return { ok: true, biddingComplete: false, nextBidder: this.currentBidder };
  }

  legalCardsFor(playerId) {
    if (this.phase !== "playing" || playerId !== this.currentPlayer) return [];
    return legalCards(this.hands[playerId], this.currentTrick);
  }

  playCard(playerId, card) {
    if (this.phase !== "playing") return { ok: false, error: "Not playing right now" };
    if (playerId !== this.currentPlayer) return { ok: false, error: "Not your turn" };
    const hand = this.hands[playerId];
    const idx = hand.findIndex((c) => sameCard(c, card));
    if (idx < 0) return { ok: false, error: "You don't have that card" };
    if (!legalCards(hand, this.currentTrick).some((c) => sameCard(c, card))) return { ok: false, error: "You must follow suit" };

    const played = hand.splice(idx, 1)[0];
    const lead = this.currentTrick[0]?.card.suit;
    if (lead && played.suit !== lead) (this.knownVoids[playerId] ||= {})[lead] = true;
    (this.playedBy[playerId] ||= []).push(played);
    this.playedThisRound.push(played);
    this.currentTrick.push({ playerId, card: played });

    if (this.currentTrick.length < this.players.length) {
      this.turnIndex = (this.turnIndex + 1) % this.players.length;
      return { ok: true, card: played, nextPlayer: this.currentPlayer };
    }

    // Trick complete: winner leads the next one
    const trick = this.currentTrick;
    const winner = trickWinner(trick, this.trump);
    this.tricksWon[winner]++;
    this.trickNumber++;
    this.lastTrick = { trick, winner };
    this.currentTrick = [];
    this.turnIndex = this.playOrder.indexOf(winner);

    const cardsLeft = Object.values(this.hands).reduce((s, h) => s + h.length, 0);
    if (cardsLeft > 0) return { ok: true, card: played, trickComplete: true, trick, winner, nextPlayer: winner };

    // Round complete
    const roundScores = {};
    for (const p of this.players) {
      roundScores[p.id] = roundScore(this.bids[p.id] ?? 0, this.tricksWon[p.id]);
      this.scores[p.id] += roundScores[p.id];
    }
    const entry = {
      round: this.roundIndex + 1,
      cards: this.cardsThisRound,
      trump: this.trump,
      bids: { ...this.bids },
      tricksWon: { ...this.tricksWon },
      roundScores,
      scores: { ...this.scores },
      buried: this.buried.slice(),
    };
    this.history.push(entry);
    this.roundIndex++;
    this.phase = this.roundIndex >= this.totalRounds ? "gameOver" : "roundOver";
    return { ok: true, card: played, trickComplete: true, trick, winner, roundComplete: true, round: entry, gameOver: this.phase === "gameOver" };
  }

  /** After the scoresheet: deal the next round. */
  nextRound() {
    if (this.phase !== "roundOver") return { ok: false, error: "Round isn't over" };
    return this.startRound();
  }

  /** Highest total wins; ties share the win. */
  winners() {
    const best = Math.max(...Object.values(this.scores));
    return this.playerIds.filter((id) => this.scores[id] === best);
  }

  /**
   * Everything the bots are allowed to see, in the shape aiLogic.js and
   * nn/model.js expect. Only public table info plus the bot's own hand.
   */
  botContext(playerId) {
    return {
      allBids: this.bids,
      allTricksWon: this.tricksWon,
      playedThisRound: this.playedThisRound,
      playerCount: this.players.length,
      cardsPerPlayer: this.cardsThisRound,
      myId: playerId,
      seatOrder: this.playOrder.length ? this.playOrder : this.biddingOrder,
      handSizes: Object.fromEntries(this.playerIds.map((id) => [id, this.hands[id]?.length || 0])),
      knownVoids: this.knownVoids,
      playedBy: this.playedBy,
      bidOrder: this.biddingOrder,
      playerModels: null, // per-person bidding habits: tested, not worth it (see doc)
    };
  }

  /** What one player is allowed to see. Send this to each client. */
  viewFor(playerId) {
    return {
      phase: this.phase,
      round: this.roundIndex + 1 - (this.phase === "roundOver" || this.phase === "gameOver" ? 1 : 0),
      totalRounds: this.totalRounds,
      cardsThisRound: this.phase === "roundOver" || this.phase === "gameOver" ? this.history.at(-1)?.cards : this.cardsThisRound,
      trump: this.phase === "roundOver" || this.phase === "gameOver" ? this.history.at(-1)?.trump : this.trump,
      players: this.players,
      dealerId: this.phase === "bidding" || this.phase === "playing" ? this.dealerId : null,
      myHand: this.hands[playerId] ? this.hands[playerId].slice() : [],
      handSizes: Object.fromEntries(this.playerIds.map((id) => [id, this.hands[id]?.length || 0])),
      bids: { ...this.bids },
      tricksWon: { ...this.tricksWon },
      scores: { ...this.scores },
      currentTrick: this.currentTrick.slice(),
      lastTrick: this.lastTrick,
      currentBidder: this.currentBidder,
      currentPlayer: this.currentPlayer,
      allowedBids: this.allowedBids(playerId),
      legalCards: this.legalCardsFor(playerId),
      history: this.history,
    };
  }

  /** Plain JSON for saving (e.g. a jsonb column), so games survive restarts. */
  toJSON() {
    const { rng, ...rest } = this;
    return JSON.parse(JSON.stringify(rest));
  }

  static fromJSON(data, opts = {}) {
    const g = Object.create(BuggerGame.prototype);
    Object.assign(g, JSON.parse(JSON.stringify(data)));
    g.rng = opts.rng || Math.random;
    return g;
  }
}
