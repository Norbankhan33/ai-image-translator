const express = require("express");
const dotenv = require("dotenv");
const path = require("path");
const sharp = require("sharp");
const { GoogleGenAI } = require("@google/genai");

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

const MODEL = "gemini-3.5-flash-lite";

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
        textChat: true,
        model: MODEL
    });
});

// Check AI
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

// Error response
function sendAIError(res, error, message) {
    console.error("AI ERROR:", error);

    const errorText = String(error.message || "");

    let status = 500;

    if (
        error.status === 429 ||
        errorText.includes("429") ||
        errorText.toLowerCase().includes("quota")
    ) {
        status = 429;
    } else if (
        error.status === 503 ||
        errorText.includes("503") ||
        errorText.toLowerCase().includes("unavailable")
    ) {
        status = 503;
    }

    return res.status(status).json({
        success: false,
        error: message + "\n" + errorText
    });
}

// Base64 validation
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
    if (!ai) {
        throw new Error("GEMINI_API_KEY is missing.");
    }

    try {
        const response = await ai.models.generateContent({
            model: MODEL,
            contents
        });

        console.log("Gemini success:", MODEL);

        return response;

    } catch (error) {
        console.error("Gemini API Error:", error);
        throw error;
    }
}

// =====================================================
// IMAGE ANALYSIS
// =====================================================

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
        return sendAIError(
            res,
            error,
            "تصویر کا تجزیہ نہیں ہو سکا۔"
        );
    }
});

// =====================================================
// VOICE AI CHAT
// =====================================================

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
        return sendAIError(
            res,
            error,
            "آواز سمجھنے میں مسئلہ پیش آیا۔"
        );
    }
});

// =====================================================
// PROFESSIONAL AI CHAT
// =====================================================

app.post("/api/chat", async (req, res) => {
    try {
        if (!checkAI(res)) return;

        const {
            message,
            language = "Urdu"
        } = req.body || {};

        if (
            typeof message !== "string" ||
            !message.trim()
        ) {
            return res.status(400).json({
                error: "براہ کرم اپنا سوال لکھیں۔"
            });
        }

        const userMessage = message.trim();

        const prompt = `
You are a helpful AI assistant inside
an AI Image Info & Voice Translator website.

The user may ask general questions,
request information, ask for help,
or ask questions related to the website.

Answer the user's question directly.

Respond in ${language}.

Use simple, clear and understandable language.

Do not invent facts.
If you are unsure about something,
clearly say that you are unsure.

User question:
${userMessage}
`;

        const response = await generateAI([
            {
                text: prompt
            }
        ]);

        const reply = response.text;

        if (!reply) {
            throw new Error("AI نے کوئی جواب نہیں دیا۔");
        }

        return res.json({
            success: true,
            reply,
            answer: reply
        });

    } catch (error) {
        return sendAIError(
            res,
            error,
            "Chat میں AI سے جواب حاصل کرنے میں مسئلہ پیش آیا۔"
        );
    }
});

// =====================================================
// 404 HANDLER
// =====================================================

app.use((req, res) => {
    res.status(404).json({
        success: false,
        error: "Requested endpoint not found."
    });
});

// =====================================================
// START SERVER
// =====================================================

app.listen(PORT, () => {
    console.log("-----------------------------------");
    console.log("AI Image Info & Voice Translator");
    console.log("-----------------------------------");
    console.log("Server running on port " + PORT);
    console.log("Image Analysis: Ready");
    console.log("Voice AI Chat: Ready");
    console.log("Text AI Chat: Ready");
    console.log("Status: Online");
    console.log("-----------------------------------");
});