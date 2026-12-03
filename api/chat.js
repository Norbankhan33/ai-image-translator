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

        const { message, language = "Urdu" } = req.body || {};

        if (!message || typeof message !== "string" || !message.trim()) {
            return res.status(400).json({
                success: false,
                error: "براہ کرم اپنا سوال لکھیں۔"
            });
        }

        const ai = new GoogleGenAI({
            apiKey: apiKey
        });

        const prompt = `
You are a helpful AI assistant.
Answer the user's question directly.
Respond in ${language}.
Use simple and clear language.
Do not invent facts.

User question:
${message.trim()}
`;

        const response = await ai.models.generateContent({
            model: MODEL,
            contents: prompt
        });

        const reply = response.text;

        if (!reply) {
            throw new Error("AI نے کوئی جواب نہیں دیا۔");
        }

        return res.status(200).json({
            success: true,
            reply: reply,
            answer: reply
        });

    } catch (error) {
        console.error("CHAT ERROR:", error);

        return res.status(500).json({
            success: false,
            error: error.message || "AI Chat میں خرابی پیش آئی۔"
        });
    }
};
