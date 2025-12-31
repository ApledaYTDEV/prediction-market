// Chart Manager - Fixed with time-synchronized endpoints
const ChartManager = {
    charts: {},

    // Render chart for detail view (used by markets.js)
    renderChart(market) {
        const canvas = document.getElementById(`chart-${market.id}`);
        if (!canvas) return;

        const ctx = canvas.getContext('2d');

        // Destroy existing chart
        if (this.charts[market.id]) {
            this.charts[market.id].destroy();
        }

        // Find the latest timestamp across all options to sync endpoints
        let latestTimestamp = 0;
        market.options.forEach(option => {
            if (option.priceHistory.length > 0) {
                const lastTime = option.priceHistory[option.priceHistory.length - 1][0];
                if (lastTime > latestTimestamp) {
                    latestTimestamp = lastTime;
                }
            }
        });

        const datasets = market.options.map((option, idx) => {
            const colors = [
                { border: '#10b981', bg: 'rgba(16, 185, 129, 0.1)' },
                { border: '#3b82f6', bg: 'rgba(59, 130, 246, 0.1)' },
                { border: '#f59e0b', bg: 'rgba(245, 158, 11, 0.1)' },
                { border: '#ef4444', bg: 'rgba(239, 68, 68, 0.1)' },
                { border: '#8b5cf6', bg: 'rgba(139, 92, 246, 0.1)' },
                { border: '#ec4899', bg: 'rgba(236, 72, 153, 0.1)' }
            ];
            const color = colors[idx % colors.length];
            
            // Convert price history to data points
            let data = option.priceHistory.map(([time, price]) => ({ x: time, y: price }));
            
            // If this option's last datapoint is before the latest timestamp, extend it
            if (data.length > 0) {
                const lastDataPoint = data[data.length - 1];
                if (lastDataPoint.x < latestTimestamp) {
                    // Add a point at the latest timestamp with the same price
                    data.push({ x: latestTimestamp, y: lastDataPoint.y });
                }
            }
            
            return {
                label: option.name,
                data: data,
                borderColor: color.border,
                backgroundColor: color.bg,
                borderWidth: 3,
                tension: 0.4,
                pointRadius: 0,
                pointHoverRadius: 6,
                pointHoverBorderWidth: 3,
                pointHoverBackgroundColor: '#ffffff',
                fill: true
            };
        });

        this.charts[market.id] = new Chart(ctx, {
            type: 'line',
            data: { datasets },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: {
                        display: market.type === 'multiple',
                        position: 'top',
                        labels: { 
                            boxWidth: 12,
                            boxHeight: 12,
                            font: { 
                                size: 13,
                                weight: '600'
                            },
                            padding: 15,
                            color: '#374151',
                            usePointStyle: true,
                            pointStyle: 'circle'
                        }
                    },
                    tooltip: {
                        backgroundColor: 'rgba(0, 0, 0, 0.8)',
                        padding: 12,
                        titleColor: '#ffffff',
                        bodyColor: '#ffffff',
                        borderColor: 'rgba(255, 255, 255, 0.1)',
                        borderWidth: 1,
                        displayColors: true,
                        boxPadding: 6,
                        callbacks: {
                            title: function(context) {
                                const date = new Date(context[0].parsed.x);
                                return date.toLocaleString();
                            },
                            label: function(context) {
                                return context.dataset.label + ': ' + context.parsed.y.toFixed(0) + '¢';
                            }
                        }
                    }
                },
                scales: {
                    x: {
                        type: 'linear',
                        display: true,
                        grid: {
                            display: false
                        },
                        ticks: {
                            display: false
                        }
                    },
                    y: {
                        min: 0,
                        max: 100,
                        ticks: {
                            callback: value => value + '¢',
                            font: { 
                                size: 12,
                                weight: '500'
                            },
                            color: '#6b7280',
                            padding: 8
                        },
                        grid: {
                            color: 'rgba(0, 0, 0, 0.05)',
                            lineWidth: 1
                        },
                        border: {
                            display: false
                        }
                    }
                },
                interaction: {
                    intersect: false,
                    mode: 'index'
                }
            }
        });
    },

    // Destroy all charts
    destroyAllCharts() {
        Object.values(this.charts).forEach(chart => {
            if (chart) chart.destroy();
        });
        this.charts = {};
    },

    // Destroy a specific chart
    destroyChart(marketId) {
        if (this.charts[marketId]) {
            this.charts[marketId].destroy();
            delete this.charts[marketId];
        }
    }
};