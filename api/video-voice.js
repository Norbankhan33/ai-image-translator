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
                result.error?.message ||
                "Gemini سے آواز تیار نہیں ہو سکی۔"
            );
        }

        const audioData = result.candidates?.[0]?.content?.parts
            ?.find(part => part.inlineData)?.inlineData;

        if (!audioData?.data) {
            throw new Error("Gemini نے آڈیو واپس نہیں بھیجی۔");
        }

        let audioBuffer = Buffer.from(
            audioData.data,
            "base64"
        );

        const isWav =
            audioBuffer.length >= 12 &&
            audioBuffer.toString("ascii", 0, 4) === "RIFF" &&
            audioBuffer.toString("ascii", 8, 12) === "WAVE";

        if (!isWav) {
            const mime = audioData.mimeType || "";
            const rateMatch = mime.match(/rate=(\d+)/i);

            const sampleRate = rateMatch
                ? Number(rateMatch[1])
                : 24000;

            const dataSize = audioBuffer.length;
            const wavHeader = Buffer.alloc(44);

            wavHeader.write("RIFF", 0);
            wavHeader.writeUInt32LE(36 + dataSize, 4);
            wavHeader.write("WAVE", 8);
            wavHeader.write("fmt ", 12);
            wavHeader.writeUInt32LE(16, 16);
            wavHeader.writeUInt16LE(1, 20);
            wavHeader.writeUInt16LE(1, 22);
            wavHeader.writeUInt32LE(sampleRate, 24);
            wavHeader.writeUInt32LE(sampleRate * 2, 28);
            wavHeader.writeUInt16LE(2, 32);
            wavHeader.writeUInt16LE(16, 34);
            wavHeader.write("data", 36);
            wavHeader.writeUInt32LE(dataSize, 40);

            audioBuffer = Buffer.concat([
                wavHeader,
                audioBuffer
            ]);
        }

        return res.status(200).json({
            success: true,
            mimeType: "audio/wav",
            audioBase64: audioBuffer.toString("base64")
        });

    } catch (error) {
        console.error("VIDEO VOICE ERROR:", error);

        return res.status(500).json({
            success: false,
            error: error.message ||
                "ویڈیو کی آواز بنانے میں مسئلہ پیش آیا۔"
        });
    }
};