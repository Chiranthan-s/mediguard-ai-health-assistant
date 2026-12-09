import "dotenv/config";
import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI, Type } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

async function generateContentWithRetry(
  params: Omit<Parameters<typeof ai.models.generateContent>[0], "model">
) {
  const candidateModels = ["gemini-2.5-flash", "gemini-4-hydrogen", "gemini-3.1-flash-lite"];
  let lastError: unknown;
  for (let i = 0; i < candidateModels.length; i++) {
    try {
      return await ai.models.generateContent({
        ...params,
        model: candidateModels[i],
      });
    } catch (err: unknown) {
      lastError = err;
      const errObj = err as { status?: number; message?: string };
      const status = typeof errObj?.status === "number" ? errObj.status : 0;
      const msg = String(errObj?.message || "");
      const isFallbackEligible =
        status === 503 ||
        status === 429 ||
        status === 404 ||
        msg.includes("UNAVAILABLE") ||
        msg.includes("NOT_FOUND") ||
        msg.includes("high demand");
      if (!isFallbackEligible || i === candidateModels.length - 1) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 750 * (i + 1)));
    }
  }
  throw lastError;
}

const INDIAN_SCHEDULED_LANGUAGES: Record<string, { name: string; nativeName: string; bcp47: string; script: string }> = {
  en: { name: "Indian English", nativeName: "English", bcp47: "en-IN", script: "Latin" },
  hi: { name: "Hindi", nativeName: "हिन्दी", bcp47: "hi-IN", script: "Devanagari" },
  bn: { name: "Bengali", nativeName: "বাংলা", bcp47: "bn-IN", script: "Bengali" },
  te: { name: "Telugu", nativeName: "తెలుగు", bcp47: "te-IN", script: "Telugu" },
  mr: { name: "Marathi", nativeName: "मराठी", bcp47: "mr-IN", script: "Devanagari" },
  ta: { name: "Tamil", nativeName: "தமிழ்", bcp47: "ta-IN", script: "Tamil" },
  ur: { name: "Urdu", nativeName: "اردو", bcp47: "ur-IN", script: "Perso-Arabic Nastaliq" },
  gu: { name: "Gujarati", nativeName: "ગુજરાતી", bcp47: "gu-IN", script: "Gujarati" },
  kn: { name: "Kannada", nativeName: "ಕನ್ನಡ", bcp47: "kn-IN", script: "Kannada" },
  or: { name: "Odia", nativeName: "ଓଡ଼ିଆ", bcp47: "or-IN", script: "Odia" },
  ml: { name: "Malayalam", nativeName: "മലയാളം", bcp47: "ml-IN", script: "Malayalam" },
  pa: { name: "Punjabi", nativeName: "ਪੰਜਾਬੀ", bcp47: "pa-IN", script: "Gurmukhi" },
  as: { name: "Assamese", nativeName: "অসমীয়া", bcp47: "as-IN", script: "Assamese/Bengali" },
  mai: { name: "Maithili", nativeName: "मैथिली", bcp47: "mai-IN", script: "Devanagari" },
  sat: { name: "Santali", nativeName: "ᱥᱟᱱᱛᱟᱲᱤ", bcp47: "sat-IN", script: "Ol Chiki" },
  ks: { name: "Kashmiri", nativeName: "कॉशुर", bcp47: "ks-IN", script: "Devanagari / Perso-Arabic" },
  ne: { name: "Nepali", nativeName: "नेपाली", bcp47: "ne-IN", script: "Devanagari" },
  kok: { name: "Konkani", nativeName: "कोंकणी", bcp47: "kok-IN", script: "Devanagari" },
  sd: { name: "Sindhi", nativeName: "سنڌي", bcp47: "sd-IN", script: "Arabic / Devanagari" },
  doi: { name: "Dogri", nativeName: "डोगरी", bcp47: "doi-IN", script: "Devanagari" },
  mni: { name: "Manipuri", nativeName: "ꯃꯩꯇꯩꯂꯣꯟ", bcp47: "mni-IN", script: "Meitei Mayek" },
  brx: { name: "Bodo", nativeName: "बड़ो", bcp47: "brx-IN", script: "Devanagari" },
  sa: { name: "Sanskrit", nativeName: "संस्कृतम्", bcp47: "sa-IN", script: "Devanagari" },
};

function describeTargetLanguage(targetLangRaw: unknown, customNameRaw: unknown) {
  const key = typeof targetLangRaw === "string" ? targetLangRaw.trim() : "hi";
  const custom = typeof customNameRaw === "string" ? customNameRaw.trim().slice(0, 80) : "";
  if (key.startsWith("custom:") || custom) {
    const dialectName = custom || key.replace(/^custom:/, "").trim() || "Regional Dialect";
    return {
      key: `custom:${dialectName.toLowerCase()}`,
      label: `${dialectName} (everyday spoken Indian regional phrasing in natural script/Devanagari)`,
      bcp47: "hi-IN",
    };
  }
  const meta = INDIAN_SCHEDULED_LANGUAGES[key];
  if (meta) {
    return {
      key,
      label: `${meta.name} — ${meta.nativeName} (${meta.script} script, natural everyday phrasing)`,
      bcp47: meta.bcp47,
    };
  }
  return {
    key: "hi",
    label: "Hindi — हिन्दी (Devanagari script, natural everyday phrasing)",
    bcp47: "hi-IN",
  };
}

interface MedicineRecord {
  salt: string;
  form: string;
  purpose: string;
  food_rule: string;
  timing: string[];
  brand_price: number;
  generic_price: number;
}

