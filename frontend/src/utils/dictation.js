// A result event is a snapshot of the entire utterance. The browser can
// replace interim words, repeat a final result, or finalize several phrases.
export function createDictation(recognition, { autoSend, onPreview, onFinish }) {
  const finalSlots = [];
  let text = "";
  let finalized = false;
  let closed = false;
  let stopping = false;
  let shouldSend = false;
  let timer;

  function detach() {
    closed = true;
    clearTimeout(timer);
    recognition.onresult = recognition.onend = recognition.onerror = null;
    recognition.onspeechstart = null;
  }

  function cancel() {
    if (closed) return;
    detach();
    try {
      recognition.abort();
    } catch {
      // Some browsers already released the microphone.
    }
  }

  function finish(error) {
    if (closed) return;
    detach();
    onFinish({ text, error, send: Boolean(text && finalized && shouldSend && !error) });
  }

  function stop(send = false) {
    if (closed || stopping) return;
    stopping = true;
    shouldSend = send;
    clearTimeout(timer);
    // stop() can deliver one last result before onend. Never submit on a
    // timeout, even if an earlier fragment had been marked final.
    timer = setTimeout(() => {
      cancel();
      onFinish({ text, send: false, error: "timeout" });
    }, 2000);
    try {
      recognition.stop();
    } catch {
      finish("aborted");
    }
  }

  function waitForSpeech() {
    if (closed || stopping) return;
    clearTimeout(timer);
    timer = setTimeout(() => stop(false), 12000);
  }

  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.maxAlternatives = 1;
  recognition.onspeechstart = () => {
    if (closed) return;
    finalized = false;
    waitForSpeech();
  };
  recognition.onresult = (event) => {
    if (closed) return;
    const results = Array.from(event.results);
    const parts = results.map((result, index) => {
      const words = result[0]?.transcript?.trim() || "";
      // Some recognizers replay a shortened prefix in an already-final slot.
      // Keep distinct slots separate, even when the speaker repeats a word.
      if (finalSlots[index]?.startsWith(words)) return finalSlots[index];
      if (result.isFinal) finalSlots[index] = words;
      return words;
    });
    text = parts.filter(Boolean).join(" ");
    finalized = Boolean(text) && results.every((result) => result.isFinal);
    onPreview(text);
    if (stopping) return;
    clearTimeout(timer);
    if (finalized) {
      timer = setTimeout(() => stop(autoSend), autoSend ? 2500 : 6000);
    } else {
      waitForSpeech();
    }
  };
  recognition.onerror = (event) => finish(event.error || "aborted");
  recognition.onend = () => finish();

  return {
    start() {
      waitForSpeech();
      recognition.start();
    },
    stop,
    cancel,
  };
}
