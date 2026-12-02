const express = require("express");
const dotenv = require("dotenv");
const path = require("path");
const sharp = require("sharp");
const { GoogleGenAI } = require("@google/genai");

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

// =====================================================
// GEMINI MODELS WITH AUTOMATIC FALLBACK
// =====================================================

const MODELS = [
  "gemini-3.8-flash",
  "gemini-3.7-flash",
  "gemini-3.6-flash",
  "gemini-3.5-flash-lite"
];

// =====================================================
// CHECK API KEY
// =====================================================

if (!process.env.GEMINI_API_KEY) {
  console.error("ERROR: GEMINI_API_KEY missing in .env");
  process.exit(1);
}

// =====================================================
// GEMINI AI
// =====================================================

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY
});

// =====================================================
// MIDDLEWARE
// =====================================================

app.use(express.json({ limit: "50mb" }));
app.use(express.static(__dirname));

// =====================================================
// HOME PAGE
// =====================================================

app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "index.html"));
});

// =====================================================
// HEALTH CHECK
// =====================================================

app.get("/api/health", (req, res) => {
  res.json({
    success: true,
    message: "AI Image Info & Voice Translator is running",
    status: "online"
  });
});

// =====================================================
// BASE64 VALIDATION
// =====================================================

function getBase64Data(value) {
  if (typeof value !== "string") {
    throw new Error("Invalid file data.");
  }

  const cleaned = value.replace(
    /^data:[^;]+;base64,/i,
    ""
  );

  if (
    !cleaned ||
    !/^[A-Za-z0-9+/]*={0,2}$/.test(cleaned)
  ) {
    throw new Error("Invalid Base64 data.");
  }

  return cleaned;
}

// =====================================================
// ERROR CHECKING
// =====================================================

function getErrorStatus(error) {
  return Number(
    error.status ||
    error.code ||
    error.error?.code ||
    0
  );
}

function isQuotaError(error) {
  const message = String(error.message || "").toLowerCase();

  return (
    getErrorStatus(error) === 429 ||
    message.includes("resource_exhausted") ||
    message.includes("quota") ||
    message.includes("rate limit")
  );
}

function isTemporaryError(error) {
  const status = getErrorStatus(error);
  const message = String(error.message || "").toLowerCase();

  return (
    [500, 502, 503, 504].includes(status) ||
    message.includes("unavailable") ||
    message.includes("high demand") ||
    message.includes("overloaded") ||
    message.includes("temporarily")
  );
}

// =====================================================
// GEMINI REQUEST WITH AUTOMATIC FALLBACK
// =====================================================

async function generateAI(contents) {
  let lastError;

  for (const model of MODELS) {
    console.log(`Trying Gemini model: ${model}`);

    // Try each model up to 2 times for temporary errors
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const response = await ai.models.generateContent({
          model,
          contents
        });

        console.log(`Gemini success: ${model}`);

        return response;

      } catch (error) {
        lastError = error;

        console.error(
          `Model ${model}, attempt ${attempt} failed:`,
          error.message
        );

        // Do not retry quota or authentication errors
        if (isQuotaError(error)) {
          throw error;
        }

        // Only switch models for temporary server errors
        if (!isTemporaryError(error)) {
          throw error;
        }

        // Retry same model once
        if (attempt < 2) {
          await new Promise(resolve =>
            setTimeout(resolve, 1500)
          );
        }
      }
    }

    console.log(`Switching from ${model} to next model...`);
  }

  throw lastError;
}

// =====================================================
// SEND ERROR RESPONSE
// =====================================================

function sendAIError(res, error, fallbackMessage) {
  console.error("AI REQUEST ERROR:", error.message);

  if (isQuotaError(error)) {
    return res.status(429).json({
      success: false,
      error: "AI کی درخواست کی حد مکمل ہو گئی ہے۔ براہ کرم کچھ دیر بعد دوبارہ کوشش کریں۔"
    });
  }

  if (isTemporaryError(error)) {
    return res.status(503).json({
      success: false,
      error: "اس وقت تمام دستیاب AI ماڈلز مصروف ہیں۔ براہ کرم کچھ دیر بعد دوبارہ کوشش کریں۔"
    });
  }

  return res.status(500).json({
    success: false,
    error: fallbackMessage
  });
}

// =====================================================
// IMAGE ANALYSIS
// =====================================================

