import OpenAI from "openai";
import * as readline from 'readline';

const client = new OpenAI({
  apiKey: "sk-1f7y1l0c7qPyPmeB5030De5fEd784d53Bd8553F223C20eFa",
  baseURL: "https://aihubmix.com/v1",
});

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
});

let conversationHistory = [];

console.log('\n🤖 AI Chat Assistant (ox-alpha model - FREE)');
console.log('='.repeat(50));
console.log('Type your message and press Enter to chat.');
console.log('Commands: /clear (clear history), /exit (quit)\n');

async function chat(userMessage) {
  if (userMessage.trim() === '/clear') {
    conversationHistory = [];
    console.log('\n✨ Conversation history cleared!\n');
    return;
  }

  if (userMessage.trim() === '/exit') {
    console.log('\n👋 Goodbye!\n');
    rl.close();
    process.exit(0);
  }

  if (!userMessage.trim()) {
    return;
  }

  // Add user message to history
  conversationHistory.push({
    role: "user",
    content: userMessage
  });

  try {
    console.log('\n🤔 Thinking...\n');

    const response = await client.chat.completions.create({
      model: "ox-alpha",
      messages: conversationHistory,
      max_tokens: 2048,
      temperature: 0.7,
      stream: false,
    });

    const aiResponse = response.choices[0].message.content;
    
    // Add AI response to history
    conversationHistory.push({
      role: "assistant",
      content: aiResponse
    });

    console.log('🤖 AI:', aiResponse);
    console.log('\n' + '-'.repeat(50) + '\n');
  } catch (error) {
    console.error('❌ Error:', error.message);
    // Remove failed user message from history
    conversationHistory.pop();
    console.log('\n' + '-'.repeat(50) + '\n');
  }
}

function prompt() {
  rl.question('You: ', async (input) => {
    await chat(input);
    prompt(); // Continue the conversation
  });
}

// Start the conversation
prompt();
