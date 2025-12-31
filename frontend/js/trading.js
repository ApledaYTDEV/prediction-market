// Trading Manager - v4 with Orderbook Support - FIXED (Both Issues + Price Estimation)
const Trading = {
    currentTrade: null,
    estimatedPrice: null,

    async openTradeModal(marketId, option, side) {
        const markets = await Storage.getMarkets();
        const market = markets.find(m => m.id === marketId);
        if (!market) return;

        const optionData = market.options.find(o => o.name === option);
        if (!optionData) return;

        this.currentTrade = { marketId, option, side, orderType: 'market', isTradeModal: true };

        const modal = document.getElementById('tradeModal');
        const currentPrice = side === 'yes' ? optionData.yesPrice : optionData.noPrice;
        
        // Get best bid/ask if orderbook exists
        let bestPrices = { bestBid: null, bestAsk: null };
        let estimatedPrice = currentPrice;
        
        if (typeof Orderbook !== 'undefined') {
            bestPrices = await Orderbook.getBestBidAsk(marketId, option) || bestPrices;
            
            // Calculate estimated execution price based on orderbook
            const orderbook = await Orderbook.getOrderbook(marketId, option);
            if (orderbook) {
                if (side === 'yes' && orderbook.yesAsks.length > 0) {
                    estimatedPrice = orderbook.yesAsks[0].price;
                } else if (side === 'no' && orderbook.noAsks.length > 0) {
                    estimatedPrice = orderbook.noAsks[0].price;
                }
            }
        }

        const account = await Auth.getCurrentAccount();
        const sideLabel = side === 'yes' ? 'YES' : 'NO';
        const sideColor = side === 'yes' ? '#10b981' : '#ef4444';

        document.getElementById('modalTitle').textContent = `💰 Buy ${sideLabel} - ${option}`;
        document.getElementById('modalBody').innerHTML = `
            <div style="background: linear-gradient(135deg, ${side === 'yes' ? '#d1fae5' : '#fee2e2'} 0%, ${side === 'yes' ? '#a7f3d0' : '#fecaca'} 100%); padding: 20px; border-radius: 12px; margin-bottom: 20px; border: 2px solid ${sideColor};">
                <div style="font-size: 16px; font-weight: 700; color: #1f2937; margin-bottom: 8px;">
                    ${market.title}
                </div>
                <div style="font-size: 14px; color: #4b5563;">
                    Buying <strong style="color: ${sideColor};">${sideLabel}</strong> on <strong>${option}</strong>
                </div>
                ${bestPrices.bestBid || bestPrices.bestAsk ? `
                <div style="margin-top: 12px; padding-top: 12px; border-top: 1px solid rgba(0,0,0,0.1); display: flex; justify-content: space-around; font-size: 12px;">
                    <div>Best Bid: <strong>${bestPrices.bestBid || 'N/A'}¢</strong></div>
                    <div>Best Ask: <strong>${bestPrices.bestAsk || 'N/A'}¢</strong></div>
                </div>
                ` : ''}
            </div>

            <!-- Order Type Selection -->
            <div class="form-group" style="margin-bottom: 20px;">
                <label class="form-label">Order Type</label>
                <div style="display: flex; gap: 12px;">
                    <button id="marketOrderBtn" class="modal-btn modal-btn-secondary" style="flex: 1; padding: 12px; font-size: 14px;" onclick="Trading.switchOrderType('market')">
                        🏃 Market Order
                    </button>
                    <button id="limitOrderBtn" class="modal-btn modal-btn-secondary" style="flex: 1; padding: 12px; font-size: 14px;" onclick="Trading.switchOrderType('limit')">
                        📊 Limit Order
                    </button>
                </div>
            </div>

            <!-- Market Order Form (Default) -->
            <div id="marketOrderForm">
                <div class="form-group">
                    <label class="form-label">Number of Shares</label>
                    <input type="number" id="tradeShares" class="form-input" placeholder="100" min="1" value="100">
                </div>

                <div class="form-group">
                    <label class="form-label">Estimated Execution Price</label>
                    <div style="font-size: 24px; font-weight: 800; color: ${sideColor}; text-align: center; padding: 12px; background: #f9fafb; border-radius: 10px;">
                        ${estimatedPrice}¢ per share
                    </div>
                    ${estimatedPrice !== currentPrice ? `
                        <small style="font-size: 11px; color: #6b7280; display: block; margin-top: 4px; text-align: center;">
                            Market price: ${currentPrice}¢ · Order will fill at best available prices
                        </small>
                    ` : ''}
                </div>

                <div style="background: #f0fdf4; padding: 16px; border-radius: 10px; border: 1px solid #d1fae5; margin-top: 12px;">
                    <div id="costBreakdown" style="font-size: 13px; color: #065f46;">
                        <div style="display: flex; justify-content: space-between; margin-bottom: 6px;">
                            <span>Estimated Cost:</span>
                            <span id="baseCost">$0.00</span>
                        </div>
                        <div style="display: flex; justify-content: space-between; margin-bottom: 6px;">
                            <span>Fee (5%):</span>
                            <span id="tradeFee">$0.00</span>
                        </div>
                        <div style="display: flex; justify-content: space-between; padding-top: 8px; border-top: 2px solid #10b981; font-weight: 700; font-size: 15px;">
                            <span>Total Cost:</span>
                            <span id="totalCost">$0.00</span>
                        </div>
                    </div>
                </div>

                <div style="background: #fef3c7; padding: 12px; border-radius: 8px; margin-top: 12px; border: 1px solid #fbbf24;">
                    <div style="font-size: 12px; color: #78350f;">
                        💡 Market orders execute immediately at best available prices. Actual cost may vary based on orderbook liquidity.
                    </div>
                </div>
            </div>

            <!-- Limit Order Form (Hidden by default) -->
            <div id="limitOrderForm" style="display: none;">
                <div class="form-group">
                    <label class="form-label">Number of Shares</label>
                    <input type="number" id="limitShares" class="form-input" placeholder="100" min="1" value="100">
                </div>

                <div class="form-group">
                    <label class="form-label">Limit Price (¢ per share)</label>
                    <input type="number" id="limitPrice" class="form-input" placeholder="${currentPrice}" min="1" max="99" value="${currentPrice}">
                    <small style="font-size: 11px; color: #6b7280; display: block; margin-top: 4px;">
                        Your order will only execute at this price or better
                    </small>
                </div>

                <div style="background: #f0fdf4; padding: 16px; border-radius: 10px; border: 1px solid #d1fae5; margin-top: 12px;">
                    <div id="limitCostBreakdown" style="font-size: 13px; color: #065f46;">
                        <div style="display: flex; justify-content: space-between; margin-bottom: 6px;">
                            <span>Max Cost:</span>
                            <span id="limitBaseCost">$0.00</span>
                        </div>
                        <div style="display: flex; justify-content: space-between; margin-bottom: 6px;">
                            <span>Max Fee (5%):</span>
                            <span id="limitTradeFee">$0.00</span>
                        </div>
                        <div style="display: flex; justify-content: space-between; padding-top: 8px; border-top: 2px solid #10b981; font-weight: 700; font-size: 15px;">
                            <span>Reserved:</span>
                            <span id="limitTotalCost">$0.00</span>
                        </div>
                    </div>
                </div>

                <div style="background: #dbeafe; padding: 12px; border-radius: 8px; margin-top: 12px; border: 1px solid #60a5fa;">
                    <div style="font-size: 12px; color: #1e40af;">
                        📊 Limit orders wait in the orderbook until matched. Funds are reserved but you can cancel anytime. You become a market maker!
                    </div>
                </div>
            </div>

            <div style="margin-top: 12px; padding: 12px; background: #f9fafb; border-radius: 8px; border: 1px solid #e5e7eb;">
                <div style="font-size: 12px; color: #6b7280;">
                    Available Balance: <strong style="color: #1f2937;">$${account.balance.toFixed(2)}</strong>
                </div>
            </div>
        `;

        // Set market order as default active
        document.getElementById('marketOrderBtn').style.background = 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)';
        document.getElementById('marketOrderBtn').style.color = 'white';

        document.getElementById('confirmTradeBtn').style.display = 'block';
        document.getElementById('confirmTradeBtn').textContent = '✅ Place Order';
        document.getElementById('confirmTradeBtn').onclick = () => this.executeTrade();
        document.getElementById('cancelTradeBtn').textContent = 'Cancel';

        // Store estimated price for calculations
        this.estimatedPrice = estimatedPrice;

        // Add event listeners for real-time cost calculation
        setTimeout(() => {
            document.getElementById('tradeShares')?.addEventListener('input', () => this.updateCostBreakdown());
            document.getElementById('limitShares')?.addEventListener('input', () => this.updateLimitCostBreakdown());
            document.getElementById('limitPrice')?.addEventListener('input', () => this.updateLimitCostBreakdown());
            this.updateCostBreakdown();
        }, 100);

        modal.classList.add('active');
    },

    switchOrderType(type) {
        const marketBtn = document.getElementById('marketOrderBtn');
        const limitBtn = document.getElementById('limitOrderBtn');
        const marketForm = document.getElementById('marketOrderForm');
        const limitForm = document.getElementById('limitOrderForm');

        if (type === 'market') {
            marketBtn.style.background = 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)';
            marketBtn.style.color = 'white';
            limitBtn.style.background = '#f3f4f6';
            limitBtn.style.color = '#1f2937';
            marketForm.style.display = 'block';
            limitForm.style.display = 'none';
            this.currentTrade.orderType = 'market';
        } else {
            limitBtn.style.background = 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)';
            limitBtn.style.color = 'white';
            marketBtn.style.background = '#f3f4f6';
            marketBtn.style.color = '#1f2937';
            marketForm.style.display = 'none';
            limitForm.style.display = 'block';
            this.currentTrade.orderType = 'limit';
            this.updateLimitCostBreakdown();
        }
    },

    async updateCostBreakdown() {
        if (!this.currentTrade) return;
        
        const sharesInput = document.getElementById('tradeShares');
        if (!sharesInput) return;
        
        const shares = parseInt(sharesInput.value) || 0;
        
        // Use estimated price if available, otherwise fall back to market price
        const price = this.estimatedPrice || await this.getEstimatedPrice();
        
        const baseCost = (shares * price) / 100;
        const fee = baseCost * 0.05;
        const total = baseCost + fee;

        document.getElementById('baseCost').textContent = `$${baseCost.toFixed(2)}`;
        document.getElementById('tradeFee').textContent = `$${fee.toFixed(2)}`;
        document.getElementById('totalCost').textContent = `$${total.toFixed(2)}`;
    },

    async getEstimatedPrice() {
        if (!this.currentTrade) return 50;
        
        const markets = await Storage.getMarkets();
        const market = markets.find(m => m.id === this.currentTrade.marketId);
        if (!market) return 50;

        const option = market.options.find(o => o.name === this.currentTrade.option);
        if (!option) return 50;

        const currentPrice = this.currentTrade.side === 'yes' ? option.yesPrice : option.noPrice;
        
        // Try to get orderbook price
        if (typeof Orderbook !== 'undefined') {
            const orderbook = await Orderbook.getOrderbook(market.id, option.name);
            if (orderbook) {
                if (this.currentTrade.side === 'yes' && orderbook.yesAsks.length > 0) {
                    return orderbook.yesAsks[0].price;
                } else if (this.currentTrade.side === 'no' && orderbook.noAsks.length > 0) {
                    return orderbook.noAsks[0].price;
                }
            }
        }
        
        return currentPrice;
    },

    updateLimitCostBreakdown() {
        const sharesInput = document.getElementById('limitShares');
        const priceInput = document.getElementById('limitPrice');
        
        if (!sharesInput || !priceInput) return;
        
        const shares = parseInt(sharesInput.value) || 0;
        const price = parseInt(priceInput.value) || 0;
        
        const baseCost = (shares * price) / 100;
        const fee = baseCost * 0.05;
        const total = baseCost + fee;

        document.getElementById('limitBaseCost').textContent = `$${baseCost.toFixed(2)}`;
        document.getElementById('limitTradeFee').textContent = `$${fee.toFixed(2)}`;
        document.getElementById('limitTotalCost').textContent = `$${total.toFixed(2)}`;
    },

    executeTrade() {
        if (!this.currentTrade) {
            alert('❌ No active trade');
            return;
        }
        
        // Check if this is a cashout or a regular trade
        if (this.currentTrade.isCashout) {
            this.executeCashout();
        } else {
            const orderType = this.currentTrade.orderType || 'market';
            if (orderType === 'limit') {
                this.executeLimitOrder();
            } else {
                this.executeMarketOrder();
            }
        }
    },

    async executeMarketOrder() {
        const sharesInput = document.getElementById('tradeShares');
        if (!sharesInput) {
            alert('❌ Error reading form');
            return;
        }
        
        const shares = parseInt(sharesInput.value);
        
        if (!shares || shares <= 0) {
            alert('❌ Please enter a valid number of shares');
            return;
        }

        const { marketId, option, side } = this.currentTrade;
        
        // Use orderbook system if available
        if (typeof Orderbook !== 'undefined') {
            // Get the orderbook to calculate actual costs
            const orderbook = await Orderbook.getOrderbook(marketId, option);
            
            // Calculate realistic aggressive price by simulating the order
            let aggressivePrice;
            if (side === 'yes') {
                if (orderbook && orderbook.yesAsks.length > 0) {
                    // Simulate filling to find the worst price we'd pay
                    let remainingShares = shares;
                    let worstPrice = orderbook.yesAsks[0].price;
                    
                    for (const level of orderbook.yesAsks) {
                        if (remainingShares <= 0) break;
                        worstPrice = level.price;
                        remainingShares -= level.shares;
                    }
                    
                    // Add 1¢ buffer to ensure complete fill
                    aggressivePrice = Math.min(99, worstPrice + 1);
                } else {
                    aggressivePrice = 99;
                }
            } else {
                if (orderbook && orderbook.noAsks.length > 0) {
                    let remainingShares = shares;
                    let worstPrice = orderbook.noAsks[0].price;
                    
                    for (const level of orderbook.noAsks) {
                        if (remainingShares <= 0) break;
                        worstPrice = level.price;
                        remainingShares -= level.shares;
                    }
                    
                    aggressivePrice = Math.min(99, worstPrice + 1);
                } else {
                    aggressivePrice = 99;
                }
            }
            
            const result = await Orderbook.placeLimitOrder(
                marketId,
                option,
                side,
                shares,
                aggressivePrice,
                Auth.currentUser,
                false
            );

            this.closeModal();

            if (result.success) {
                if (result.filled > 0) {
                    alert(`✅ Market order executed!\n\n` +
                          `Filled: ${result.filled} of ${shares} shares\n` +
                          `Avg Price: ${result.avgPrice.toFixed(2)}¢\n` +
                          `Total Cost: $${result.totalCost.toFixed(2)}`);
                    
                    const account = await Auth.getCurrentAccount();
                    Auth.updateBalance(account.balance);
                    await Auth.updatePositions();
                    if (typeof Markets !== 'undefined') {
                        await Markets.render();
                    }
                } else {
                    alert(`⚠️ No liquidity available\n\nThere are no sell orders in the orderbook. Try placing a limit order instead!`);
                    
                    const account = await Auth.getCurrentAccount();
                    if (result.order && result.order.reservedFunds) {
                        account.balance += result.order.reservedFunds;
                        await Storage.saveAccount(Auth.currentUser, account);
                    }
                    
                    Auth.updateBalance(account.balance);
                }
            } else {
                alert(`❌ Order failed: ${result.error}`);
            }
            return;
        }

        // Fallback to old system if orderbook not available
        const markets = await Storage.getMarkets();
        const market = markets.find(m => m.id === marketId);
        
        if (!market) {
            alert('❌ Market not found');
            return;
        }

        const optionData = market.options.find(o => o.name === option);
        const price = side === 'yes' ? optionData.yesPrice : optionData.noPrice;
        const cost = (shares * price) / 100;
        const fee = cost * 0.05;
        const totalCost = cost + fee;

        const account = await Auth.getCurrentAccount();
        if (totalCost > account.balance) {
            alert('❌ Insufficient balance');
            return;
        }

        account.balance -= totalCost;

        account.positions.push({
            marketId: marketId,
            option: option,
            side: side,
            price: price,
            shares: shares,
            timestamp: Date.now(),
            feePaid: fee
        });

        await Storage.addTransaction(Auth.currentUser, {
            type: 'buy',
            marketId: marketId,
            marketTitle: market.title,
            option: option,
            side: side,
            shares: shares,
            price: price,
            amount: -totalCost,
            fee: fee,
            timestamp: Date.now()
        });

        optionData.volume += shares * price;
        optionData.priceHistory.push([Date.now(), price]);
        market.totalVolume = (market.totalVolume || 0) + totalCost;

        await Storage.saveAccount(Auth.currentUser, account);
        await Storage.saveMarkets(markets);

        this.closeModal();
        alert(`✅ Bought ${shares} ${side.toUpperCase()} shares at ${price}¢ for $${totalCost.toFixed(2)}`);
        
        Auth.updateBalance(account.balance);
        await Auth.updatePositions();
        if (typeof Markets !== 'undefined') {
            await Markets.render();
        }
    },

    async executeLimitOrder() {
        if (typeof Orderbook === 'undefined') {
            alert('❌ Orderbook system not available');
            return;
        }

        const sharesInput = document.getElementById('limitShares');
        const priceInput = document.getElementById('limitPrice');
        
        if (!sharesInput || !priceInput) {
            alert('❌ Error reading form');
            return;
        }

        const shares = parseInt(sharesInput.value);
        const limitPrice = parseInt(priceInput.value);
        
        if (!shares || shares <= 0) {
            alert('❌ Please enter a valid number of shares');
            return;
        }

        if (!limitPrice || limitPrice < 1 || limitPrice > 99) {
            alert('❌ Please enter a valid limit price (1-99¢)');
            return;
        }

        const { marketId, option, side } = this.currentTrade;
        
        const result = await Orderbook.placeLimitOrder(
            marketId,
            option,
            side,
            shares,
            limitPrice,
            Auth.currentUser
        );

        this.closeModal();

        if (result.success) {
            if (result.filled === shares) {
                alert(`✅ Order fully filled!\n\n` +
                      `Filled: ${result.filled} shares\n` +
                      `Avg Price: ${result.avgPrice.toFixed(2)}¢\n` +
                      `Total Cost: $${result.totalCost.toFixed(2)}`);
            } else if (result.filled > 0) {
                alert(`✅ Order partially filled!\n\n` +
                      `Filled: ${result.filled} of ${shares} shares\n` +
                      `Avg Price: ${result.avgPrice.toFixed(2)}¢\n` +
                      `Remaining: ${shares - result.filled} shares in orderbook`);
            } else {
                alert(`✅ Limit order placed!\n\n` +
                      `${shares} shares at ${limitPrice}¢\n` +
                      `Waiting in orderbook for a match`);
            }
            
            const account = await Auth.getCurrentAccount();
            Auth.updateBalance(account.balance);
            await Auth.updatePositions();
            if (typeof Markets !== 'undefined') {
                await Markets.render();
            }
        } else {
            alert(`❌ Order failed: ${result.error}`);
        }
    },

    async openCashoutModal(position) {
        const markets = await Storage.getMarkets();
        const market = markets.find(m => m.id === position.marketId);
        if (!market) {
            alert('❌ Market not found');
            return;
        }

        const option = market.options.find(o => o.name === position.option);
        if (!option) {
            alert('❌ Option not found');
            return;
        }

        let bestBid = null;
        if (typeof Orderbook !== 'undefined') {
            const prices = await Orderbook.getBestBidAsk(market.id, position.option);
            bestBid = prices ? prices.bestBid : null;
        }

        const currentPrice = position.side === 'yes' ? option.yesPrice : option.noPrice;
        const suggestedPrice = bestBid || (currentPrice - 1);
        
        const modal = document.getElementById('tradeModal');
        document.getElementById('modalTitle').textContent = '💸 Sell Position';
        document.getElementById('modalBody').innerHTML = `
            <div style="background: linear-gradient(135deg, #f3f4f6 0%, #e5e7eb 100%); padding: 20px; border-radius: 12px; margin-bottom: 20px; border: 2px solid #9ca3af;">
                <div style="font-size: 16px; font-weight: 700; color: #1f2937; margin-bottom: 8px;">
                    ${market.title}
                </div>
                <div style="font-size: 14px; color: #4b5563;">
                    ${position.option} - <strong>${position.side.toUpperCase()}</strong>
                </div>
            </div>

            <div style="background: #f9fafb; padding: 16px; border-radius: 10px; margin-bottom: 16px;">
                <div style="display: flex; justify-content: space-between; margin-bottom: 8px;">
                    <span style="color: #6b7280;">Your Shares:</span>
                    <strong>${position.shares}</strong>
                </div>
                <div style="display: flex; justify-content: space-between; margin-bottom: 8px;">
                    <span style="color: #6b7280;">Entry Price:</span>
                    <strong>${position.price}¢</strong>
                </div>
                <div style="display: flex; justify-content: space-between; margin-bottom: 8px;">
                    <span style="color: #6b7280;">Current Market:</span>
                    <strong>${currentPrice}¢</strong>
                </div>
                ${bestBid ? `
                <div style="display: flex; justify-content: space-between;">
                    <span style="color: #6b7280;">Best Bid:</span>
                    <strong style="color: #10b981;">${bestBid}¢</strong>
                </div>
                ` : ''}
            </div>

            <div class="form-group" style="margin-bottom: 16px;">
                <label class="form-label">Sell Type</label>
                <div style="display: flex; gap: 12px;">
                    <button id="marketSellBtn" class="modal-btn modal-btn-secondary" style="flex: 1; padding: 10px; font-size: 13px;" onclick="Trading.switchSellType('market')">
                        🏃 Market Sell
                    </button>
                    <button id="limitSellBtn" class="modal-btn modal-btn-secondary" style="flex: 1; padding: 10px; font-size: 13px;" onclick="Trading.switchSellType('limit')">
                        📊 Limit Sell
                    </button>
                </div>
            </div>

            <div id="limitSellForm">
                <div class="form-group">
                    <label class="form-label">Sell Price (¢ per share)</label>
                    <input type="number" id="sellPrice" class="form-input" placeholder="${suggestedPrice}" min="1" max="99" value="${suggestedPrice}">
                    <small style="font-size: 11px; color: #6b7280; display: block; margin-top: 4px;">
                        Set your asking price. Buyers at or above this price will fill your order.
                    </small>
                </div>
            </div>

            <div style="background: #dbeafe; padding: 12px; border-radius: 8px; margin-top: 12px; border: 1px solid #60a5fa;">
                <div id="sellTypeInfo" style="font-size: 12px; color: #1e40af;">
                    💡 Limit sell places your order in the orderbook and waits for buyers.
                </div>
            </div>

            <div id="sellEstimate" style="background: #f0fdf4; padding: 16px; border-radius: 10px; border: 2px solid #10b981; margin-top: 12px;">
                <div style="display: flex; justify-content: space-between; margin-bottom: 6px; color: #4b5563;">
                    <span>Estimated Proceeds:</span>
                    <span style="font-weight: 600;" id="estimatedProceeds">$0.00</span>
                </div>
                <div style="display: flex; justify-content: space-between; margin-bottom: 6px; color: #4b5563;">
                    <span>Fee (5%):</span>
                    <span style="font-weight: 600;" id="estimatedFee">$0.00</span>
                </div>
                <div style="display: flex; justify-content: space-between; padding-top: 8px; border-top: 2px solid #10b981; font-weight: 700; font-size: 15px; color: #1f2937;">
                    <span>You'll Receive:</span>
                    <span id="estimatedNet">$0.00</span>
                </div>
            </div>
        `;

        this.currentTrade = { position, market, sellType: 'limit', isCashout: true };

        document.getElementById('limitSellBtn').style.background = 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)';
        document.getElementById('limitSellBtn').style.color = 'white';

        const updateEstimates = () => {
            const priceInput = document.getElementById('sellPrice');
            if (!priceInput) return;
            
            const price = parseInt(priceInput.value) || 0;
            if (price > 0) {
                const grossValue = (price * position.shares) / 100;
                const fee = grossValue * 0.05;
                const netValue = grossValue - fee;
                
                document.getElementById('estimatedProceeds').textContent = `$${grossValue.toFixed(2)}`;
                document.getElementById('estimatedFee').textContent = `$${fee.toFixed(2)}`;
                document.getElementById('estimatedNet').textContent = `$${netValue.toFixed(2)}`;
            }
        };

        setTimeout(() => {
            const priceInput = document.getElementById('sellPrice');
            if (priceInput) {
                priceInput.addEventListener('input', updateEstimates);
                updateEstimates();
            }
        }, 100);

        document.getElementById('confirmTradeBtn').style.display = 'block';
        document.getElementById('confirmTradeBtn').textContent = '📊 Sell Shares';
        document.getElementById('confirmTradeBtn').onclick = () => this.executeCashout();
        document.getElementById('cancelTradeBtn').textContent = 'Cancel';
        modal.classList.add('active');
    },

    switchSellType(type) {
        const marketBtn = document.getElementById('marketSellBtn');
        const limitBtn = document.getElementById('limitSellBtn');
        const limitForm = document.getElementById('limitSellForm');
        const infoDiv = document.getElementById('sellTypeInfo');

        if (type === 'market') {
            marketBtn.style.background = 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)';
            marketBtn.style.color = 'white';
            limitBtn.style.background = '#f3f4f6';
            limitBtn.style.color = '#1f2937';
            limitForm.style.display = 'none';
            infoDiv.textContent = '🏃 Market sell executes immediately at the best available bid price in the orderbook.';
            this.currentTrade.sellType = 'market';
        } else {
            limitBtn.style.background = 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)';
            limitBtn.style.color = 'white';
            marketBtn.style.background = '#f3f4f6';
            marketBtn.style.color = '#1f2937';
            limitForm.style.display = 'block';
            infoDiv.textContent = '💡 Limit sell places your order in the orderbook and waits for buyers.';
            this.currentTrade.sellType = 'limit';
        }
    },

    async executeCashout() {
        if (typeof Orderbook === 'undefined') {
            alert('❌ Orderbook system not available');
            return;
        }

        if (!this.currentTrade || !this.currentTrade.position) {
            alert('❌ No position selected');
            return;
        }

        const { position, market, sellType } = this.currentTrade;
        
        let sellPrice;
        
        if (sellType === 'market') {
            sellPrice = 1;
        } else {
            const sellPriceInput = document.getElementById('sellPrice');
            
            if (!sellPriceInput) {
                alert('❌ Error reading form');
                return;
            }
            
            sellPrice = parseInt(sellPriceInput.value);

            if (!sellPrice || sellPrice < 1 || sellPrice > 99) {
                alert('❌ Please enter a valid sell price (1-99¢)');
                return;
            }
        }

        const result = await Orderbook.placeLimitOrder(
            position.marketId,
            position.option,
            position.side,
            position.shares,
            sellPrice,
            Auth.currentUser,
            true
        );

        this.closeModal();

        if (result.success) {
            if (result.filled === position.shares) {
                alert(`✅ Shares sold!\n\n` +
                      `Filled: ${result.filled} shares\n` +
                      `Avg Price: ${result.avgPrice.toFixed(2)}¢\n` +
                      `Total Received: $${result.totalCost.toFixed(2)}`);
            } else if (result.filled > 0) {
                alert(`✅ Partially filled!\n\n` +
                      `Filled: ${result.filled} of ${position.shares} shares\n` +
                      `Avg Price: ${result.avgPrice.toFixed(2)}¢\n` +
                      `Remaining: ${position.shares - result.filled} shares in orderbook at ${sellPrice}¢`);
            } else {
                alert(`✅ Sell order placed!\n\n` +
                      `${position.shares} shares at ${sellPrice}¢\n` +
                      `Waiting in orderbook for a buyer`);
            }
            
            const account = await Auth.getCurrentAccount();
            Auth.updateBalance(account.balance);
            await Auth.updatePositions();
            if (typeof Markets !== 'undefined') {
                await Markets.render();
            }
        } else {
            alert(`❌ Order failed: ${result.error}`);
        }
    },

    closeModal() {
        document.getElementById('tradeModal').classList.remove('active');
        document.getElementById('createMarketModal').classList.remove('active');
        this.currentTrade = null;
        this.estimatedPrice = null;
    }
};