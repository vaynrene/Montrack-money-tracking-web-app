document.addEventListener("DOMContentLoaded", function () {



    initializeSearchFilter();
    initializePieChart();
    initializeLineChart();
    initializeThemeToggle();
    initializeCurrencySwitcher();

    if (typeof initializeParticles === 'function') {
        initializeParticles();
    }

});

const savedTheme = localStorage.getItem('theme') || 'dark';
document.documentElement.setAttribute('data-theme', savedTheme);

function initializeSearchFilter() {
    const searchBox = document.getElementById("searchBox");

    if (searchBox) {
        searchBox.addEventListener("input", function () {
            const value = this.value.toLowerCase();
            const rows = document.querySelectorAll("table tr");

            rows.forEach((row, index) => {
                if (index === 0) return;

                const text = row.innerText.toLowerCase();
                row.style.display = text.includes(value) ? "" : "none";
            });
        });
    }
}

function initializePieChart() {
    const chartCanvas = document.getElementById("expenseChart");

    if (chartCanvas && typeof chartLabels !== "undefined") {
        const ctx = chartCanvas.getContext("2d");
        const isLightMode = document.documentElement.getAttribute('data-theme') === 'light';
        
        const textColor = isLightMode ? '#000' : '#fff';
        
        new Chart(ctx, {
            type: "pie",
            data: {
                labels: chartLabels,
                datasets: [{
                    label: "Expenses",
                    data: chartData,
                    borderWidth: 1
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: {
                        display: true,
                        position: 'bottom',
                        labels: {
                            color: textColor,
                            padding: 15
                        }
                    }
                }
            }
        });
    }
}

function initializeLineChart() {
    const ctx = document.getElementById('lineChart').getContext('2d');
    const isLightMode = document.documentElement.getAttribute('data-theme') === 'light';
    
    const textColor = isLightMode ? '#000' : '#fff';
    const gridColor = isLightMode ? 'rgba(0, 0, 0, 0.1)' : 'rgba(255, 255, 255, 0.1)';
    const lineColor = isLightMode ? '#000' : 'rgba(255, 206, 86, 1)';
    const backgroundColor = isLightMode ? 'rgba(0, 0, 0, 0.1)' : 'rgba(255, 206, 86, 0.2)';
    
    new Chart(ctx, {
        type: 'line',
        data: {
            labels: lineLabels,
            datasets: [{
                label: 'Monthly Expenses',
                data: lineData,
                borderColor: lineColor,
                backgroundColor: backgroundColor,
                borderWidth: 2,
                tension: 0.4,
                fill: true
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    display: true,
                    position: 'top',
                    labels: {
                        color: textColor
                    }
                }
            },
            scales: {
                y: {
                    beginAtZero: true,
                    grid: {
                        color: gridColor
                    },
                    ticks: {
                        color: textColor
                    }
                },
                x: {
                    grid: {
                        color: gridColor
                    },
                    ticks: {
                        color: textColor
                    }
                }
            }
        }
    });
}

function initializeThemeToggle() {
    const toggleBtn = document.createElement('button');
    toggleBtn.className = 'theme-toggle';
    toggleBtn.innerHTML = '🌙';
    toggleBtn.setAttribute('aria-label', 'Toggle theme');
    
    const savedTheme = localStorage.getItem('theme') || 'dark';
    document.documentElement.setAttribute('data-theme', savedTheme);
    updateToggleIcon(toggleBtn, savedTheme);
    
    toggleBtn.addEventListener('click', function() {
        const currentTheme = document.documentElement.getAttribute('data-theme');
        const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
        
        document.documentElement.setAttribute('data-theme', newTheme);
        localStorage.setItem('theme', newTheme);
        updateToggleIcon(toggleBtn, newTheme);
    });
    
    const navbar = document.querySelector('.navbar');
    const navLinks = document.querySelector('.nav-links');
    if (navbar && navLinks) {
        navLinks.appendChild(toggleBtn);
    }
}

function updateToggleIcon(button, theme) {
    button.innerHTML = theme === 'dark' ? '🌙' : '☀️';
    
    redrawCharts();
}

function redrawCharts() {
    const pieCanvas = document.getElementById('expenseChart');
    const lineCanvas = document.getElementById('lineChart');
    
    if (pieCanvas && Chart.getChart(pieCanvas)) {
        Chart.getChart(pieCanvas).destroy();
    }
    
    if (lineCanvas && Chart.getChart(lineCanvas)) {
        Chart.getChart(lineCanvas).destroy();
    }
    
    initializePieChart();
    initializeLineChart();
}



function initializeCurrencySwitcher() {
    const currencySwitcher = document.createElement('select');
    currencySwitcher.id = 'currency-switcher';
    currencySwitcher.style.cssText = `
        padding: 8px;
        border-radius: 6px;
        background: var(--bg-tertiary);
        color: var(--text-primary);
        border: 1px solid var(--border);
        margin-left: 10px;
    `;
    
    const currencies = [
        { code: 'PHP', symbol: '₱', name: 'Philippine Peso' },
        { code: 'USD', symbol: '$', name: 'US Dollar' },
        { code: 'EUR', symbol: '€', name: 'Euro' },
        { code: 'GBP', symbol: '£', name: 'British Pound' },
        { code: 'JPY', symbol: '¥', name: 'Japanese Yen' }
    ];
    
    currencies.forEach(currency => {
        const option = document.createElement('option');
        option.value = currency.code;
        option.textContent = `${currency.code} (${currency.symbol})`;
        currencySwitcher.appendChild(option);
    });
    
    const savedCurrency = localStorage.getItem('currency') || 'PHP';
    currencySwitcher.value = savedCurrency;
    
    currencySwitcher.addEventListener('change', function() {
        const selectedCurrency = this.value;
        localStorage.setItem('currency', selectedCurrency);
        updateCurrencySymbols(selectedCurrency);
    });
    
    const navbar = document.querySelector('.navbar');
    const navLinks = document.querySelector('.nav-links');
    if (navbar && navLinks) {
        navLinks.appendChild(currencySwitcher);
    }
    
    updateCurrencySymbols(savedCurrency);
}

function updateCurrencySymbols(currencyCode) {
    const symbols = {
        'PHP': '₱',
        'USD': '$',
        'EUR': '€',
        'GBP': '£',
        'JPY': '¥'
    };
    
    const symbol = symbols[currencyCode] || '₱';
    
    document.querySelectorAll('[data-currency]').forEach(element => {
        element.textContent = symbol;
    });
    
    document.querySelectorAll('.currency-symbol').forEach(element => {
        element.textContent = symbol;
    });
    
    document.querySelectorAll('p, td, h3, .card p').forEach(element => {
        const text = element.textContent;
        if (text.includes('₱') || text.includes('$') || text.includes('€') || text.includes('£') || text.includes('¥')) {
            element.textContent = text.replace(/[₱$€£¥]/g, symbol);
        }
    });
}
