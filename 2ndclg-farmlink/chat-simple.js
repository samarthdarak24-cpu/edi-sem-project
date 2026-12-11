import OpenAI from "openai";

const client = new OpenAI({
  apiKey: "sk-1f7y1l0c7qPyPmeB5030De5fEd784d53Bd8553F223C20eFa",
  baseURL: "https://aihubmix.com/v1",
});

// Get message from command line arguments
const userMessage = process.argv.slice(2).join(' ');

if (!userMessage) {
  console.log('\n❌ Usage: node chat-simple.js "your message here"\n');
  console.log('Example: node chat-simple.js "Write a function to sort an array"\n');
  process.exit(1);
}

console.log('\n🤖 AI Chat Assistant (ox-alpha model - FREE)');
console.log('='.repeat(60));
console.log('\n💬 You:', userMessage);
console.log('\n🤔 Thinking...\n');

async function chat() {
  try {
    const response = await client.chat.completions.create({
      model: "ox-alpha",
      messages: [
        {
          role: "user",
          content: userMessage
        }
      ],
      max_tokens: 2048,
      temperature: 0.7,
      stream: false,
    });

    const aiResponse = response.choices[0].message.content;
    
    console.log('🤖 AI Response:\n');
    console.log(aiResponse);
    console.log('\n' + '='.repeat(60) + '\n');
  } catch (error) {
    console.error('\n❌ Error:', error.message);
    if (error.response) {
      console.error('Response status:', error.response.status);
      console.error('Response data:', error.response.data);
    }
    console.log('\n' + '='.repeat(60) + '\n');
    process.exit(1);
  }
}

chat();
