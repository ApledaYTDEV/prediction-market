// App Manager - v5 with Orderbook Support - Async Version (PART 1/2)
const App = {
    currentHistoryFilter: 'all',

    init() {
        // Initialize all components
        Auth.init();
        
        // Modal controls - Store the handler reference
        this.currentConfirmHandler = null;
        
        document.getElementById('cancelTradeBtn').addEventListener('click', () => Trading.closeModal());
        document.getElementById('confirmTradeBtn').addEventListener('click', () => {
            if (this.currentConfirmHandler) {
                this.currentConfirmHandler();
            } else {
                Trading.executeTrade();
            }
        });
        
        // Create Market Modal
        document.getElementById('createMarketBtn')?.addEventListener('click', () => this.openCreateMarketModal());
        document.getElementById('cancelCreateBtn').addEventListener('click', () => Trading.closeModal());
        document.getElementById('createMarketConfirmBtn').addEventListener('click', () => this.createMarket());
        
        // Market type toggle
        document.getElementById('marketType')?.addEventListener('change', (e) => {
            if (e.target.value === 'binary') {
                document.getElementById('binaryOptions').style.display = 'block';
                document.getElementById('multipleOptions').style.display = 'none';
            } else {
                document.getElementById('binaryOptions').style.display = 'none';
                document.getElementById('multipleOptions').style.display = 'block';
            }
        });
        
        // End time toggle
        document.getElementById('hasEndTime')?.addEventListener('change', (e) => {
            document.getElementById('endTimeGroup').style.display = e.target.checked ? 'block' : 'none';
        });
        
        // Add option button
        document.getElementById('addOptionBtn')?.addEventListener('click', () => this.addOptionInput());
        
        // Click outside modal to close
        document.querySelectorAll('.modal').forEach(modal => {
            modal.addEventListener('click', (e) => {
                if (e.target === modal) Trading.closeModal();
            });
        });

        // Clean up expired market orders periodically
        setInterval(() => {
            if (typeof Orderbook !== 'undefined') {
                Orderbook.cleanupExpiredOrders();
            }
        }, 60000); // Every minute
    },

    // Show Markets View
    async showMarkets() {
        document.getElementById('marketsView').style.display = 'block';
        document.getElementById('historyView').style.display = 'none';
        await Markets.render();
        await Auth.updatePositions();
    },

    // Show History View
    async showHistory() {
        document.getElementById('marketsView').style.display = 'none';
        document.getElementById('historyView').style.display = 'block';
        
        this.currentHistoryFilter = 'all';
        
        const filterBtns = document.querySelectorAll('.filter-btn');
        filterBtns.forEach(btn => btn.classList.remove('active'));
        if (filterBtns.length > 0) {
            filterBtns[0].classList.add('active');
        }
        
        await this.renderHistory();
    },

    async renderHistory() {
        const account = await Auth.getCurrentAccount();
        if (!account) {
            alert('Error: Not logged in');
            return;
        }
        
        const statsElement = document.getElementById('historyStats');
        const listElement = document.getElementById('historyList');
        
        if (!statsElement || !listElement) {
            alert('Error: History page elements not found. The HTML structure may be incorrect.');
            return;
        }
        
        const markets = await Storage.getMarkets();
        const transactions = account.transactions || [];
        
        const userHistory = [];
        const processedMarkets = new Set();

        // Add resolved market results (both wins AND losses)
        const resolvedMarkets = markets.filter(m => m.resolved);
        
        resolvedMarkets.forEach(market => {
            // Track all positions user had in this market by aggregating buy transactions
            const marketBuyTxs = transactions.filter(tx => 
                tx.marketId === market.id && 
                (tx.type === 'buy' || tx.type === 'order_fill')
            );
            
            if (marketBuyTxs.length === 0) return;
            
            // Group by option and side to track unique positions
            const positionMap = new Map();
            marketBuyTxs.forEach(tx => {
                const key = `${tx.option}_${tx.side}`;
                if (!positionMap.has(key)) {
                    positionMap.set(key, {
                        option: tx.option,
                        side: tx.side,
                        totalShares: 0,
                        totalCost: 0,
                        transactions: []
                    });
                }
                const pos = positionMap.get(key);
                pos.totalShares += tx.shares || 0;
                pos.totalCost += Math.abs(tx.amount || 0);
                pos.transactions.push(tx);
            });
            
            // Check if user had winning positions (payouts)
            const userPayouts = (market.payouts || []).filter(p => p.username === account.username);
            const payoutPositions = new Set();
            
            userPayouts.forEach(payout => {
                const key = `${payout.option}_${payout.side}`;
                payoutPositions.add(key);
                
                userHistory.push({
                    type: 'payout',
                    market: market,
                    payout: payout,
                    outcome: (payout.profit || 0) >= 0 ? 'win' : 'loss',
                    timestamp: market.resolvedAt || Date.now()
                });
            });
            
            // Now check for losing positions - any position NOT in payouts
            positionMap.forEach((position, key) => {
                if (!payoutPositions.has(key) && position.totalShares > 0) {
                    // This was a losing position
                    const avgPrice = position.totalShares > 0 ? ((position.totalCost / position.totalShares) * 100).toFixed(0) : 0;
                    
                    userHistory.push({
                        type: 'loss',
                        market: market,
                        transaction: {
                            option: position.option,
                            side: position.side,
                            shares: position.totalShares,
                            price: avgPrice,
                            amount: position.totalCost,
                            profit: -position.totalCost,
                            winningOption: market.winningOption
                        },
                        outcome: 'loss',
                        timestamp: market.resolvedAt || Date.now()
                    });
                }
            });
            
            if (positionMap.size > 0) {
                processedMarkets.add(market.id);
            }
        });

        // Add cashout transactions (sells) - only for unresolved markets
        const cashoutTransactions = transactions.filter(tx => 
            (tx.type === 'sell' || (tx.type === 'order_fill' && tx.isSell)) &&
            !processedMarkets.has(tx.marketId)
        );
        
        cashoutTransactions.forEach(tx => {
            let market = markets.find(m => m.id === tx.marketId);
            if (!market) {
                market = {
                    id: tx.marketId,
                    title: tx.marketTitle || 'Deleted Market',
                    resolved: false
                };
            }

            const profit = tx.profit || 0;
            userHistory.push({
                type: tx.type,
                market: market,
                transaction: tx,
                outcome: profit >= 0 ? 'win' : 'loss',
                timestamp: tx.timestamp || Date.now()
            });
        });

        // Sort by most recent
        userHistory.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));

        // Calculate stats
        const totalTrades = userHistory.length;
        const wins = userHistory.filter(h => h.outcome === 'win').length;
        const losses = userHistory.filter(h => h.outcome === 'loss').length;
        
        let totalProfit = 0;
        userHistory.forEach(h => {
            if (h.type === 'payout') {
                totalProfit += h.payout.profit;
            } else if (h.type === 'sell' || h.type === 'order_fill') {
                totalProfit += h.transaction.profit || 0;
            } else if (h.type === 'loss') {
                totalProfit += h.transaction.profit || 0;
            }
        });
        
        const winRate = totalTrades > 0 ? ((wins / totalTrades) * 100).toFixed(1) : 0;
        const avgProfit = totalTrades > 0 ? (totalProfit / totalTrades).toFixed(2) : 0;

        // Render stats
        const statsHtml = `
            <div class="stat-card">
                <div class="stat-label">Total Trades</div>
                <div class="stat-value">${totalTrades}</div>
            </div>
            <div class="stat-card">
                <div class="stat-label">Win Rate</div>
                <div class="stat-value" style="color: ${parseFloat(winRate) >= 50 ? '#10b981' : '#ef4444'};">${winRate}%</div>
            </div>
            <div class="stat-card">
                <div class="stat-label">Total P&L</div>
                <div class="stat-value" style="color: ${totalProfit >= 0 ? '#10b981' : '#ef4444'};">
                    ${totalProfit >= 0 ? '+' : ''}${totalProfit.toFixed(2)}
                </div>
            </div>
            <div class="stat-card">
                <div class="stat-label">Avg per Trade</div>
                <div class="stat-value" style="color: ${parseFloat(avgProfit) >= 0 ? '#10b981' : '#ef4444'};">
                    ${parseFloat(avgProfit) >= 0 ? '+' : ''}${avgProfit}
                </div>
            </div>
        `;
        document.getElementById('historyStats').innerHTML = statsHtml;

        // Filter history
        let filteredHistory = userHistory;
        if (this.currentHistoryFilter === 'wins') {
            filteredHistory = userHistory.filter(h => h.outcome === 'win');
        } else if (this.currentHistoryFilter === 'losses') {
            filteredHistory = userHistory.filter(h => h.outcome === 'loss');
        }

        // Render history list
        let historyHtml = '';
        if (filteredHistory.length === 0) {
            historyHtml = '<p style="color: #6b7280; text-align: center; padding: 40px; font-size: 15px;">No trading history yet. Start making predictions!</p>';
        } else {
            filteredHistory.forEach(item => {
                const { market, outcome, type, timestamp } = item;
                const tradeDate = new Date(timestamp).toLocaleDateString('en-US', { 
                    month: 'short', 
                    day: 'numeric', 
                    year: 'numeric' 
                });

                let detailsHtml = '';
                
                if (type === 'payout') {
                    const { payout } = item;
                    const profitColor = payout.profit >= 0 ? '#10b981' : '#ef4444';
                    const profitSign = payout.profit >= 0 ? '+' : '';

                    detailsHtml = `
                        <div class="history-item-header">
                            <div class="history-market-title">${market.title}</div>
                            <div class="history-outcome ${outcome}">${outcome === 'win' ? '✅ Won' : '❌ Lost'}</div>
                        </div>
                        <div class="history-details">
                            <div class="history-detail-item">
                                <div class="history-detail-label">Position</div>
                                <div class="history-detail-value">${payout.option} - YES</div>
                            </div>
                            <div class="history-detail-item">
                                <div class="history-detail-label">Winner</div>
                                <div class="history-detail-value">${market.winningOption}</div>
                            </div>
                            <div class="history-detail-item">
                                <div class="history-detail-label">Shares</div>
                                <div class="history-detail-value">${payout.shares}</div>
                            </div>
                            <div class="history-detail-item">
                                <div class="history-detail-label">Purchase Price</div>
                                <div class="history-detail-value">${payout.purchasePrice}¢</div>
                            </div>
                            <div class="history-detail-item">
                                <div class="history-detail-label">Payout</div>
                                <div class="history-detail-value">${payout.payout.toFixed(2)}</div>
                            </div>
                            <div class="history-detail-item">
                                <div class="history-detail-label">Profit/Loss</div>
                                <div class="history-detail-value" style="color: ${profitColor}; font-size: 18px;">
                                    ${profitSign}${payout.profit.toFixed(2)}
                                </div>
                            </div>
                            <div class="history-detail-item">
                                <div class="history-detail-label">Date</div>
                                <div class="history-detail-value">${tradeDate}</div>
                            </div>
                        </div>
                    `;
                } else if (type === 'loss') {
                    const { transaction } = item;
                    const profitColor = '#ef4444';
                    
                    detailsHtml = `
                        <div class="history-item-header">
                            <div class="history-market-title">${market.title}</div>
                            <div class="history-outcome loss">❌ Lost</div>
                        </div>
                        <div class="history-details">
                            <div class="history-detail-item">
                                <div class="history-detail-label">Position</div>
                                <div class="history-detail-value">${transaction.option} - ${transaction.side.toUpperCase()}</div>
                            </div>
                            <div class="history-detail-item">
                                <div class="history-detail-label">Winner</div>
                                <div class="history-detail-value">${transaction.winningOption}</div>
                            </div>
                            <div class="history-detail-item">
                                <div class="history-detail-label">Shares</div>
                                <div class="history-detail-value">${transaction.shares}</div>
                            </div>
                            <div class="history-detail-item">
                                <div class="history-detail-label">Purchase Price</div>
                                <div class="history-detail-value">${transaction.price}¢</div>
                            </div>
                            <div class="history-detail-item">
                                <div class="history-detail-label">Amount Lost</div>
                                <div class="history-detail-value">${Math.abs(transaction.amount).toFixed(2)}</div>
                            </div>
                            <div class="history-detail-item">
                                <div class="history-detail-label">Profit/Loss</div>
                                <div class="history-detail-value" style="color: ${profitColor}; font-size: 18px;">
                                    -${Math.abs(transaction.profit).toFixed(2)}
                                </div>
                            </div>
                            <div class="history-detail-item">
                                <div class="history-detail-label">Date</div>
                                <div class="history-detail-value">${tradeDate}</div>
                            </div>
                        </div>
                    `;
                } else if (type === 'sell' || type === 'order_fill') {
                    const { transaction } = item;
                    const profitColor = (transaction.profit || 0) >= 0 ? '#10b981' : '#ef4444';
                    const profitSign = (transaction.profit || 0) >= 0 ? '+' : '';
                    const typeLabel = type === 'order_fill' ? '(Limit Order Fill)' : '(Market Order)';

                    detailsHtml = `
                        <div class="history-item-header">
                            <div class="history-market-title">${market.title} <span style="font-size: 12px; color: #6b7280; font-weight: 500;">${typeLabel}</span></div>
                            <div class="history-outcome ${outcome}">${outcome === 'win' ? '💸 Profit' : '📉 Loss'}</div>
                        </div>
                        <div class="history-details">
                            <div class="history-detail-item">
                                <div class="history-detail-label">Position</div>
                                <div class="history-detail-value">${transaction.option} - ${transaction.side.toUpperCase()}</div>
                            </div>
                            <div class="history-detail-item">
                                <div class="history-detail-label">Shares</div>
                                <div class="history-detail-value">${transaction.shares}</div>
                            </div>
                            <div class="history-detail-item">
                                <div class="history-detail-label">Entry Price</div>
                                <div class="history-detail-value">${transaction.purchasePrice || transaction.price}¢</div>
                            </div>
                            ${transaction.sellPrice ? `
                            <div class="history-detail-item">
                                <div class="history-detail-label">Exit Price</div>
                                <div class="history-detail-value">${transaction.sellPrice}¢</div>
                            </div>
                            ` : ''}
                            <div class="history-detail-item">
                                <div class="history-detail-label">Amount</div>
                                <div class="history-detail-value">${Math.abs(transaction.amount).toFixed(2)}</div>
                            </div>
                            ${transaction.profit !== undefined ? `
                            <div class="history-detail-item">
                                <div class="history-detail-label">Profit/Loss</div>
                                <div class="history-detail-value" style="color: ${profitColor}; font-size: 18px;">
                                    ${profitSign}${Math.abs(transaction.profit).toFixed(2)}
                                </div>
                            </div>
                            ` : ''}
                            <div class="history-detail-item">
                                <div class="history-detail-label">Date</div>
                                <div class="history-detail-value">${tradeDate}</div>
                            </div>
                        </div>
                    `;
                }

                historyHtml += `<div class="history-item">${detailsHtml}</div>`;
            });
        }
        document.getElementById('historyList').innerHTML = historyHtml;
    },

    // Filter History
    filterHistory(filter) {
        this.currentHistoryFilter = filter;
        
        document.querySelectorAll('.filter-btn').forEach(btn => {
            btn.classList.remove('active');
        });
        event.target.classList.add('active');
        
        this.renderHistory();
    },

    // Open Create Market Modal
    openCreateMarketModal() {
        document.getElementById('createMarketModal').classList.add('active');
    },

    // Add Option Input
    addOptionInput() {
        const optionsList = document.getElementById('optionsList');
        const newOption = document.createElement('div');
        newOption.className = 'option-builder-item';
        newOption.innerHTML = `
            <input type="text" class="form-input option-name-input" placeholder="Option name">
            <input type="number" class="form-input option-price-input" placeholder="¢" min="1" max="99" value="33">
            <button class="remove-option-btn" onclick="this.parentElement.remove()">×</button>
        `;
        optionsList.appendChild(newOption);
    },

