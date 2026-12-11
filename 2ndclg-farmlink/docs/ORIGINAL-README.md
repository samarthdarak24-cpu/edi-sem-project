# 🌾 FarmLink - Intelligent Agricultural Marketplace

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![React](https://img.shields.io/badge/React-19.2.8-blue.svg)](https://reactjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-6.0.2-blue.svg)](https://www.typescriptlang.org/)
[![Python](https://img.shields.io/badge/Python-3.12-green.svg)](https://www.python.org/)

**FarmLink** is a comprehensive agricultural marketplace platform that connects farmers, FPOs (Farmer Producer Organizations), and buyers through an intelligent, AI-powered ecosystem. Built with modern web technologies and enhanced with voice AI capabilities.

---

## 🎯 Overview

FarmLink revolutionizes agricultural commerce by providing:

- **Direct Marketplace**: Connect farmers with buyers, eliminating middlemen
- **AI Intelligence**: Demand forecasting, price prediction, and crop quality assessment
- **Voice Assistant**: Multilingual voice AI (Saathi) for hands-free operation
- **Blockchain Traceability**: End-to-end supply chain transparency
- **FPO Aggregation**: Collective bargaining power for small farmers
- **Real-time Mandi Prices**: Live agricultural commodity pricing across India

---

## 🏗️ Architecture

### Frontend (React + TypeScript + Vite)
```
farmlink/
├── src/
│   ├── components/        # Reusable UI components
│   │   ├── dashboard/     # Dashboard-specific components
│   │   ├── sections/      # Landing page sections
│   │   └── VoiceAssistant/ # Saathi voice AI integration
│   ├── pages/             # Route pages
│   │   ├── Dashboards.tsx # Role-based dashboards
│   │   ├── DashboardPages.tsx # Feature pages
│   │   └── ContentPages.tsx # Marketing pages
│   ├── system/            # Core system logic
│   │   ├── api.ts         # API client functions
│   │   ├── store.ts       # IndexedDB local storage
│   │   └── types.ts       # TypeScript definitions
│   └── context/           # React context providers
```

### Backend - Saathi Voice AI (Python + FastAPI)
```
saathi/backend/
├── main.py                # FastAPI application entry
├── pipeline/              # Voice processing pipeline
│   ├── voice_pipeline.py  # Audio streaming & processing
│   ├── language.py        # Multi-language support
│   └── interruptions.py   # Conversation flow control
├── prompts/               # Role-based AI prompts
│   ├── farmer_prompt.py
│   ├── buyer_prompt.py
│   └── fpo_prompt.py
├── tools/                 # AI function calling tools
│   ├── marketplace.py     # Browse & search produce
│   ├── orders.py          # Order management
│   ├── pricing.py         # Price intelligence
│   ├── quality.py         # Quality assessment
│   └── schemes.py         # Government schemes
└── services/              # Integration services
    └── farmilink_api.py   # FarmLink API client
```

### Backend - Node.js API Server
```
server/
├── src/
│   ├── routes/            # API endpoints
│   │   ├── farmer.ts      # Farmer operations
│   │   ├── buyer.ts       # Buyer operations
│   │   ├── fpo.ts         # FPO operations
│   │   └── ai.ts          # AI services
│   ├── middleware/        # Express middleware
│   └── utils/             # Utility functions
```

---

## ✨ Key Features

### 🎤 Saathi - Voice AI Assistant
- **Multilingual Support**: Hindi, English, Marathi, and more
- **Real-time Streaming**: WebSocket-based audio streaming
- **Context-Aware**: Understands user role (Farmer/Buyer/FPO)
- **Function Calling**: Execute marketplace operations via voice
- **Interruption Handling**: Natural conversation flow

### 🤖 AI-Powered Intelligence

#### 1. **Demand Forecasting**
- Predict crop demand for next 14-30 days
- Historical trend analysis
- Regional demand patterns
- Seasonal insights

#### 2. **Fair Price Prediction**
- ML-based price forecasting
- Confidence scoring
- Price range estimation (min/max)
- Market trend indicators (UP/DOWN/STABLE)

#### 3. **Crop Quality Assessment**
- Computer vision-based quality grading
- Quality score (0-100)
- Grade assignment (A/B/C)
- Defect detection
- Color analysis

### 👨‍🌾 Farmer Features
- **Produce Management**: List, update, and track inventory
- **Order Management**: Accept, process, and ship orders
- **Farm Profile**: Land details, crops grown, certifications
- **AI Insights Dashboard**: Demand, price, and quality intelligence
- **Payment Tracking**: Revenue, pending payments, settlements
- **Government Schemes**: Discover and apply for schemes

### 🏪 Buyer Features
- **Smart Marketplace**: Search with quality filters
- **AI Recommendations**: Supplier matching based on requirements
- **Bulk Procurement**: Large quantity ordering
- **Recurring Orders**: Subscription-based procurement
- **Supplier Network**: Verified farmer/FPO connections
- **Order Tracking**: Real-time status updates

### 🏛️ FPO Features
- **Farmer Management**: Onboard and manage member farmers
- **Aggregation System**: Collect produce from multiple farmers
- **Inventory Management**: Track aggregated stock
- **Batch Creation**: Create quality-verified batches
- **Collective Selling**: Better prices through volume
- **Commission Tracking**: FPO earnings per transaction

### 🔗 Blockchain Traceability
- **QR Code Generation**: Unique IDs for produce batches
- **Supply Chain Tracking**: Farm-to-consumer journey
- **Quality Certificates**: Immutable quality records
- **Verification System**: Scan and verify authenticity

---

## 🚀 Getting Started

### Prerequisites
- **Node.js** 18+ and npm
- **Python** 3.12+
- **Git**

### Installation

#### 1. Clone the Repository
```bash
git clone https://github.com/samarthdarak24-cpu/farmlink.git
cd farmlink
```

#### 2. Frontend Setup
```bash
# Install dependencies
npm install

# Start development server
npm run dev
```

Frontend runs at: `http://localhost:5173`

#### 3. Node.js API Server Setup
```bash
cd server
npm install

# Create .env file
cp .env.example .env

# Start server
npm run dev
```

API server runs at: `http://localhost:3000`

#### 4. Saathi Voice AI Setup
```bash
cd saathi/backend

# Create virtual environment
python -m venv .venv

# Activate virtual environment
# Windows:
.venv\Scripts\activate
# Linux/Mac:
source .venv/bin/activate

# Install dependencies
pip install -r requirements.txt

# Create .env file
cp .env.example .env

# Add your API keys:
# - SARVAM_API_KEY  (STT + TTS)
# - GEMINI_API_KEY  (optional; set LLM_SERVICE=gemini for the LLM)

# Start Saathi — run from saathi/, because main.py uses package-relative
# imports and uvicorn must be pointed at `backend.main`, not `main`.
cd ..
uvicorn backend.main:app --host 0.0.0.0 --port 8000
```

Saathi runs at: `http://localhost:8000`

> **Tip:** `./start-all.sh` from the repo root starts the API server, the web
> app and Saathi together. `./stop-all.sh` stops them. Ports: API `3001`,
> web `5173`, Saathi `8000`.

---

## 🔑 Environment Variables

### Frontend (.env)
```env
VITE_API_URL=http://localhost:3000/api
VITE_SAATHI_URL=http://localhost:8000
```

### Backend Server (server/.env)
```env
PORT=3000
MONGODB_URI=your_mongodb_connection_string
JWT_SECRET=your_jwt_secret
AI_SERVICE_URL=http://localhost:8000
```

### Saathi AI (saathi/backend/.env)
```env
OPENAI_API_KEY=your_openai_api_key
DAILY_API_KEY=your_daily_api_key
FARMLINK_API_URL=http://localhost:3000/api
PORT=8000
```

---

## 📱 Application Flow

### User Journey - Farmer

1. **Registration & Onboarding**
   - Register with mobile/email
   - Complete KYC verification
   - Add farm details (location, size, crops)

2. **List Produce**
   - Upload crop images
   - AI quality assessment runs automatically
   - Set quantity and expected price
   - Publish to marketplace

3. **Receive Orders**
   - Buyers browse and place orders
   - Farmer receives order notification
   - Accept/reject order
   - Mark as ready for pickup/shipped

4. **AI Insights**
   - Check demand forecast for crops
   - View fair price predictions
   - Get selling recommendations
   - Track market trends

5. **Payment & Settlement**
   - Order delivered → Payment released
   - Track earnings
   - View payment history

### User Journey - Buyer

1. **Browse Marketplace**
   - Search by crop, location, quality
   - Filter by grade, price, availability
   - View seller profiles and ratings

2. **AI-Assisted Procurement**
   - Enter requirements (crop, quantity, location)
   - Get AI-matched suppliers
   - View match scores and recommendations

3. **Place Orders**
   - Add to cart
   - Specify delivery location
   - Confirm order

4. **Track & Receive**
   - Real-time order status
   - Delivery tracking
   - Quality verification on receipt

5. **Traceability**
   - Scan QR code on produce
   - View farm origin
   - Check quality certificates
   - Verify authenticity

### Voice Assistant Flow (Saathi)

1. **Activation**: Click microphone icon
2. **Language Selection**: Choose preferred language
3. **Voice Interaction**: Speak naturally
4. **Intent Recognition**: AI understands request
5. **Function Execution**: Performs marketplace operations
6. **Voice Response**: Speaks results in selected language

**Example Commands**:
- "मेरे खेत में कितने टमाटर हैं?" (How many tomatoes in my farm?)
- "Show me buyers near Nashik"
- "What is the fair price for onions today?"
- "Create a listing for 500 kg wheat"

---

## 🛠️ Technology Stack

### Frontend
- **React 19** - UI library
- **TypeScript 6** - Type safety
- **Vite 8** - Build tool
- **Tailwind CSS 4** - Styling
- **Framer Motion** - Animations
- **Recharts** - Data visualization
- **React Router** - Navigation
- **Dexie.js** - IndexedDB wrapper

### Backend - API Server
- **Node.js** - Runtime
- **Express** - Web framework
- **TypeScript** - Type safety
- **MongoDB** - Database
- **JWT** - Authentication

### Backend - Voice AI
- **Python 3.12** - Language
- **FastAPI** - Web framework
- **OpenAI GPT-4** - Language model
- **Daily.co** - WebRTC voice streaming
- **Pydantic** - Data validation
- **aiohttp** - Async HTTP client

### AI/ML Services
- **OpenAI API** - LLM, function calling, STT, TTS
- **Computer Vision** - Quality assessment
- **Time Series Models** - Price & demand prediction

---

## 📊 Database Schema

### User
```typescript
{
  id: string
  name: string
  mobile: string
  email: string
  role: 'FARMER' | 'BUYER' | 'FPO' | 'ADMIN'
  verified: boolean
  createdAt: string
}
```

### Produce Listing
```typescript
{
  id: string
  farmerId: string
  cropName: string
  quantity: number
  availableQuantity: number
  expectedPrice: number
  minimumPrice: number
  location: string
  qualityGrade: 'A' | 'B' | 'C'
  qualityScore: number
  images: string[]
  status: 'ACTIVE' | 'SOLD_OUT'
  harvestDate: string
}
```

### Order
```typescript
{
  id: string
  buyerId: string
  sellerId: string
  items: OrderItem[]
  totalAmount: number
  status: OrderStatus
  deliveryLocation: string
  createdAt: string
  deliveredAt?: string
}
```

---

## 🔐 Security

- **JWT Authentication**: Secure user sessions
- **Role-Based Access Control**: Feature permissions by user type
- **Input Validation**: Sanitize all user inputs
- **HTTPS**: Encrypted data transmission
- **Environment Variables**: Sensitive data protection
- **Rate Limiting**: API abuse prevention

---

## 🧪 Testing

```bash
# Frontend tests
npm run test

# Backend tests
cd server
npm run test

# Saathi tests
cd saathi/backend
pytest
```

---

## 📈 Roadmap

- [ ] Mobile apps (React Native)
- [ ] Advanced analytics dashboard
- [ ] Weather integration for crop insights
- [ ] Insurance and credit facilities
- [ ] Cold chain logistics tracking
- [ ] Multi-currency support
- [ ] Farmer community forums
- [ ] Video consultations with agronomists

---

## 🤝 Contributing

We welcome contributions! Please follow these steps:

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

---

## 📄 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

---

## 👥 Team

**FarmLink** is built with ❤️ by developers passionate about transforming agriculture through technology.

---

## 📞 Support

For questions or support:
- 📧 Email: support@farmlink.com
- 🐛 Issues: [GitHub Issues](https://github.com/samarthdarak24-cpu/farmlink/issues)
- 💬 Discussions: [GitHub Discussions](https://github.com/samarthdarak24-cpu/farmlink/discussions)

---

## 🌟 Acknowledgments

- OpenAI for GPT-4 API
- Daily.co for WebRTC infrastructure
- All open-source contributors

---

**Made with 🌾 for farmers, by innovators.**
