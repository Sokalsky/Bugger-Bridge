import test from "node:test";
import assert from "node:assert";
import { BuggerGame, buildRoundSequence, trickWinner, roundScore, getTrump } from "../core/rules.js";
import { chooseBotBid, chooseBotCard } from "../bots/index.js";
import { loadModel } from "../bots/nn/load.js";
import { chooseCardWithModel } from "../bots/nn/model.js";

test("round sequence and trump cycle match the original game", () => {
  assert.deepStrictEqual(buildRoundSequence(4).length, 28);
  assert.deepStrictEqual(buildRoundSequence(4).slice(10, 18), [3, 2, 1, 1, 1, 1, 2, 3]);
  assert.deepStrictEqual(buildRoundSequence(3).length, 35);
  assert.deepStrictEqual([0, 1, 2, 3, 4, 5].map(getTrump), ["Spades", "Hearts", "Diamonds", "Clubs", "No Trump", "Spades"]);
});

test("trick winner and scoring", () => {
  const t = [
    { playerId: "a", card: { suit: "Hearts", rank: "K" } },
    { playerId: "b", card: { suit: "Hearts", rank: "A" } },
    { playerId: "c", card: { suit: "Spades", rank: "2" } },
    { playerId: "d", card: { suit: "Clubs", rank: "A" } },
  ];
  assert.strictEqual(trickWinner(t, "Spades"), "c");
  assert.strictEqual(trickWinner(t, "No Trump"), "b");
  assert.strictEqual(trickWinner(t, "Diamonds"), "b");
  assert.strictEqual(roundScore(3, 3), 13);
  assert.strictEqual(roundScore(0, 0), 10);
  assert.strictEqual(roundScore(2, 4), 4);
});

test("engine rejects bad moves and the hook bid", () => {
  const g = new BuggerGame(["a", "b", "c", "d"].map((x) => ({ id: "p-" + x })));
  g.startRound();
  assert.strictEqual(g.cardsThisRound, 13);
  assert.strictEqual(g.currentBidder, "p-b"); // left of dealer p-a
  assert.ok(!g.placeBid("p-c", 1).ok, "out of turn");
  assert.ok(!g.placeBid("p-b", 14).ok, "too high");
  g.placeBid("p-b", 4); g.placeBid("p-c", 3); g.placeBid("p-d", 3);
  assert.ok(!g.allowedBids("p-a").includes(3));
  assert.ok(!g.placeBid("p-a", 3).ok, "hook bid");
  assert.ok(g.placeBid("p-a", 2).ok);
  assert.strictEqual(g.currentPlayer, "p-b");
  const notMine = g.hands["p-c"][0];
  assert.ok(!g.playCard("p-b", notMine).ok);
});

test("numeric ids are refused (they would scramble bid order for the bots)", () => {
  assert.throws(() => new BuggerGame([{ id: "1" }, { id: "2" }, { id: "3" }]));
});

for (const n of [3, 4]) {
  test(`bots finish a whole ${n}-player game with only legal moves, and it round-trips through JSON`, () => {
    const model = loadModel();
    let g = new BuggerGame(Array.from({ length: n }, (_, i) => ({ id: "ai-" + i, isAI: true })));
    g.startRound();
    let steps = 0;
    while (g.phase !== "gameOver") {
      if (++steps % 97 === 0) g = BuggerGame.fromJSON(g.toJSON()); // save/restore mid-game
      const id = g.toAct;
      if (g.phase === "bidding") assert.ok(g.placeBid(id, chooseBotBid(g, id, { budget: 1500 })).ok);
      else if (g.phase === "playing") assert.ok(g.playCard(id, chooseBotCard(g, id, { model, budget: 1500 })).ok);
      else g.nextRound();
    }
    assert.strictEqual(g.history.length, buildRoundSequence(n).length);
    for (const r of g.history) {
      const bidSum = Object.values(r.bids).reduce((a, b) => a + b, 0);
      assert.notStrictEqual(bidSum, r.cards, "hook rule held");
      assert.strictEqual(Object.values(r.tricksWon).reduce((a, b) => a + b, 0), r.cards);
    }
  });
}

test("model steps aside at 3-player tables", () => {
  const model = loadModel();
  assert.ok(model);
  const hand = [{ suit: "Hearts", rank: "2" }, { suit: "Spades", rank: "A" }];
  const ctx = { allBids: { a: 1, b: 0, c: 1 }, allTricksWon: {}, myId: "a", seatOrder: ["a", "b", "c"], handSizes: { a: 2, b: 2, c: 2 } };
  assert.strictEqual(chooseCardWithModel(model, hand, [], "Spades", ctx), null);
});
