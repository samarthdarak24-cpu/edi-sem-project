import OpenAI from 'openai';

const aihubmixKey = process.env.AIHUBMIX_API_KEY || 'your-api-key-here';
const aqKey = process.env.AQ_API_KEY || 'your-aq-key-here';

async function testModel(client, model, label) {
  try {
    const res = await client.chat.completions.create({
      model,
      messages: [{ role: 'user', content: 'Say hello in one word.' }],
      max_tokens: 20,
    });
    console.log(`OK   ${label} model=${model} ->`, res.choices[0].message.content);
  } catch (e) {
    console.log(`FAIL ${label} model=${model} ->`, e.status || e.message);
  }
}

async function testTool(client, model, label) {
  try {
    const res = await client.chat.completions.create({
      model,
      messages: [{ role: 'user', content: 'What is 2+2? Use the add tool.' }],
      tools: [{ type: 'function', function: { name: 'add', description: 'add two numbers', parameters: { type: 'object', properties: { a: { type: 'number' }, b: { type: 'number' } }, required: ['a', 'b'] } } }],
      tool_choice: 'auto',
      max_tokens: 80,
    });
    const msg = res.choices[0].message;
    console.log(`TOOL ${label} model=${model} ->`, JSON.stringify(msg.tool_calls || msg.content));
  } catch (e) {
    console.log(`TOOLFAIL ${label} model=${model} ->`, e.status || e.message);
  }
}

const cAih = new OpenAI({ apiKey: aihubmixKey, baseURL: 'https://aihubmix.com/v1' });
const cAQ = new OpenAI({ apiKey: aqKey, baseURL: 'https://aihubmix.com/v1' });

console.log('--- aihubmix key, basic chat ---');
await testModel(cAih, 'gemini-2.0-flash', 'aihubmix');
await testModel(cAih, 'gemini-1.5-flash', 'aihubmix');
await testModel(cAih, 'gpt-4o-mini', 'aihubmix');
await testModel(cAih, 'ox-alpha', 'aihubmix');

console.log('--- aihubmix key, tool calling ---');
await testTool(cAih, 'gemini-2.0-flash', 'aihubmix');
await testTool(cAih, 'gemini-1.5-flash', 'aihubmix');
await testTool(cAih, 'gpt-4o-mini', 'aihubmix');
await testTool(cAih, 'ox-alpha', 'aihubmix');

console.log('--- AQ key on aihubmix ---');
await testModel(cAQ, 'gemini-2.0-flash', 'AQ');
await testTool(cAQ, 'gemini-2.0-flash', 'AQ');
