# 🤖 AI Chat Assistant - ox-alpha Model (FREE)

Chat with the **ox-alpha** model from aihubmix.com directly in your terminal!

## 🚀 Quick Start

### Option 1: Using Node.js directly
```bash
node chat-simple.js "your message here"
```

### Option 2: Using PowerShell script (Windows)
```powershell
.\chat.ps1 "your message here"
```

## 📝 Examples

### General Questions
```bash
node chat-simple.js "Hello, how are you?"
node chat-simple.js "What is the capital of France?"
```

### Coding Help
```bash
node chat-simple.js "Write a JavaScript function to reverse a string"
node chat-simple.js "Explain how async/await works in JavaScript"
node chat-simple.js "Debug this code: const x = null; console.log(x.value)"
```

### Generate Code
```bash
node chat-simple.js "Create a React component for a todo list"
node chat-simple.js "Write a Python function to calculate fibonacci numbers"
node chat-simple.js "Show me how to connect to MongoDB using Node.js"
```

### Refactoring & Optimization
```bash
node chat-simple.js "Refactor this code to use arrow functions: function add(a,b) { return a + b }"
node chat-simple.js "How can I optimize this SQL query: SELECT * FROM users WHERE id > 0"
```

### Explain Concepts
```bash
node chat-simple.js "Explain the difference between let and const"
node chat-simple.js "What are React hooks?"
node chat-simple.js "How does the event loop work in Node.js?"
```

## 🎯 Use Cases

1. **Code Generation** - Generate boilerplate code, functions, components
2. **Debugging** - Get help fixing errors and bugs
3. **Code Explanation** - Understand complex code snippets
4. **Best Practices** - Learn coding patterns and conventions
5. **Quick Answers** - Get instant answers to programming questions
6. **Learning** - Learn new languages and frameworks

## 🔧 Configuration

The model is configured in `chat-simple.js`:
- **Model**: ox-alpha (FREE)
- **API**: aihubmix.com
- **Max Tokens**: 2048
- **Temperature**: 0.7

You can modify these settings by editing the file.

## 📦 Files

- `chat-simple.js` - Main chat script (single-shot conversations)
- `chat-with-ai.js` - Interactive chat with conversation history
- `chat.ps1` - PowerShell wrapper for easy usage
- `AI-CHAT-README.md` - This file

## 💡 Tips

1. **Be Specific**: More detailed questions get better answers
2. **Provide Context**: Include relevant code or error messages
3. **Use Quotes**: Always wrap your message in quotes
4. **Long Prompts**: For multi-line messages, use escape characters or put them in a file

## 🌟 Advanced Usage

### Multi-line Prompts (PowerShell)
```powershell
$prompt = @"
Write a Node.js Express API endpoint that:
1. Accepts POST requests
2. Validates user input
3. Saves data to MongoDB
4. Returns JSON response
"@

node chat-simple.js $prompt
```

### Save Response to File
```bash
node chat-simple.js "Write a Python web scraper" > scraper.py
```

### Chain Commands
```bash
node chat-simple.js "Generate package.json for a React app" > package.json
node chat-simple.js "Generate README for a React app" > README.md
```

## ⚙️ API Integration

The model is integrated into the backend server at:
- `/api/code/generate` - Generate code
- `/api/code/debug` - Debug code
- `/api/code/explain` - Explain code
- `/api/code/refactor` - Refactor code
- `/api/code/chat` - General code chat

See `server/src/routes/code-assistant.ts` for API details.

## 🆓 Free Model

The **ox-alpha** model from aihubmix.com is **completely FREE** to use with no rate limits (within reasonable usage).

API Key is already configured in the scripts.

## 📞 Support

For issues or questions, check the main FarmLink README or documentation.

---

**Made with 🤖 using ox-alpha AI**
