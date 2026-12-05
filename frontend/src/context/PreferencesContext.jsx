import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { patientService } from "@/services/patientService";
import { getLanguageMeta, LANGUAGES } from "@/i18n/languages";
import { translate } from "@/i18n/translations";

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
    (text, { language, audioBase64 } = {}) => {
      const langCode = language || prefs.preferred_language || "en";
      stopSpeaking();
      if (!text && !audioBase64) return false;

      if (audioBase64) {
        try {
          const audio = new Audio(`data:audio/wav;base64,${audioBase64}`);
          audioRef.current = audio;
          setSpeaking(true);
          audio.onended = () => setSpeaking(false);
          audio.onerror = () => setSpeaking(false);
          void audio.play();
          return true;
        } catch {
          setSpeaking(false);
        }
      }

      if (typeof window !== "undefined" && "speechSynthesis" in window && text) {
        try {
          const utter = new SpeechSynthesisUtterance(text);
          const meta = getLanguageMeta(langCode);
          utter.lang = meta.bcp47;
          utter.rate = prefs.senior_mode_enabled ? 0.92 : 1.0;
          const voices = window.speechSynthesis.getVoices?.() || [];
          const match = voices.find((v) => v.lang?.toLowerCase().startsWith(langCode));
          if (match) utter.voice = match;
          utter.onstart = () => setSpeaking(true);
          utter.onend = () => setSpeaking(false);
          utter.onerror = () => setSpeaking(false);
          setSpeaking(true);
          window.speechSynthesis.speak(utter);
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