const MEDICINES_DB: Record<string, MedicineRecord> = {
  "Dolo 650": {
    salt: "Paracetamol 650mg",
    form: "Tablet",
    purpose: "Fever & mild-to-moderate pain relief",
    food_rule: "After Food",
    timing: ["Morning", "Night"],
    brand_price: 34.0,
    generic_price: 10.0,
  },
  "Augmentin 625 Duo": {
    salt: "Amoxicillin 500mg + Clavulanic Acid 125mg",
    form: "Tablet",
    purpose: "Broad-spectrum bacterial infections",
    food_rule: "After Food",
    timing: ["Morning", "Night"],
    brand_price: 223.0,
    generic_price: 75.0,
  },
  "Combiflam": {
    salt: "Ibuprofen 400mg + Paracetamol 325mg",
    form: "Tablet",
    purpose: "Pain, inflammation & fever",
    food_rule: "After Food",
    timing: ["Morning", "Night"],
    brand_price: 45.0,
    generic_price: 14.0,
  },
  "Pan-D": {
    salt: "Pantoprazole 40mg + Domperidone 30mg",
    form: "Capsule",
    purpose: "Acidity, GERD & nausea relief",
    food_rule: "Before Food",
    timing: ["Morning"],
    brand_price: 199.0,
    generic_price: 42.0,
  },
  "Azithral 500": {
    salt: "Azithromycin 500mg",
    form: "Tablet",
    purpose: "Respiratory & throat bacterial infections",
    food_rule: "Before Food",
    timing: ["Afternoon"],
    brand_price: 132.0,
    generic_price: 48.0,
  },
  "Ascoril LS Syrup": {
    salt: "Ambroxol + Levosalbutamol + Guaifenesin",
    form: "Syrup (10ml)",
    purpose: "Wet cough & mucus clearance",
    food_rule: "After Food",
    timing: ["Morning", "Afternoon", "Night"],
    brand_price: 118.0,
    generic_price: 45.0,
  },
  "Allegra 120": {
    salt: "Fexofenadine 120mg",
    form: "Tablet",
    purpose: "Allergic rhinitis, sneezing & itching",
    food_rule: "After Food",
    timing: ["Night"],
    brand_price: 218.0,
    generic_price: 55.0,
  },
  "Ecosprin 75": {
    salt: "Aspirin 75mg",
    form: "Tablet",
    purpose: "Blood thinner / cardiovascular protection",
    food_rule: "After Food",
    timing: ["Afternoon"],
    brand_price: 6.0,
    generic_price: 3.0,
  },
};

const INTERACTION_RULES = [
  {
    salt_a: "Paracetamol",
    salt_b: "Paracetamol",
    severity: "HIGH",
    warning:
      "Duplicate Paracetamol detected! Taking multiple Paracetamol brands together risks liver toxicity.",
  },
  {
    salt_a: "Ibuprofen",
    salt_b: "Aspirin",
    severity: "HIGH",
    warning:
      "NSAID + Blood Thinner clash: Increases risk of stomach bleeding and reduces Aspirin's heart protection.",
  },
  {
    salt_a: "Amoxicillin",
    salt_b: "Azithromycin",
    severity: "MODERATE",
    warning:
      "Dual antibiotic overlap: Combining bacteriostatic and bactericidal antibiotics may reduce effectiveness.",
  },
];

function similarityRatio(a: string, b: string): number {
  const s1 = a.toLowerCase();
  const s2 = b.toLowerCase();
  if (s1 === s2) return 1;
  const len1 = s1.length;
  const len2 = s2.length;
  if (len1 === 0 || len2 === 0) return 0;

  const dp: number[][] = Array.from({ length: len1 + 1 }, () =>
    new Array<number>(len2 + 1).fill(0)
  );
  for (let i = 1; i <= len1; i++) {
    for (let j = 1; j <= len2; j++) {
      if (s1[i - 1] === s2[j - 1]) {
        dp[i][j] = dp[i - 1][j - 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i - 1][j], dp[i][j - 1]);
      }
    }
  }
  return (2 * dp[len1][len2]) / (len1 + len2);
}

function resolveMedicine(
  queryName: string
): [string, MedicineRecord] | [null, null] {
  const cleaned = queryName.trim();
  if (!cleaned) return [null, null];

  for (const name of Object.keys(MEDICINES_DB)) {
    if (name.toLowerCase() === cleaned.toLowerCase()) {
      return [name, MEDICINES_DB[name]];
    }
  }

  let bestName: string | null = null;
  let bestScore = 0;
  for (const name of Object.keys(MEDICINES_DB)) {
    const score = similarityRatio(cleaned, name);
    if (score >= 0.55 && score > bestScore) {
      bestScore = score;
      bestName = name;
    }
  }

  if (bestName) {
    return [bestName, MEDICINES_DB[bestName]];
  }
  return [null, null];
}