// App Manager - v5 with Orderbook Support - Async Version (PART 2/2)
// NOTE: This is a continuation of Part 1. Add this AFTER Part 1's closing brace.

    // Create Market
    async createMarket() {
        const title = document.getElementById('newMarketTitle').value.trim();
        const description = document.getElementById('newMarketDesc').value.trim();
        const type = document.getElementById('marketType').value;
        const hasEndTime = document.getElementById('hasEndTime').checked;

        if (!title) {
            alert('❌ Please enter a market title');
            return;
        }

        if (!description) {
            alert('❌ Please enter a description');
            return;
        }

        let endTime = null;
        if (hasEndTime) {
            const endTimeValue = document.getElementById('endTime').value;
            if (!endTimeValue) {
                alert('❌ Please select an end time');
                return;
            }
            endTime = new Date(endTimeValue).getTime();
            if (endTime <= Date.now()) {
                alert('❌ End time must be in the future');
                return;
            }
        }

        const markets = await Storage.getMarkets();
        const newId = markets.length > 0 ? Math.max(...markets.map(m => m.id)) + 1 : 1;

        const newMarket = {
            id: newId,
            title: title,
            description: description,
            type: type,
            endTime: endTime,
            resolved: false,
            totalVolume: 0,
            payouts: [],
            comments: [],
            options: []
        };

        if (type === 'binary') {
            const yesPrice = parseInt(document.getElementById('newMarketPrice').value) || 50;
            newMarket.options = [{
                name: 'Yes',
                yesPrice: yesPrice,
                noPrice: 100 - yesPrice,
                volume: 0,
                priceHistory: [[Date.now(), yesPrice]],
                orderbook: null,
                wasSeeded: false
            }];
        } else {
            const optionItems = document.querySelectorAll('#optionsList .option-builder-item');
            if (optionItems.length < 2) {
                alert('❌ Please add at least 2 options');
                return;
            }

            optionItems.forEach(item => {
                const name = item.querySelector('.option-name-input').value.trim();
                const price = parseInt(item.querySelector('.option-price-input').value) || 33;
                
                if (name) {
                    newMarket.options.push({
                        name: name,
                        yesPrice: price,
                        noPrice: 100 - price,
                        volume: 0,
                        priceHistory: [[Date.now(), price]],
                        orderbook: null,
                        wasSeeded: false
                    });
                }
            });

            if (newMarket.options.length < 2) {
                alert('❌ Please provide names for at least 2 options');
                return;
            }
        }

        markets.push(newMarket);
        await Storage.saveMarkets(markets);

        // Seed market with initial liquidity immediately after creation - FIXED
        if (typeof Orderbook !== 'undefined') {
            for (const option of newMarket.options) {
                await Orderbook.seedMarket(newMarket.id, option.name, option.yesPrice, 10000);
                option.wasSeeded = true;
            }
            // Save again after seeding
            const updatedMarkets = await Storage.getMarkets();
            await Storage.saveMarkets(updatedMarkets);
        }

        Trading.closeModal();
        alert('✅ Market created successfully!');
        
        // Reset form
        document.getElementById('newMarketTitle').value = '';
        document.getElementById('newMarketDesc').value = '';
        document.getElementById('marketType').value = 'binary';
        document.getElementById('newMarketPrice').value = '50';
        document.getElementById('hasEndTime').checked = false;
        document.getElementById('endTimeGroup').style.display = 'none';
        document.getElementById('binaryOptions').style.display = 'block';
        document.getElementById('multipleOptions').style.display = 'none';
        
        await Markets.render();
    },

    // Deposit Modal
    openDepositModal() {
        const modal = document.getElementById('tradeModal');
        document.getElementById('modalTitle').textContent = '💰 Deposit Funds';
        document.getElementById('modalBody').innerHTML = `
            <div class="form-group">
                <label class="form-label">Amount to Deposit ($)</label>
                <input type="number" id="depositAmount" class="form-input" placeholder="1000" min="1" step="100" value="1000">
            </div>
            <div style="background: #f0fdf4; padding: 12px; border-radius: 8px; border: 1px solid #d1fae5; margin-top: 12px;">
                <div style="font-size: 13px; color: #065f46; text-align: center;">
                    ℹ️ This is play money for demonstration purposes
                </div>
            </div>
        `;
        document.getElementById('confirmTradeBtn').style.display = 'block';
        document.getElementById('confirmTradeBtn').textContent = '✅ Deposit';
        document.getElementById('cancelTradeBtn').textContent = 'Cancel';
        
        this.currentConfirmHandler = () => this.executeDeposit();
        modal.classList.add('active');
    },

    // Execute Deposit
    async executeDeposit() {
        const input = document.getElementById('depositAmount');
        if (!input) {
            alert('❌ Error reading deposit amount');
            return;
        }
        
        const amount = parseFloat(input.value);
        if (!amount || amount <= 0) {
            alert('❌ Please enter a valid amount');
            return;
        }

        const account = await Auth.getCurrentAccount();
        account.balance += amount;
        await Storage.saveAccount(Auth.currentUser, account);
        
        await Storage.addTransaction(Auth.currentUser, {
            type: 'deposit',
            amount: amount,
            timestamp: Date.now()
        });

        Auth.updateBalance(account.balance);
        Trading.closeModal();
        this.currentConfirmHandler = null;
        alert(`✅ Deposited $${amount.toFixed(2)}`);
    },

    // Open Withdraw Modal
    async openWithdrawModal() {
        const account = await Auth.getCurrentAccount();
        const modal = document.getElementById('tradeModal');
        document.getElementById('modalTitle').textContent = '💸 Withdraw Funds';
        document.getElementById('modalBody').innerHTML = `
            <div class="form-group">
                <label class="form-label">Amount to Withdraw ($)</label>
                <input type="number" id="withdrawAmount" class="form-input" placeholder="1000" min="1" step="100" max="${account.balance}" value="1000">
                <small style="font-size: 12px; color: #6b7280; display: block; margin-top: 4px;">
                    Available: $${account.balance.toFixed(2)}
                </small>
            </div>
            <div style="background: #fef3c7; padding: 12px; border-radius: 8px; border: 1px solid #fbbf24; margin-top: 12px;">
                <div style="font-size: 13px; color: #78350f; text-align: center;">
                    ℹ️ This is play money for demonstration purposes
                </div>
            </div>
        `;
        document.getElementById('confirmTradeBtn').style.display = 'block';
        document.getElementById('confirmTradeBtn').textContent = '✅ Withdraw';
        document.getElementById('cancelTradeBtn').textContent = 'Cancel';
        
        this.currentConfirmHandler = () => this.executeWithdraw();
        modal.classList.add('active');
    },

    // Execute Withdraw
    async executeWithdraw() {
        const input = document.getElementById('withdrawAmount');
        if (!input) {
            alert('❌ Error reading withdrawal amount');
            return;
        }
        
        const amount = parseFloat(input.value);
        const account = await Auth.getCurrentAccount();

        if (!amount || amount <= 0) {
            alert('❌ Please enter a valid amount');
            return;
        }

        if (amount > account.balance) {
            alert('❌ Insufficient balance');
            return;
        }

        account.balance -= amount;
        await Storage.saveAccount(Auth.currentUser, account);
        
        await Storage.addTransaction(Auth.currentUser, {
            type: 'withdraw',
            amount: -amount,
            timestamp: Date.now()
        });

        Auth.updateBalance(account.balance);
        Trading.closeModal();
        this.currentConfirmHandler = null;
        alert(`✅ Withdrew $${amount.toFixed(2)}`);
    },

    // Delete Market (Admin only)
    async deleteMarket(marketId) {
        if (!confirm('⚠️ Are you sure you want to delete this market?\n\nThis action cannot be undone!')) {
            return;
        }

        const markets = await Storage.getMarkets();
        const marketIndex = markets.findIndex(m => m.id === marketId);
        
        if (marketIndex === -1) {
            alert('❌ Market not found');
            return;
        }

        const market = markets[marketIndex];
        const accounts = await Storage.getAccounts();

        // Cancel all open orders first
        if (typeof Orderbook !== 'undefined' && market.options) {
            market.options.forEach(option => {
                if (option.orderbook) {
                    const allOrders = [
                        ...(option.orderbook.yesBids || []),
                        ...(option.orderbook.yesAsks || []),
                        ...(option.orderbook.noBids || []),
                        ...(option.orderbook.noAsks || [])
                    ];
                    
                    allOrders.forEach(order => {
                        if (!order.isSeed && order.username) {
                            // Refund the user
                            const account = accounts[order.username];
                            if (account) {
                                account.balance += (order.reservedFunds || 0);
                                if (account.openOrders) {
                                    account.openOrders = account.openOrders.filter(o => o.id !== order.id);
                                }
                                Storage.saveAccount(order.username, account);
                            }
                        }
                    });
                }
            });
        }

        // Remove all positions for this market from all users
        for (const username of Object.keys(accounts)) {
            const account = accounts[username];
            
            account.positions = account.positions.filter(p => p.marketId !== marketId);
            
            if (account.openOrders) {
                account.openOrders = account.openOrders.filter(o => o.marketId !== marketId);
            }
            
            await Storage.saveAccount(username, account);
        }

        // Remove market
        markets.splice(marketIndex, 1);
        await Storage.saveMarkets(markets);

        alert('✅ Market deleted successfully\n\nAll positions and orders have been removed.');
        await Markets.showList();
    },

    // Delete User (Admin only)
    async deleteUser(username) {
        if (!username || username.trim() === '') {
            alert('❌ Please enter a username');
            return;
        }

        username = username.trim();

        if (username === Auth.currentUser) {
            alert('❌ You cannot delete your own account');
            return;
        }

        if (!confirm(`⚠️ Delete user "${username}"?\n\nThis will:\n- Delete their account\n- Remove all their positions\n- Cancel all their orders\n\nThis action cannot be undone!`)) {
            return;
        }

        const accounts = await Storage.getAccounts();
        
        if (!accounts[username]) {
            alert('❌ User not found');
            return;
        }

        // Cancel all their open orders
        const account = accounts[username];
        if (account.openOrders && typeof Orderbook !== 'undefined') {
            account.openOrders.forEach(order => {
                Orderbook.cancelOrder(order.id, username);
            });
        }

        // Delete the account
        delete accounts[username];
        
        // Save - need to update this for async
        await Storage.saveAccount(username, null); // Or implement a delete method
        
        alert(`✅ User "${username}" deleted successfully`);
        document.getElementById('deleteUsername').value = '';
    },

    // Open Open Orders Viewer
    async openOpenOrdersViewer() {
        const account = await Auth.getCurrentAccount();
        const openOrders = account.openOrders || [];
        const markets = await Storage.getMarkets();
        
        let ordersHtml = '<div style="max-height: 500px; overflow-y: auto;">';
        
        if (openOrders.length === 0) {
            ordersHtml += '<p style="color: #6b7280; text-align: center; padding: 20px;">No open orders.</p>';
        } else {
            openOrders.forEach(order => {
                const market = markets.find(m => m.id === order.marketId);
                const marketTitle = market ? market.title : 'Unknown Market';
                const date = new Date(order.timestamp).toLocaleString();
                const orderType = order.isSellOrder ? 'SELL' : 'BUY';
                const orderColor = order.isSellOrder ? '#ef4444' : '#10b981';
                
                ordersHtml += `
                    <div style="padding: 16px; background: #f9fafb; border-radius: 12px; margin-bottom: 12px; border-left: 4px solid ${orderColor};">
                        <div style="display: flex; justify-content: space-between; align-items: start; margin-bottom: 8px;">
                            <div>
                                <div style="font-weight: 700; color: ${orderColor}; font-size: 13px; margin-bottom: 4px;">
                                    ${orderType} ${order.side.toUpperCase()}
                                </div>
                                <div style="font-size: 14px; color: #1f2937; font-weight: 600;">
                                    ${marketTitle}
                                </div>
                                <div style="font-size: 12px; color: #6b7280; margin-top: 2px;">
                                    ${order.option}
                                </div>
                            </div>
                            <button onclick="App.cancelOrder('${order.id}')" 
                                    style="padding: 6px 12px; background: #fee2e2; color: #dc2626; border: 1px solid #fecaca; border-radius: 6px; font-size: 12px; font-weight: 600; cursor: pointer;">
                                ✕ Cancel
                            </button>
                        </div>
                        <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin-top: 12px; padding-top: 12px; border-top: 1px solid #e5e7eb;">
                            <div>
                                <div style="font-size: 10px; color: #9ca3af; text-transform: uppercase; margin-bottom: 2px;">Price</div>
                                <div style="font-size: 14px; font-weight: 700; color: #1f2937;">${order.price}¢</div>
                            </div>
                            <div>
                                <div style="font-size: 10px; color: #9ca3af; text-transform: uppercase; margin-bottom: 2px;">Shares</div>
                                <div style="font-size: 14px; font-weight: 700; color: #1f2937;">${order.remainingShares} / ${order.shares}</div>
                            </div>
                            <div>
                                <div style="font-size: 10px; color: #9ca3af; text-transform: uppercase; margin-bottom: 2px;">Reserved</div>
                                <div style="font-size: 14px; font-weight: 700; color: #1f2937;">$${(order.reservedFunds || 0).toFixed(2)}</div>
                            </div>
                        </div>
                        <div style="font-size: 11px; color: #9ca3af; margin-top: 8px;">
                            Placed: ${date}
                        </div>
                    </div>
                `;
            });
        }
        
        ordersHtml += '</div>';

        const modal = document.getElementById('tradeModal');
        document.getElementById('modalTitle').textContent = '📋 Your Open Orders';
        document.getElementById('modalBody').innerHTML = ordersHtml;
        document.getElementById('confirmTradeBtn').style.display = 'none';
        document.getElementById('cancelTradeBtn').textContent = 'Close';
        
        this.currentConfirmHandler = null;
        modal.classList.add('active');
    },

    // Cancel an open order
    async cancelOrder(orderId) {
        if (!confirm('Cancel this order?')) return;

        if (typeof Orderbook === 'undefined') {
            alert('❌ Orderbook system not available');
            return;
        }

        const result = Orderbook.cancelOrder(orderId, Auth.currentUser);
        
        if (result.success) {
            alert(`✅ Order cancelled!\n\nRefunded: $${result.refund.toFixed(2)}`);
            Auth.updateBalance((await Auth.getCurrentAccount()).balance);
            await Auth.updatePositions();
            await this.openOpenOrdersViewer();
        } else {
            alert(`❌ ${result.error}`);
        }
    }
};

// Initialize when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
    App.init();
    App.showMarkets();
});