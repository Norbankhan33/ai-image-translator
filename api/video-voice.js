const { GoogleGenAI } = require("@google/genai");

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

        const { text } = req.body || {};

        if (!text || typeof text !== "string" || !text.trim()) {
            return res.status(400).json({
                success: false,
                error: "براہ کرم ویڈیو کے لیے بولنے کا متن لکھیں۔"
            });
        }

        const ai = new GoogleGenAI({ apiKey });

        const response = await ai.models.generateContent({
            model: "gemini-2.5-flash-preview-tts",
            contents: [{
                parts: [{
                    text: text.trim()
                }]
            }],
            config: {
                responseModalities: ["AUDIO"],
                speechConfig: {
                    voiceConfig: {
                        prebuiltVoiceConfig: {
                            voiceName: "Kore"
                        }
                    }
                }
            }
        });

        const audioData = response.candidates?.[0]?.content?.parts
            ?.find(part => part.inlineData)?.inlineData;

        if (!audioData?.data) {
            throw new Error("آواز تیار نہیں ہو سکی۔");
        }

        return res.status(200).json({
            success: true,
            mimeType: audioData.mimeType || "audio/wav",
            audioBase64: audioData.data
        });

    } catch (error) {
        console.error("VIDEO VOICE ERROR:", error);

        return res.status(500).json({
            success: false,
            error: error.message || "آواز بنانے میں خرابی پیش آئی۔"
        });
    }
};