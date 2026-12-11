# 🌾 FarmLink - Project Running Status

## ✅ All Services Running Successfully!

### 🖥️ Frontend (React + Vite)
- **Status**: ✅ Running
- **URL**: http://localhost:5173
- **Network URLs**: 
  - Wi-Fi: http://172.20.10.5:5173
  - WSL: http://172.22.80.1:5173
- **Tech**: React 19, TypeScript, Vite 8, Tailwind CSS 4

### 🔧 Backend API (Node.js + Express)
- **Status**: ✅ Running
- **URL**: http://localhost:3001
- **Health Check**: http://localhost:3001/api/health
- **WebSocket**: ws://localhost:3001/ws
- **Tech**: Node.js, Express, Prisma, SQLite

### 🤖 AI Integration (ox-alpha model - FREE)
- **Status**: ✅ Configured
- **Provider**: aihubmix.com
- **Model**: ox-alpha
- **Features**: 
  - Chat assistance
  - Code generation
  - Debugging help
  - Code explanation
  - Refactoring

---

## 🚀 Quick Access

### Frontend Application
Open in browser: [http://localhost:5173](http://localhost:5173)

### API Endpoints
- Health: http://localhost:3001/api/health
- Auth: http://localhost:3001/api/auth/login
- Users: http://localhost:3001/api/users
- Produce: http://localhost:3001/api/produce
- Orders: http://localhost:3001/api/orders
- AI Assistant: http://localhost:3001/api/ai/assistant
- Code Assistant: http://localhost:3001/api/code/*

### AI Chat (Terminal)
```bash
# Quick chat
node chat-simple.js "your message here"

# PowerShell
.\chat.ps1 "your message here"
```

---

## 📊 Features Available

### For Farmers 👨‍🌾
- ✅ Produce listing and management
- ✅ Order management
- ✅ Payment tracking
- ✅ Farm profile management
- ✅ AI demand forecasting
- ✅ AI price prediction
- ✅ Quality assessment
- ✅ Voice assistant (Saathi)

### For Buyers 🏪
- ✅ Marketplace browsing
- ✅ Search and filters
- ✅ Order placement
- ✅ Supplier management
- ✅ AI-powered recommendations
- ✅ Quality verification
- ✅ Blockchain traceability

### For FPO 🏛️
- ✅ Farmer management
- ✅ Produce aggregation
- ✅ Inventory management
- ✅ Batch creation
- ✅ Commission tracking
- ✅ Collective selling

---

## 🔑 Authentication (Demo Mode)

**Login with any credentials** - authentication is disabled for demo:

**Farmer Account:**
- Email: `farmer@demo.com`
- Password: any password
- Role: FARMER

**Buyer Account:**
- Email: `buyer@demo.com`
- Password: any password
- Role: BUYER

**FPO Account:**
- Email: `fpo@demo.com`
- Password: any password
- Role: FPO

The system will auto-create accounts if they don't exist.

---

## 🛠️ Development Commands

### Stop All Services
```bash
# Stop processes in Kiro
Use the terminal to stop the background processes

# Or kill Node.js processes
Get-Process -Name node | Stop-Process -Force
```

### Restart Services
```bash
# Backend
cd server
npm run dev

# Frontend
npm run dev
```

### Database Management
```bash
cd server
npm run db:studio    # Open Prisma Studio
npm run db:migrate   # Run migrations
npm run db:seed      # Seed database
npm run db:reset     # Reset database
```

---

## 📂 Project Structure

```
farmlink/
├── src/                    # Frontend source
│   ├── components/         # React components
│   ├── pages/             # Page components
│   ├── system/            # API & store logic
│   └── context/           # React context
│
├── server/                # Backend server
│   ├── src/
│   │   ├── routes/        # API routes
│   │   ├── services/      # Business logic
│   │   │   └── ai.service.ts  # AI integration
│   │   ├── middleware/    # Express middleware
│   │   └── lib/          # Utilities
│   └── prisma/           # Database schema
│
├── saathi/               # Voice AI assistant
│   └── backend/          # Python FastAPI
│
├── chat-simple.js        # AI chat CLI
├── chat.ps1             # PowerShell wrapper
└── AI-CHAT-README.md    # AI chat guide
```

---

## 🔗 Useful Links

- **Frontend**: http://localhost:5173
- **Backend Health**: http://localhost:3001/api/health
- **WebSocket**: ws://localhost:3001/ws

---

## 💡 Quick Tips

1. **Hot Reload**: Both frontend and backend support hot reloading
2. **Database**: SQLite database at `server/prisma/dev.db`
3. **Logs**: Check terminal outputs for errors
4. **AI Chat**: Use `node chat-simple.js "message"` for free AI assistance
5. **Demo Mode**: Login works with any credentials

---

## 🆘 Troubleshooting

### Port Already in Use
```bash
# Kill processes on port 3001 (backend)
Get-Process -Name node | Where-Object {$_.Port -eq 3001} | Stop-Process -Force

# Kill processes on port 5173 (frontend)
Get-Process -Name node | Where-Object {$_.Port -eq 5173} | Stop-Process -Force
```

### Database Issues
```bash
cd server
npm run db:reset
npm run db:seed
```

### AI Not Working
Check `server/.env` has:
```
AIHUBMIX_API_KEY=sk-1f7y1l0c7qPyPmeB5030De5fEd784d53Bd8553F223C20eFa
AI_PROVIDER=aihubmix
```

---

## 📞 Support

For issues, check:
1. Terminal logs for errors
2. Browser console (F12) for frontend errors
3. Server terminal for backend errors

---

**Last Updated**: September 1, 2026
**Status**: ✅ All Systems Operational
