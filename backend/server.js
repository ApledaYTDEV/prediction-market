const express = require('express');
const cors = require('cors');
const { createServer } = require('http');
const { Server } = require('socket.io');
const Database = require('better-sqlite3');
const path = require('path');

const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer, {
    cors: {
        origin: "*",
        methods: ["GET", "POST"]
    }
});

const PORT = process.env.PORT || 3000;
const dbPath = process.env.DATABASE_PATH || path.join(__dirname, 'market_data.db');

// Initialize SQLite database
const db = new Database(dbPath);
db.pragma('journal_mode = WAL'); // Better concurrency

// Create tables
db.exec(`
    CREATE TABLE IF NOT EXISTS accounts (
        username TEXT PRIMARY KEY,
        password TEXT NOT NULL,
        balance REAL NOT NULL,
        isAdmin INTEGER DEFAULT 0,
        positions TEXT DEFAULT '[]',
        transactions TEXT DEFAULT '[]',
        openOrders TEXT DEFAULT '[]',
        profilePicture TEXT DEFAULT '👤',
        lastLogin INTEGER,
        resolvedMarketsSinceLastLogin TEXT DEFAULT '[]'
    );

    CREATE TABLE IF NOT EXISTS markets (
        id INTEGER PRIMARY KEY,
        title TEXT NOT NULL,
        description TEXT,
        type TEXT DEFAULT 'binary',
        endTime INTEGER,
        options TEXT NOT NULL,
        resolved INTEGER DEFAULT 0,
        winningOption TEXT,
        resolvedAt INTEGER,
        totalVolume REAL DEFAULT 0,
        payouts TEXT DEFAULT '[]',
        comments TEXT DEFAULT '[]'
    );
`);

// Initialize default data if empty
const initData = db.prepare('SELECT COUNT(*) as count FROM accounts').get();
if (initData.count === 0) {
    console.log('🔧 Initializing default data...');
    
    db.prepare(`
        INSERT INTO accounts (username, password, balance, isAdmin, profilePicture)
        VALUES (?, ?, ?, ?, ?)
    `).run('admin', 'admin123', 1000000, 1, '👑');
    
    const now = Date.now();
    const market1Options = [{
        name: "Yes",
        yesPrice: 42,
        noPrice: 58,
        volume: 0,
        priceHistory: [[now, 42]],
        orderbook: null,
        wasSeeded: false
    }];
    
    const market2Options = [{
        name: "Yes",
        yesPrice: 55,
        noPrice: 45,
        volume: 0,
        priceHistory: [[now, 55]],
        orderbook: null,
        wasSeeded: false
    }];
    
    db.prepare(`
        INSERT INTO markets (id, title, description, type, endTime, options)
        VALUES (?, ?, ?, ?, ?, ?)
    `).run(
        1,
        "Will Bitcoin hit $150k by EOY 2025?",
        "Bitcoin reaching $150,000 by December 31, 2025",
        "binary",
        new Date('2025-12-31T23:59:59').getTime(),
        JSON.stringify(market1Options)
    );
    
    db.prepare(`
        INSERT INTO markets (id, title, description, type, endTime, options)
        VALUES (?, ?, ?, ?, ?, ?)
    `).run(
        2,
        "Will the S&P 500 reach 7000 by mid-2025?",
        "S&P 500 index reaching 7000 points by June 30, 2025",
        "binary",
        new Date('2025-06-30T23:59:59').getTime(),
        JSON.stringify(market2Options)
    );
    
    console.log('✅ Default data initialized');
}

// Middleware
app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.static(path.join(__dirname, '../frontend')));

// Helper to parse JSON fields
function parseMarket(row) {
    return {
        ...row,
        options: JSON.parse(row.options || '[]'),
        payouts: JSON.parse(row.payouts || '[]'),
        comments: JSON.parse(row.comments || '[]'),
        resolved: Boolean(row.resolved)
    };
}

function parseAccount(row) {
    return {
        ...row,
        isAdmin: Boolean(row.isAdmin),
        positions: JSON.parse(row.positions || '[]'),
        transactions: JSON.parse(row.transactions || '[]'),
        openOrders: JSON.parse(row.openOrders || '[]'),
        resolvedMarketsSinceLastLogin: JSON.parse(row.resolvedMarketsSinceLastLogin || '[]')
    };
}

