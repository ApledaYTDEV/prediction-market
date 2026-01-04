// Add this to your HTML: <script src="https://cdn.socket.io/4.5.4/socket.io.min.js"></script>

const API_URL = window.location.hostname === 'localhost' 
    ? 'http://localhost:3000/api' 
    : `${window.location.origin}/api`;

const WS_URL = window.location.hostname === 'localhost'
    ? 'http://localhost:3000'
    : window.location.origin;

const Storage = {
    STORAGE_KEY: 'predictionMarketData',
    useServer: true,
    socket: null,
    listeners: new Map(),
    
    PROFILE_PICTURES: [
        '👤', '😊', '😎', '🤓', '🥳', '😇', '🤠', '🥷', 
        '👨‍💼', '👩‍💼', '👨‍🎨', '👩‍🎨', '👨‍🚀', '👩‍🚀', '👨‍🔬', '👩‍🔬',
        '🦸‍♂️', '🦸‍♀️', '🧙‍♂️', '🧙‍♀️', '🧛‍♂️', '🧛‍♀️', '🧝‍♂️', '🧝‍♀️',
        '🎯', '🚀', '💎', '🔥', '⚡', '🌟', '⭐', '✨',
        '🎨', '🎭', '🎪', '🎸', '🎮', '🏆', '💰', '💵',
        '🦄', '🐉', '🦁', '🐺', '🦅', '🐯', '🐻', '🦊',
        '👑', '💪', '🧠', '❤️', '🍀', '🎲', '🃏', '♠️'
    ],

    // Initialize WebSocket connection
    initWebSocket() {
        if (this.socket) return;
        
        try {
            this.socket = io(WS_URL, {
                transports: ['websocket', 'polling'],
                reconnection: true,
                reconnectionDelay: 1000,
                reconnectionAttempts: 5
            });

            this.socket.on('connect', () => {
                console.log('🔌 WebSocket connected');
            });

            this.socket.on('disconnect', () => {
                console.log('🔌 WebSocket disconnected');
            });

            // Listen for market updates from other users
            this.socket.on('marketUpdated', (marketId) => {
                console.log('📊 Market updated by another user:', marketId);
                this.notifyListeners('marketUpdate', marketId);
            });

            this.socket.on('marketsUpdated', () => {
                console.log('📊 All markets updated');
                this.notifyListeners('marketsUpdate');
            });

            // Listen for account updates
            this.socket.on('accountUpdated', (username) => {
                console.log('👤 Account updated:', username);
                this.notifyListeners('accountUpdate', username);
            });

            // Listen for new comments
            this.socket.on('commentAdded', ({ marketId, comment }) => {
                console.log('💬 New comment on market:', marketId);
                this.notifyListeners('commentAdded', { marketId, comment });
            });

            this.socket.on('dataReset', () => {
                console.log('🔄 Data reset by admin');
                this.notifyListeners('dataReset');
            });

        } catch (error) {
            console.error('Failed to initialize WebSocket:', error);
        }
    },

    // Subscribe to real-time updates
    subscribe(event, callback) {
        if (!this.listeners.has(event)) {
            this.listeners.set(event, new Set());
        }
        this.listeners.get(event).add(callback);
        
        // Initialize socket if not already done
        if (!this.socket) {
            this.initWebSocket();
        }
    },

    // Unsubscribe from updates
    unsubscribe(event, callback) {
        if (this.listeners.has(event)) {
            this.listeners.get(event).delete(callback);
        }
    },

    // Notify all listeners
    notifyListeners(event, data) {
        if (this.listeners.has(event)) {
            this.listeners.get(event).forEach(callback => {
                try {
                    callback(data);
                } catch (error) {
                    console.error('Error in listener:', error);
                }
            });
        }
    },

    getProfilePictures() {
        return this.PROFILE_PICTURES;
    },

    // Check if server is available
    async checkServer() {
        try {
            const response = await fetch(`${API_URL}/health`, {
                signal: AbortSignal.timeout(2000)
            });
            const data = await response.json();
            console.log('✅ Server health:', data);
            return response.ok;
        } catch (error) {
            console.warn('Server unavailable, using localStorage');
            return false;
        }
    },

    // LocalStorage fallback methods (same as before)
    loadData() {
        try {
            const stored = localStorage.getItem(this.STORAGE_KEY);
            if (stored) {
                return JSON.parse(stored);
            }
        } catch (error) {
            console.error('Error loading data:', error);
        }
        return this.getDefaultData();
    },

    saveData(data) {
        try {
            localStorage.setItem(this.STORAGE_KEY, JSON.stringify(data));
            return true;
        } catch (error) {
            console.error('Error saving data:', error);
            return false;
        }
    },

    getDefaultData() {
        const now = Date.now();
        return {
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
            markets: []
        };
    },

    async getMarkets() {
        if (this.useServer) {
            try {
                const response = await fetch(`${API_URL}/markets`, {
                    signal: AbortSignal.timeout(5000)
                });
                
                if (response.ok) {
                    const markets = await response.json();
                    console.log('✅ Loaded markets from server:', markets.length);
                    return markets;
                }
            } catch (error) {
                console.warn('Server unavailable, switching to localStorage');
                this.useServer = false;
            }
        }
        
        const data = this.loadData();
        console.log('📦 Loaded markets from localStorage:', data.markets.length);
        return data.markets || [];
    },

    async saveMarkets(markets) {
        if (this.useServer) {
            try {
                const response = await fetch(`${API_URL}/markets`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(markets),
                    signal: AbortSignal.timeout(5000)
                });
                
                if (response.ok) {
                    console.log('✅ Saved markets to server');
                    // Socket.io will notify other clients automatically
                    return true;
                }
            } catch (error) {
                console.warn('Server unavailable, switching to localStorage');
                this.useServer = false;
            }
        }
        
        const data = this.loadData();
        data.markets = markets;
        const result = this.saveData(data);
        console.log('📦 Saved markets to localStorage');
        return result;
    },

    // New: Save single market (atomic operation)
    async saveMarket(market) {
        if (this.useServer) {
            try {
                const response = await fetch(`${API_URL}/markets/${market.id}`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(market),
                    signal: AbortSignal.timeout(5000)
                });
                
                if (response.ok) {
                    console.log('✅ Saved market to server:', market.id);
                    return true;
                }
            } catch (error) {
                console.warn('Server unavailable for market save');
                this.useServer = false;
            }
        }
        
        // Fallback: save all markets
        const markets = await this.getMarkets();
        const index = markets.findIndex(m => m.id === market.id);
        if (index !== -1) {
            markets[index] = market;
            return await this.saveMarkets(markets);
        }
        return false;
    },

    async getAccount(username) {
        if (this.useServer) {
            try {
                const response = await fetch(`${API_URL}/accounts/${username}`, {
                    signal: AbortSignal.timeout(5000)
                });
                
                if (response.ok) {
                    const account = await response.json();
                    console.log('✅ Loaded account from server:', username);
                    return account;
                }
                
                if (response.status === 404) {
                    return null;
                }
            } catch (error) {
                console.warn('Server unavailable, switching to localStorage');
                this.useServer = false;
            }
        }
        
        const data = this.loadData();
        const account = data.accounts[username] || null;
        console.log('📦 Loaded account from localStorage:', username);
        return account;
    },

    async getAccounts() {
        if (this.useServer) {
            try {
                const response = await fetch(`${API_URL}/accounts`, {
                    signal: AbortSignal.timeout(5000)
                });
                
                if (response.ok) {
                    const accounts = await response.json();
                    console.log('✅ Loaded accounts from server');
                    return accounts;
                }
            } catch (error) {
                console.warn('Server unavailable, switching to localStorage');
                this.useServer = false;
            }
        }
        
        const data = this.loadData();
        console.log('📦 Loaded accounts from localStorage');
        return data.accounts || {};
    },

    async saveAccount(username, accountData) {
        if (this.useServer) {
            try {
                const response = await fetch(`${API_URL}/accounts/${username}`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(accountData),
                    signal: AbortSignal.timeout(5000)
                });
                
                if (response.ok) {
                    console.log('✅ Saved account to server:', username);
                    return true;
                }
            } catch (error) {
                console.warn('Server unavailable, switching to localStorage');
                this.useServer = false;
            }
        }
        
        const data = this.loadData();
        data.accounts[username] = accountData;
        const result = this.saveData(data);
        console.log('📦 Saved account to localStorage:', username);
        return result;
    },

    async addTransaction(username, transaction) {
        const account = await this.getAccount(username);
        if (!account) {
            console.error('Account not found:', username);
            return false;
        }

        if (!account.transactions) account.transactions = [];
        account.transactions.unshift(transaction);

        if (account.transactions.length > 100) {
            account.transactions = account.transactions.slice(0, 100);
        }

        return await this.saveAccount(username, account);
    },

    async addComment(marketId, username, text) {
        const account = await this.getAccount(username);
        if (!account) {
            console.error('Account not found:', username);
            return false;
        }

        if (this.useServer) {
            try {
                const response = await fetch(`${API_URL}/markets/${marketId}/comments`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        username: username,
                        profilePicture: account.profilePicture || '👤',
                        text: text
                    }),
                    signal: AbortSignal.timeout(5000)
                });
                
                if (response.ok) {
                    console.log('✅ Added comment to server');
                    // Socket.io will broadcast to other clients
                    return true;
                }
            } catch (error) {
                console.warn('Server unavailable, switching to localStorage');
                this.useServer = false;
            }
        }

        // Fallback to localStorage
        const data = this.loadData();
        const market = data.markets.find(m => m.id === marketId);
        
        if (!market) {
            console.error('Market not found:', marketId);
            return false;
        }
        
        if (!market.comments) {
            market.comments = [];
        }
        
        const comment = {
            id: Date.now() + Math.random(),
            username: username,
            profilePicture: account.profilePicture || '👤',
            text: text,
            timestamp: Date.now()
        };
        
        market.comments.push(comment);
        console.log('📦 Added comment to localStorage');
        return this.saveData(data);
    },

    async getMarketById(marketId) {
        const markets = await this.getMarkets();
        return markets.find(m => m.id === marketId);
    }
};

// Initialize WebSocket on page load
if (typeof io !== 'undefined') {
    Storage.initWebSocket();
} else {
    console.warn('⚠️ Socket.io not loaded. Add: <script src="https://cdn.socket.io/4.5.4/socket.io.min.js"></script>');
}