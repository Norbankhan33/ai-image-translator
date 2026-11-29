const express = require("express");
const dotenv = require("dotenv");
const path = require("path");
const { GoogleGenAI } = require("@google/genai");

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;
if (!process.env.GEMINI_API_KEY) {
  console.error("API KEY missing in .env");
  process.exit(1);
}

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY
});

app.use(express.json({ limit: "20mb" }));
app.use(express.static(__dirname));

app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "index.html"));
});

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

    const prompt = `Describe this image clearly in ${language}. Identify objects, visible text, and context.`;

    let response;

for (let attempt = 1; attempt <= 3; attempt++) {
  try {
    response = await ai.models.generateContent({
      model: "gemini-3.8-flash",
      contents: [
        {
          parts: [
            { text: prompt },
            {
              inlineData: {
                mimeType: mimeType,
                data: imageBase64
              }
            }
          ]
        }
      ]
    });

    break;

  } catch (error) {
    if (attempt === 3) {
      throw error;
    }

    await new Promise(resolve => setTimeout(resolve, 3000));
  }
}
    res.json({
      description: response.text || "کوئی جواب حاصل نہیں ہوا۔"
    });

  } catch (error) {
    console.error("GEMINI ERROR:", error);

    res.status(500).json({
      error: error.message || "تصویر کا تجزیہ کرتے وقت مسئلہ پیش آیا۔"
    });
  }
});

app.listen(PORT, () => {
  console.log("Server running at http://localhost:" + PORT);
});