app.post("/api/analyze", async (req, res) => {
  try {
    const {
      imageBase64,
      mimeType,
      language = "Urdu"
    } = req.body || {};

    if (!imageBase64 || !mimeType) {
      return res.status(400).json({
        error: "تصویر اور اس کی قسم درکار ہے۔"
      });
    }

    if (
      !["image/jpeg", "image/png", "image/webp"].includes(mimeType)
    ) {
      return res.status(400).json({
        error: "صرف JPEG، PNG اور WEBP تصاویر قابل قبول ہیں۔"
      });
    }

    const inputBuffer = Buffer.from(
      getBase64Data(imageBase64),
      "base64"
    );

    if (
      !inputBuffer.length ||
      inputBuffer.length > 20 * 1024 * 1024
    ) {
      return res.status(400).json({
        error: "تصویر خالی ہے یا اس کا سائز بہت زیادہ ہے۔"
      });
    }

    const processedBuffer = await sharp(inputBuffer)
      .rotate()
      .resize({
        width: 2048,
        height: 2048,
        fit: "inside",
        withoutEnlargement: true
      })
      .jpeg({
        quality: 85,
        mozjpeg: true
      })
      .toBuffer();

    const processedBase64 = processedBuffer.toString("base64");

    const prompt = `
Analyze this image carefully.

Respond in ${language}.

Include:
1. A clear description of the image.
2. Identify visible objects.
3. Read and explain visible text.
4. Describe colors and important details.
5. Identify the setting or location only when reasonably clear.
6. Describe other useful visual information.

Do not invent details that cannot be seen.
Use clear and understandable language.
`;

    const response = await generateAI([
      {
        inlineData: {
          mimeType: "image/jpeg",
          data: processedBase64
        }
      },
      {
        text: prompt
      }
    ]);

    const description = response.text;

    if (!description) {
      throw new Error("AI did not return an image description.");
    }

    res.json({
      success: true,
      description,
      result: description
    });

  } catch (error) {
    return sendAIError(
      res,
      error,
      error.message || "تصویر کا تجزیہ کرتے وقت مسئلہ پیش آیا۔"
    );
  }
});

// =====================================================
// VOICE AI CHAT
// =====================================================

app.post("/api/voice", async (req, res) => {
  try {
    const {
      audioBase64,
      mimeType,
      language = "Urdu"
    } = req.body || {};

    if (!audioBase64 || !mimeType) {
      return res.status(400).json({
        error: "آواز اور اس کی قسم درکار ہے۔"
      });
    }

    const allowedAudioTypes = [
      "audio/webm",
      "audio/wav",
      "audio/mpeg",
      "audio/mp3",
      "audio/ogg",
      "audio/mp4",
      "audio/m4a",
      "audio/aac",
      "audio/flac",
      "audio/3gpp"
    ];

    if (!allowedAudioTypes.includes(mimeType)) {
      return res.status(400).json({
        error: "یہ آڈیو فارمیٹ سپورٹ نہیں ہوتا۔"
      });
    }

    const audioData = getBase64Data(audioBase64);

    const audioBuffer = Buffer.from(audioData, "base64");

    if (
      !audioBuffer.length ||
      audioBuffer.length > 20 * 1024 * 1024
    ) {
      return res.status(400).json({
        error: "آڈیو فائل خالی ہے یا بہت بڑی ہے۔"
      });
    }

    const prompt = `
Listen carefully to the user's voice.

Understand exactly what the user is saying.

The user may:
- ask a question,
- ask for information,
- request help,
- ask something about the website,
- speak in Urdu,
- speak in English,
- or speak in another language.

Your main task is to understand the user's request
and give a useful answer.

Do NOT simply translate the user's speech.

If the user asks a question, answer the question.
If the user asks for information, provide the information.
If the user gives a request, respond appropriately.

Respond in ${language}.

Use simple and clear language.

If the voice is unclear,
say that the voice was not clear.

Do not invent information.

Return only the final helpful answer.
`;

    const response = await generateAI([
      {
        inlineData: {
          mimeType,
          data: audioData
        }
      },
      {
        text: prompt
      }
    ]);

    const answer = response.text;

    if (!answer) {
      throw new Error("AI did not return a voice answer.");
    }

    res.json({
      success: true,
      answer,
      result: answer
    });

  } catch (error) {
    return sendAIError(
      res,
      error,
      "آواز سمجھنے اور جواب دینے میں مسئلہ پیش آیا۔"
    );
  }
});

// =====================================================
// 404 HANDLER
// =====================================================

app.use((req, res) => {
  res.status(404).json({
    success: false,
    error: "Requested API endpoint not found."
  });
});

// =====================================================
// SERVER START
// =====================================================

app.listen(PORT, () => {
  console.log("-----------------------------------");
  console.log("AI Image Info & Voice Translator");
  console.log("-----------------------------------");
  console.log(`Server running on port ${PORT}`);
  console.log("Image Analysis: Ready");
  console.log("Voice AI Chat: Ready");
  console.log("Fallback Models: Enabled");
  console.log("Status: Online");
  console.log("-----------------------------------");
});