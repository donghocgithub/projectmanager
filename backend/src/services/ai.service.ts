import OpenAI from "openai";
import dotenv from "dotenv";

dotenv.config();

export const aiAgent = new OpenAI({
  apiKey: process.env.TABI_API_KEY,
  baseURL: "https://tabitoken.com/v1",
  defaultHeaders: {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/115.0.0.0 Safari/537.36"
  }
});

export const testConnection = async () => {
  try {
    const response = await aiAgent.chat.completions.create({
      model: "gpt-4o-mini",
      messages: [{ role: "user", content: "Xin chào, bạn có hoạt động không?" }],
    });

    console.log(" Phản hồi từ Agent:", response.choices[0].message.content);
    return response.choices[0].message.content;
  } catch (error) {
    console.error(" Lỗi kết nối Agent:", error);
    throw error;
  }
};
