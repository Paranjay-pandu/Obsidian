# Obsidian Trading Platform - Setup Guide

## Prerequisites

### 1. MongoDB Installation
The application uses MongoDB for user authentication and data persistence.

**Windows:**
```bash
# Download MongoDB Community Server from https://www.mongodb.com/try/download/community
# Install and start MongoDB service
# Default connection: mongodb://127.0.0.1:27017/obsidian
```

**macOS:**
```bash
brew tap mongodb/brew
brew install mongodb-community
brew services start mongodb-community
```

**Linux:**
```bash
sudo apt-get install mongodb
sudo systemctl start mongodb
```

### 2. Petra Wallet Installation
Users can connect their Aptos wallet for seamless authentication.

1. Install Petra Wallet browser extension:
   - Chrome: https://chrome.google.com/webstore (search "Petra Aptos Wallet")
   - Or visit: https://petra.app

2. Create a new wallet or import existing one
3. The wallet address will be automatically detected during registration

## Environment Setup

### Backend Setup

1. Navigate to backend directory:
```bash
cd backend
npm install
```

2. Create `.env` file (optional):
```env
MONGO_URI=mongodb://127.0.0.1:27017/obsidian
PORT=3000
JWT_SECRET=your-super-secret-jwt-key-change-this-in-production
```

3. Start the backend:
```bash
npm start
# or for development with auto-reload:
nodemon
```

### Frontend Setup

1. Navigate to frontend directory:
```bash
cd obsidian
npm install
```

2. Start the development server:
```bash
npm start
# or
ng serve
```

3. Open browser to `http://localhost:4200`

## User Authentication

### Registration Flow

1. Navigate to Login page
2. Click "Register" tab
3. Fill in:
   - Username (unique, min 3 characters)
   - Email (unique, valid email format)
   - Password (min 6 characters)
   - Aptos Wallet Address:
     - **Option A**: Click "Connect Petra" to auto-fill from wallet
     - **Option B**: Manually enter address (0x + 64 hex characters)
4. Click "Create Account"

### Login Flow

1. Navigate to Login page
2. Enter:
   - Username
   - Password
3. Click "Login"

### Features

- **Unique Constraints**: Both username and email must be unique
- **Secure Storage**: Passwords are hashed using bcrypt
- **JWT Authentication**: Secure token-based auth for API calls
- **Wallet Integration**: Seamless Petra wallet connection
- **Session Persistence**: User data stored in localStorage

## Database Schema

### User Model
```javascript
{
  username: String (unique, indexed),
  email: String (unique, indexed),
  passwordHash: String,
  address: String (Aptos wallet address),
  createdAt: Date,
  updatedAt: Date
}
```

### Trade Model
```javascript
{
  username: String,
  address: String,
  symbol: String,
  side: String (BUY/SELL),
  quantity: Number,
  price: Number,
  amount: Number,
  investment: Number,
  time: Date
}
```

### Challenge Model
```javascript
{
  username: String,
  address: String,
  tier: Number,
  status: String (active/expired/trashed),
  summaryAccount: String,
  totalLossPercent: Number,
  createdAt: Date,
  expiredAt: Date
}
```

## API Endpoints

### Authentication
- `POST /api/auth/register` - Create new user account
- `POST /api/auth/login` - Login existing user

### Trading
- `POST /api/trade` - Execute trade (requires auth)
- `POST /api/trade/close-position` - Close specific position (requires auth)
- `GET /api/trade/state` - Get current trading state (requires auth)

### Market Data
- `GET /api/market/apt` - Get APT market data
- `GET /api/market/spot/:symbol` - Get spot price for symbol
- `GET /api/market/history/:symbol` - Get price history

### Leaderboard
- `GET /api/leaderboard` - Get top traders with usernames

## Troubleshooting

### MongoDB Connection Issues
```bash
# Check if MongoDB is running
# Windows:
net start MongoDB

# macOS/Linux:
sudo systemctl status mongodb
```

### Petra Wallet Not Detected
- Ensure Petra wallet extension is installed
- Refresh the page after installation
- Check browser console for errors
- Grant permissions when prompted

### Port Conflicts
- Backend default: 3000
- Frontend default: 4200
- Change in respective config files if needed

## Development Tips

### Reset Database
```bash
# Connect to MongoDB
mongosh
use obsidian
db.users.deleteMany({})
db.trades.deleteMany({})
db.challenges.deleteMany({})
```

### Test User Creation
```bash
# Use the registration form or API directly:
curl -X POST http://localhost:3000/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "username": "testuser",
    "email": "test@example.com",
    "password": "password123",
    "address": "0x1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef"
  }'
```

## Production Deployment

1. Set strong `JWT_SECRET` in environment variables
2. Use proper MongoDB connection string (MongoDB Atlas recommended)
3. Enable HTTPS for secure wallet connections
4. Set appropriate CORS origins
5. Enable rate limiting (already configured)
6. Monitor database indexes for performance

## Support

For issues or questions:
- Check browser console for errors
- Check backend logs for API errors
- Verify MongoDB is running and accessible
- Ensure Petra wallet is properly installed
