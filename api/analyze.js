const { GoogleGenAI } = require("@google/genai");
const sharp = require("sharp");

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
            imageBase64,
            mimeType,
            language = "Urdu"
        } = req.body || {};

        if (!imageBase64 || !mimeType) {
            return res.status(400).json({
                success: false,
                error: "براہ کرم تصویر اپ لوڈ کریں۔"
            });
        }

        const allowedTypes = [
            "image/jpeg",
            "image/png",
            "image/webp"
        ];

        const imageType = mimeType.toLowerCase().split(";")[0].trim();

        if (!allowedTypes.includes(imageType)) {
            return res.status(400).json({
                success: false,
                error: "صرف JPEG، PNG اور WEBP تصاویر قابل قبول ہیں۔"
            });
        }

        const imageData = imageBase64.replace(
            /^data:[^;]+;base64,/i,
            ""
        );

        if (!/^[A-Za-z0-9+/]*={0,2}$/.test(imageData)) {
            return res.status(400).json({
                success: false,
                error: "تصویر کا ڈیٹا درست نہیں ہے۔"
            });
        }

        const imageBuffer = Buffer.from(imageData, "base64");

        if (!imageBuffer.length || imageBuffer.length > 3 * 1024 * 1024) {
            return res.status(400).json({
                success: false,
                error: "تصویر کا سائز 3MB سے کم رکھیں۔"
            });
        }

        const processedImage = await sharp(imageBuffer)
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

        const processedBase64 = processedImage.toString("base64");

        const ai = new GoogleGenAI({ apiKey });

        const prompt = `
Analyze this image carefully.

Respond in ${language} using simple and clear language.

Explain:
1. What is shown in the image?
2. Identify the visible objects and people, without guessing identities.
3. Read and explain any visible text.
4. Describe important colors and details.
5. Explain the setting or background if it is clear.
6. Give a helpful overall description.

Only describe what is actually visible.
Do not invent information or guess unclear details.
`;

        const response = await ai.models.generateContent({
            model: MODEL,
            contents: [
                {
                    inlineData: {
                        mimeType: "image/jpeg",
                        data: processedBase64
                    }
                },
                {
                    text: prompt
                }
            ]
        });

        const description = response.text;

        if (!description) {
            throw new Error("AI تصویر کی وضاحت نہیں دے سکا۔");
        }

        return res.status(200).json({
            success: true,
            description,
            result: description
        });

    } catch (error) {
        console.error("IMAGE ANALYSIS ERROR:", error);

        const message = error.message || "";

        if (
            message.includes("429") ||
            message.includes("quota") ||
            message.includes("RESOURCE_EXHAUSTED")
        ) {
            return res.status(429).json({
                success: false,
                error: "AI کی استعمال کی حد پوری ہو گئی ہے۔ کچھ دیر بعد دوبارہ کوشش کریں۔"
            });
        }

        return res.status(500).json({
            success: false,
            error: message || "تصویر کا تجزیہ نہیں ہو سکا۔"
        });
    }
};
