// Orderbook Manager - Central Limit Order Book System with YES/NO Separation - ASYNC
const Orderbook = {
    // Initialize market with seed liquidity for BOTH YES and NO
    async seedMarket(marketId, option, initialPrice, totalShares = 10000) {
        const markets = await Storage.getMarkets();
        const market = markets.find(m => m.id === marketId);
        if (!market) return false;

        const optionData = market.options.find(o => o.name === option);
        if (!optionData) return false;

        // Always initialize/reset orderbook with SEPARATE YES and NO books
        optionData.orderbook = {
            yesBids: [],
            yesAsks: [],
            noBids: [],
            noAsks: [],
            seedShares: totalShares,
            sharesAvailable: totalShares
        };

        const marketMaker = 'MARKET_MAKER';
        const sharesPerLevel = 1000;

        // Seed YES ASK orders (selling YES shares)
        for (let i = 0; i < 10; i++) {
            const price = Math.min(99, initialPrice + i * 2);
            optionData.orderbook.yesAsks.push({
                id: `seed_yes_ask_${marketId}_${option}_${i}`,
                marketId: marketId,
                option: option,
                side: 'yes',
                shares: sharesPerLevel,
                price: price,
                remainingShares: sharesPerLevel,
                username: marketMaker,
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
            optionData.orderbook.noAsks.push({
                id: `seed_no_ask_${marketId}_${option}_${i}`,
                marketId: marketId,
                option: option,
                side: 'no',
                shares: sharesPerLevel,
                price: price,
                remainingShares: sharesPerLevel,
                username: marketMaker,
                timestamp: Date.now(),
                reservedFunds: 0,
                status: 'open',
                isSeed: true,
                isSellOrder: true
            });
        }

        // Sort orderbooks
        optionData.orderbook.yesAsks.sort((a, b) => a.price - b.price);
        optionData.orderbook.noAsks.sort((a, b) => a.price - b.price);

        await Storage.saveMarkets(markets);
        return true;
    },

    // Place a limit order (buy or sell, YES or NO)
    async placeLimitOrder(marketId, option, side, shares, limitPrice, username, isSellOrder = false) {
        const markets = await Storage.getMarkets();
        const market = markets.find(m => m.id === marketId);
        if (!market) return { success: false, error: 'Market not found' };

        const optionData = market.options.find(o => o.name === option);
        if (!optionData) return { success: false, error: 'Option not found' };

        const account = await Storage.getAccount(username);
        if (!account) return { success: false, error: 'Account not found' };

        // Initialize orderbook if it doesn't exist
        if (!optionData.orderbook) {
            optionData.orderbook = {
                yesBids: [],
                yesAsks: [],
                noBids: [],
                noAsks: [],
                seedShares: 0,
                sharesAvailable: 0
            };
        }

        // Validate price
        if (limitPrice < 1 || limitPrice > 99) {
            return { success: false, error: 'Price must be between 1¢ and 99¢' };
        }

        // Determine if this is a buy or sell order
        let requiredFunds = 0;
        let requiredShares = 0;

        if (isSellOrder) {
            const userPositions = account.positions.filter(p => 
                p.marketId === marketId && 
                p.option === option && 
                p.side === side
            );
            
            const totalOwnedShares = userPositions.reduce((sum, p) => sum + p.shares, 0);
            
            if (totalOwnedShares < shares) {
                return { success: false, error: `Only ${totalOwnedShares} shares available to sell` };
            }
            
            requiredShares = shares;
        } else {
            const cost = (shares * limitPrice) / 100;
            const fee = cost * 0.05;
            requiredFunds = cost + fee;

            if (requiredFunds > account.balance) {
                return { success: false, error: 'Insufficient balance' };
            }

            account.balance -= requiredFunds;
        }

        // Create order
        const order = {
            id: Date.now() + Math.random(),
            marketId: marketId,
            option: option,
            side: side,
            shares: shares,
            price: limitPrice,
            remainingShares: shares,
            username: username,
            timestamp: Date.now(),
            reservedFunds: requiredFunds,
            reservedShares: requiredShares,
            status: 'open',
            isSellOrder: isSellOrder
        };

        // Try to match order immediately
        const matchResult = await this.matchOrder(market, optionData, order, account);

        // If order not fully filled, add to orderbook
        if (order.remainingShares > 0) {
            if (side === 'yes') {
                if (isSellOrder) {
                    optionData.orderbook.yesAsks.push(order);
                    optionData.orderbook.yesAsks.sort((a, b) => a.price - b.price);
                } else {
                    optionData.orderbook.yesBids.push(order);
                    optionData.orderbook.yesBids.sort((a, b) => b.price - a.price);
                }
            } else {
                if (isSellOrder) {
                    optionData.orderbook.noAsks.push(order);
                    optionData.orderbook.noAsks.sort((a, b) => a.price - b.price);
                } else {
                    optionData.orderbook.noBids.push(order);
                    optionData.orderbook.noBids.sort((a, b) => b.price - a.price);
                }
            }

            if (!account.openOrders) account.openOrders = [];
            account.openOrders.push(order);
        }

        // Save updates
        await Storage.saveAccount(username, account);
        await Storage.saveMarkets(markets);

        return {
            success: true,
            order: order,
            filled: matchResult.filled,
            avgPrice: matchResult.avgPrice,
            totalCost: matchResult.totalCost
        };
    },

    // Match an order against the orderbook
    async matchOrder(market, optionData, order, account) {
        const orderbook = optionData.orderbook;
        let filled = 0;
        let totalCost = 0;
        let trades = [];

        let matchAgainst;
        if (order.side === 'yes') {
            matchAgainst = order.isSellOrder ? orderbook.yesBids : orderbook.yesAsks;
        } else {
            matchAgainst = order.isSellOrder ? orderbook.noBids : orderbook.noAsks;
        }

        while (order.remainingShares > 0 && matchAgainst.length > 0) {
            const bestOrder = matchAgainst[0];

            const canMatch = order.isSellOrder
                ? order.price <= bestOrder.price
                : order.price >= bestOrder.price;

            if (!canMatch) break;

            const fillQty = Math.min(order.remainingShares, bestOrder.remainingShares);
            const fillPrice = bestOrder.price;

            const tradeCost = (fillQty * fillPrice) / 100;
            const tradeFee = tradeCost * 0.05;
            const totalTradeCost = tradeCost + tradeFee;

            // Handle maker (existing order)
            if (!bestOrder.isSeed) {
                const makerAccount = await Storage.getAccount(bestOrder.username);
                if (makerAccount) {
                    if (bestOrder.isSellOrder) {
                        makerAccount.balance += tradeCost - tradeFee;
                        this.removeSharesFromPosition(makerAccount, market.id, order.option, order.side, fillQty);
                    } else {
                        makerAccount.positions.push({
                            marketId: market.id,
                            option: order.option,
                            side: bestOrder.side,
                            price: fillPrice,
                            shares: fillQty,
                            timestamp: Date.now(),
                            feePaid: tradeFee
                        });
                    }

                    await Storage.addTransaction(bestOrder.username, {
                        type: 'order_fill',
                        marketId: market.id,
                        marketTitle: market.title,
                        option: order.option,
                        side: bestOrder.side,
                        shares: fillQty,
                        price: fillPrice,
                        amount: bestOrder.isSellOrder ? (tradeCost - tradeFee) : -totalTradeCost,
                        fee: tradeFee,
                        timestamp: Date.now(),
                        role: 'maker'
                    });

                    await Storage.saveAccount(bestOrder.username, makerAccount);
                }
            }

            // Handle taker (new order)
            if (order.isSellOrder) {
                account.balance += tradeCost - tradeFee;
                this.removeSharesFromPosition(account, market.id, order.option, order.side, fillQty);
            } else {
                account.positions.push({
                    marketId: market.id,
                    option: order.option,
                    side: order.side,
                    price: fillPrice,
                    shares: fillQty,
                    timestamp: Date.now(),
                    feePaid: tradeFee
                });
            }

            await Storage.addTransaction(order.username, {
                type: 'order_fill',
                marketId: market.id,
                marketTitle: market.title,
                option: order.option,
                side: order.side,
                shares: fillQty,
                price: fillPrice,
                amount: order.isSellOrder ? (tradeCost - tradeFee) : -totalTradeCost,
                fee: tradeFee,
                timestamp: Date.now(),
                role: 'taker'
            });

            order.remainingShares -= fillQty;
            bestOrder.remainingShares -= fillQty;

            filled += fillQty;
            totalCost += order.isSellOrder ? -(tradeCost - tradeFee) : totalTradeCost;

            trades.push({
                price: fillPrice,
                quantity: fillQty,
                timestamp: Date.now()
            });

            if (bestOrder.remainingShares === 0) {
                matchAgainst.shift();
                
                if (!bestOrder.isSeed) {
                    const makerAccount = await Storage.getAccount(bestOrder.username);
                    if (makerAccount && makerAccount.openOrders) {
                        makerAccount.openOrders = makerAccount.openOrders.filter(o => o.id !== bestOrder.id);
                        await Storage.saveAccount(bestOrder.username, makerAccount);
                    }
                }
            }
        }

        // Return unused funds
        if (order.remainingShares > 0 && filled > 0) {
            if (!order.isSellOrder) {
                const unusedFunds = order.reservedFunds - Math.abs(totalCost);
                account.balance += unusedFunds;
                order.reservedFunds = Math.abs(totalCost);
            }
        } else if (order.remainingShares === 0) {
            if (!order.isSellOrder) {
                const unusedFunds = order.reservedFunds - Math.abs(totalCost);
                account.balance += unusedFunds;
            }
        }

        // Update market stats
        if (filled > 0) {
            market.totalVolume = (market.totalVolume || 0) + Math.abs(totalCost);
            optionData.volume += filled * (trades[trades.length - 1].price);
            
            const lastTrade = trades[trades.length - 1];
            
            if (order.side === 'yes') {
                // If we bought YES shares, YES price should go up
                if (orderbook.yesAsks.length > 0) {
                    // There are still asks, use the best ask price
                    optionData.yesPrice = orderbook.yesAsks[0].price;
                } else {
                    // No more asks, price should be high
                    optionData.yesPrice = Math.min(99, lastTrade.price + 5);
                }
                optionData.noPrice = 100 - optionData.yesPrice;
                optionData.priceHistory.push([Date.now(), optionData.yesPrice]);
            } else {
                // If we bought NO shares, NO price goes up which means YES price goes DOWN
                let newNoPrice;
                if (orderbook.noAsks.length > 0) {
                    // There are still asks, use the best ask price
                    newNoPrice = orderbook.noAsks[0].price;
                } else {
                    // No more asks, price should be high
                    newNoPrice = Math.min(99, lastTrade.price + 5);
                }
                // Update YES price (which is the primary price tracked)
                // If NO = 90, then YES should = 10
                optionData.yesPrice = 100 - newNoPrice;
                optionData.noPrice = newNoPrice;
                optionData.priceHistory.push([Date.now(), optionData.yesPrice]);
            }
            
            if (optionData.priceHistory.length > 100) {
                optionData.priceHistory = optionData.priceHistory.slice(-100);
            }
        }

        const avgPrice = filled > 0 ? Math.abs(totalCost) / filled * 100 : 0;

        return {
            filled: filled,
            avgPrice: avgPrice,
            totalCost: Math.abs(totalCost),
            trades: trades
        };
    },

    removeSharesFromPosition(account, marketId, option, side, sharesToRemove) {
        let remaining = sharesToRemove;
        
        const positions = account.positions.filter(p => 
            p.marketId === marketId && 
            p.option === option && 
            p.side === side
        ).sort((a, b) => a.timestamp - b.timestamp);

        for (let i = 0; i < positions.length && remaining > 0; i++) {
            const pos = positions[i];
            const takeAmount = Math.min(pos.shares, remaining);
            
            pos.shares -= takeAmount;
            remaining -= takeAmount;
            
            if (pos.shares === 0) {
                const idx = account.positions.indexOf(pos);
                if (idx > -1) {
                    account.positions.splice(idx, 1);
                }
            }
        }
    },

    async cancelOrder(orderId, username) {
        const account = await Storage.getAccount(username);
        if (!account || !account.openOrders) {
            return { success: false, error: 'Order not found' };
        }

        const orderIndex = account.openOrders.findIndex(o => o.id === orderId);
        if (orderIndex === -1) {
            return { success: false, error: 'Order not found' };
        }

        const order = account.openOrders[orderIndex];

        const markets = await Storage.getMarkets();
        const market = markets.find(m => m.id === order.marketId);
        if (market) {
            const optionData = market.options.find(o => o.name === order.option);
            if (optionData && optionData.orderbook) {
                let bookArray;
                if (order.side === 'yes') {
                    bookArray = order.isSellOrder ? 'yesAsks' : 'yesBids';
                } else {
                    bookArray = order.isSellOrder ? 'noAsks' : 'noBids';
                }
                optionData.orderbook[bookArray] = optionData.orderbook[bookArray].filter(o => o.id !== orderId);
                await Storage.saveMarkets(markets);
            }
        }

        account.balance += order.reservedFunds;
        account.openOrders.splice(orderIndex, 1);
        await Storage.saveAccount(username, account);

        return { success: true, refund: order.reservedFunds };
    },

    async getOrderbook(marketId, option) {
        const markets = await Storage.getMarkets();
        const market = markets.find(m => m.id === marketId);
        if (!market) return null;

        const optionData = market.options.find(o => o.name === option);
        if (!optionData || !optionData.orderbook) {
            return null;
        }

        const book = optionData.orderbook;

        const yesBids = this.aggregateOrders(book.yesBids || []);
        const yesAsks = this.aggregateOrders(book.yesAsks || []);
        const noBids = this.aggregateOrders(book.noBids || []);
        const noAsks = this.aggregateOrders(book.noAsks || []);

        const yesSpread = yesAsks.length > 0 && yesBids.length > 0 ? yesAsks[0].price - yesBids[0].price : null;
        const noSpread = noAsks.length > 0 && noBids.length > 0 ? noAsks[0].price - noBids[0].price : null;

        return {
            yesBids,
            yesAsks,
            noBids,
            noAsks,
            yesSpread,
            noSpread,
            yesMidPrice: yesAsks.length > 0 && yesBids.length > 0 ? (yesAsks[0].price + yesBids[0].price) / 2 : null,
            noMidPrice: noAsks.length > 0 && noBids.length > 0 ? (noAsks[0].price + noBids[0].price) / 2 : null
        };
    },

    aggregateOrders(orders) {
        const levels = {};
        
        orders.forEach(order => {
            if (!levels[order.price]) {
                levels[order.price] = {
                    price: order.price,
                    shares: 0,
                    orders: 0
                };
            }
            levels[order.price].shares += order.remainingShares;
            levels[order.price].orders += 1;
        });

        return Object.values(levels);
    },

    async getBestBidAsk(marketId, option) {
        const orderbook = await this.getOrderbook(marketId, option);
        if (!orderbook) return null;

        return {
            bestBid: orderbook.yesBids.length > 0 ? orderbook.yesBids[0].price : null,
            bestAsk: orderbook.yesAsks.length > 0 ? orderbook.yesAsks[0].price : null,
            spread: orderbook.yesSpread,
            midPrice: orderbook.yesMidPrice
        };
    },

    async getUserOpenOrders(username) {
        const account = await Storage.getAccount(username);
        return account && account.openOrders ? account.openOrders : [];
    },

    async cleanupExpiredOrders() {
        const markets = await Storage.getMarkets();
        const accounts = await Storage.getAccounts();
        
        for (const market of markets) {
            if (market.resolved || (market.endTime && Date.now() > market.endTime)) {
                for (const option of market.options) {
                    if (option.orderbook) {
                        const allOrders = [
                            ...(option.orderbook.yesBids || []),
                            ...(option.orderbook.yesAsks || []),
                            ...(option.orderbook.noBids || []),
                            ...(option.orderbook.noAsks || [])
                        ];
                        
                        for (const order of allOrders) {
                            if (!order.isSeed) {
                                const account = accounts[order.username];
                                if (account) {
                                    account.balance += order.reservedFunds;
                                    if (account.openOrders) {
                                        account.openOrders = account.openOrders.filter(o => o.id !== order.id);
                                    }
                                    await Storage.saveAccount(order.username, account);
                                }
                            }
                        }
                        
                        option.orderbook = {
                            yesBids: [],
                            yesAsks: [],
                            noBids: [],
                            noAsks: []
                        };
                    }
                }
            }
        }
        
        await Storage.saveMarkets(markets);
    }
};