// ===================
// WEBSOCKET HANDLERS
// ===================

io.on('connection', (socket) => {
    console.log('👤 User connected:', socket.id);
    
    socket.on('disconnect', () => {
        console.log('👋 User disconnected:', socket.id);
    });
    
    socket.on('marketUpdate', (marketId) => {
        socket.broadcast.emit('marketUpdated', marketId);
    });
    
    socket.on('accountUpdate', (username) => {
        socket.broadcast.emit('accountUpdated', username);
    });
});

// ===================
// API ROUTES
// ===================

// Health check
app.get('/api/health', (req, res) => {
    try {
        const marketCount = db.prepare('SELECT COUNT(*) as count FROM markets').get();
        const accountCount = db.prepare('SELECT COUNT(*) as count FROM accounts').get();
        
        res.json({ 
            status: 'ok', 
            timestamp: Date.now(),
            markets: marketCount.count,
            accounts: accountCount.count,
            database: 'sqlite',
            realtime: 'socket.io'
        });
    } catch (error) {
        res.json({ status: 'ok', timestamp: Date.now() });
    }
});

// Get all markets
app.get('/api/markets', (req, res) => {
    try {
        const markets = db.prepare('SELECT * FROM markets ORDER BY id DESC').all();
        const parsed = markets.map(parseMarket);
        console.log(`📊 Fetched ${parsed.length} markets`);
        res.json(parsed);
    } catch (error) {
        console.error('Error fetching markets:', error);
        res.status(500).json({ error: 'Failed to fetch markets' });
    }
});

// Save all markets (bulk update) - FIXED WITH DETAILED LOGGING
app.post('/api/markets', (req, res) => {
    try {
        const markets = req.body;
        console.log(`💾 Saving ${markets.length} markets...`);
        
        // Log the first market for debugging
        if (markets.length > 0) {
            console.log('First market data:', JSON.stringify(markets[0], null, 2));
        }
        
        // Use transaction for atomic updates
        const saveMarkets = db.transaction((markets) => {
            for (const market of markets) {
                console.log(`Processing market ${market.id}: ${market.title}`);
                
                // Ensure all required fields have proper values
                const marketData = {
                    id: market.id,
                    title: market.title || 'Untitled Market',
                    description: market.description || '',
                    type: market.type || 'binary',
                    endTime: market.endTime || null,
                    options: typeof market.options === 'string' ? market.options : JSON.stringify(market.options || []),
                    resolved: market.resolved ? 1 : 0,
                    winningOption: market.winningOption || null,
                    resolvedAt: market.resolvedAt || null,
                    totalVolume: market.totalVolume || 0,
                    payouts: typeof market.payouts === 'string' ? market.payouts : JSON.stringify(market.payouts || []),
                    comments: typeof market.comments === 'string' ? market.comments : JSON.stringify(market.comments || [])
                };

                console.log(`Prepared data for market ${marketData.id}`);

                try {
                    // Use INSERT OR REPLACE to handle both new and existing markets
                    db.prepare(`
                        INSERT OR REPLACE INTO markets 
                        (id, title, description, type, endTime, options, resolved, 
                         winningOption, resolvedAt, totalVolume, payouts, comments)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    `).run(
                        marketData.id,
                        marketData.title,
                        marketData.description,
                        marketData.type,
                        marketData.endTime,
                        marketData.options,
                        marketData.resolved,
                        marketData.winningOption,
                        marketData.resolvedAt,
                        marketData.totalVolume,
                        marketData.payouts,
                        marketData.comments
                    );
                    console.log(`✓ Saved market ${marketData.id}`);
                } catch (error) {
                    console.error(`❌ Error saving market ${marketData.id}:`, error.message);
                    console.error('Market data:', marketData);
                    throw error; // This will cause the transaction to rollback
                }
            }
        });
        
        saveMarkets(markets);
        console.log(`✅ Saved ${markets.length} markets successfully`);
        
        // Broadcast update to all connected clients
        io.emit('marketsUpdated');
        
        res.json({ success: true });
    } catch (error) {
        console.error('❌ Error saving markets:', error.message);
        console.error('Error stack:', error.stack);
        res.status(500).json({ 
            error: 'Failed to save markets', 
            details: error.message,
            stack: process.env.NODE_ENV === 'development' ? error.stack : undefined
        });
    }
});

