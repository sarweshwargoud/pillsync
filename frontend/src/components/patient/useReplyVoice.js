import { useCallback, useEffect, useRef, useState } from "react";
import { usePreferences } from "@/context/PreferencesContext";
import { patientService } from "@/services/patientService";
import { chatService } from "@/services/chatService";

export function useReplyVoice() {
  const { speak, speaking, stopSpeaking } = usePreferences();
  const [providers, setProviders] = useState({});
  const [natural, setNatural] = useState(false);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState("");
  const pending = useRef(null);

  const stop = useCallback(() => {
    pending.current?.abort();
    pending.current = null;
    setLoading(false);
    setNotice("");
    stopSpeaking();
  }, [stopSpeaking]);

  useEffect(() => {
    let live = true;
    patientService.getLanguagesStatus().then((res) => {
      if (live) setProviders(res);
    }).catch(() => {});
    return () => {
      live = false;
      stop();
    };
  }, [stop]);

  async function play(message) {
    stop();
    setNotice("");
    const text = message.spokenText || message.content;
    const language = message.language || "en";
    const controller = new AbortController();
    pending.current = controller;
    const fallback = () => {
      if (controller.signal.aborted) return;
      const unavailable = () => setNotice("Voice playback is unavailable. Try a different voice or browser.");
      if (!speak(text, { language, onPlaybackError: unavailable })) unavailable();
    };
    if ((natural || providers.bhashini_configured) && text.length <= 2000) {
      setLoading(true);
      try {
        const audio = await chatService.synthesize(text, language, natural, controller.signal);
        if (controller.signal.aborted) return;
        if (audio.audio_base64) {
          speak(text, { language, audioBase64: audio.audio_base64, mimeType: audio.mime_type, onPlaybackError: fallback });
          return;
        }
      } catch {
        if (controller.signal.aborted) return;
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
      setNotice("Cloud playback is unavailable. Using the browser voice.");
    }
    fallback();
  }

  return {
    natural, available: Boolean(providers.elevenlabs_configured),
    choose(value) { stop(); setNatural(value); setNotice(""); },
    playing: speaking || loading, loading, notice, stop, play,
  };
}
