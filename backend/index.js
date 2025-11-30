const express = require('express');
const app = express();
const cors = require('cors');
const dotenv = require('dotenv');
const mongoose = require('mongoose');
const rateLimit = require('express-rate-limit');

dotenv.config();
app.use(cors());
app.use(express.json());
// Basic global rate limit
app.use(rateLimit({ windowMs: 60_000, max: 120, standardHeaders: true, legacyHeaders: false }));

// MongoDB connection
const mongoUri = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/obsidian';
mongoose.connect(mongoUri).then(() => {
    console.log('MongoDB connected');
}).catch(err => {
    console.error('MongoDB connection error', err);
});

// API routes bridge Angular <-> Aptos MOVE
app.use('/api', require('./routes/api'));

app.get("/", (req, res)=>{
    res.send("Hello, World!")
})

const PORT = process.env.PORT || 3000;
app.listen(PORT, async () => {
    console.log(`Backend listening on port ${PORT}`);
    // Attempt Aptos module initialization (non-blocking)
    try {
        const { initModules } = require('./services/aptos');
        await initModules();
        console.log('Aptos modules initialized (best-effort).');
    } catch (e) {
        console.log('Aptos init skipped:', e?.message || e);
    }
});