const { GoogleGenAI } = require("@google/genai");

const MODEL = "gemini-3.5-flash-lite";

module.exports = async (req, res) => {
    res.setHeader("Content-Type", "application/json");

    if (req.method !== "POST") {
        return res.status(405).json({
            success: false,
            error: "Only POST requests are allowed."
        });
    }

    try {
        const apiKey = process.env.GEMINI_API_KEY;

        if (!apiKey) {
            return res.status(500).json({
                success: false,
                error: "GEMINI_API_KEY is missing."
            });
        }

        const {
            audioBase64,
            mimeType,
            language = "Urdu"
        } = req.body || {};

        if (!audioBase64 || !mimeType) {
            return res.status(400).json({
                success: false,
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
                success: false,
                error: "یہ آڈیو فارمیٹ سپورٹ نہیں ہوتا۔"
            });
        }

        const audioData = audioBase64.replace(
            /^data:[^;]+;base64,/i,
            ""
        );

        if (!/^[A-Za-z0-9+/]*={0,2}$/.test(audioData)) {
            return res.status(400).json({
                success: false,
                error: "Invalid audio data."
            });
        }

        const audioBuffer = Buffer.from(audioData, "base64");

        if (
            !audioBuffer.length ||
            audioBuffer.length > 3 * 1024 * 1024
        ) {
            return res.status(400).json({
                success: false,
                error: "آواز کی فائل 3MB سے کم رکھیں۔"
            });
        }

        const ai = new GoogleGenAI({ apiKey });

        const response = await ai.models.generateContent({
            model: MODEL,
            contents: [
                {
                    inlineData: {
                        mimeType: audioType,
                        data: audioData
                    }
                },
                {
                    text: `Listen to the user's voice, understand the actual question, and answer it directly in ${language}. Use simple language. Do not invent facts.`
                }
            ]
        });

        const answer = response.text;

        if (!answer) {
            throw new Error("AI نے آواز کا جواب نہیں دیا۔");
        }

        return res.status(200).json({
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
};
