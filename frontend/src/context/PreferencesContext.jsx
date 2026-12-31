import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { patientService } from "@/services/patientService";
import { getLanguageMeta, LANGUAGES } from "@/i18n/languages";
import { translate } from "@/i18n/translations";
import { pickNaturalVoice, splitSpeechChunks, toNaturalSpeech } from "@/utils/speechText";

const STORAGE_KEY = "pillsync_accessibility_prefs";

const DEFAULT_PREFS = {
  preferred_language: "en",
  senior_mode_enabled: false,
  font_size: "normal",
  contrast_preference: "standard",
  voice_enabled: true,
  onboarding_completed: false,
  quiet_hours_start: null,
  quiet_hours_end: null,
  escalation_enabled: true,
};

const PreferencesContext = createContext(null);

function loadLocalPrefs() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? { ...DEFAULT_PREFS, ...JSON.parse(raw) } : DEFAULT_PREFS;
  } catch {
    return DEFAULT_PREFS;
  }
}

export function PreferencesProvider({ children }) {
  const { user } = useAuth();
  const [prefs, setPrefs] = useState(loadLocalPrefs);
  const [speaking, setSpeaking] = useState(false);
  const audioRef = useRef(null);
  const speechSeqRef = useRef(0);
  const speechTimerRef = useRef(null);

  const isPatient = Boolean(user?.roles?.includes("patient"));

  useEffect(() => {
    if (isPatient && user?.preferences) {
      const merged = { ...DEFAULT_PREFS, ...user.preferences };
      setPrefs(merged);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
      } catch {
        // ignore storage quota errors
      }
    }
  }, [isPatient, user?.id, user?.preferences]);

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute("data-font-size", prefs.font_size || "normal");
    root.setAttribute("data-contrast", prefs.contrast_preference || "standard");
    root.lang = prefs.preferred_language || "en";
    if (prefs.senior_mode_enabled) {
      root.classList.add("senior-mode");
    } else {
      root.classList.remove("senior-mode");
    }
  }, [prefs.font_size, prefs.contrast_preference, prefs.preferred_language, prefs.senior_mode_enabled]);

  // Warm up browser speech synthesis voices list asynchronously (needed in Chromium)
  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return undefined;
    const warm = () => {
      try {
        window.speechSynthesis.getVoices?.();
      } catch {
        // ignore
      }
    };
    warm();
    window.speechSynthesis.addEventListener?.("voiceschanged", warm);
    return () => {
      window.speechSynthesis.removeEventListener?.("voiceschanged", warm);
    };
  }, []);

  const updatePreferences = useCallback(
    async (patch) => {
      let optimisticNext = null;
      setPrefs((prev) => {
        optimisticNext = { ...prev, ...patch };
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(optimisticNext));
        } catch {
          // ignore
        }
        return optimisticNext;
      });
      if (isPatient) {
        try {
          const saved = await patientService.updatePreferences(patch);
          setPrefs((prev) => {
            const merged = { ...prev, ...saved };
            try {
              localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
            } catch {
              // ignore
            }
            return merged;
          });
          return saved;
        } catch {
          // keep local state if offline or request fails
        }
      }
      return optimisticNext;
    },
    [isPatient],
  );

  const stopSpeaking = useCallback(() => {
    speechSeqRef.current += 1;
    if (speechTimerRef.current) {
      clearTimeout(speechTimerRef.current);
      speechTimerRef.current = null;
    }
    if (audioRef.current) {
      try {
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
      } catch {
        // ignore
      }
      audioRef.current = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
    setSpeaking(false);
  }, []);

  const speak = useCallback(
    (text, { language, audioBase64, mimeType = "audio/wav", onPlaybackError, onPlaybackEnd } = {}) => {
      const langCode = language || prefs.preferred_language || "en";
      stopSpeaking();
      const seq = speechSeqRef.current;
      if (!text && !audioBase64) return false;

      if (audioBase64) {
        try {
          const audio = new Audio(`data:${mimeType};base64,${audioBase64}`);
          audioRef.current = audio;
          setSpeaking(true);
          audio.onended = () => {
            if (speechSeqRef.current !== seq || audioRef.current !== audio) return;
            audioRef.current = null;
            setSpeaking(false);
            onPlaybackEnd?.();
          };
          const failed = () => {
            if (speechSeqRef.current !== seq || audioRef.current !== audio) return;
            audioRef.current = null;
            setSpeaking(false);
            onPlaybackError?.();
          };
          audio.onerror = failed;
          void audio.play().catch(failed);
          return true;
        } catch {
          setSpeaking(false);
        }
      }

      if (typeof window !== "undefined" && "speechSynthesis" in window && text) {
        try {
          const cleaned = toNaturalSpeech(text, langCode);
          const chunks = splitSpeechChunks(cleaned);
          if (chunks.length === 0) return false;

          const meta = getLanguageMeta(langCode);
          const voices = window.speechSynthesis.getVoices?.() || [];
          const naturalVoice = pickNaturalVoice(voices, langCode);
          const baseRate = prefs.senior_mode_enabled ? 0.9 : 0.97;
          const basePitch = 1.03;

          setSpeaking(true);

          const speakChunk = (index) => {
            if (speechSeqRef.current !== seq) return;
            if (index >= chunks.length) {
              setSpeaking(false);
              return;
            }
            const utter = new SpeechSynthesisUtterance(chunks[index]);
            utter.lang = naturalVoice?.lang || meta.bcp47;
            if (naturalVoice) utter.voice = naturalVoice;
            utter.rate = baseRate;
            utter.pitch = basePitch;
            utter.onstart = () => {
              if (speechSeqRef.current === seq) setSpeaking(true);
            };
            utter.onend = () => {
              if (speechSeqRef.current !== seq) return;
              if (index + 1 < chunks.length) {
                speechTimerRef.current = setTimeout(() => speakChunk(index + 1), 140);
              } else {
                setSpeaking(false);
              }
            };
            utter.onerror = () => {
              if (speechSeqRef.current === seq) {
                setSpeaking(false);
                onPlaybackError?.();
              }
            };
            window.speechSynthesis.speak(utter);
          };

          speakChunk(0);
          return true;
        } catch {
          setSpeaking(false);
        }
      }
      return false;
    },
    [prefs.preferred_language, prefs.senior_mode_enabled, stopSpeaking],
  );

  const t = useCallback(
    (key, varsOrFallback, fallback) => translate(prefs.preferred_language || "en", key, varsOrFallback, fallback),
    [prefs.preferred_language],
  );

  const languageMeta = getLanguageMeta(prefs.preferred_language);

  return (
    <PreferencesContext.Provider
      value={{
        prefs,
        languages: LANGUAGES,
        language: prefs.preferred_language || "en",
        languageMeta,
        seniorMode: Boolean(prefs.senior_mode_enabled),
        fontSize: prefs.font_size || "normal",
        contrast: prefs.contrast_preference || "standard",
        voiceEnabled: prefs.voice_enabled !== false,
        onboardingCompleted: Boolean(prefs.onboarding_completed),
        speaking,
        t,
        speak,
        stopSpeaking,
        updatePreferences,
      }}
    >
      {children}
    </PreferencesContext.Provider>
  );
}

export function usePreferences() {
  const ctx = useContext(PreferencesContext);
  if (!ctx) throw new Error("usePreferences must be used inside PreferencesProvider");
  return ctx;
}

export function useLanguage() {
  const ctx = usePreferences();
  return {
    language: ctx.language,
    languageMeta: ctx.languageMeta,
    languages: ctx.languages,
    t: ctx.t,
    setLanguage: (code) => ctx.updatePreferences({ preferred_language: code }),
  };
}
