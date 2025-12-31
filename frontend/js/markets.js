// Markets Manager - v4 with Orderbook Support - Async Version
const Markets = {
    timerInterval: null,
    currentView: 'list',
    currentMarketId: null,
    searchQuery: '',
    statusFilter: 'all',

    async render() {
        if (this.currentView === 'list') {
            await this.renderList();
        } else if (this.currentView === 'positions') {
            await this.renderPositions();
        } else {
            await this.renderDetail(this.currentMarketId);
        }
    },

    async renderPositions() {
        const account = await Auth.getCurrentAccount();
        if (!account) return;

        const markets = await Storage.getMarkets();
        const positions = account.positions || [];

        const marketsDiv = document.getElementById('markets');

        let html = '<div class="positions">';
        html += '<div class="positions-title">📊 My Active Positions</div>';

        if (positions.length === 0) {
            html += '<div style="text-align: center; padding: 60px 20px; color: #6b7280;">';
            html += '<div style="font-size: 48px; margin-bottom: 16px;">📭</div>';
            html += '<div style="font-size: 18px; font-weight: 600; margin-bottom: 8px;">No active positions</div>';
            html += '<div style="font-size: 14px;">Start trading to see your positions here!</div>';
            html += '</div>';
        } else {
            positions.forEach(pos => {
                const market = markets.find(m => m.id === pos.marketId);
                if (!market) return;

                const option = market.options.find(o => o.name === pos.option);
                if (!option) return;

                const currentPrice = pos.side === 'yes' ? option.yesPrice : option.noPrice;
                const purchaseValue = (pos.shares * pos.price / 100);
                const currentValue = (pos.shares * currentPrice / 100);
                const unrealizedPnL = currentValue - purchaseValue;
                const pnlPercent = ((unrealizedPnL / purchaseValue) * 100).toFixed(2);

                const isProfit = unrealizedPnL >= 0;
                const pnlClass = isProfit ? 'profit' : 'loss';

                html += `
                    <div class="position-item" onclick="Markets.showDetail(${pos.marketId})">
                        <div class="position-header">
                            <div>
                                <div class="position-market">${market.title}</div>
                                <div class="position-option">
                                    ${pos.option} · ${pos.side.toUpperCase()} · ${pos.shares} shares @ ${pos.price}¢
                                </div>
                            </div>
                            <div class="position-pnl ${pnlClass}">
                                ${isProfit ? '+' : ''}${unrealizedPnL.toFixed(2)}
                                <div style="font-size: 12px; font-weight: 600;">
                                    ${isProfit ? '+' : ''}${pnlPercent}%
                                </div>
                            </div>
                        </div>
                        <div class="position-details">
                            💰 Cost: ${purchaseValue.toFixed(2)} · 
                            📈 Current: ${currentValue.toFixed(2)} · 
                            💵 Price: ${currentPrice}¢
                        </div>
                    </div>
                `;
            });
        }

        html += '</div>';
        marketsDiv.innerHTML = html;
    },

    async renderList() {
        const markets = await Storage.getMarkets();
        
        // Sort markets by ID descending (most recent first)
        let sortedMarkets = [...markets].sort((a, b) => b.id - a.id);
        
        // Apply search filter if exists
        const searchQuery = this.searchQuery || '';
        if (searchQuery.trim()) {
            const query = searchQuery.toLowerCase();
            sortedMarkets = sortedMarkets.filter(market => {
                // Search in title
                if (market.title.toLowerCase().includes(query)) return true;
                
                // Search in description
                if (market.description && market.description.toLowerCase().includes(query)) return true;
                
                // Search in option names
                if (market.options && market.options.some(opt => opt.name.toLowerCase().includes(query))) return true;
                
                return false;
            });
        }
        
        // Apply status filter
        if (this.statusFilter !== 'all') {
            sortedMarkets = sortedMarkets.filter(market => {
                const isExpired = market.endTime && Date.now() > market.endTime;
                const status = market.resolved ? 'resolved' : (isExpired ? 'expired' : 'active');
                
                if (this.statusFilter === 'active') {
                    return status === 'active';
                } else if (this.statusFilter === 'resolved') {
                    return status === 'resolved';
                } else if (this.statusFilter === 'expired') {
                    return status === 'expired';
                }
                return true;
            });
        }
        
        const marketsDiv = document.getElementById('markets');
        
        let html = '<div class="markets-list-container">';
        
        if (sortedMarkets.length === 0) {
            html += '<div style="text-align: center; padding: 60px 20px; color: #6b7280;">';
            html += '<div style="font-size: 48px; margin-bottom: 16px;">🔍</div>';
            html += '<div style="font-size: 18px; font-weight: 600; margin-bottom: 8px;">No markets found</div>';
            html += '<div style="font-size: 14px;">Try adjusting your search or filters</div>';
            html += '</div>';
            html += '</div>';
            marketsDiv.innerHTML = html;
            return;
        }
        
        sortedMarkets.forEach(market => {
            const isExpired = market.endTime && Date.now() > market.endTime;
            const status = market.resolved ? 'resolved' : (isExpired ? 'expired' : 'active');
            const statusText = market.resolved ? '✓ Resolved' : (isExpired ? '⏰ Expired' : '🟢 Active');
            
            let timeInfo = '';
            if (market.endTime && !market.resolved) {
                timeInfo = `<span class="market-time">⏰ ${this.getTimeLeft(market.endTime)}</span>`;
            }
            
            let preview = '';
            if (market.type === 'binary') {
                const opt = market.options[0];
                preview = `
                    <div class="market-list-preview">
                        <div class="preview-price" style="flex: 1;">
                            <span class="preview-label">YES</span>
                            <span class="preview-value price-yes">${opt.yesPrice}¢</span>
                        </div>
                        <div style="border-right: 2px solid #e5e7eb;"></div>
                        <div class="preview-price" style="flex: 1;">
                            <span class="preview-label">NO</span>
                            <span class="preview-value price-no">${opt.noPrice}¢</span>
                        </div>
                    </div>
                `;
            } else {
                preview = '<div class="market-list-preview" style="flex-direction: column; gap: 6px;">';
                market.options.slice(0, 3).forEach(opt => {
                    preview += `
                        <div class="preview-option">
                            <span class="preview-option-name">${opt.name}</span>
                            <span class="preview-option-price">${opt.yesPrice}¢</span>
                        </div>
                    `;
                });
                if (market.options.length > 3) {
                    preview += `<div style="text-align: center; font-size: 11px; color: #9ca3af; font-weight: 600;">+${market.options.length - 3} more</div>`;
                }
                preview += '</div>';
            }
            
            const commentCount = (market.comments || []).length;
            
            html += `
                <div class="market-list-item" onclick="Markets.showDetail(${market.id})">
                    <div class="market-list-header">
                        <div class="market-list-title">${market.title}</div>
                        <span class="status-badge status-${status}">${statusText}</span>
                    </div>
                    <div class="market-list-meta">
                        <span class="market-type-badge">${market.type === 'binary' ? '📊 Binary' : '🎲 Multiple'}</span>
                        ${timeInfo}
                        <span class="market-volume">💰 $${((market.totalVolume || 0)).toFixed(0)}</span>
                        <span class="market-volume">💬 ${commentCount}</span>
                    </div>
                    ${preview}
                    <div class="market-list-arrow">→</div>
                </div>
            `;
        });
        
        html += '</div>';
        marketsDiv.innerHTML = html;
        
        this.startTimers(sortedMarkets);
    },

    async showDetail(marketId) {
        this.currentView = 'detail';
        this.currentMarketId = marketId;
        
        // Only seed if NOT already seeded
        const markets = await Storage.getMarkets();
        const market = markets.find(m => m.id === marketId);
        if (market && typeof Orderbook !== 'undefined') {
            let needsSave = false;
            for (const option of market.options) {
                // Only seed if never seeded before
                if (!option.wasSeeded) {
                    await Orderbook.seedMarket(marketId, option.name, option.yesPrice, 10000);
                    option.wasSeeded = true;
                    needsSave = true;
                }
            }
            
            // Save only if we seeded something
            if (needsSave) {
                await Storage.saveMarkets(markets);
            }
        }
        
        await this.renderDetail(marketId);
    },

    async showList() {
        this.currentView = 'list';
        await this.render();
    },

    async showPositions() {
        this.currentView = 'positions';
        await this.render();
    },

    async handleSearch(query) {
        this.searchQuery = query;
        await this.renderList();
    },

    async clearSearch() {
        this.searchQuery = '';
        document.getElementById('marketSearch').value = '';
        await this.renderList();
    },

    async setStatusFilter(status) {
        this.statusFilter = status;
        
        // Update button styles
        document.querySelectorAll('.status-filter-btn').forEach(btn => {
            btn.classList.remove('active');
        });
        event.target.classList.add('active');
        
        await this.renderList();
    },

    async renderDetail(marketId) {
        const markets = await Storage.getMarkets();
        const market = markets.find(m => m.id === marketId);
        if (!market) return;

        const marketsDiv = document.getElementById('markets');
        const account = await Auth.getCurrentAccount();
        const isAdmin = account && account.isAdmin;
        const isExpired = market.endTime && Date.now() > market.endTime;

        let timerHtml = '';
        if (market.endTime && !market.resolved) {
            timerHtml = `<div class="detail-timer ${isExpired ? 'expired' : ''}" id="timer-${market.id}">
                ${isExpired ? '⏰ EXPIRED' : '⏰ ' + this.getTimeLeft(market.endTime)}
            </div>`;
        }

        let statusHtml = '';
        if (market.resolved) {
            statusHtml = `
                <div class="detail-status resolved">
                    ✓ MARKET RESOLVED: ${market.winningOption} wins!
                    ${market.payouts && market.payouts.length > 0 ? `<br><span style="font-size: 13px; font-weight: 600;">💰 ${market.payouts.length} winner(s) paid</span>` : ''}
                </div>
            `;
        }

        // Render orderbook section for each option
        let orderbookHtml = '';
        if (typeof Orderbook !== 'undefined' && !market.resolved && !isExpired) {
            orderbookHtml = '<div class="orderbook-section"><div class="section-title">📊 Order Book</div>';
            
            for (const option of market.options) {
                const book = await Orderbook.getOrderbook(market.id, option.name);
                if (book && book.yesBids && book.yesAsks && book.noBids && book.noAsks) {
                    const yesSpread = book.yesSpread !== null ? `${book.yesSpread}¢` : 'N/A';
                    const noSpread = book.noSpread !== null ? `${book.noSpread}¢` : 'N/A';
                    
                    orderbookHtml += `
                        <div class="orderbook-container" style="margin-bottom: 20px;">
                            <div class="orderbook-header">
                                <div style="font-weight: 700; font-size: 15px;">${option.name}</div>
                            </div>
                            
                            <!-- YES Orderbook -->
                            <div style="margin-bottom: 20px;">
                                <div style="font-weight: 600; font-size: 14px; margin-bottom: 8px; color: #10b981;">YES Market (Spread: ${yesSpread})</div>
                                <div class="orderbook-grid">
                                    <div class="orderbook-side bids">
                                        <div class="orderbook-side-title">
                                            <span>BIDS (Buy YES)</span>
                                            <span>${book.yesBids.length} orders</span>
                                        </div>
                                        ${book.yesBids.length > 0 ? book.yesBids.slice(0, 5).map(level => `
                                            <div class="orderbook-level">
                                                <span class="orderbook-price">${level.price}¢</span>
                                                <span class="orderbook-shares">${level.shares} shares</span>
                                            </div>
                                        `).join('') : '<div class="orderbook-empty">No bids</div>'}
                                    </div>
                                    <div class="orderbook-side asks">
                                        <div class="orderbook-side-title">
                                            <span>ASKS (Sell YES)</span>
                                            <span>${book.yesAsks.length} orders</span>
                                        </div>
                                        ${book.yesAsks.length > 0 ? book.yesAsks.slice(0, 5).map(level => `
                                            <div class="orderbook-level">
                                                <span class="orderbook-price">${level.price}¢</span>
                                                <span class="orderbook-shares">${level.shares} shares</span>
                                            </div>
                                        `).join('') : '<div class="orderbook-empty">No asks</div>'}
                                    </div>
                                </div>
                            </div>
                            
                            <!-- NO Orderbook -->
                            <div>
                                <div style="font-weight: 600; font-size: 14px; margin-bottom: 8px; color: #ef4444;">NO Market (Spread: ${noSpread})</div>
                                <div class="orderbook-grid">
                                    <div class="orderbook-side bids">
                                        <div class="orderbook-side-title">
                                            <span>BIDS (Buy NO)</span>
                                            <span>${book.noBids.length} orders</span>
                                        </div>
                                        ${book.noBids.length > 0 ? book.noBids.slice(0, 5).map(level => `
                                            <div class="orderbook-level">
                                                <span class="orderbook-price">${level.price}¢</span>
                                                <span class="orderbook-shares">${level.shares} shares</span>
                                            </div>
                                        `).join('') : '<div class="orderbook-empty">No bids</div>'}
                                    </div>
                                    <div class="orderbook-side asks">
                                        <div class="orderbook-side-title">
                                            <span>ASKS (Sell NO)</span>
                                            <span>${book.noAsks.length} orders</span>
                                        </div>
                                        ${book.noAsks.length > 0 ? book.noAsks.slice(0, 5).map(level => `
                                            <div class="orderbook-level">
                                                <span class="orderbook-price">${level.price}¢</span>
                                                <span class="orderbook-shares">${level.shares} shares</span>
                                            </div>
                                        `).join('') : '<div class="orderbook-empty">No asks</div>'}
                                    </div>
                                </div>
                            </div>
                        </div>
                    `;
                }
            }
            
            orderbookHtml += '</div>';
        }

        let optionsHtml = '';
        market.options.forEach(option => {
            const disableButtons = isExpired || market.resolved;
            
            optionsHtml += `
                <div class="option-detail-card">
                    <div class="option-detail-header">
                        <div class="option-detail-name">${option.name}</div>
                        <div class="option-detail-prices">
                            <div class="price-box price-box-yes">
                                <span class="price-box-label">YES</span>
                                <span class="price-box-value">${option.yesPrice}¢</span>
                            </div>
                            <div class="price-box price-box-no">
                                <span class="price-box-label">NO</span>
                                <span class="price-box-value">${option.noPrice}¢</span>
                            </div>
                        </div>
                    </div>
                    <div class="option-actions">
                        <button class="trade-btn trade-btn-yes" 
                                onclick="Trading.openTradeModal(${market.id}, '${option.name}', 'yes')"
                                ${disableButtons ? 'disabled' : ''}>
                            💰 Buy YES
                        </button>
                        <button class="trade-btn trade-btn-no" 
                                onclick="Trading.openTradeModal(${market.id}, '${option.name}', 'no')"
                                ${disableButtons ? 'disabled' : ''}>
                            💰 Buy NO
                        </button>
                    </div>
                    <div class="option-stats">
                        📊 Volume: $${(option.volume / 100).toFixed(2)}
                    </div>
                </div>
            `;
        });

        let adminButtons = '';
        if (isAdmin) {
            if (!market.resolved) {
                adminButtons += `
                    <button class="action-btn action-btn-resolve" onclick="Markets.showResolveModal(${market.id})">
                        ✓ Resolve Market
                    </button>
                `;
            }
            adminButtons += `
                <button class="action-btn action-btn-resolve" onclick="App.deleteMarket(${market.id})" 
                        style="background: linear-gradient(135deg, #ef4444 0%, #dc2626 100%); box-shadow: 0 4px 16px rgba(239, 68, 68, 0.4);">
                    🗑️ Delete Market
                </button>
            `;
        }

        let commentsHtml = this.renderComments(market);

        marketsDiv.innerHTML = `
            <div class="market-detail-container">
                <button class="back-btn" onclick="Markets.showList()">← Back to Markets</button>
                
                <div class="market-detail-card">
                    <div class="detail-header">
                        <div style="flex: 1;">
                            <div class="detail-title">${market.title}</div>
                            <div class="detail-description">${market.description}</div>
                        </div>
                        ${timerHtml}
                    </div>

                    ${statusHtml}

                    <div class="chart-section">
                        <div class="section-title">📈 Price History</div>
                        <div class="detail-chart-container">
                            <canvas id="chart-${market.id}"></canvas>
                        </div>
                    </div>

                    ${orderbookHtml}

                    <div class="options-section">
                        <div class="section-title">🎯 Trading Options</div>
                        <div class="options-grid">
                            ${optionsHtml}
                        </div>
                    </div>

                    ${adminButtons}

                    ${commentsHtml}
                </div>
            </div>
        `;

        setTimeout(() => ChartManager.renderChart(market), 0);
        this.startTimers([market]);

        // Add char counter for comment
        const textarea = document.getElementById(`commentInput-${market.id}`);
        if (textarea) {
            textarea.addEventListener('input', (e) => {
                document.getElementById(`charCount-${market.id}`).textContent = `${e.target.value.length}/500`;
            });
        }
    },

    renderComments(market) {
        const comments = market.comments || [];
        const account = Auth.currentAccount;
        const profilePic = account?.profilePicture || '👤';

        let commentsListHtml = '';
        if (comments.length === 0) {
            commentsListHtml = '<p style="color: #9ca3af; text-align: center; padding: 20px; font-size: 14px;">No comments yet. Be the first!</p>';
        } else {
            comments.slice().reverse().forEach(comment => {
                const timeAgo = this.getTimeAgo(comment.timestamp);
                
                commentsListHtml += `
                    <div class="comment-item">
                        <div class="comment-header">
                            <div style="display: flex; align-items: center; gap: 8px;">
                                <span style="font-size: 20px;">${comment.profilePicture}</span>
                                <span class="comment-author">${comment.username}</span>
                            </div>
                            <span class="comment-time">${timeAgo}</span>
                        </div>
                        <div class="comment-text">${this.escapeHtml(comment.text)}</div>
                    </div>
                `;
            });
        }

        return `
            <div class="comments-section">
                <div class="section-title">💬 Discussion (${comments.length})</div>
                
                <div class="comment-input-box">
                    <div style="display: flex; gap: 12px; align-items: start;">
                        <div style="font-size: 32px;">${profilePic}</div>
                        <textarea id="commentInput-${market.id}" 
                                  placeholder="Share your thoughts..." 
                                  style="flex: 1; padding: 12px; border: 2px solid #e5e7eb; border-radius: 10px; font-family: inherit; font-size: 14px; min-height: 80px; resize: vertical;"
                                  maxlength="500"></textarea>
                    </div>
                    <div style="display: flex; justify-content: space-between; align-items: center; margin-top: 8px;">
                        <span style="font-size: 12px; color: #9ca3af;" id="charCount-${market.id}">0/500</span>
                        <button onclick="Markets.postComment(${market.id})" 
                                style="padding: 10px 20px; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: white; border: none; border-radius: 8px; font-weight: 600; cursor: pointer; font-size: 14px;">
                            💬 Post Comment
                        </button>
                    </div>
                </div>

                <div class="comments-list">
                    ${commentsListHtml}
                </div>
            </div>
        `;
    },

    async postComment(marketId) {
        const textarea = document.getElementById(`commentInput-${marketId}`);
        const text = textarea.value.trim();

        if (!text) {
            alert('❌ Please enter a comment');
            return;
        }

        if (text.length > 500) {
            alert('❌ Comment too long (max 500 chars)');
            return;
        }

        const success = await Storage.addComment(marketId, Auth.currentUser, text);
        
        if (success) {
            textarea.value = '';
            await this.renderDetail(marketId);
        } else {
            alert('❌ Failed to post comment');
        }
    },

    escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    },

    getTimeAgo(timestamp) {
        const seconds = Math.floor((Date.now() - timestamp) / 1000);
        
        if (seconds < 60) return 'just now';
        const minutes = Math.floor(seconds / 60);
        if (minutes < 60) return `${minutes}m ago`;
        const hours = Math.floor(minutes / 60);
        if (hours < 24) return `${hours}h ago`;
        const days = Math.floor(hours / 24);
        if (days < 30) return `${days}d ago`;
        const months = Math.floor(days / 30);
        return `${months}mo ago`;
    },

    startTimers(markets) {
        if (this.timerInterval) clearInterval(this.timerInterval);

        this.timerInterval = setInterval(() => {
            markets.forEach(market => {
                if (market.endTime && !market.resolved) {
                    const timerEl = document.getElementById(`timer-${market.id}`);
                    if (timerEl) {
                        const isExpired = Date.now() > market.endTime;
                        if (isExpired) {
                            timerEl.textContent = '⏰ EXPIRED';
                            timerEl.classList.add('expired');
                        } else {
                            const prefix = this.currentView === 'detail' ? '⏰ ' : '';
                            timerEl.textContent = prefix + this.getTimeLeft(market.endTime);
                        }
                    }
                }
            });
        }, 1000);
    },

    getTimeLeft(endTime) {
        const diff = endTime - Date.now();
        if (diff <= 0) return 'EXPIRED';

        const days = Math.floor(diff / (1000 * 60 * 60 * 24));
        const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
        const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
        const seconds = Math.floor((diff % (1000 * 60)) / 1000);

        if (days > 0) return `${days}d ${hours}h`;
        if (hours > 0) return `${hours}h ${minutes}m`;
        if (minutes > 0) return `${minutes}m ${seconds}s`;
        return `${seconds}s`;
    },

    async showResolveModal(marketId) {
        const markets = await Storage.getMarkets();
        const market = markets.find(m => m.id === marketId);
        if (!market) return;

        // Cancel all open orders before resolving
        if (typeof Orderbook !== 'undefined') {
            for (const option of market.options) {
                if (option.orderbook) {
                    const allOrders = [
                        ...(option.orderbook.yesBids || []),
                        ...(option.orderbook.yesAsks || []),
                        ...(option.orderbook.noBids || []),
                        ...(option.orderbook.noAsks || [])
                    ];
                    
                    for (const order of allOrders) {
                        if (!order.isSeed && order.username) {
                            await Orderbook.cancelOrder(order.id, order.username);
                        }
                    }
                }
            }
        }

        let optionsHtml = '';
        market.options.forEach(option => {
            optionsHtml += `
                <button class="modal-btn modal-btn-secondary" 
                        style="margin-bottom: 10px; font-size: 15px; font-weight: 700;"
                        onclick="Markets.resolveMarket(${marketId}, '${option.name}')">
                    ✓ ${option.name}
                </button>
            `;
        });

        const modal = document.getElementById('tradeModal');
        document.getElementById('modalTitle').textContent = '✓ Resolve Market';
        document.getElementById('modalBody').innerHTML = `
            <div style="background: linear-gradient(135deg, #ede9fe 0%, #ddd6fe 100%); padding: 20px; border-radius: 12px; margin-bottom: 20px; border: 2px solid #c4b5fd;">
                <div style="font-size: 18px; font-weight: 700; color: #5b21b6; margin-bottom: 8px;">
                    ${market.title}
                </div>
                <div style="font-size: 13px; color: #6b7280;">
                    Select winner. YES positions paid $1/share minus 5% fee.
                </div>
            </div>

            <div style="background: #fef3c7; padding: 16px; border-radius: 10px; margin-bottom: 20px; border: 2px solid #fbbf24;">
                <div style="font-size: 13px; color: #78350f;">
                    <strong>⚠️ Warning:</strong> All open orders will be cancelled. Cannot be undone!
                </div>
            </div>

            <div style="margin-bottom: 12px;">
                <div style="font-size: 14px; font-weight: 700; color: #374151; margin-bottom: 12px;">
                    Select Winning Option:
                </div>
                ${optionsHtml}
            </div>
        `;
        document.getElementById('confirmTradeBtn').style.display = 'none';
        document.getElementById('cancelTradeBtn').textContent = 'Cancel';
        modal.classList.add('active');
    },

    async resolveMarket(marketId, winningOption) {
        if (!confirm(`⚠️ Resolve with "${winningOption}"?\n\nAll open orders will be cancelled.\nCannot be undone.`)) return;

        const markets = await Storage.getMarkets();
        const market = markets.find(m => m.id === marketId);
        if (!market || market.resolved) return;

        market.resolved = true;
        market.winningOption = winningOption;
        market.resolvedAt = Date.now();
        market.payouts = [];

        const accounts = await Storage.getAccounts();
        let totalPayout = 0;
        let winnersCount = 0;

        for (const username of Object.keys(accounts)) {
            const account = accounts[username];
            
            // Find all positions for this market
            const marketPositions = account.positions.filter(pos => pos.marketId === marketId);

            for (const pos of marketPositions) {
                let shouldPayout = false;
                
                // Payout if:
                // 1. YES position on winning option
                // 2. NO position on any losing option
                if (pos.option === winningOption && pos.side === 'yes') {
                    shouldPayout = true;
                } else if (pos.option !== winningOption && pos.side === 'no') {
                    shouldPayout = true;
                }

                if (shouldPayout) {
                    const grossPayout = pos.shares;
                    const fee = grossPayout * 0.05;
                    const netPayout = grossPayout - fee;
                    const originalCost = (pos.shares * pos.price / 100) * 1.05;
                    const profit = netPayout - originalCost;
                    
                    account.balance += netPayout;
                    totalPayout += netPayout;
                    winnersCount++;

                    market.payouts.push({
                        username: username,
                        option: pos.option,
                        side: pos.side,
                        shares: pos.shares,
                        purchasePrice: pos.price,
                        payout: netPayout,
                        profit: profit,
                        timestamp: Date.now()
                    });

                    await Storage.addTransaction(username, {
                        type: 'payout',
                        marketId: marketId,
                        marketTitle: market.title,
                        option: pos.option,
                        side: pos.side,
                        shares: pos.shares,
                        purchasePrice: pos.price,
                        amount: netPayout,
                        profit: profit,
                        timestamp: Date.now()
                    });
                }
            }

            account.positions = account.positions.filter(p => p.marketId !== marketId);
            await Storage.saveAccount(username, account);
        }

        await Storage.saveMarkets(markets);
        document.getElementById('tradeModal').classList.remove('active');
        
        let message = `✅ Market resolved!\n\n🏆 ${winningOption}\n`;
        message += winnersCount > 0 ? `💰 ${winnersCount} winners\n💵 ${totalPayout.toFixed(2)}` : `💸 No winners`;
        
        alert(message);
        await Auth.showApp();
    },

    async getNextId() {
        const markets = await Storage.getMarkets();
        return markets.length > 0 ? Math.max(...markets.map(m => m.id)) + 1 : 1;
    }
};
