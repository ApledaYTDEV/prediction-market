const express = require('express');
const cors = require('cors');
const fs = require('fs').promises;
const path = require('path');

const app = express();
const PORT = 3000;
const DATA_FILE = path.join(__dirname, 'market_data.json');

// Middleware
app.use(cors());
app.use(express.json({ limit: '50mb' }));

// Serve frontend files from parent directory
app.use(express.static(path.join(__dirname, '../frontend')));
// Alternative: if files are in same directory
// app.use(express.static(path.join(__dirname, 'public')));

// Initialize default data
const getDefaultData = () => ({
    accounts: {
        'admin': {
            username: 'admin',
            password: 'admin123',
            balance: 1000000,
            isAdmin: true,
            positions: [],
            transactions: [],
            openOrders: [],
            profilePicture: '👑',
            lastLogin: null,
            resolvedMarketsSinceLastLogin: []
        }
    },
    markets: [
        {
            id: 1,
            title: "Will Bitcoin hit $150k by EOY 2025?",
            description: "Bitcoin reaching $150,000 by December 31, 2025",
            type: "binary",
            endTime: new Date('2025-12-31T23:59:59').getTime(),
            options: [
                { 
                    name: "Yes", 
                    yesPrice: 42, 
                    noPrice: 58, 
                    volume: 0, 
                    priceHistory: [[Date.now(), 42]],
                    liquidity: { yes: 1000, no: 1000 }
                }
            ],
            resolved: false,
            totalVolume: 0,
            payouts: [],
            comments: []
        },
        {
            id: 2,
            title: "Will the S&P 500 reach 7000 by mid-2025?",
            description: "S&P 500 index reaching 7000 points by June 30, 2025",
            type: "binary",
            endTime: new Date('2025-06-30T23:59:59').getTime(),
            options: [
                { 
                    name: "Yes", 
                    yesPrice: 55, 
                    noPrice: 45, 
                    volume: 0, 
                    priceHistory: [[Date.now(), 55]],
                    liquidity: { yes: 1000, no: 1000 }
                }
            ],
            resolved: false,
            totalVolume: 0,
            payouts: [],
            comments: []
        }
    ]
});

// Load data from file
async function loadData() {
    try {
        const data = await fs.readFile(DATA_FILE, 'utf8');
        return JSON.parse(data);
    } catch (error) {
        console.log('No data file found, creating default data...');
        const defaultData = getDefaultData();
        await saveData(defaultData);
        return defaultData;
    }
}

// Save data to file
async function saveData(data) {
    await fs.writeFile(DATA_FILE, JSON.stringify(data, null, 2));
}

// ===================
// API ROUTES
// ===================

// Get all markets
app.get('/api/markets', async (req, res) => {
    try {
        const data = await loadData();
        res.json(data.markets);
    } catch (error) {
        console.error('Error fetching markets:', error);
        res.status(500).json({ error: 'Failed to fetch markets' });
    }
});

// Save all markets
app.post('/api/markets', async (req, res) => {
    try {
        const data = await loadData();
        data.markets = req.body;
        await saveData(data);
        res.json({ success: true });
    } catch (error) {
        console.error('Error saving markets:', error);
        res.status(500).json({ error: 'Failed to save markets' });
    }
});

// Get all accounts
app.get('/api/accounts', async (req, res) => {
    try {
        const data = await loadData();
        res.json(data.accounts);
    } catch (error) {
        console.error('Error fetching accounts:', error);
        res.status(500).json({ error: 'Failed to fetch accounts' });
    }
});

// Get single account
app.get('/api/accounts/:username', async (req, res) => {
    try {
        const data = await loadData();
        const account = data.accounts[req.params.username];
        
        if (!account) {
            return res.status(404).json({ error: 'Account not found' });
        }
        
        res.json(account);
    } catch (error) {
        console.error('Error fetching account:', error);
        res.status(500).json({ error: 'Failed to fetch account' });
    }
});

// Save/update account
app.post('/api/accounts/:username', async (req, res) => {
    try {
        const data = await loadData();
        data.accounts[req.params.username] = req.body;
        await saveData(data);
        res.json({ success: true });
    } catch (error) {
        console.error('Error saving account:', error);
        res.status(500).json({ error: 'Failed to save account' });
    }
});

// Add comment to market
app.post('/api/markets/:marketId/comments', async (req, res) => {
    try {
        const data = await loadData();
        const marketId = parseInt(req.params.marketId);
        const market = data.markets.find(m => m.id === marketId);
        
        if (!market) {
            return res.status(404).json({ error: 'Market not found' });
        }
        
        if (!market.comments) {
            market.comments = [];
        }
        
        const comment = {
            id: Date.now() + Math.random(),
            username: req.body.username,
            profilePicture: req.body.profilePicture || '👤',
            text: req.body.text,
            timestamp: Date.now()
        };
        
        market.comments.push(comment);
        await saveData(data);
        res.json({ success: true, comment });
    } catch (error) {
        console.error('Error adding comment:', error);
        res.status(500).json({ error: 'Failed to add comment' });
    }
});

// Reset data to defaults (useful for testing)
app.post('/api/reset', async (req, res) => {
    try {
        const defaultData = getDefaultData();
        await saveData(defaultData);
        res.json({ success: true, message: 'Data reset to defaults' });
    } catch (error) {
        console.error('Error resetting data:', error);
        res.status(500).json({ error: 'Failed to reset data' });
    }
});

// Health check
app.get('/api/health', async (req, res) => {
    try {
        const data = await loadData();
        res.json({ 
            status: 'ok', 
            timestamp: Date.now(),
            markets: data.markets.length,
            accounts: Object.keys(data.accounts).length
        });
    } catch (error) {
        res.json({ status: 'ok', timestamp: Date.now() });
    }
});

// Start server
app.listen(PORT, '0.0.0.0', () => {
    console.log(`
🎯 Prediction Market Server Running!
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
📡 Server:    http://localhost:${PORT}
🌐 Network:   http://0.0.0.0:${PORT}
📁 Data File: ${DATA_FILE}
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    `);
});

// Graceful shutdown
process.on('SIGINT', async () => {
    console.log('\n👋 Shutting down gracefully...');
    process.exit(0);
});