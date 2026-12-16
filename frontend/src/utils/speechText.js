import { getLanguageMeta } from "@/i18n/languages";

const NATURAL_VOICE_HINTS = [
  "natural",
  "neural",
  "online",
  "google",
  "wavenet",
  "aria",
  "jenny",
  "sonia",
  "libby",
  "ava",
  "emma",
  "andrew",
  "brian",
  "neerja",
  "prabhat",
  "swara",
  "shruti",
  "madhur",
  "mohan",
  "pallavi",
  "valluvar",
  "sapna",
  "gagan",
  "sohana",
  "midhun",
];

const ROBOTIC_VOICE_HINTS = ["desktop", "espeak", "festival", "mbrola", "pico"];

/**
 * Clean and normalize clinical/markdown text so browser TTS speaks naturally
 * like a calm human companion instead of reading symbols or raw punctuation.
 */
export function toNaturalSpeech(rawText, langCode = "en") {
  let s = String(rawText || "").trim();
  if (!s) return "";

  const lang = String(langCode || "en").toLowerCase();

  // Strip markdown links and bare URLs
  s = s.replace(/\[([^\]]+)\]\((?:https?:\/\/|\/)[^)]+\)/g, "$1");
  s = s.replace(/https?:\/\/\S+/g, "");

  // Expand tilde approximate numbers before stripping markdown punctuation
  if (lang === "te") {
    s = s.replace(/~\s*(\d+)/g, "సుమారు $1");
  } else if (lang === "hi") {
    s = s.replace(/~\s*(\d+)/g, "लगभग $1");
  } else {
    s = s.replace(/~\s*(\d+)/g, "about $1");
  }

  // Strip fenced/inline code, bold/italic markers, headings
  s = s.replace(/```[\s\S]*?```/g, " ");
  s = s.replace(/`([^`]+)`/g, "$1");
  s = s.replace(/\*\*([^*]+)\*\*/g, "$1");
  s = s.replace(/__([^_]+)__/g, "$1");
  s = s.replace(/[*_~`#]+/g, " ");

  // Convert line-start bullets / list numbers into natural spoken breaks
  const lines = s
    .split(/\r?\n/)
    .map((ln) => ln.replace(/^\s*(?:[-•*]|\d+[.)])\s+/, "").trim())
    .filter(Boolean)
    .map((ln) => (/[.!?।,;:\u0964]$/.test(ln) ? ln : `${ln}.`));
  s = lines.join(" ");

  // Unwrap parentheticals into smooth spoken pauses
  if (lang === "en") {
    s = s.replace(/\(\s*(\d{1,2}:\d{2}\s*(?:AM|PM|am|pm))\s*\)/g, " at $1");
  }
  s = s.replace(/\(([^)]+)\)/g, ", $1,");

  // Soften separators TTS tends to pause awkwardly or read strangely
  s = s.replace(/;/g, ". ");
  s = s.replace(/[·|—–]/g, ", ");

  if (lang === "te") {
    s = s.replace(/(\d+(?:\.\d+)?)\s*%/g, "$1 శాతం");
    s = s.replace(/&/g, " మరియు ");
  } else if (lang === "hi") {
    s = s.replace(/(\d+(?:\.\d+)?)\s*%/g, "$1 प्रतिशत");
    s = s.replace(/&/g, " और ");
  } else {
    s = s.replace(/(\d+(?:\.\d+)?)\s*%/g, "$1 percent");
    s = s.replace(/&/g, " and ");
    s = s.replace(/\bn\/a\b/gi, "not available yet");
    s = s.replace(/\b(\d+(?:\.\d+)?)\s*mg\b/gi, "$1 milligrams");
    s = s.replace(/\b(\d+(?:\.\d+)?)\s*mcg\b/gi, "$1 micrograms");
    s = s.replace(/\b(\d+(?:\.\d+)?)\s*ml\b/gi, "$1 milliliters");
    s = s.replace(/\b1\s*tabs?\b/gi, "1 tablet");
    s = s.replace(/\b(\d+)\s*tabs?\b/gi, "$1 tablets");
    s = s.replace(/\b1\s*caps?\b/gi, "1 capsule");
    s = s.replace(/\b(\d+)\s*caps?\b/gi, "$1 capsules");
  }

  // Turn label colons ("Confirmed: ...", "Next dose: ...") into commas while keeping clock times like 8:00 intact
  s = s.replace(/([^\d]):(?=\s)/g, "$1,");

  // Normalize punctuation & whitespace
  s = s.replace(/\s+([,.!?।])/g, "$1");
  s = s.replace(/([,.])\s*([,.])+/g, "$1");
  s = s.replace(/,\s*\./g, ".");
  s = s.replace(/\s{2,}/g, " ").trim();
  return s;
}

/**
 * Split speech into natural sentence-sized chunks so consecutive sentences
 * get a brief human breathing pause instead of one rushed monotone stream.
 */
export function splitSpeechChunks(text) {
  const s = String(text || "").trim();
  if (!s) return [];

  const rawParts = s
    .split(/(?<=[.!?।])\s+/)
    .map((p) => p.trim())
    .filter(Boolean);

  if (rawParts.length <= 1 && s.length > 180) {
    return s
      .split(/,\s+/)
      .reduce((acc, piece) => {
        const last = acc[acc.length - 1];
        if (last && `${last}, ${piece}`.length <= 160) {
          acc[acc.length - 1] = `${last}, ${piece}`;
        } else {
          acc.push(piece);
        }
        return acc;
      }, []);
  }

  return rawParts.length ? rawParts : [s];
}

/**
 * Pick the most natural-sounding browser SpeechSynthesis voice for the chosen language.
 */
export function pickNaturalVoice(voices, langCode = "en") {
  if (!Array.isArray(voices) || voices.length === 0) return null;

  const base = String(langCode || "en").toLowerCase().split("-")[0];
  const meta = getLanguageMeta(base);
  const preferredLocale = (meta?.bcp47 || base).toLowerCase();

  const matching = voices.filter((v) => {
    const vLang = (v.lang || "").toLowerCase();
    return vLang === base || vLang.startsWith(`${base}-`) || vLang.startsWith(`${base}_`);
  });

  if (matching.length === 0) return null;

  const scoreVoice = (v) => {
    let score = 0;
    const vLang = (v.lang || "").toLowerCase().replace("_", "-");
    const name = (v.name || "").toLowerCase();

    if (vLang === preferredLocale) score += 25;
    else if (base === "en" && (vLang === "en-in" || vLang === "en-us" || vLang === "en-gb")) score += 15;

    for (const hint of NATURAL_VOICE_HINTS) {
      if (name.includes(hint)) {
        score += hint === "natural" || hint === "neural" ? 80 : 60;
        break;
      }
    }

    for (const bad of ROBOTIC_VOICE_HINTS) {
      if (name.includes(bad)) {
        score -= 25;
        break;
      }
    }

    if (v.localService === false) score += 12;
    if (name.includes("female") || name.includes("aria") || name.includes("jenny") || name.includes("swara")) {
      score += 5;
    }
    return score;
  };

  return [...matching].sort((a, b) => scoreVoice(b) - scoreVoice(a))[0] || matching[0];
}