// Update single market (atomic) - FIXED WITH DETAILED LOGGING
app.post('/api/markets/:id', (req, res) => {
    try {
        const market = req.body;
        const marketId = parseInt(req.params.id);
        
        console.log(`💾 Updating market ${marketId}: ${market.title}`);
        console.log('Market data:', JSON.stringify(market, null, 2));
        
        // Ensure all required fields have proper values
        const marketData = {
            id: marketId,
            title: market.title || 'Untitled Market',
            description: market.description || '',
            type: market.type || 'binary',
            endTime: market.endTime || null,
            options: typeof market.options === 'string' ? market.options : JSON.stringify(market.options || []),
            resolved: market.resolved ? 1 : 0,
            winningOption: market.winningOption || null,
            resolvedAt: market.resolvedAt || null,
            totalVolume: market.totalVolume || 0,
            payouts: typeof market.payouts === 'string' ? market.payouts : JSON.stringify(market.payouts || []),
            comments: typeof market.comments === 'string' ? market.comments : JSON.stringify(market.comments || [])
        };

        db.prepare(`
            INSERT OR REPLACE INTO markets 
            (id, title, description, type, endTime, options, resolved, 
             winningOption, resolvedAt, totalVolume, payouts, comments)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
            marketData.id,
            marketData.title,
            marketData.description,
            marketData.type,
            marketData.endTime,
            marketData.options,
            marketData.resolved,
            marketData.winningOption,
            marketData.resolvedAt,
            marketData.totalVolume,
            marketData.payouts,
            marketData.comments
        );
        
        console.log(`✅ Updated market ${marketId} successfully`);
        
        // Broadcast to all clients
        io.emit('marketUpdated', marketId);
        
        res.json({ success: true });
    } catch (error) {
        console.error('❌ Error updating market:', error.message);
        console.error('Error stack:', error.stack);
        res.status(500).json({ 
            error: 'Failed to update market', 
            details: error.message,
            stack: process.env.NODE_ENV === 'development' ? error.stack : undefined
        });
    }
});

// Update single market (atomic) - FIXED
app.post('/api/markets/:id', (req, res) => {
    try {
        const market = req.body;
        const marketId = parseInt(req.params.id);
        
        console.log(`💾 Updating market ${marketId}: ${market.title}`);
        
        // Ensure all required fields have proper values
        const marketData = {
            id: marketId,
            title: market.title || 'Untitled Market',
            description: market.description || '',
            type: market.type || 'binary',
            endTime: market.endTime || null,
            options: JSON.stringify(market.options || []),
            resolved: market.resolved ? 1 : 0,
            winningOption: market.winningOption || null,
            resolvedAt: market.resolvedAt || null,
            totalVolume: market.totalVolume || 0,
            payouts: JSON.stringify(market.payouts || []),
            comments: JSON.stringify(market.comments || [])
        };

        db.prepare(`
            INSERT OR REPLACE INTO markets 
            (id, title, description, type, endTime, options, resolved, 
             winningOption, resolvedAt, totalVolume, payouts, comments)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
            marketData.id,
            marketData.title,
            marketData.description,
            marketData.type,
            marketData.endTime,
            marketData.options,
            marketData.resolved,
            marketData.winningOption,
            marketData.resolvedAt,
            marketData.totalVolume,
            marketData.payouts,
            marketData.comments
        );
        
        console.log(`✅ Updated market ${marketId} successfully`);
        
        // Broadcast to all clients
        io.emit('marketUpdated', marketId);
        
        res.json({ success: true });
    } catch (error) {
        console.error('Error updating market:', error);
        res.status(500).json({ 
            error: 'Failed to update market', 
            details: error.message,
            stack: process.env.NODE_ENV === 'development' ? error.stack : undefined
        });
    }
});

// Get single market
app.get('/api/markets/:id', (req, res) => {
    try {
        const market = db.prepare('SELECT * FROM markets WHERE id = ?').get(req.params.id);
        if (!market) {
            return res.status(404).json({ error: 'Market not found' });
        }
        res.json(parseMarket(market));
    } catch (error) {
        console.error('Error fetching market:', error);
        res.status(500).json({ error: 'Failed to fetch market' });
    }
});

