const express = require("express");
const dotenv = require("dotenv");
const path = require("path");
const sharp = require("sharp");
const { GoogleGenAI } = require("@google/genai");

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

// Gemini model
const MODEL = "gemini-3.5-flash-lite";

// Initialize Gemini
const ai = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY
    })
  : null;

// Middleware
app.use(express.json({ limit: "6mb" }));
app.use(express.static(__dirname));

// Home page
app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "index.html"));
});

// Health check
app.get("/api/health", (req, res) => {
  res.json({
    success: true,
    status: "online",
    imageAnalysis: true,
    voiceChat: true,
    model: MODEL
  });
});

// Check API
function checkAI(res) {
  if (!ai) {
    res.status(500).json({
      success: false,
      error: "GEMINI_API_KEY Vercel Environment Variables میں موجود نہیں۔"
    });
    return false;
  }
  return true;
}

// Validate Base64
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

// Gemini request
async function generateAI(contents) {
  try {
    const response = await ai.models.generateContent({
      model: MODEL,
      contents
    });

    return response;

  } catch (error) {
    console.error("Gemini API Error:", error);

    throw new Error(
      error.message || "Gemini API request failed."
    );
  }
}

// Image Analysis
app.post("/api/analyze", async (req, res) => {
  try {
    if (!checkAI(res)) return;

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

    if (![
      "image/jpeg",
      "image/png",
      "image/webp"
    ].includes(mimeType)) {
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
      inputBuffer.length > 3 * 1024 * 1024
    ) {
      return res.status(400).json({
        error: "تصویر کا سائز 3MB سے کم رکھیں۔"
      });
    }

    const processedBuffer = await sharp(inputBuffer)
      .rotate()
      .resize({
        width: 1600,
        height: 1600,
        fit: "inside",
        withoutEnlargement: true
      })
      .jpeg({
        quality: 80
      })
      .toBuffer();

    const prompt = `
Analyze this image carefully.

Respond in ${language}.

Include:
1. Clear description of the image.
2. All visible objects.
3. Visible text and its meaning.
4. Colors and important details.
5. Context and setting when identifiable.
6. Other useful information.

Do not invent details.
Use simple and understandable language.
`;

    const response = await generateAI([
      {
        inlineData: {
          mimeType: "image/jpeg",
          data: processedBuffer.toString("base64")
        }
      },
      {
        text: prompt
      }
    ]);

    const description = response.text;

    if (!description) {
      throw new Error("AI نے کوئی جواب نہیں دیا۔");
    }

    return res.json({
      success: true,
      description,
      result: description
    });

  } catch (error) {
    console.error("IMAGE ERROR:", error);

    return res.status(500).json({
      success: false,
      error: error.message || "تصویر کا تجزیہ نہیں ہو سکا۔"
    });
  }
});

// Voice AI Chat
app.post("/api/voice", async (req, res) => {
  try {
    if (!checkAI(res)) return;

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

    // Remove codec parameters from browser MIME type
    const audioType = mimeType
      .toLowerCase()
      .split(";")[0]
      .trim();

    const allowedTypes = [
      "audio/webm",
      "audio/wav",
      "audio/mpeg",
      "audio/mp3",
      "audio/ogg",
      "audio/mp4",
      "audio/m4a",
      "audio/aac",
      "audio/flac",
      "audio/opus"
    ];

    if (!allowedTypes.includes(audioType)) {
      return res.status(400).json({
        error: "یہ آڈیو فارمیٹ سپورٹ نہیں ہوتا۔"
      });
    }

    const audioData = getBase64Data(audioBase64);

    const audioBuffer = Buffer.from(
      audioData,
      "base64"
    );

    if (
      !audioBuffer.length ||
      audioBuffer.length > 3 * 1024 * 1024
    ) {
      return res.status(400).json({
        error: "آواز کی فائل 3MB سے کم رکھیں۔"
      });
    }

    const prompt = `
Listen carefully to the user's voice.

Understand what the user is saying.

The user may ask questions, request information,
or ask for help in Urdu, English, or another language.

Do not merely translate the speech.

Answer the user's actual question or request.

Respond in ${language}.

Use clear and simple language.

If the voice is unclear, explain that it was not understood.

Do not invent information.

Return only the final helpful answer.
`;

    const response = await generateAI([
      {
        inlineData: {
          mimeType: audioType,
          data: audioData
        }
      },
      {
        text: prompt
      }
    ]);

    const answer = response.text;

    if (!answer) {
      throw new Error("AI نے آواز کا جواب نہیں دیا۔");
    }

    return res.json({
      success: true,
      answer,
      result: answer
    });

  } catch (error) {
    console.error("VOICE ERROR:", error);

    return res.status(500).json({
      success: false,
      error: error.message || "آواز سمجھنے میں مسئلہ پیش آیا۔"
    });
  }
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    success: false,
    error: "Requested endpoint not found."
  });
});

// Start server
app.listen(PORT, () => {
  console.log("AI Image Info & Voice Translator running");
  console.log("Model:", MODEL);
  console.log("Image Analysis: Ready");
  console.log("Voice AI: Ready");
});
