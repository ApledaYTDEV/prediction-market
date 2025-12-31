const API_URL = 'http://localhost:3000/api'; // ✅ This is correct

const Storage = {
    STORAGE_KEY: 'predictionMarketData',
    useServer: true,
    
    PROFILE_PICTURES: [
        '👤', '😊', '😎', '🤓', '🥳', '😇', '🤠', '🥷', 
        '👨‍💼', '👩‍💼', '👨‍🎨', '👩‍🎨', '👨‍🚀', '👩‍🚀', '👨‍🔬', '👩‍🔬',
        '🦸‍♂️', '🦸‍♀️', '🧙‍♂️', '🧙‍♀️', '🧛‍♂️', '🧛‍♀️', '🧝‍♂️', '🧝‍♀️',
        '🎯', '🚀', '💎', '🔥', '⚡', '🌟', '⭐', '✨',
        '🎨', '🎭', '🎪', '🎸', '🎮', '🏆', '💰', '💵',
        '🦄', '🐉', '🦁', '🐺', '🦅', '🐯', '🐻', '🦊',
        '👑', '💪', '🧠', '❤️', '🍀', '🎲', '🃏', '♠️'
    ],

    getProfilePictures() {
        return this.PROFILE_PICTURES;
    },

    // Check if server is available
    async checkServer() {
        try {
            const response = await fetch(`${API_URL}/health`, {
                signal: AbortSignal.timeout(2000)
            });
            return response.ok;
        } catch (error) {
            console.warn('Server unavailable, using localStorage');
            return false;
        }
    },

    // LocalStorage fallback methods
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
                            priceHistory: [[now, 42]],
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
                            priceHistory: [[now, 55]],
                            liquidity: { yes: 1000, no: 1000 }
                        }
                    ],
                    resolved: false,
                    totalVolume: 0,
                    payouts: [],
                    comments: []
                }
            ]
        };
    },

    async getMarkets() {
        // Try server first
        if (this.useServer) {
            try {
                const response = await fetch(`${API_URL}/markets`, {
                    signal: AbortSignal.timeout(3000)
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
        
        // Fallback to localStorage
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
                    signal: AbortSignal.timeout(3000)
                });
                
                if (response.ok) {
                    console.log('✅ Saved markets to server');
                    return true;
                }
            } catch (error) {
                console.warn('Server unavailable, switching to localStorage');
                this.useServer = false;
            }
        }
        
        // Fallback to localStorage
        const data = this.loadData();
        data.markets = markets;
        const result = this.saveData(data);
        console.log('📦 Saved markets to localStorage');
        return result;
    },

    async getAccount(username) {
        if (this.useServer) {
            try {
                const response = await fetch(`${API_URL}/accounts/${username}`, {
                    signal: AbortSignal.timeout(3000)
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
        
        // Fallback to localStorage
        const data = this.loadData();
        const account = data.accounts[username] || null;
        console.log('📦 Loaded account from localStorage:', username);
        return account;
    },

    async getAccounts() {
        if (this.useServer) {
            try {
                const response = await fetch(`${API_URL}/accounts`, {
                    signal: AbortSignal.timeout(3000)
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
        
        // Fallback to localStorage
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
                    signal: AbortSignal.timeout(3000)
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
        
        // Fallback to localStorage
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
                    signal: AbortSignal.timeout(3000)
                });
                
                if (response.ok) {
                    console.log('✅ Added comment to server');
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