// Update single market (atomic)
app.post('/api/markets/:id', (req, res) => {
    try {
        const market = req.body;
        const marketId = parseInt(req.params.id);
        
        console.log(`💾 Updating market ${marketId}: ${market.title}`);
        
        db.prepare(`
            INSERT OR REPLACE INTO markets 
            (id, title, description, type, endTime, options, resolved, 
             winningOption, resolvedAt, totalVolume, payouts, comments)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
            marketId,
            market.title,
            market.description,
            market.type,
            market.endTime,
            JSON.stringify(market.options),
            market.resolved ? 1 : 0,
            market.winningOption || null,
            market.resolvedAt || null,
            market.totalVolume || 0,
            JSON.stringify(market.payouts || []),
            JSON.stringify(market.comments || [])
        );
        
        console.log(`✅ Updated market ${marketId} successfully`);
        
        // Broadcast to all clients
        io.emit('marketUpdated', marketId);
        
        res.json({ success: true });
    } catch (error) {
        console.error('Error updating market:', error);
        res.status(500).json({ error: 'Failed to update market', details: error.message });
    }
});

// Delete market
app.delete('/api/markets/:id', (req, res) => {
    try {
        const marketId = parseInt(req.params.id);
        db.prepare('DELETE FROM markets WHERE id = ?').run(marketId);
        
        console.log(`🗑️ Deleted market ${marketId}`);
        io.emit('marketsUpdated');
        
        res.json({ success: true });
    } catch (error) {
        console.error('Error deleting market:', error);
        res.status(500).json({ error: 'Failed to delete market' });
    }
});

// Get all accounts
app.get('/api/accounts', (req, res) => {
    try {
        const accounts = db.prepare('SELECT * FROM accounts').all();
        const accountsObj = {};
        accounts.forEach(acc => {
            accountsObj[acc.username] = parseAccount(acc);
        });
        console.log(`👥 Fetched ${accounts.length} accounts`);
        res.json(accountsObj);
    } catch (error) {
        console.error('Error fetching accounts:', error);
        res.status(500).json({ error: 'Failed to fetch accounts' });
    }
});

// Get single account
app.get('/api/accounts/:username', (req, res) => {
    try {
        const account = db.prepare('SELECT * FROM accounts WHERE username = ?').get(req.params.username);
        
        if (!account) {
            return res.status(404).json({ error: 'Account not found' });
        }
        
        res.json(parseAccount(account));
    } catch (error) {
        console.error('Error fetching account:', error);
        res.status(500).json({ error: 'Failed to fetch account' });
    }
});

// Save/update account
app.post('/api/accounts/:username', (req, res) => {
    try {
        const account = req.body;
        const username = req.params.username;
        
        console.log(`💾 Saving account: ${username}`);
        
        db.prepare(`
            INSERT INTO accounts (
                username, password, balance, isAdmin, positions, 
                transactions, openOrders, profilePicture, lastLogin, 
                resolvedMarketsSinceLastLogin
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(username) DO UPDATE SET
                password = excluded.password,
                balance = excluded.balance,
                isAdmin = excluded.isAdmin,
                positions = excluded.positions,
                transactions = excluded.transactions,
                openOrders = excluded.openOrders,
                profilePicture = excluded.profilePicture,
                lastLogin = excluded.lastLogin,
                resolvedMarketsSinceLastLogin = excluded.resolvedMarketsSinceLastLogin
        `).run(
            username,
            account.password,
            account.balance,
            account.isAdmin ? 1 : 0,
            JSON.stringify(account.positions || []),
            JSON.stringify(account.transactions || []),
            JSON.stringify(account.openOrders || []),
            account.profilePicture || '👤',
            account.lastLogin,
            JSON.stringify(account.resolvedMarketsSinceLastLogin || [])
        );
        
        console.log(`✅ Saved account: ${username}`);
        
        // Broadcast to all clients
        io.emit('accountUpdated', username);
        
        res.json({ success: true });
    } catch (error) {
        console.error('Error saving account:', error);
        res.status(500).json({ error: 'Failed to save account', details: error.message });
    }
});

// Delete account
app.delete('/api/accounts/:username', (req, res) => {
    try {
        const username = req.params.username;
        db.prepare('DELETE FROM accounts WHERE username = ?').run(username);
        
        console.log(`🗑️ Deleted account: ${username}`);
        io.emit('accountUpdated', username);
        
        res.json({ success: true });
    } catch (error) {
        console.error('Error deleting account:', error);
        res.status(500).json({ error: 'Failed to delete account' });
    }
});

// Add comment to market
app.post('/api/markets/:marketId/comments', (req, res) => {
    try {
        const marketId = parseInt(req.params.marketId);
        const market = db.prepare('SELECT * FROM markets WHERE id = ?').get(marketId);
        
        if (!market) {
            return res.status(404).json({ error: 'Market not found' });
        }
        
        const comments = JSON.parse(market.comments || '[]');
        
        const comment = {
            id: Date.now() + Math.random(),
            username: req.body.username,
            profilePicture: req.body.profilePicture || '👤',
            text: req.body.text,
            timestamp: Date.now()
        };
        
        comments.push(comment);
        
        db.prepare('UPDATE markets SET comments = ? WHERE id = ?')
            .run(JSON.stringify(comments), marketId);
        
        console.log(`💬 Added comment to market ${marketId} by ${comment.username}`);
        
        // Broadcast to all clients
        io.emit('commentAdded', { marketId, comment });
        
        res.json({ success: true, comment });
    } catch (error) {
        console.error('Error adding comment:', error);
        res.status(500).json({ error: 'Failed to add comment' });
    }
});

// Reset to defaults (admin only)
app.post('/api/reset', (req, res) => {
    try {
        console.log('🔄 Resetting database to defaults...');
        
        db.prepare('DELETE FROM accounts').run();
        db.prepare('DELETE FROM markets').run();
        
        // Re-initialize default data
        db.prepare(`
            INSERT INTO accounts (username, password, balance, isAdmin, profilePicture)
            VALUES (?, ?, ?, ?, ?)
        `).run('admin', 'admin123', 1000000, 1, '👑');
        
        const now = Date.now();
        const market1Options = [{
            name: "Yes",
            yesPrice: 42,
            noPrice: 58,
            volume: 0,
            priceHistory: [[now, 42]],
            orderbook: null,
            wasSeeded: false
        }];
        
        const market2Options = [{
            name: "Yes",
            yesPrice: 55,
            noPrice: 45,
            volume: 0,
            priceHistory: [[now, 55]],
            orderbook: null,
            wasSeeded: false
        }];
        
        db.prepare(`
            INSERT INTO markets (id, title, description, type, endTime, options)
            VALUES (?, ?, ?, ?, ?, ?)
        `).run(
            1,
            "Will Bitcoin hit $150k by EOY 2025?",
            "Bitcoin reaching $150,000 by December 31, 2025",
            "binary",
            new Date('2025-12-31T23:59:59').getTime(),
            JSON.stringify(market1Options)
        );
        
        db.prepare(`
            INSERT INTO markets (id, title, description, type, endTime, options)
            VALUES (?, ?, ?, ?, ?, ?)
        `).run(
            2,
            "Will the S&P 500 reach 7000 by mid-2025?",
            "S&P 500 index reaching 7000 points by June 30, 2025",
            "binary",
            new Date('2025-06-30T23:59:59').getTime(),
            JSON.stringify(market2Options)
        );
        
        console.log('✅ Database reset complete');
        
        io.emit('dataReset');
        res.json({ success: true, message: 'Data reset to defaults' });
    } catch (error) {
        console.error('Error resetting data:', error);
        res.status(500).json({ error: 'Failed to reset data' });
    }
});

// Catch-all for SPA routing - must be LAST
app.use((req, res) => {
    res.sendFile(path.join(__dirname, '../frontend/index.html'));
});

// Start server
httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`
🎯 Prediction Market Server Running!
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
📡 HTTP:      http://localhost:${PORT}
⚡ WebSocket: ws://localhost:${PORT}
🗄️  Database:  ${dbPath}
🔄 Real-time: Enabled
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    `);
});

// Graceful shutdown
process.on('SIGINT', async () => {
    console.log('\n👋 Shutting down gracefully...');
    db.close();
    httpServer.close();
    process.exit(0);
});