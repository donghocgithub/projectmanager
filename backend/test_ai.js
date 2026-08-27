const OpenAI = require('openai');
require('dotenv').config();

const client = new OpenAI({
  apiKey: process.env.TABI_API_KEY,
  baseURL: "https://tabitoken.com/v1",
});

async function testModel(modelName) {
  try {
    console.log(`Testing model: ${modelName}...`);
    const response = await client.chat.completions.create({
      model: modelName,
      messages: [{ role: "user", content: "Say hello!" }]
    });
    console.log(`✅ Success with ${modelName}:`, response.choices[0].message.content);
  } catch (error) {
    console.error(`❌ Failed with ${modelName}:`, error.status, error.message);
  }
}

async function run() {
  await testModel("gpt-4o-mini");
  await testModel("gpt-4o");
  await testModel("claude-opus-5-thinking");
  await testModel("claude-3-5-sonnet-20240620");
}

run();
