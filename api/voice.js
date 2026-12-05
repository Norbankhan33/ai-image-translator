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

        // مرحلہ 1: آواز کو اردو تحریر میں تبدیل کریں
        const transcriptionResponse = await ai.models.generateContent({
            model: MODEL,
            contents: [{
                role: "user",
                parts: [
                    {
                        inlineData: {
                            mimeType: audioType,
                            data: audioData
                        }
                    },
                    {
                        text: "اس آڈیو میں بولے گئے الفاظ کو غور سے سنیں اور صرف وہی سوال اردو رسم الخط میں لکھیں جو واقعی بولا گیا ہے۔ کسی لفظ، نام یا شخص کا اندازہ نہ لگائیں۔ خاص طور پر عمران خان جیسے نام کو رمضان جیسے دوسرے لفظ سے تبدیل نہ کریں۔ اپنی طرف سے کوئی سوال یا جواب شامل نہ کریں۔ صرف اصل بولے گئے الفاظ لکھیں۔"
                    }
                ]
            }]
        });

        const question = (transcriptionResponse.text || "").trim();

        if (!question) {
            throw new Error("آواز کے الفاظ پہچانے نہیں جا سکے۔ دوبارہ واضح آواز ریکارڈ کریں۔");
        }

        // مرحلہ 2: پہچانے گئے اصل سوال کا جواب دیں
        const answerResponse = await ai.models.generateContent({
            model: MODEL,
            contents: [{
                role: "user",
                parts: [{
                    text: `صارف کا اصل سوال یہ ہے:

"${question}"

اس سوال کا براہ راست، درست اور آسان جواب ${language} میں دیں۔
سوال میں موجود ناموں اور الفاظ کو تبدیل نہ کریں۔
اگر سوال میں کوئی نام یا بات واضح نہیں تو اندازہ لگانے کے بجائے وضاحت طلب کریں۔
غیر متعلقہ جواب نہ دیں اور غلط معلومات نہ بنائیں۔`
                }]
            }]
        });

        const answer = (answerResponse.text || "").trim();

        if (!answer) {
            throw new Error("AI نے سوال کا جواب واپس نہیں دیا۔");
        }

        return res.status(200).json({
            success: true,
            transcription: question,
            answer: "آپ کا پہچانا گیا سوال:\n" +
                question +
                "\n\nAI کا جواب:\n" +
                answer,
            result: answer
        });

    } catch (error) {
        console.error("VOICE ERROR:", error);

        return res.status(500).json({
            success: false,
            error: error.message ||
                "آواز سمجھنے اور جواب دینے میں مسئلہ پیش آیا۔"
        });
    }
};