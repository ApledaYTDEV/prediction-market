// App Manager - Fixed Version with Proper Error Handling (PART 1/2)
const App = {
    currentHistoryFilter: 'all',
    currentConfirmHandler: null,

    init() {
        try {
            // Initialize all components
            Auth.init();
            
            // Modal controls
            document.getElementById('cancelTradeBtn')?.addEventListener('click', () => Trading.closeModal());
            document.getElementById('confirmTradeBtn')?.addEventListener('click', async () => {
                try {
                    if (this.currentConfirmHandler) {
                        await this.currentConfirmHandler();
                    } else {
                        await Trading.executeTrade();
                    }
                } catch (error) {
                    console.error('Error executing trade:', error);
                    alert('❌ Error: ' + error.message);
                }
            });
            
            // Create Market Modal
            document.getElementById('createMarketBtn')?.addEventListener('click', () => {
                this.openCreateMarketModal();
            });
            document.getElementById('cancelCreateBtn')?.addEventListener('click', () => Trading.closeModal());
            document.getElementById('createMarketConfirmBtn')?.addEventListener('click', async () => {
                try {
                    await this.createMarket();
                } catch (error) {
                    console.error('Error creating market:', error);
                    alert('❌ Error creating market: ' + error.message);
                }
            });
            
            // Market type toggle
            document.getElementById('marketType')?.addEventListener('change', (e) => {
                const binaryOptions = document.getElementById('binaryOptions');
                const multipleOptions = document.getElementById('multipleOptions');
                if (e.target.value === 'binary') {
                    if (binaryOptions) binaryOptions.style.display = 'block';
                    if (multipleOptions) multipleOptions.style.display = 'none';
                } else {
                    if (binaryOptions) binaryOptions.style.display = 'none';
                    if (multipleOptions) multipleOptions.style.display = 'block';
                }
            });
            
            // End time toggle
            document.getElementById('hasEndTime')?.addEventListener('change', (e) => {
                const endTimeGroup = document.getElementById('endTimeGroup');
                if (endTimeGroup) {
                    endTimeGroup.style.display = e.target.checked ? 'block' : 'none';
                }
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
                    try {
                        Orderbook.cleanupExpiredOrders();
                    } catch (error) {
                        console.error('Error cleaning up orders:', error);
                    }
                }
            }, 60000); // Every minute
        } catch (error) {
            console.error('Error initializing app:', error);
            alert('❌ Error initializing app: ' + error.message);
        }
    },

    // Show Markets View
    async showMarkets() {
        try {
            const marketsView = document.getElementById('marketsView');
            const historyView = document.getElementById('historyView');
            
            if (marketsView) marketsView.style.display = 'block';
            if (historyView) historyView.style.display = 'none';
            
            await Markets.render();
            await Auth.updatePositions();
        } catch (error) {
            console.error('Error showing markets:', error);
            alert('❌ Error loading markets: ' + error.message);
        }
    },

    // Show History View
    async showHistory() {
        try {
            const marketsView = document.getElementById('marketsView');
            const historyView = document.getElementById('historyView');
            
            if (marketsView) marketsView.style.display = 'none';
            if (historyView) historyView.style.display = 'block';
            
            this.currentHistoryFilter = 'all';
            
            const filterBtns = document.querySelectorAll('.filter-btn');
            filterBtns.forEach(btn => btn.classList.remove('active'));
            if (filterBtns.length > 0) {
                filterBtns[0].classList.add('active');
            }
            
            await this.renderHistory();
        } catch (error) {
            console.error('Error showing history:', error);
            alert('❌ Error loading history: ' + error.message);
        }
    },

    async renderHistory() {
        try {
            const account = await Auth.getCurrentAccount();
            if (!account) {
                alert('Error: Not logged in');
                return;
            }
            
            const statsElement = document.getElementById('historyStats');
            const listElement = document.getElementById('historyList');
            
            if (!statsElement || !listElement) {
                console.error('History page elements not found');
                return;
            }
            
            const markets = await Storage.getMarkets();
            if (!markets) {
                throw new Error('Failed to load markets');
            }
            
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
            statsElement.innerHTML = statsHtml;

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
                    historyHtml += this.renderHistoryItem(item);
                });
            }
            listElement.innerHTML = historyHtml;
        } catch (error) {
            console.error('Error rendering history:', error);
            const listElement = document.getElementById('historyList');
            if (listElement) {
                listElement.innerHTML = '<p style="color: #ef4444; text-align: center; padding: 40px;">Error loading history. Please try again.</p>';
            }
        }
    },

    renderHistoryItem(item) {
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

        return `<div class="history-item">${detailsHtml}</div>`;
    },

    // Filter History - FIXED: Added event parameter
    filterHistory(filter, event) {
        this.currentHistoryFilter = filter;
        
        document.querySelectorAll('.filter-btn').forEach(btn => {
            btn.classList.remove('active');
        });
        
        if (event && event.target) {
            event.target.classList.add('active');
        }
        
        this.renderHistory();
    },

    // Open Create Market Modal
    openCreateMarketModal() {
        const modal = document.getElementById('createMarketModal');
        if (modal) {
            modal.classList.add('active');
        }
    },

    // Add Option Input
    addOptionInput() {
        const optionsList = document.getElementById('optionsList');
        if (!optionsList) return;
        
        const newOption = document.createElement('div');
        newOption.className = 'option-builder-item';
        newOption.innerHTML = `
            <input type="text" class="form-input option-name-input" placeholder="Option name">
            <input type="number" class="form-input option-price-input" placeholder="¢" min="1" max="99" value="33">
            <button class="remove-option-btn" onclick="this.parentElement.remove()">×</button>
        `;
        optionsList.appendChild(newOption);
    },

