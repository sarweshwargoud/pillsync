import test from "node:test";
import assert from "node:assert/strict";
import { createDictation } from "../src/utils/dictation.js";

function setup(t, autoSend = false) {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const recognition = { start() {}, stop: t.mock.fn(), abort: t.mock.fn() };
  const previews = [];
  const finished = [];
  const session = createDictation(recognition, {
    autoSend,
    onPreview: (text) => previews.push(text),
    onFinish: (result) => finished.push(result),
  });
  session.start();
  // Hold the original callbacks to also simulate events queued before detach.
  const { onresult, onend, onerror, onspeechstart } = recognition;
  function speech(parts, finalCount = parts.length) {
    onresult({
      results: parts.map((transcript, index) =>
        Object.assign([{ transcript }], { isFinal: index < finalCount })),
    });
  }
  return { session, recognition, previews, finished, speech, onend, onerror, onspeechstart };
}

test("interim revisions and several final phrases make one editable draft", (t) => {
  const { speech, previews, finished, onend, recognition } = setup(t);
  speech(["What met"], 0);
  speech(["What medicines"], 0);
  speech(["What medicines"]);
  t.mock.timers.tick(3000);
  speech(["What medicines", " do I have"], 1);
  speech(["What medicines", " do I have today?"]);
  assert.equal(previews.at(-1), "What medicines do I have today?");
  assert.equal(finished.length, 0);
  t.mock.timers.tick(6000);
  assert.equal(recognition.stop.mock.callCount(), 1);
  onend();
  assert.deepEqual(finished, [{ text: previews.at(-1), send: false, error: undefined }]);
});

test("a repeated, shrinking final result cannot split or shorten the question", (t) => {
  const { speech, session, finished, onend, recognition } = setup(t);
  speech(["Okay I will take"]);
  speech(["Okay I will"]);
  speech(["Okay I"]);
  session.stop(true);
  session.stop(true);
  assert.equal(recognition.stop.mock.callCount(), 1);
  onend();
  speech(["Okay"]);
  onend();
  assert.deepEqual(finished, [{ text: "Okay I will take", send: true, error: undefined }]);
});

test("Send waits for the last result and preserves repeated words in distinct slots", (t) => {
  const { speech, session, finished, onend } = setup(t);
  speech(["very", "ver"], 1);
  session.stop(true);
  assert.equal(finished.length, 0);
  speech(["very", "very clear"]);
  onend();
  assert.deepEqual(finished, [{ text: "very very clear", send: true, error: undefined }]);
});

test("hands-free waits for uninterrupted silence after the last final phrase", (t) => {
  const { speech, recognition, finished, onend, onspeechstart } = setup(t, true);
  speech(["My question"]);
  t.mock.timers.tick(2200);
  onspeechstart();
  t.mock.timers.tick(500);
  speech(["My question", "is"], 1);
  t.mock.timers.tick(3000);
  speech(["My question", "is about today"]);
  t.mock.timers.tick(2499);
  assert.equal(recognition.stop.mock.callCount(), 0);
  t.mock.timers.tick(1);
  assert.equal(recognition.stop.mock.callCount(), 1);
  assert.equal(finished.length, 0);
  onend();
  onend();
  assert.deepEqual(finished, [{ text: "My question is about today", send: true, error: undefined }]);
});

test("cancel aborts capture and ignores pending speech, timers and end events", (t) => {
  const { session, recognition, speech, previews, finished, onend } = setup(t, true);
  speech(["draft"]);
  session.cancel();
  speech(["late"]);
  onend();
  t.mock.timers.tick(15000);
  assert.equal(recognition.abort.mock.callCount(), 1);
  assert.deepEqual(previews, ["draft"]);
  assert.deepEqual(finished, []);
});

for (const reason of ["error", "timeout", "interim", "early end", "manual stop"]) {
  test(`${reason} keeps the transcript for review without a request`, (t) => {
    const { session, speech, finished, onerror, onend } = setup(t, true);
    speech(["draft"], reason === "interim" ? 0 : 1);
    if (reason !== "early end") session.stop(reason !== "manual stop");
    if (reason === "error") onerror({ error: "network" });
    if (reason === "timeout") t.mock.timers.tick(2000);
    onend();
    assert.equal(finished.length, 1);
    assert.equal(finished[0].text, "draft");
    assert.equal(finished[0].send, false);
  });
}
