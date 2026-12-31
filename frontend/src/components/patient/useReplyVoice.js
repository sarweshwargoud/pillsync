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
  const [testStatus, setTestStatus] = useState("");
  const pending = useRef(null);

  const stop = useCallback(() => {
    pending.current?.abort();
    pending.current = null;
    setLoading(false);
    setNotice("");
    setTestStatus("");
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

  async function testElevenLabs() {
    stop();
    const controller = new AbortController();
    pending.current = controller;
    const text = "Welcome to PillSync. This is a short test of the natural voice.";
    const failed = () => {
      if (!controller.signal.aborted) setTestStatus("The sample could not play. Check your audio settings and retry.");
    };
    setLoading(true);
    setTestStatus("Requesting an ElevenLabs sample…");
    try {
      const audio = await chatService.synthesize(text, "en", true, controller.signal);
      if (controller.signal.aborted) return;
      // A browser fallback must never be reported as a successful provider test.
      if (!audio.ok || audio.provider !== "elevenlabs" || !audio.audio_base64) {
        setTestStatus("ElevenLabs did not return audio. Try again later.");
        return;
      }
      setTestStatus("Playing the ElevenLabs sample…");
      const started = speak(text, {
        language: "en", audioBase64: audio.audio_base64, mimeType: audio.mime_type,
        onPlaybackError: failed,
        onPlaybackEnd: () => {
          if (!controller.signal.aborted) setTestStatus("ElevenLabs sample played successfully.");
        },
      });
      if (!started) failed();
    } catch {
      if (!controller.signal.aborted) setTestStatus("Could not reach the voice service. Please retry.");
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }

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
    playing: speaking || loading, loading, notice, stop, play, testElevenLabs, testStatus,
  };
}