function buildClinicalInteractionFallback(rawMeds: string[]) {
  const resolved = rawMeds.map((name) => {
    const clean = name.split("(")[0].trim();
    const [matchedName, info] = resolveMedicine(clean);
    return {
      input: name,
      name: matchedName || clean,
      salt: info ? info.salt : clean,
    };
  });

  const flagged: Array<{
    pair: string;
    severity: string;
    reason_en: string;
    reason_hi: string;
    reason_kn: string;
    reason_ta: string;
    reason_te: string;
    reason_mr: string;
  }> = [];
  let maxRisk: "SAFE" | "MILD_CAUTION" | "HIGH_RISK" = "SAFE";

  for (let i = 0; i < resolved.length; i++) {
    for (let j = i + 1; j < resolved.length; j++) {
      const m1 = resolved[i];
      const m2 = resolved[j];
      const s1 = m1.salt.toLowerCase();
      const s2 = m2.salt.toLowerCase();
      for (const rule of INTERACTION_RULES) {
        const a = rule.salt_a.toLowerCase();
        const b = rule.salt_b.toLowerCase();
        if ((s1.includes(a) && s2.includes(b)) || (s1.includes(b) && s2.includes(a))) {
          if (rule.severity === "HIGH") maxRisk = "HIGH_RISK";
          else if (maxRisk !== "HIGH_RISK") maxRisk = "MILD_CAUTION";
          flagged.push({
            pair: `${m1.name} + ${m2.name}`,
            severity: rule.severity,
            reason_en: rule.warning,
            reason_hi: `${m1.name} और ${m2.name} में संभावित दवा टकराव: ${rule.warning}`,
            reason_kn: `${m1.name} ಮತ್ತು ${m2.name} ನಡುವೆ ಎಚ್ಚರಿಕೆ: ${rule.warning}`,
            reason_ta: `${m1.name} மற்றும் ${m2.name} இடையே எச்சரிக்கை: ${rule.warning}`,
            reason_te: `${m1.name} మరియు ${m2.name} మధ్య జాగ్రత్త: ${rule.warning}`,
            reason_mr: `${m1.name} आणि ${m2.name} मध्ये सावधगिरी: ${rule.warning}`,
          });
        }
      }
    }
  }

  const isHigh = maxRisk === "HIGH_RISK";
  const isMild = maxRisk === "MILD_CAUTION";
  const summaryEn =
    flagged.length > 0
      ? flagged.map((f) => `${f.pair}: ${f.reason_en}`).join(" ")
      : `No known duplicate-salt or major clinical clashes detected across ${rawMeds.join(", ")} in offline screening.`;

  return {
    risk_level: maxRisk,
    source: "clinical_rule_engine",
    en: {
      badge_label: isHigh
        ? "High Risk — Consult Doctor Immediately"
        : isMild
          ? "Mild Caution — Space Doses"
          : "Safe to Combine",
      headline: isHigh
        ? "Duplicate Salt or High-Risk Interaction Detected"
        : isMild
          ? "Moderate Caution Recommended"
          : "No Major Interaction Found (Rule Screening)",
      simple_explanation: summaryEn,
      action_tip: isHigh
        ? "Do not take these together without confirming with your prescribing doctor or pharmacist."
        : isMild
          ? "Space doses appropriately and check with your pharmacist."
          : "Follow prescribed Before/After Food schedule.",
      spoken_summary: summaryEn,
    },
    hi: {
      badge_label: isHigh ? "उच्च जोखिम — तुरंत डॉक्टर से पूछें" : isMild ? "हल्की सावधानी" : "संयोजन सुरक्षित",
      headline: isHigh ? "समान घटक या गंभीर टकराव मिला" : isMild ? "दवाओं के बीच सावधानी रखें" : "कोई बड़ा टकराव नहीं मिला",
      simple_explanation: flagged.length > 0 ? flagged.map((f) => f.reason_hi).join(" ") : `${rawMeds.join(", ")} के बीच कोई ज्ञात गंभीर टकराव नहीं मिला।`,
      action_tip: isHigh ? "बिना डॉक्टर की सलाह के इन्हें एक साथ न लें।" : "निर्धारित भोजन नियम के अनुसार लें।",
      spoken_summary: flagged.length > 0 ? flagged.map((f) => f.reason_hi).join(" ") : `${rawMeds.join(", ")} में कोई गंभीर टकराव नहीं मिला।`,
    },
    kn: {
      badge_label: isHigh ? "ಹೆಚ್ಚಿನ ಅಪಾಯ — ವೈದ್ಯರನ್ನು ಸಂಪರ್ಕಿಸಿ" : isMild ? "ಸೌಮ್ಯ ಎಚ್ಚರಿಕೆ" : "ಸುರಕ್ಷಿತ ಸಂಯೋಜನೆ",
      headline: isHigh ? "ಒಂದೇ ಘಟಕ ಅಥವಾ ಗಂಭೀರ ಎಚ್ಚರಿಕೆ ಪತ್ತೆಯಾಗಿದೆ" : isMild ? "ಅಂತರ ಕಾಯ್ದುಕೊಳ್ಳಿ" : "ಯಾವುದೇ ಪ್ರಮುಖ ತೊಂದರೆ ಕಂಡುಬಂದಿಲ್ಲ",
      simple_explanation: flagged.length > 0 ? flagged.map((f) => f.reason_kn).join(" ") : `${rawMeds.join(", ")} ನಡುವೆ ಪ್ರಮುಖ ಔಷಧ ತೊಂದರೆ ಕಂಡುಬಂದಿಲ್ಲ.`,
      action_tip: isHigh ? "ವೈದ್ಯರ ಸಲಹೆ ಇಲ್ಲದೆ ಒಟ್ಟಿಗೆ ಸೇವಿಸಬೇಡಿ." : "ಸೂಚಿಸಿದ ಊಟದ ಸಮಯದಂತೆ ತೆಗೆದುಕೊಳ್ಳಿ.",
      spoken_summary: flagged.length > 0 ? flagged.map((f) => f.reason_kn).join(" ") : `${rawMeds.join(", ")} ನಡುವೆ ಪ್ರಮುಖ ತೊಂದರೆ ಕಂಡುಬಂದಿಲ್ಲ.`,
    },
    ta: {
      badge_label: isHigh ? "அதிக ஆபத்து — மருத்துவரை அணுகவும்" : isMild ? "மிதமான எச்சரிக்கை" : "பாதுகாப்பான சேர்க்கை",
      headline: isHigh ? "ஒரே உப்பு அல்லது முக்கிய எச்சரிக்கை" : isMild ? "கவனமாக எடுத்துக்கொள்ளவும்" : "பெரிய எதிர்வினை எதுவும் இல்லை",
      simple_explanation: flagged.length > 0 ? flagged.map((f) => f.reason_ta).join(" ") : `${rawMeds.join(", ")} இடையே பெரிய மருந்து முரண்பாடு இல்லை.`,
      action_tip: isHigh ? "மருத்துவரின் ஆலோசனை இல்லாமல் ஒன்றாக எடுக்க வேண்டாம்." : "உணவு நேர வழிமுறைகளைப் பின்பற்றவும்.",
      spoken_summary: flagged.length > 0 ? flagged.map((f) => f.reason_ta).join(" ") : `${rawMeds.join(", ")} இடையே பெரிய முரண்பாடு இல்லை.`,
    },
    te: {
      badge_label: isHigh ? "అధిక ప్రమాదం — వైద్యుడిని సంప్రదించండి" : isMild ? "స్వల్ప జాగ్రత్త" : "సురక్షిత కలయిక",
      headline: isHigh ? "ఒకే రకమైన సాల్ట్ లేదా ప్రమాదం గుర్తించబడింది" : isMild ? "జాగ్రత్త అవసరం" : "ప్రధాన సమస్య ఏదీ కనుగొనబడలేదు",
      simple_explanation: flagged.length > 0 ? flagged.map((f) => f.reason_te).join(" ") : `${rawMeds.join(", ")} మధ్య పెద్ద మందుల ఘర్షణ కనిపించలేదు.`,
      action_tip: isHigh ? "వైద్యుడి సలహా లేకుండా కలిపి తీసుకోవద్దు." : "భోజన సమయ నియమాలను పాటించండి.",
      spoken_summary: flagged.length > 0 ? flagged.map((f) => f.reason_te).join(" ") : `${rawMeds.join(", ")} మధ్య పెద్ద ఘర్షణ కనిపించలేదు.`,
    },
    mr: {
      badge_label: isHigh ? "उच्च धोका — डॉक्टरांचा सल्ला घ्या" : isMild ? "सौम्य सावधगिरी" : "संयोजन सुरक्षित",
      headline: isHigh ? "समान घटक किंवा गंभीर धोका आढळला" : isMild ? "औषधांमध्ये अंतर ठेवा" : "कोणताही मोठा धोका आढळला नाही",
      simple_explanation: flagged.length > 0 ? flagged.map((f) => f.reason_mr).join(" ") : `${rawMeds.join(", ")} मध्ये कोणतीही मोठी औषध प्रतिक्रिया आढळली नाही.`,
      action_tip: isHigh ? "डॉक्टरांच्या सल्ल्याशिवाय ही औषधे एकत्र घेऊ नका." : "जेवणाच्या वेळेनुसार डोस घ्या.",
      spoken_summary: flagged.length > 0 ? flagged.map((f) => f.reason_mr).join(" ") : `${rawMeds.join(", ")} मध्ये मोठी प्रतिक्रिया आढळली नाही.`,
    },
    flagged_pairs: flagged,
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "12mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok", aiConfigured: Boolean(process.env.GEMINI_API_KEY) });
  });

  // Existing Prescription Analyzer Endpoint (mirrors Flask /api/analyze)
  app.post("/api/analyze", (req, res) => {
    const rawList = Array.isArray(req.body?.medicines)
      ? req.body.medicines
      : [];

    const matchedItems: Array<
      MedicineRecord & {
        input_name: string;
        matched_name: string;
        savings: number;
      }
    > = [];
    const unrecognized: string[] = [];
    let totalBrand = 0;
    let totalGeneric = 0;

    for (const rawItem of rawList) {
      const item = String(rawItem ?? "");
      const [matchedName, info] = resolveMedicine(item);
      if (matchedName && info) {
        const savings = Number(
          (info.brand_price - info.generic_price).toFixed(2)
        );
        totalBrand += info.brand_price;
        totalGeneric += info.generic_price;
        matchedItems.push({
          input_name: item,
          matched_name: matchedName,
          ...info,
          savings,
        });
      } else if (item.trim()) {
        unrecognized.push(item);
      }
    }

    const alerts: Array<{
      pair: string;
      severity: string;
      warning: string;
    }> = [];

    for (let i = 0; i < matchedItems.length; i++) {
      for (let j = i + 1; j < matchedItems.length; j++) {
        const med1 = matchedItems[i];
        const med2 = matchedItems[j];
        for (const rule of INTERACTION_RULES) {
          const s1 = med1.salt.toLowerCase();
          const s2 = med2.salt.toLowerCase();
          const ra = rule.salt_a.toLowerCase();
          const rb = rule.salt_b.toLowerCase();
          if ((s1.includes(ra) && s2.includes(rb)) || (s1.includes(rb) && s2.includes(ra))) {
            alerts.push({
              pair: `${med1.matched_name} + ${med2.matched_name}`,
              severity: rule.severity,
              warning: rule.warning,
            });
          }
        }
      }
    }

    res.json({
      medicines: matchedItems,
      unrecognized,
      interactions: alerts,
      summary: {
        total_brand_cost: Number(totalBrand.toFixed(2)),
        total_generic_cost: Number(totalGeneric.toFixed(2)),
        total_savings: Number((totalBrand - totalGeneric).toFixed(2)),
      },
    });
  });

  // Feature 1: AI Medicine Photo & Strip Scanner using Gemini Vision (6 Indian Languages)
  app.post("/api/scan-medicine", async (req, res) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error:
          "Live AI photo scanning is currently in offline mode. Use 'Try Sample Demo Scan' or search your medicine by name above.",
        offline_fallback_available: true,
      });
      return;
    }

    const rawImage = typeof req.body?.imageBase64 === "string" ? req.body.imageBase64 : "";
    let mimeType = typeof req.body?.mimeType === "string" ? req.body.mimeType : "image/jpeg";

    if (!rawImage) {
      res.status(400).json({ error: "No image data was provided." });
      return;
    }

    let base64Data = rawImage.trim();
    const dataUrlMatch = base64Data.match(/^data:([^;]+);base64,(.+)$/);
    if (dataUrlMatch) {
      mimeType = dataUrlMatch[1];
      base64Data = dataUrlMatch[2];
    }

    if (!mimeType.startsWith("image/")) {
      res.status(400).json({ error: "Uploaded file must be an image." });
      return;
    }

    try {
      const promptText = [
        "Examine this medicine image carefully (tablet strip, blister pack back, syrup bottle, drops, ointment tube, injection vial, or carton), even if tilted, cropped, or slightly blurred.",
        "Extract Medicine Name (brand_name), Manufacturer (manufacturer), Exact Generic Salt / Composition (generic_salt), Form (dosage_form), structured Morning/Afternoon/Night timing_slots, Before/After Food food_timing, plain-language explanation, adult & pediatric dosage, side effects, critical warnings (pregnancy, driving, alcohol, Schedule H/H1), and Indian Jan Aushadhi generic equivalents in INR.",
        "If no medicine packaging is visible, set is_medicine_detected to false and explain clearly.",
        "Also provide natural, patient-friendly translations in Hindi (hi), Kannada (kn), Tamil (ta), Telugu (te), and Marathi (mr) so non-English readers across India can read and listen via voice output.",
      ].join(" ");

      const localizedSchema = {
        type: Type.OBJECT,
        required: [
          "what_it_treats",
          "dosage_timing_summary",
          "adult_dosage_guidance",
          "pediatric_dosage_guidance",
          "schedule_h_alert",
          "common_side_effects",
          "key_warnings",
          "spoken_summary",
        ],
        properties: {
          what_it_treats: { type: Type.STRING },
          dosage_timing_summary: { type: Type.STRING },
          adult_dosage_guidance: { type: Type.STRING },
          pediatric_dosage_guidance: { type: Type.STRING },
          schedule_h_alert: { type: Type.STRING },
          common_side_effects: { type: Type.ARRAY, items: { type: Type.STRING } },
          key_warnings: { type: Type.ARRAY, items: { type: Type.STRING } },
          spoken_summary: { type: Type.STRING },
        },
      };

      const response = await generateContentWithRetry({
        contents: {
          parts: [
            {
              inlineData: {
                mimeType,
                data: base64Data,
              },
            },
            { text: promptText },
          ],
        },
        config: {
          systemInstruction:
            "You are MediGuard Vision, a Pan-India clinical pharmacist assistant. Extract accurate medicine name, manufacturer, exact active salt composition, meal & time-of-day schedule, Indian Schedule H/H1 prescription status, pregnancy/driving/alcohol warnings, and Jan Aushadhi equivalents. Never fabricate illegible brand names. Always return natural English plus Hindi, Kannada, Tamil, Telugu, and Marathi translations.",
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            required: [
              "is_medicine_detected",
              "brand_name",
              "manufacturer",
              "generic_salt",
              "dosage_form",
              "food_timing",
              "timing_slots",
              "dosage_timing_summary",
              "what_it_treats",
              "adult_dosage_guidance",
              "pediatric_dosage_guidance",
              "common_side_effects",
              "schedule_h_alert",
              "key_warnings",
              "indian_generic_alternatives",
              "spoken_summary",
              "translations",
            ],
            properties: {
              is_medicine_detected: {
                type: Type.BOOLEAN,
              },
              brand_name: {
                type: Type.STRING,
              },
              manufacturer: {
                type: Type.STRING,
                description: "Pharmaceutical company/manufacturer printed on pack, or 'Not visible on label'.",
              },
              generic_salt: {
                type: Type.STRING,
              },
              dosage_form: {
                type: Type.STRING,
              },
              food_timing: {
                type: Type.STRING,
                enum: ["Before Food", "After Food", "With / Any Food"],
              },
              timing_slots: {
                type: Type.OBJECT,
                required: ["morning", "afternoon", "night"],
                properties: {
                  morning: { type: Type.BOOLEAN },
                  afternoon: { type: Type.BOOLEAN },
                  night: { type: Type.BOOLEAN },
                },
              },
              dosage_timing_summary: {
                type: Type.STRING,
              },
              what_it_treats: {
                type: Type.STRING,
              },
              adult_dosage_guidance: {
                type: Type.STRING,
              },
              pediatric_dosage_guidance: {
                type: Type.STRING,
              },
              common_side_effects: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              schedule_h_alert: {
                type: Type.STRING,
              },
              key_warnings: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              indian_generic_alternatives: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  required: ["name", "approx_price_inr", "notes"],
                  properties: {
                    name: { type: Type.STRING },
                    approx_price_inr: { type: Type.STRING },
                    notes: { type: Type.STRING },
                  },
                },
              },
              image_readability_note: {
                type: Type.STRING,
              },
              spoken_summary: {
                type: Type.STRING,
              },
              translations: {
                type: Type.OBJECT,
                required: ["hi", "kn", "ta", "te", "mr"],
                properties: {
                  hi: localizedSchema,
                  kn: localizedSchema,
                  ta: localizedSchema,
                  te: localizedSchema,
                  mr: localizedSchema,
                },
              },
            },
          },
        },
      });

      const rawText = (response.text ?? "{}").trim();
      const parsed = JSON.parse(rawText);
      res.json(parsed);
    } catch (err: unknown) {
      const errorObj = err as { status?: number; message?: string };
      const statusCode = typeof errorObj?.status === "number" ? errorObj.status : 500;
      const rawMsg = errorObj?.message || "Failed to analyze medicine photo.";

      let friendlyMessage = "Unable to scan this medicine photo right now. Please try again or use the Sample Demo Scan.";
      if (statusCode === 401 || statusCode === 403 || rawMsg.includes("API_KEY_INVALID") || rawMsg.includes("PERMISSION_DENIED")) {
        friendlyMessage =
          "Live AI vision service could not authorize right now. You can use 'Try Sample Demo Scan' or search by name.";
      } else if (statusCode === 429 || rawMsg.includes("RESOURCE_EXHAUSTED")) {
        friendlyMessage =
          "AI scanning is temporarily busy due to high traffic. Please wait a few seconds and tap Retry.";
      } else if (statusCode === 503 || rawMsg.includes("UNAVAILABLE")) {
        friendlyMessage =
          "AI vision service is temporarily busy. Please tap Retry or use Sample Demo Scan.";
      }

      res.status(statusCode >= 400 && statusCode < 600 ? statusCode : 500).json({
        error: friendlyMessage,
      });
    }
  });

  // Feature 2: AI Drug-to-Drug Interaction & Safety Checker (6 Indian Languages)
  app.post("/api/check-interactions", async (req, res) => {
    const rawMeds = Array.isArray(req.body?.medicines) ? req.body.medicines : [];
    const medNames = rawMeds
      .map((m: unknown) => {
        if (typeof m === "string") return m.trim();
        if (m && typeof m === "object") {
          const obj = m as { name?: string; salt?: string };
          return obj.salt ? `${obj.name || ""} (${obj.salt})`.trim() : String(obj.name || "").trim();
        }
        return "";
      })
      .filter(Boolean);

    if (medNames.length < 2) {
      res.status(400).json({
        error: "At least 2 medicines are required to check drug-to-drug interactions.",
      });
      return;
    }

    if (!process.env.GEMINI_API_KEY) {
      res.json(buildClinicalInteractionFallback(medNames));
      return;
    }

    try {
      const promptText = `Analyze the following medicines taken together in an Indian prescription: ${medNames.join(", ")}.
Check for duplicate active salts (e.g., two brands containing Paracetamol), NSAID + blood thinner/steroid risks, antibiotic antagonism, food/timing spacing conflicts, and drowsiness/sedation overlaps.
Classify overall risk strictly as one of:
- SAFE ("Safe to Combine")
- MILD_CAUTION ("Mild Caution — Space Doses")
- HIGH_RISK ("High Risk — Consult Doctor Immediately")
Explain WHY in simple, non-technical terms understandable to any patient, and provide natural translations in English (en), Hindi (hi), Kannada (kn), Tamil (ta), Telugu (te), and Marathi (mr).`;

      const langBlockSchema = {
        type: Type.OBJECT,
        required: ["badge_label", "headline", "simple_explanation", "action_tip", "spoken_summary"],
        properties: {
          badge_label: { type: Type.STRING },
          headline: { type: Type.STRING },
          simple_explanation: { type: Type.STRING },
          action_tip: { type: Type.STRING },
          spoken_summary: { type: Type.STRING },
        },
      };

      const response = await generateContentWithRetry({
        contents: promptText,
        config: {
          systemInstruction:
            "You are MediGuard Clinical Safety Checker for Indian prescriptions. Evaluate multi-drug combinations accurately, detect duplicate active salts and clinical interactions, and always return complete en, hi, kn, ta, te, and mr blocks with clear patient-friendly explanations.",
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            required: ["risk_level", "en", "hi", "kn", "ta", "te", "mr", "flagged_pairs"],
            properties: {
              risk_level: {
                type: Type.STRING,
                enum: ["SAFE", "MILD_CAUTION", "HIGH_RISK"],
              },
              en: langBlockSchema,
              hi: langBlockSchema,
              kn: langBlockSchema,
              ta: langBlockSchema,
              te: langBlockSchema,
              mr: langBlockSchema,
              flagged_pairs: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  required: [
                    "pair",
                    "severity",
                    "reason_en",
                    "reason_hi",
                    "reason_kn",
                    "reason_ta",
                    "reason_te",
                    "reason_mr",
                  ],
                  properties: {
                    pair: { type: Type.STRING },
                    severity: { type: Type.STRING },
                    reason_en: { type: Type.STRING },
                    reason_hi: { type: Type.STRING },
                    reason_kn: { type: Type.STRING },
                    reason_ta: { type: Type.STRING },
                    reason_te: { type: Type.STRING },
                    reason_mr: { type: Type.STRING },
                  },
                },
              },
            },
          },
        },
      });

      const rawText = (response.text ?? "{}").trim();
      const parsed = JSON.parse(rawText);
      const rawRisk = String(parsed.risk_level || "SAFE").toUpperCase();
      parsed.risk_level = rawRisk.includes("HIGH")
        ? "HIGH_RISK"
        : rawRisk.includes("MILD") || rawRisk.includes("CAUTION") || rawRisk.includes("MOD")
          ? "MILD_CAUTION"
          : "SAFE";
      res.json(parsed);
    } catch (_err: unknown) {
      // Fall back cleanly to built-in clinical rule screening so safety checking never breaks
      res.json(buildClinicalInteractionFallback(medNames));
    }
  });

  // Pan-India 22+ Language & Dialect Translation Endpoint for Prescription Cards
  app.post("/api/translate-content", async (req, res) => {
    const langInfo = describeTargetLanguage(req.body?.targetLanguage, req.body?.customLanguageName);
    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    if (items.length === 0) {
      res.status(400).json({ error: "No items provided for translation." });
      return;
    }

    if (!process.env.GEMINI_API_KEY) {
      res.json({ translations: [], fallback_used: true });
      return;
    }

    try {
      const response = await generateContentWithRetry({
        contents: `Translate these medicine card details into clear, natural, everyday ${langInfo.label} suitable for patients and elderly listeners across India.
IMPORTANT RULES:
1. Keep exact brand names, generic medical salt names, and mg numbers clear and intact for the pharmacist.
2. Write purpose, food_rule, timing_text, safety_note, morning_label, afternoon_label, night_label, and spoken_summary in the target language's native script (or natural conversational script for spoken dialects).
3. Also provide:
   - phonetic_spoken_hi: Clear Hindi Devanagari phonetic reading of spoken_summary so an offline Hindi TTS voice can speak it naturally if the device lacks a native voice pack.
   - phonetic_spoken_en: Clear, syllable-friendly Indian-English Romanized pronunciation of spoken_summary so an Indian-English TTS voice can speak it clearly if the device has neither a native nor Hindi voice pack.
Input JSON:\n${JSON.stringify(items)}`,
        config: {
          systemInstruction:
            "You are a Pan-India clinical translator supporting Indian English, all 22 official scheduled languages of India, and regional spoken dialects. Translate accurately into warm, simple everyday phrasing without altering medicine salts or dosages.",
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            required: ["translations"],
            properties: {
              translations: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  required: [
                    "id",
                    "purpose",
                    "food_rule",
                    "timing_text",
                    "safety_note",
                    "spoken_summary",
                    "phonetic_spoken_hi",
                    "phonetic_spoken_en",
                    "morning_label",
                    "afternoon_label",
                    "night_label",
                  ],
                  properties: {
                    id: { type: Type.STRING },
                    purpose: { type: Type.STRING },
                    food_rule: { type: Type.STRING },
                    timing_text: { type: Type.STRING },
                    safety_note: { type: Type.STRING },
                    spoken_summary: { type: Type.STRING },
                    phonetic_spoken_hi: { type: Type.STRING },
                    phonetic_spoken_en: { type: Type.STRING },
                    morning_label: { type: Type.STRING },
                    afternoon_label: { type: Type.STRING },
                    night_label: { type: Type.STRING },
                  },
                },
              },
            },
          },
        },
      });

      const rawText = (response.text ?? "{}").trim();
      const parsed = JSON.parse(rawText);
      res.json({
        targetLanguage: langInfo.key,
        bcp47: langInfo.bcp47,
        translations: Array.isArray(parsed.translations) ? parsed.translations : [],
      });
    } catch (err: unknown) {
      const errorObj = err as { status?: number; message?: string };
      const statusCode = typeof errorObj?.status === "number" ? errorObj.status : 500;
      res.status(statusCode >= 400 && statusCode < 600 ? statusCode : 500).json({
        error: "Unable to translate medicine details right now. Showing English details with audio support.",
      });
    }
  });

  // On-Demand Gemini Translation for Scanned Medicine Cards (All 22+ Indian Languages & Dialects)
  app.post("/api/translate-scan", async (req, res) => {
    const langInfo = describeTargetLanguage(req.body?.targetLanguage, req.body?.customLanguageName);
    const scanData = req.body?.scanData;
    if (!scanData || typeof scanData !== "object") {
      res.status(400).json({ error: "No medicine scan data provided for translation." });
      return;
    }

    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error: "Live translation requires an active AI connection. Showing available offline language details.",
        fallback_used: true,
      });
      return;
    }

    const basePayload = {
      brand_name: scanData.brand_name || "",
      generic_salt: scanData.generic_salt || "",
      food_timing: scanData.food_timing || "",
      dosage_timing_summary: scanData.dosage_timing_summary || "",
      what_it_treats: scanData.what_it_treats || "",
      adult_dosage_guidance: scanData.adult_dosage_guidance || "",
      pediatric_dosage_guidance: scanData.pediatric_dosage_guidance || "",
      schedule_h_alert: scanData.schedule_h_alert || "",
      common_side_effects: Array.isArray(scanData.common_side_effects) ? scanData.common_side_effects : [],
      key_warnings: Array.isArray(scanData.key_warnings) ? scanData.key_warnings : [],
      spoken_summary: scanData.spoken_summary || "",
    };

    try {
      const response = await generateContentWithRetry({
        contents: `Translate this medicine guide into natural, everyday ${langInfo.label} so patients and elderly speakers can understand easily.
Keep the brand name, active generic salt name, and mg numbers clear and recognizable for pharmacists.
Also generate:
- phonetic_spoken_hi: Clear Devanagari phonetic rendering of spoken_summary for Hindi TTS fallback.
- phonetic_spoken_en: Clear, natural syllable-paced Romanized phonetic rendering of spoken_summary for Indian-English TTS fallback.
Medicine guide JSON:\n${JSON.stringify(basePayload)}`,
        config: {
          systemInstruction:
            "You are MediGuard Pan-India Clinical Translator. Translate patient medicine instructions into natural everyday phrasing in the requested Indian scheduled language or regional dialect while preserving exact medical salts and dosages.",
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            required: [
              "what_it_treats",
              "dosage_timing_summary",
              "adult_dosage_guidance",
              "pediatric_dosage_guidance",
              "schedule_h_alert",
              "common_side_effects",
              "key_warnings",
              "spoken_summary",
              "phonetic_spoken_hi",
              "phonetic_spoken_en",
              "morning_label",
              "afternoon_label",
              "night_label",
              "food_rule_label",
            ],
            properties: {
              what_it_treats: { type: Type.STRING },
              dosage_timing_summary: { type: Type.STRING },
              adult_dosage_guidance: { type: Type.STRING },
              pediatric_dosage_guidance: { type: Type.STRING },
              schedule_h_alert: { type: Type.STRING },
              common_side_effects: { type: Type.ARRAY, items: { type: Type.STRING } },
              key_warnings: { type: Type.ARRAY, items: { type: Type.STRING } },
              spoken_summary: { type: Type.STRING },
              phonetic_spoken_hi: { type: Type.STRING },
              phonetic_spoken_en: { type: Type.STRING },
              morning_label: { type: Type.STRING },
              afternoon_label: { type: Type.STRING },
              night_label: { type: Type.STRING },
              food_rule_label: { type: Type.STRING },
            },
          },
        },
      });

      const rawText = (response.text ?? "{}").trim();
      const parsed = JSON.parse(rawText);
      res.json({
        targetLanguage: langInfo.key,
        bcp47: langInfo.bcp47,
        translation: parsed,
      });
    } catch (err: unknown) {
      const errorObj = err as { status?: number };
      const statusCode = typeof errorObj?.status === "number" ? errorObj.status : 500;
      res.status(statusCode >= 400 && statusCode < 600 ? statusCode : 500).json({
        error: "Unable to translate this scan guide right now. Showing English details with audio support.",
      });
    }
  });

  // On-Demand Gemini Translation for Drug Interaction Safety Alerts (22+ Languages & Dialects)
  app.post("/api/translate-interaction", async (req, res) => {
    const langInfo = describeTargetLanguage(req.body?.targetLanguage, req.body?.customLanguageName);
    const enBlock = req.body?.enBlock;
    const flaggedPairs = Array.isArray(req.body?.flaggedPairs) ? req.body.flaggedPairs : [];

    if (!enBlock || typeof enBlock !== "object") {
      res.status(400).json({ error: "No interaction summary provided for translation." });
      return;
    }

    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error: "Live translation requires an active AI connection. Showing available offline language details.",
        fallback_used: true,
      });
      return;
    }

    try {
      const response = await generateContentWithRetry({
        contents: `Translate this medicine safety & drug interaction alert into clear, everyday ${langInfo.label}. Keep medicine brand names intact. Also generate phonetic_spoken_hi (Devanagari phonetic) and phonetic_spoken_en (Romanized phonetic) for voice playback fallback.\nSummary JSON:\n${JSON.stringify({ enBlock, flaggedPairs })}`,
        config: {
          systemInstruction:
            "You are MediGuard Pan-India Clinical Safety Translator. Translate drug interaction warnings clearly into natural everyday wording in the requested Indian language or dialect.",
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            required: [
              "badge_label",
              "headline",
              "simple_explanation",
              "action_tip",
              "spoken_summary",
              "phonetic_spoken_hi",
              "phonetic_spoken_en",
              "flagged_reasons",
            ],
            properties: {
              badge_label: { type: Type.STRING },
              headline: { type: Type.STRING },
              simple_explanation: { type: Type.STRING },
              action_tip: { type: Type.STRING },
              spoken_summary: { type: Type.STRING },
              phonetic_spoken_hi: { type: Type.STRING },
              phonetic_spoken_en: { type: Type.STRING },
              flagged_reasons: { type: Type.ARRAY, items: { type: Type.STRING } },
            },
          },
        },
      });

      const rawText = (response.text ?? "{}").trim();
      const parsed = JSON.parse(rawText);
      res.json({
        targetLanguage: langInfo.key,
        bcp47: langInfo.bcp47,
        translation: parsed,
      });
    } catch (err: unknown) {
      const errorObj = err as { status?: number };
      const statusCode = typeof errorObj?.status === "number" ? errorObj.status : 500;
      res.status(statusCode >= 400 && statusCode < 600 ? statusCode : 500).json({
        error: "Unable to translate safety alert right now. Showing English details.",
      });
    }
  });

  // Pan-India Geocoding helper via Nominatim (State, District, City, Town, or 6-Digit PIN Code)
  app.get("/api/geocode", async (req, res) => {
    const query = typeof req.query.q === "string" ? req.query.q.trim() : "";
    if (!query) {
      res.status(400).json({ error: "Please enter a state, district, city, or 6-digit PIN code." });
      return;
    }

    try {
      const headers = {
        "User-Agent": "MediGuard-Healthcare-Analyzer/1.0",
        Accept: "application/json",
      };

      const fetchJsonWithTimeout = async (url: string) => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 8000);
        try {
          const r = await fetch(url, { headers, signal: controller.signal });
          if (!r.ok) return [];
          return (await r.json()) as Array<{
            lat: string;
            lon: string;
            display_name: string;
          }>;
        } finally {
          clearTimeout(timer);
        }
      };

      const indiaQuery = query.toLowerCase().includes("india") ? query : `${query}, India`;
      const searchUrl = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(
        indiaQuery
      )}&format=json&limit=5&countrycodes=in`;
      let results = await fetchJsonWithTimeout(searchUrl);

      if (!Array.isArray(results) || results.length === 0) {
        const plainIndiaUrl = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(
          query
        )}&format=json&limit=5&countrycodes=in`;
        results = await fetchJsonWithTimeout(plainIndiaUrl);
      }

      if (!Array.isArray(results) || results.length === 0) {
        res.status(404).json({
          error: `Could not find coordinates for "${query}". Try entering a nearby district, town, or 6-digit PIN code—or use the Guaranteed Google Maps search buttons below.`,
        });
        return;
      }

      res.json({
        lat: parseFloat(results[0].lat),
        lng: parseFloat(results[0].lon),
        display_name: results[0].display_name,
        matches: results.slice(0, 4).map((r) => ({
          lat: parseFloat(r.lat),
          lng: parseFloat(r.lon),
          display_name: r.display_name,
        })),
      });
    } catch {
      res.status(502).json({
        error: "Unable to look up area coordinates right now. You can still use the Guaranteed Google Maps search buttons below.",
      });
    }
  });

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`MediGuard server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