async createMarket() {
    try {
        const title = document.getElementById('newMarketTitle')?.value.trim();
        const description = document.getElementById('newMarketDesc')?.value.trim();
        const type = document.getElementById('marketType')?.value;
        const hasEndTime = document.getElementById('hasEndTime')?.checked;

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
            const endTimeValue = document.getElementById('endTime')?.value;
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
        if (!markets) {
            throw new Error('Failed to load markets');
        }
        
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

        // Build options based on market type
        if (type === 'binary') {
            const yesPrice = parseInt(document.getElementById('newMarketPrice')?.value) || 50;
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
                const name = item.querySelector('.option-name-input')?.value.trim();
                const price = parseInt(item.querySelector('.option-price-input')?.value) || 33;
                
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

// Seed orderbooks INLINE (before saving)
        console.log('🌱 Seeding market orderbooks inline...');
        for (const option of newMarket.options) {
            try {
                // Inline seeding - create orderbook directly on the option
                const initialPrice = option.yesPrice;
                const totalShares = 10000;
                const sharesPerLevel = 1000;
                
                option.orderbook = {
                    yesBids: [],
                    yesAsks: [],
                    noBids: [],
                    noAsks: [],
                    seedShares: totalShares,
                    sharesAvailable: totalShares
                };

                // Seed YES ASK orders (selling YES shares)
                for (let i = 0; i < 10; i++) {
                    const price = Math.min(99, initialPrice + i * 2);
                    option.orderbook.yesAsks.push({
                        id: `seed_yes_ask_${newMarket.id}_${option.name}_${i}`,
                        marketId: newMarket.id,
                        option: option.name,
                        side: 'yes',
                        shares: sharesPerLevel,
                        price: price,
                        remainingShares: sharesPerLevel,
                        username: 'MARKET_MAKER',
                        timestamp: Date.now(),
                        reservedFunds: 0,
                        status: 'open',
                        isSeed: true,
                        isSellOrder: true
                    });
                }

                // Seed NO ASK orders (selling NO shares)
                const noPrice = 100 - initialPrice;
                for (let i = 0; i < 10; i++) {
                    const price = Math.min(99, noPrice + i * 2);
                    option.orderbook.noAsks.push({
                        id: `seed_no_ask_${newMarket.id}_${option.name}_${i}`,
                        marketId: newMarket.id,
                        option: option.name,
                        side: 'no',
                        shares: sharesPerLevel,
                        price: price,
                        remainingShares: sharesPerLevel,
                        username: 'MARKET_MAKER',
                        timestamp: Date.now(),
                        reservedFunds: 0,
                        status: 'open',
                        isSeed: true,
                        isSellOrder: true
                    });
                }

                // Sort orderbooks for optimal matching
                option.orderbook.yesAsks.sort((a, b) => a.price - b.price);
                option.orderbook.noAsks.sort((a, b) => a.price - b.price);
                
                option.wasSeeded = true;
                console.log(`✅ Seeded option inline: ${option.name}`);
            } catch (error) {
                console.error(`❌ Failed to seed option ${option.name}:`, error);
                // Continue anyway - market can function without seeds
            }
        }

        // Add market and save once
        markets.push(newMarket);
        console.log('💾 Saving new market:', newMarket.id, newMarket.title);
        
        const saveResult = await Storage.saveMarkets(markets);
        
        if (!saveResult) {
            console.warn('⚠️ Server save may have failed');
            alert('⚠️ Market created but may not sync to server. Check your connection.');
        } else {
            console.log('✅ Market saved successfully');
        }

        // Close modal and reset form
        Trading.closeModal();
        this.resetCreateMarketForm();

        // Verify save with a small delay
        setTimeout(async () => {
            try {
                const verifyMarkets = await Storage.getMarkets();
                const marketExists = verifyMarkets.find(m => m.id === newMarket.id);
                
                if (marketExists) {
                    console.log('✅ Market verified:', marketExists.title);
                    alert('✅ Market created successfully!');
                } else {
                    console.error('❌ Market verification failed');
                    alert('⚠️ Market created locally but verification failed');
                }
                
                await Markets.render();
            } catch (error) {
                console.error('Error verifying market:', error);
                await Markets.render();
            }
        }, 300);

    } catch (error) {
        console.error('Error creating market:', error);
        alert('❌ Error creating market: ' + error.message);
    }
},

resetCreateMarketForm() {
    try {
        const titleInput = document.getElementById('newMarketTitle');
        const descInput = document.getElementById('newMarketDesc');
        const typeSelect = document.getElementById('marketType');
        const priceInput = document.getElementById('newMarketPrice');
        const hasEndTimeCheckbox = document.getElementById('hasEndTime');
        const endTimeGroup = document.getElementById('endTimeGroup');
        const binaryOptions = document.getElementById('binaryOptions');
        const multipleOptions = document.getElementById('multipleOptions');
        const optionsList = document.getElementById('optionsList');

        if (titleInput) titleInput.value = '';
        if (descInput) descInput.value = '';
        if (typeSelect) typeSelect.value = 'binary';
        if (priceInput) priceInput.value = '50';
        if (hasEndTimeCheckbox) hasEndTimeCheckbox.checked = false;
        if (endTimeGroup) endTimeGroup.style.display = 'none';
        if (binaryOptions) binaryOptions.style.display = 'block';
        if (multipleOptions) multipleOptions.style.display = 'none';
        if (optionsList) optionsList.innerHTML = '';
    } catch (error) {
        console.error('Error resetting form:', error);
    }
},

// Deposit Modal
openDepositModal() {
    const modal = document.getElementById('tradeModal');
    if (!modal) return;
    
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
    
    const confirmBtn = document.getElementById('confirmTradeBtn');
    const cancelBtn = document.getElementById('cancelTradeBtn');
    
    if (confirmBtn) {
        confirmBtn.style.display = 'block';
        confirmBtn.textContent = '✅ Deposit';
    }
    if (cancelBtn) {
        cancelBtn.textContent = 'Cancel';
    }
    
    this.currentConfirmHandler = async () => await this.executeDeposit();
    modal.classList.add('active');
},

// Execute Deposit
async executeDeposit() {
    try {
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
        if (!account) {
            alert('❌ Not logged in');
            return;
        }
        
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
    } catch (error) {
        console.error('Error executing deposit:', error);
        alert('❌ Error depositing funds: ' + error.message);
    }
},

// Open Withdraw Modal
async openWithdrawModal() {
    try {
        const account = await Auth.getCurrentAccount();
        if (!account) {
            alert('❌ Not logged in');
            return;
        }
        
        const modal = document.getElementById('tradeModal');
        if (!modal) return;
        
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
        
        const confirmBtn = document.getElementById('confirmTradeBtn');
        const cancelBtn = document.getElementById('cancelTradeBtn');
        
        if (confirmBtn) {
            confirmBtn.style.display = 'block';
            confirmBtn.textContent = '✅ Withdraw';
        }
        if (cancelBtn) {
            cancelBtn.textContent = 'Cancel';
        }
        
        this.currentConfirmHandler = async () => await this.executeWithdraw();
        modal.classList.add('active');
    } catch (error) {
        console.error('Error opening withdraw modal:', error);
        alert('❌ Error: ' + error.message);
    }
},

// Execute Withdraw
async executeWithdraw() {
    try {
        const input = document.getElementById('withdrawAmount');
        if (!input) {
            alert('❌ Error reading withdrawal amount');
            return;
        }
        
        const amount = parseFloat(input.value);
        const account = await Auth.getCurrentAccount();
        
        if (!account) {
            alert('❌ Not logged in');
            return;
        }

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
    } catch (error) {
        console.error('Error executing withdrawal:', error);
        alert('❌ Error withdrawing funds: ' + error.message);
    }
},

// Delete Market (Admin only)
async deleteMarket(marketId) {
    try {
        console.log('🗑️ Starting market deletion:', marketId);
        
        if (!confirm('⚠️ Are you sure you want to delete this market?\n\nThis will:\n- Cancel all open orders\n- Remove all positions\n- Refund reserved funds\n\nThis action cannot be undone!')) {
            return;
        }

        // Step 1: Load fresh data
        const markets = await Storage.getMarkets();
        if (!markets) {
            throw new Error('Failed to load markets');
        }
        
        const marketIndex = markets.findIndex(m => m.id === marketId);
        
        if (marketIndex === -1) {
            alert('❌ Market not found');
            return;
        }

        const market = markets[marketIndex];
        console.log('📋 Found market to delete:', market.title);
        
        const accounts = await Storage.getAccounts();
        
        if (!accounts) {
            throw new Error('Failed to load accounts');
        }

        let refundCount = 0;
        let positionCount = 0;

        // Step 2: Cancel all open orders and refund users
        if (typeof Orderbook !== 'undefined' && market.options) {
            for (const option of market.options) {
                if (option.orderbook) {
                    const allOrders = [
                        ...(option.orderbook.yesBids || []),
                        ...(option.orderbook.yesAsks || []),
                        ...(option.orderbook.noBids || []),
                        ...(option.orderbook.noAsks || [])
                    ];
                    
                    for (const order of allOrders) {
                        if (!order.isSeed && order.username && accounts[order.username]) {
                            try {
                                const account = accounts[order.username];
                                const refundAmount = order.reservedFunds || 0;
                                
                                if (refundAmount > 0) {
                                    account.balance += refundAmount;
                                    console.log(`💰 Refunded ${refundAmount} to ${order.username}`);
                                    refundCount++;
                                }
                                
                                if (account.openOrders) {
                                    account.openOrders = account.openOrders.filter(o => o.id !== order.id);
                                }
                                
                                await Storage.saveAccount(order.username, account);
                            } catch (error) {
                                console.error('Error refunding user:', order.username, error);
                            }
                        }
                    }
                }
            }
        }

        // Step 3: Remove all positions for this market from all users
        for (const username of Object.keys(accounts)) {
            try {
                const account = accounts[username];
                let needsSave = false;
                
                if (account.positions) {
                    const beforeCount = account.positions.length;
                    account.positions = account.positions.filter(p => p.marketId !== marketId);
                    const removed = beforeCount - account.positions.length;
                    if (removed > 0) {
                        positionCount += removed;
                        needsSave = true;
                        console.log(`📉 Removed ${removed} positions from ${username}`);
                    }
                }
                
                if (account.openOrders) {
                    const beforeOrders = account.openOrders.length;
                    account.openOrders = account.openOrders.filter(o => o.marketId !== marketId);
                    if (beforeOrders !== account.openOrders.length) {
                        needsSave = true;
                    }
                }
                
                if (needsSave) {
                    await Storage.saveAccount(username, account);
                }
            } catch (error) {
                console.error('Error updating account:', username, error);
            }
        }

        // Step 4: Delete via API if using server
        if (Storage.useServer && typeof API_URL !== 'undefined') {
            try {
                console.log('🌐 Attempting server deletion...');
                const response = await fetch(`${API_URL}/markets/${marketId}`, {
                    method: 'DELETE',
                    signal: AbortSignal.timeout(5000)
                });
                
                if (response.ok) {
                    console.log('✅ Market deleted from server');
                    
                    // Immediate UI update
                    await Markets.showList();
                    
                    // Update current user's display
                    if (Auth.currentUser) {
                        await Auth.updatePositions();
                        const account = await Auth.getCurrentAccount();
                        if (account) {
                            Auth.updateBalance(account.balance);
                        }
                    }
                    
                    let message = '✅ Market deleted successfully!\n\n';
                    if (refundCount > 0) message += `💰 ${refundCount} order(s) refunded\n`;
                    if (positionCount > 0) message += `📉 ${positionCount} position(s) removed`;
                    alert(message);
                    return;
                }
                
                console.warn('Server delete failed, falling back to localStorage');
            } catch (error) {
                console.warn('Server delete error:', error);
            }
        }

        // Step 5: Fallback to localStorage deletion
        console.log('📦 Using localStorage deletion');
        markets.splice(marketIndex, 1);
        
        const saveResult = await Storage.saveMarkets(markets);
        console.log('💾 Save result:', saveResult);
        
        // Force immediate refresh
        await Markets.showList();
        
        // Update current user's display
        if (Auth.currentUser) {
            await Auth.updatePositions();
            const account = await Auth.getCurrentAccount();
            if (account) {
                Auth.updateBalance(account.balance);
            }
        }
        
        // Verify after a delay
        setTimeout(async () => {
            const verifyMarkets = await Storage.getMarkets();
            const stillExists = verifyMarkets.find(m => m.id === marketId);
            
            if (stillExists) {
                console.error('❌ Market still exists after deletion!');
                console.log('Attempting force delete...');
                
                // Force delete by reloading and filtering
                const freshMarkets = await Storage.getMarkets();
                const filtered = freshMarkets.filter(m => m.id !== marketId);
                await Storage.saveMarkets(filtered);
                
                // Final verification
                setTimeout(async () => {
                    const finalCheck = await Storage.getMarkets();
                    if (finalCheck.find(m => m.id === marketId)) {
                        alert('⚠️ Market deletion failed. Try refreshing the page and deleting again.');
                    } else {
                        await Markets.showList();
                        let message = '✅ Market deleted successfully!\n\n';
                        if (refundCount > 0) message += `💰 ${refundCount} order(s) refunded\n`;
                        if (positionCount > 0) message += `📉 ${positionCount} position(s) removed`;
                        alert(message);
                    }
                }, 300);
            } else {
                console.log('✅ Market deletion verified');
                let message = '✅ Market deleted successfully!\n\n';
                if (refundCount > 0) message += `💰 ${refundCount} order(s) refunded\n`;
                if (positionCount > 0) message += `📉 ${positionCount} position(s) removed`;
                alert(message);
            }
        }, 500);
        
    } catch (error) {
        console.error('Error deleting market:', error);
        alert('❌ Error deleting market: ' + error.message);
    }
},

// Delete User (Admin only)
async deleteUser(username) {
    try {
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
        
        if (!accounts || !accounts[username]) {
            alert('❌ User not found');
            return;
        }

        // Cancel all their open orders
        const account = accounts[username];
        if (account.openOrders && typeof Orderbook !== 'undefined') {
            account.openOrders.forEach(order => {
                try {
                    Orderbook.cancelOrder(order.id, username);
                } catch (error) {
                    console.error('Error canceling order:', order.id, error);
                }
            });
        }

        // Delete the account
        delete accounts[username];
        
        // Save the updated accounts (implementation depends on your Storage system)
        // You may need a Storage.deleteAccount method
        await Storage.saveAccount(username, null);
        
        alert(`✅ User "${username}" deleted successfully`);
        
        const deleteUsernameInput = document.getElementById('deleteUsername');
        if (deleteUsernameInput) {
            deleteUsernameInput.value = '';
        }
    } catch (error) {
        console.error('Error deleting user:', error);
        alert('❌ Error deleting user: ' + error.message);
    }
},

// Open Open Orders Viewer
async openOpenOrdersViewer() {
    try {
        const account = await Auth.getCurrentAccount();
        if (!account) {
            alert('❌ Not logged in');
            return;
        }
        
        const openOrders = account.openOrders || [];
        const markets = await Storage.getMarkets();
        
        if (!markets) {
            throw new Error('Failed to load markets');
        }
        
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
        if (!modal) return;
        
        document.getElementById('modalTitle').textContent = '📋 Your Open Orders';
        document.getElementById('modalBody').innerHTML = ordersHtml;
        
        const confirmBtn = document.getElementById('confirmTradeBtn');
        const cancelBtn = document.getElementById('cancelTradeBtn');
        
        if (confirmBtn) confirmBtn.style.display = 'none';
        if (cancelBtn) cancelBtn.textContent = 'Close';
        
        this.currentConfirmHandler = null;
        modal.classList.add('active');
    } catch (error) {
        console.error('Error opening orders viewer:', error);
        alert('❌ Error loading orders: ' + error.message);
    }
},

//cancel order
async cancelOrder(orderId) {
        try {
            if (!confirm('Cancel this order?')) return;

            if (typeof Orderbook === 'undefined') {
                alert('❌ Orderbook system not available');
                return;
            }

            const result = Orderbook.cancelOrder(orderId, Auth.currentUser);
            
            if (result.success) {
                alert(`✅ Order cancelled!\n\nRefunded: $${result.refund.toFixed(2)}`);
                
                const account = await Auth.getCurrentAccount();
                if (account) {
                    Auth.updateBalance(account.balance);
                }
                
                await Auth.updatePositions();
                await this.openOpenOrdersViewer();
            } else {
                alert(`❌ ${result.error}`);
            }
        } catch (error) {
            console.error('Error canceling order:', error);
            alert('❌ Error canceling order: ' + error.message);
        }
    }  // ← NO COMMA here (last method in object)
};  // ← CLOSE the App object with };

// Initialize when DOM is loaded (OUTSIDE the App object)
document.addEventListener('DOMContentLoaded', () => {
    App.init();
    App.showMarkets();
});