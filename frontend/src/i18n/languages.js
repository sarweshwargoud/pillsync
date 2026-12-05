export const LANGUAGES = [
  // Primary prioritized UI + speech-target languages
  { code: "en", name: "English", nativeName: "English", bcp47: "en-IN", uiSupported: true, speechTested: true, priority: 1 },
  { code: "te", name: "Telugu", nativeName: "తెలుగు", bcp47: "te-IN", uiSupported: true, speechTested: true, priority: 2 },
  { code: "hi", name: "Hindi", nativeName: "हिन्दी", bcp47: "hi-IN", uiSupported: true, speechTested: true, priority: 3 },
  { code: "ta", name: "Tamil", nativeName: "தமிழ்", bcp47: "ta-IN", uiSupported: true, speechTested: false, priority: 4 },
  { code: "kn", name: "Kannada", nativeName: "ಕನ್ನಡ", bcp47: "kn-IN", uiSupported: true, speechTested: false, priority: 5 },
  { code: "ml", name: "Malayalam", nativeName: "മലയാളം", bcp47: "ml-IN", uiSupported: true, speechTested: false, priority: 6 },

  // Remaining languages from the Eighth Schedule of the Indian Constitution (text/translation fallback architecture)
  { code: "bn", name: "Bengali", nativeName: "বাংলা", bcp47: "bn-IN", uiSupported: false, speechTested: false, priority: 7 },
  { code: "mr", name: "Marathi", nativeName: "मराठी", bcp47: "mr-IN", uiSupported: false, speechTested: false, priority: 8 },
  { code: "gu", name: "Gujarati", nativeName: "ગુજરાતી", bcp47: "gu-IN", uiSupported: false, speechTested: false, priority: 9 },
  { code: "pa", name: "Punjabi", nativeName: "ਪੰਜਾਬੀ", bcp47: "pa-IN", uiSupported: false, speechTested: false, priority: 10 },
  { code: "or", name: "Odia", nativeName: "ଓଡ଼ିଆ", bcp47: "or-IN", uiSupported: false, speechTested: false, priority: 11 },
  { code: "as", name: "Assamese", nativeName: "অসমীয়া", bcp47: "as-IN", uiSupported: false, speechTested: false, priority: 12 },
  { code: "ur", name: "Urdu", nativeName: "اردو", bcp47: "ur-IN", uiSupported: false, speechTested: false, priority: 13 },
  { code: "sa", name: "Sanskrit", nativeName: "संस्कृतम्", bcp47: "sa-IN", uiSupported: false, speechTested: false, priority: 14 },
  { code: "kok", name: "Konkani", nativeName: "कोंकणी", bcp47: "kok-IN", uiSupported: false, speechTested: false, priority: 15 },
  { code: "ne", name: "Nepali", nativeName: "नेपाली", bcp47: "ne-NP", uiSupported: false, speechTested: false, priority: 16 },
  { code: "brx", name: "Bodo", nativeName: "बड़ो", bcp47: "brx-IN", uiSupported: false, speechTested: false, priority: 17 },
  { code: "doi", name: "Dogri", nativeName: "डोगरी", bcp47: "doi-IN", uiSupported: false, speechTested: false, priority: 18 },
  { code: "ks", name: "Kashmiri", nativeName: "کٲشُر", bcp47: "ks-IN", uiSupported: false, speechTested: false, priority: 19 },
  { code: "mai", name: "Maithili", nativeName: "मैथिली", bcp47: "mai-IN", uiSupported: false, speechTested: false, priority: 20 },
  { code: "mni", name: "Manipuri", nativeName: "মৈতৈলোন্", bcp47: "mni-IN", uiSupported: false, speechTested: false, priority: 21 },
  { code: "sat", name: "Santali", nativeName: "ᱥᱟᱱᱛᱟᱲᱤ", bcp47: "sat-IN", uiSupported: false, speechTested: false, priority: 22 },
  { code: "sd", name: "Sindhi", nativeName: "सिन्धी", bcp47: "sd-IN", uiSupported: false, speechTested: false, priority: 23 },
];

export const LANGUAGE_MAP = Object.fromEntries(LANGUAGES.map((l) => [l.code, l]));

export function getLanguageMeta(code) {
  return LANGUAGE_MAP[code] || LANGUAGE_MAP.en;
}
