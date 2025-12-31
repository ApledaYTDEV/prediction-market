// Authentication Manager - v3 with Confetti & Profile Pictures - Async Version
const Auth = {
    currentUser: null,
    currentAccount: null, // Cache the current account

    init() {
        document.querySelectorAll('.tab-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                this.switchTab(e.target.dataset.tab);
            });
        });

        document.getElementById('loginBtn').addEventListener('click', () => this.login());
        document.getElementById('signupBtn').addEventListener('click', () => this.signup());
        document.getElementById('logoutBtn').addEventListener('click', () => this.logout());

        ['loginUsername', 'loginPassword'].forEach(id => {
            document.getElementById(id).addEventListener('keypress', (e) => {
                if (e.key === 'Enter') this.login();
            });
        });

        document.getElementById('signupUsername').addEventListener('keypress', (e) => {
            if (e.key === 'Enter') document.getElementById('signupPassword').focus();
        });

        document.getElementById('signupPassword').addEventListener('keypress', (e) => {
            if (e.key === 'Enter') document.getElementById('signupBalance').focus();
        });

        document.getElementById('signupBalance').addEventListener('keypress', (e) => {
            if (e.key === 'Enter') this.signup();
        });
    },

    switchTab(tab) {
        document.querySelectorAll('.tab-btn').forEach(btn => btn.classList.remove('active'));
        
        // Find and activate the correct tab button
        const targetBtn = document.querySelector(`.tab-btn[data-tab="${tab}"]`);
        if (targetBtn) {
            targetBtn.classList.add('active');
        }

        if (tab === 'login') {
            document.getElementById('loginForm').style.display = 'block';
            document.getElementById('signupForm').style.display = 'none';
        } else {
            document.getElementById('loginForm').style.display = 'none';
            document.getElementById('signupForm').style.display = 'block';
        }
    },

    async login() {
        const username = document.getElementById('loginUsername').value.trim();
        const password = document.getElementById('loginPassword').value;

        if (!username || !password) {
            alert('❌ Please enter username and password');
            return;
        }

        const account = await Storage.getAccount(username);
        if (!account || account.password !== password) {
            alert('❌ Invalid username or password');
            return;
        }

        this.currentUser = username;
        this.currentAccount = account; // Cache the account
        
        // Check for resolved markets since last login
        await this.checkResolvedMarkets(account);
        
        // Update last login
        account.lastLogin = Date.now();
        await Storage.saveAccount(username, account);
        
        await this.showApp();
    },

    async checkResolvedMarkets(account) {
        const markets = await Storage.getMarkets();
        const lastLogin = account.lastLogin || 0;
        
        // Find markets that resolved since last login and user had positions in
        const resolvedSinceLogin = markets.filter(m => 
            m.resolved && 
            m.resolvedAt > lastLogin &&
            m.payouts && 
            m.payouts.some(p => p.username === account.username)
        );

        if (resolvedSinceLogin.length > 0) {
            // Show confetti and results
            setTimeout(() => {
                this.showLoginRewards(resolvedSinceLogin, account.username);
            }, 500);
        }
    },

    showLoginRewards(resolvedMarkets, username) {
        // Create confetti
        this.createConfetti();
        
        let totalProfit = 0;
        let marketsHtml = '';

        resolvedMarkets.forEach(market => {
            const userPayouts = market.payouts.filter(p => p.username === username);
            userPayouts.forEach(payout => {
                totalProfit += payout.profit;
                const profitColor = payout.profit >= 0 ? '#10b981' : '#ef4444';
                const profitSign = payout.profit >= 0 ? '+' : '';
                
                marketsHtml += `
                    <div style="background: ${payout.profit >= 0 ? 'linear-gradient(135deg, #d1fae5 0%, #a7f3d0 100%)' : 'linear-gradient(135deg, #fee2e2 0%, #fecaca 100%)'}; padding: 16px; border-radius: 12px; margin-bottom: 12px; border: 2px solid ${profitColor};">
                        <div style="font-weight: 700; color: #1f2937; margin-bottom: 6px;">${market.title}</div>
                        <div style="font-size: 13px; color: #6b7280; margin-bottom: 8px;">
                            Winner: <strong>${market.winningOption}</strong>
                        </div>
                        <div style="display: flex; justify-content: space-between; align-items: center;">
                            <div style="font-size: 12px; color: #6b7280;">
                                ${payout.shares} shares paid out
                            </div>
                            <div style="font-size: 20px; font-weight: 900; color: ${profitColor};">
                                ${profitSign}$${payout.profit.toFixed(2)}
                            </div>
                        </div>
                    </div>
                `;
            });
        });

        const totalColor = totalProfit >= 0 ? '#10b981' : '#ef4444';
        const totalSign = totalProfit >= 0 ? '+' : '';

        const modal = document.getElementById('tradeModal');
        document.getElementById('modalTitle').textContent = '🎉 Market Results!';
        document.getElementById('modalBody').innerHTML = `
            <div style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); padding: 24px; border-radius: 16px; margin-bottom: 20px; text-align: center; color: white;">
                <div style="font-size: 48px; margin-bottom: 12px;">🎊</div>
                <div style="font-size: 18px; font-weight: 700; margin-bottom: 8px;">
                    Welcome Back!
                </div>
                <div style="font-size: 14px; opacity: 0.9;">
                    ${resolvedMarkets.length} market(s) resolved while you were away
                </div>
            </div>

            ${marketsHtml}

            <div style="background: ${totalProfit >= 0 ? 'linear-gradient(135deg, #10b981 0%, #059669 100%)' : 'linear-gradient(135deg, #ef4444 0%, #dc2626 100%)'}; padding: 20px; border-radius: 12px; text-align: center; color: white;">
                <div style="font-size: 14px; font-weight: 600; margin-bottom: 8px; opacity: 0.9;">
                    Total ${totalProfit >= 0 ? 'Profit' : 'Loss'}
                </div>
                <div style="font-size: 36px; font-weight: 900;">
                    ${totalSign}$${Math.abs(totalProfit).toFixed(2)}
                </div>
            </div>
        `;
        
        document.getElementById('confirmTradeBtn').style.display = 'none';
        document.getElementById('cancelTradeBtn').textContent = '🎉 Awesome!';
        modal.classList.add('active');
    },

    createConfetti() {
        const duration = 3000;
        const animationEnd = Date.now() + duration;

        function randomInRange(min, max) {
            return Math.random() * (max - min) + min;
        }

        const interval = setInterval(function() {
            const timeLeft = animationEnd - Date.now();

            if (timeLeft <= 0) {
                return clearInterval(interval);
            }

            const particleCount = 50 * (timeLeft / duration);

            // Create confetti particles
            for (let i = 0; i < particleCount; i++) {
                const particle = document.createElement('div');
                particle.style.position = 'fixed';
                particle.style.width = '10px';
                particle.style.height = '10px';
                particle.style.backgroundColor = ['#ff0000', '#00ff00', '#0000ff', '#ffff00', '#ff00ff'][Math.floor(Math.random() * 5)];
                particle.style.left = Math.random() * 100 + '%';
                particle.style.top = '-10px';
                particle.style.opacity = '1';
                particle.style.zIndex = '10000';
                particle.style.borderRadius = '50%';
                document.body.appendChild(particle);

                const angle = randomInRange(55, 125) * Math.PI / 180;
                const velocity = randomInRange(15, 30);
                let x = parseFloat(particle.style.left);
                let y = -10;
                let vx = Math.cos(angle) * velocity;
                let vy = Math.sin(angle) * velocity;
                const gravity = 0.5;

                const animate = () => {
                    y += vy;
                    x += vx;
                    vy += gravity;
                    
                    particle.style.left = x + '%';
                    particle.style.top = y + 'px';
                    particle.style.opacity = Math.max(0, 1 - (y / window.innerHeight));

                    if (y < window.innerHeight) {
                        requestAnimationFrame(animate);
                    } else {
                        particle.remove();
                    }
                };
                
                requestAnimationFrame(animate);
            }
        }, 250);
    },

    async signup() {
        const username = document.getElementById('signupUsername').value.trim();
        const password = document.getElementById('signupPassword').value;
        const balance = parseFloat(document.getElementById('signupBalance').value) || 10000;
        const isAdmin = document.getElementById('isAdmin').checked;

        if (!username || !password) {
            alert('❌ Please enter username and password');
            return;
        }

        if (username.length < 3) {
            alert('❌ Username must be at least 3 characters');
            return;
        }

        if (password.length < 4) {
            alert('❌ Password must be at least 4 characters');
            return;
        }

        if (balance < 100 || balance > 10000000) {
            alert('❌ Starting balance must be between $100 and $10,000,000');
            return;
        }

        const accounts = await Storage.getAccounts();
        if (accounts[username]) {
            alert('❌ Username already exists');
            return;
        }

        // Show profile picture selector
        this.showProfilePictureSelector(username, password, balance, isAdmin);
    },

    showProfilePictureSelector(username, password, balance, isAdmin) {
        const pictures = Storage.getProfilePictures();
        let picturesHtml = '<div style="display: grid; grid-template-columns: repeat(8, 1fr); gap: 8px; margin-bottom: 20px;">';
        
        pictures.forEach(pic => {
            picturesHtml += `
                <div onclick="Auth.selectProfilePicture('${pic}')" 
                     style="font-size: 32px; padding: 8px; text-align: center; cursor: pointer; border-radius: 8px; transition: all 0.2s;"
                     onmouseover="this.style.background='#f3f4f6'" 
                     onmouseout="this.style.background='transparent'">
                    ${pic}
                </div>
            `;
        });
        picturesHtml += '</div>';

        const modal = document.getElementById('tradeModal');
        document.getElementById('modalTitle').textContent = '👤 Choose Profile Picture';
        document.getElementById('modalBody').innerHTML = picturesHtml;
        document.getElementById('confirmTradeBtn').style.display = 'none';
        document.getElementById('cancelTradeBtn').textContent = 'Cancel';
        
        // Store signup data temporarily
        this.tempSignupData = { username, password, balance, isAdmin };
        
        modal.classList.add('active');
    },

    async selectProfilePicture(picture) {
        const { username, password, balance, isAdmin } = this.tempSignupData;
        
        const newAccount = {
            username: username,
            password: password,
            balance: balance,
            isAdmin: isAdmin,
            positions: [],
            transactions: [],
            openOrders: [],
            profilePicture: picture,
            lastLogin: null,
            resolvedMarketsSinceLastLogin: []
        };

        await Storage.saveAccount(username, newAccount);
        
        Trading.closeModal();
        alert(`✅ Account created! Welcome, ${username}!`);
        
        // Clear forms
        document.getElementById('signupUsername').value = '';
        document.getElementById('signupPassword').value = '';
        document.getElementById('signupBalance').value = '10000';
        document.getElementById('isAdmin').checked = false;
        
        this.switchTab('login');
        delete this.tempSignupData;
    },

    logout() {
        this.currentUser = null;
        this.currentAccount = null; // Clear cached account
        document.getElementById('loginScreen').style.display = 'block';
        document.getElementById('appScreen').style.display = 'none';
        document.getElementById('loginUsername').value = '';
        document.getElementById('loginPassword').value = '';
        if (typeof ChartManager !== 'undefined') {
            ChartManager.destroyAllCharts();
        }
        
        // Reset markets view
        if (typeof Markets !== 'undefined') {
            Markets.currentView = 'list';
        }
    },

    async showApp() {
        document.getElementById('loginScreen').style.display = 'none';
        document.getElementById('appScreen').style.display = 'block';

        // Refresh cached account
        const account = await Storage.getAccount(this.currentUser);
        this.currentAccount = account;
        
        // Show profile picture and username
        const profilePic = account.profilePicture || '👤';
        document.getElementById('currentUsername').innerHTML = `<span style="font-size: 24px; margin-right: 8px;">${profilePic}</span>${account.username}`;
        document.getElementById('balance').textContent = account.balance.toFixed(2);

        if (account.isAdmin) {
            document.getElementById('adminBadge').style.display = 'inline-block';
            document.getElementById('adminControls').style.display = 'block';
        } else {
            document.getElementById('adminBadge').style.display = 'none';
            document.getElementById('adminControls').style.display = 'none';
        }

        if (typeof Markets !== 'undefined') {
            await Markets.render();
        }
        await this.updatePositions();
    },

    updateBalance(newBalance) {
        document.getElementById('balance').textContent = newBalance.toFixed(2);
        // Update cached account balance
        if (this.currentAccount) {
            this.currentAccount.balance = newBalance;
        }
    },

    async updatePositions() {
        // Refresh cached account
        const account = await this.getCurrentAccount();
        if (!account) return;
        
        const positionsDiv = document.getElementById('positions');
        if (!positionsDiv) return;

        if (!account.positions || account.positions.length === 0) {
            positionsDiv.innerHTML = '<p style="color: #6b7280; text-align: center; padding: 20px;">No open positions yet. Start trading to see your portfolio here!</p>';
            return;
        }

        const markets = await Storage.getMarkets();
        let html = '';
        let totalPnL = 0;

        account.positions.forEach((pos, index) => {
            const market = markets.find(m => m.id === pos.marketId);
            if (!market || market.resolved) return;

            const option = market.options.find(o => o.name === pos.option);
            if (!option) return;

            const currentValue = pos.side === 'yes' ? option.yesPrice : option.noPrice;
            const grossCurrentValue = currentValue * pos.shares / 100;
            const cashoutFee = grossCurrentValue * 0.05;
            const netCurrentValue = grossCurrentValue - cashoutFee;
            
            const originalCost = (pos.price * pos.shares / 100) * 1.05;
            const pnl = netCurrentValue - originalCost;
            
            totalPnL += pnl;
            const pnlClass = pnl >= 0 ? 'profit' : 'loss';
            const pnlPercent = (pnl / originalCost * 100).toFixed(1);

            html += `
                <div class="position-item" style="position: relative; border: 2px solid ${pnl >= 0 ? '#d1fae5' : '#fee2e2'}; background: ${pnl >= 0 ? 'linear-gradient(135deg, #f0fdf4 0%, #dcfce7 100%)' : 'linear-gradient(135deg, #fef2f2 0%, #fee2e2 100%)'};">
                    <div class="position-header">
                        <div>
                            <div class="position-market" style="font-size: 15px;">${market.title}</div>
                            <div class="position-option" style="color: #6b7280; margin-top: 4px;">
                                <span style="background: ${pos.side === 'yes' ? '#10b981' : '#ef4444'}; color: white; padding: 2px 8px; border-radius: 6px; font-size: 11px; font-weight: 700; text-transform: uppercase;">${pos.side}</span>
                                <span style="margin-left: 8px; font-weight: 600;">${option.name}</span>
                            </div>
                        </div>
                        <div style="text-align: right;">
                            <div class="position-pnl ${pnlClass}" style="font-size: 20px;">
                                ${pnl >= 0 ? '+' : ''}$${pnl.toFixed(2)}
                            </div>
                            <div style="font-size: 12px; color: #6b7280; font-weight: 600; margin-top: 2px;">
                                ${pnl >= 0 ? '+' : ''}${pnlPercent}%
                            </div>
                        </div>
                    </div>
                    <div class="position-details" style="margin-top: 12px; display: flex; justify-content: space-between; padding-top: 12px; border-top: 1px solid ${pnl >= 0 ? '#a7f3d0' : '#fecaca'};">
                        <div>
                            <div style="font-size: 11px; color: #6b7280; font-weight: 600; text-transform: uppercase; margin-bottom: 2px;">Entry</div>
                            <div style="font-size: 14px; font-weight: 700;">${pos.shares} × ${pos.price}¢ = $${originalCost.toFixed(2)}</div>
                        </div>
                        <div style="text-align: center;">
                            <div style="font-size: 11px; color: #6b7280; font-weight: 600; text-transform: uppercase; margin-bottom: 2px;">Current</div>
                            <div style="font-size: 14px; font-weight: 700;">${pos.shares} × ${currentValue}¢ = $${netCurrentValue.toFixed(2)}</div>
                        </div>
                        <div style="text-align: right;">
                            <button id="cashout-btn-${index}" 
                                    style="padding: 8px 16px; background: linear-gradient(135deg, #10b981 0%, #059669 100%); color: white; border: none; border-radius: 8px; font-size: 12px; font-weight: 700; cursor: pointer; box-shadow: 0 2px 8px rgba(16, 185, 129, 0.3); transition: all 0.2s;">
                                💸 Cash Out
                            </button>
                        </div>
                    </div>
                </div>
            `;
        });

        const summaryColor = totalPnL >= 0 ? '#10b981' : '#ef4444';
        const summaryBg = totalPnL >= 0 ? 'linear-gradient(135deg, #d1fae5 0%, #a7f3d0 100%)' : 'linear-gradient(135deg, #fee2e2 0%, #fecaca 100%)';
        
        const summary = `
            <div style="background: ${summaryBg}; padding: 16px 20px; border-radius: 12px; margin-bottom: 16px; border: 2px solid ${summaryColor};">
                <div style="display: flex; justify-content: space-between; align-items: center;">
                    <div>
                        <div style="font-size: 13px; color: #6b7280; font-weight: 600; text-transform: uppercase; margin-bottom: 4px;">Total Portfolio P&L</div>
                        <div style="font-size: 28px; font-weight: 900; color: ${summaryColor};">
                            ${totalPnL >= 0 ? '+' : ''}$${totalPnL.toFixed(2)}
                        </div>
                    </div>
                    <div style="text-align: right;">
                        <div style="font-size: 13px; color: #6b7280; font-weight: 600; margin-bottom: 4px;">Open Positions</div>
                        <div style="font-size: 24px; font-weight: 800; color: #1f2937;">
                            ${account.positions.filter(p => {
                                const m = markets.find(mk => mk.id === p.marketId);
                                return m && !m.resolved;
                            }).length}
                        </div>
                    </div>
                </div>
            </div>
        `;

        positionsDiv.innerHTML = summary + html;

        // Add event listeners to cashout buttons
        account.positions.forEach((pos, index) => {
            const btn = document.getElementById(`cashout-btn-${index}`);
            if (btn) {
                btn.addEventListener('click', (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (typeof Trading !== 'undefined') {
                        Trading.openCashoutModal(pos);
                    }
                });
            }
        });
    },

    async getCurrentAccount() {
        if (!this.currentUser) return null;
        // Refresh the cached account from storage
        this.currentAccount = await Storage.getAccount(this.currentUser);
        return this.currentAccount;
    }
};