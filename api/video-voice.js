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
                error: "براہِ کرم ویڈیو کے لیے بولنے کا متن لکھیں۔"
            });
        }

        const apiUrl =
            "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-tts:generateContent?key=" +
            encodeURIComponent(apiKey);

        const response = await fetch(apiUrl, {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                contents: [{
                    parts: [{
                        text: text.trim()
                    }]
                }],
                generationConfig: {
                    responseModalities: ["AUDIO"],
                    speechConfig: {
                        voiceConfig: {
                            prebuiltVoiceConfig: {
                                voiceName: "Kore"
                            }
                        }
                    }
                }
            })
        });

        const result = await response.json();

        if (!response.ok) {
            console.error("GEMINI TTS API ERROR:", result);

            throw new Error(
                result.error?.message || "Gemini سے آواز تیار نہیں ہو سکی۔"
            );
        }

        const audioData = result.candidates?.[0]?.content?.parts
            ?.find(part => part.inlineData)?.inlineData;

        if (!audioData?.data) {
            throw new Error("Gemini نے آڈیو واپس نہیں بھیجی۔");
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
            error: error.message || "ویڈیو کی آواز بنانے میں مسئلہ پیش آیا۔"
        });
    }
};