// Antigravity Markets - Portfolio Valuation Dashboard Javascript Logic

// Global Application State
const state = {
    // Valuation View State
    valuation: {
        rawPositions: [],
        filteredPositions: [],
        totals: {},
        pageSize: 15,
        currentPage: 1,
        sortBy: 'dynamic_value',
        sortDir: 'desc',
        searchQuery: ''
    },
    // Comparison View State
    comparison: {
        rawPositions: [],
        filteredPositions: [],
        rawIndustries: [],
        filteredIndustries: [],
        rawSectors: [],
        filteredSectors: [],
        totals: {},
        viewMode: 'positions', // 'positions', 'industry', 'sector'
        directory: '',
        portfolio: '',
        sector: '',
        industry: '',
        pageSize: 15,
        currentPage: 1,
        sortBy: 'change_dollar',
        sortDir: 'desc',
        sortIndBy: 'change_dollar',
        sortIndDir: 'desc',
        sortSecBy: 'change_dollar',
        sortSecDir: 'desc',
        searchQuery: ''
    },
    businessDays: [],
    snapshotDates: [],
    allocationChart: null,
    flatpickrStartInstance: null,
    flatpickrEndInstance: null,
    // Rankings View State
    ranks: {
        rawTickers: [],
        filteredTickers: [],
        sectorsIndustries: {},
        dirsPortfolios: {},
        optionsLoaded: false,
        dataLoaded: false,
        period: '1 Month',
        directory: '',
        portfolio: '',
        sector: '',
        industry: '',
        rankFilter: 100,
        dailyStep: true,
        pageSize: 15,
        currentPage: 1,
        sortBy: 'risk_reward_rank',
        sortDir: 'asc',
        searchQuery: ''
    },
    // Holding Sector Value View State
    sectorValue: {
        selectedSector: null,
        selectedIndustry: null,
        sectorChart: null,
        industriesChart: null,
        sortIndBy: 'total_value',
        sortIndDir: 'desc',
        sortTickBy: 'dynamic_value',
        sortTickDir: 'desc'
    }
};

// Utilities & Formatters
function formatCurrency(val) {
    if (val === null || val === undefined || isNaN(val)) return '-';
    const num = parseFloat(val);
    const sign = num < 0 ? '-' : '';
    return sign + '$' + Math.abs(num).toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    });
}

function formatPercent(val) {
    if (val === null || val === undefined || isNaN(val)) return '-';
    const num = parseFloat(val);
    const prefix = num > 0 ? '+' : '';
    return prefix + num.toFixed(2) + '%';
}

function formatQuantity(val) {
    if (val === null || val === undefined || isNaN(val)) return '-';
    return parseFloat(val).toLocaleString('en-US', {
        maximumFractionDigits: 4
    });
}

// Show/Hide Loading Overlay
function showLoading(show) {
    const loader = document.getElementById('loading-overlay');
    if (loader) {
        if (show) loader.classList.remove('hidden');
        else loader.classList.add('hidden');
    }
}

// Show Error Alert
function showError(message) {
    const banner = document.getElementById('error-banner');
    const msgSpan = document.getElementById('error-message');
    if (banner && msgSpan) {
        msgSpan.textContent = message || 'An error occurred while fetching portfolio data.';
        banner.classList.remove('hidden');
        setTimeout(() => {
            banner.classList.add('hidden');
        }, 8000);
    }
}

// Tab Swapping Logic
function initTabs() {
    const valTabBtn = document.getElementById('tab-btn-valuation');
    const svTabBtn = document.getElementById('tab-btn-sector-value');
    const compTabBtn = document.getElementById('tab-btn-comparison');
    const ranksTabBtn = document.getElementById('tab-btn-ranks');
    const valView = document.getElementById('view-valuation');
    const svView = document.getElementById('view-sector-value');
    const compView = document.getElementById('view-comparison');
    const ranksView = document.getElementById('view-ranks');

    function activateTab(activeBtn, activeView) {
        [valTabBtn, svTabBtn, compTabBtn, ranksTabBtn].forEach(btn => {
            if (btn) btn.classList.remove('active');
        });
        [valView, svView, compView, ranksView].forEach(view => {
            if (view) view.classList.add('hidden');
        });
        if (activeBtn) activeBtn.classList.add('active');
        if (activeView) activeView.classList.remove('hidden');
    }

    valTabBtn.addEventListener('click', () => {
        activateTab(valTabBtn, valView);
    });

    if (svTabBtn) {
        svTabBtn.addEventListener('click', () => {
            activateTab(svTabBtn, svView);
            renderSectorValueDashboard();
        });
    }

    compTabBtn.addEventListener('click', () => {
        activateTab(compTabBtn, compView);

        // Lazy load snapshot dates if not loaded
        if (!state.snapshotDates || state.snapshotDates.length === 0) {
            loadSnapshotDates();
        }
        // Lazy load options for comparison filters if not loaded
        if (!state.ranks.optionsLoaded) {
            loadRanksOptions();
        }
    });

    ranksTabBtn.addEventListener('click', () => {
        activateTab(ranksTabBtn, ranksView);

        // Lazy load rankings & options if not loaded
        if (!state.ranks.optionsLoaded) {
            loadRanksOptions();
        }
        if (!state.ranks.dataLoaded) {
            loadRanksData();
        }
    });
}

// Load NYSE Business Days
async function loadBusinessDays() {
    try {
        const res = await fetch('/data/business-days');
        if (!res.ok) throw new Error('Failed to load business days');
        state.businessDays = await res.json();
    } catch (err) {
        console.error(err);
    }
}

// Load Snapshot Dates from DB
async function loadSnapshotDates() {
    try {
        const res = await fetch('/data/snapshot-dates');
        if (!res.ok) throw new Error('Failed to load snapshot dates');
        state.snapshotDates = await res.json();
        initDatePicker();
        
        if (state.snapshotDates && state.snapshotDates.length >= 2) {
            loadComparisonData();
        }
    } catch (err) {
        console.error(err);
        showError('Could not load portfolio snapshot dates.');
        initDatePicker();
    }
}

// Init Flatpickr Date Picker
function initDatePicker() {
    const commonConfig = {
        mode: 'single',
        dateFormat: 'Y-m-d',
        theme: 'dark',
        maxDate: 'today'
    };
    
    const startConfig = { ...commonConfig };
    const endConfig = { ...commonConfig };
    
    // If we have snapshot dates from DB, set defaults
    if (state.snapshotDates && state.snapshotDates.length > 0) {
        // Default range (latest two snapshots)
        const defaultEnd = state.snapshotDates[0];
        const defaultStart = state.snapshotDates[1] || state.snapshotDates[0];
        
        startConfig.defaultDate = defaultStart;
        endConfig.defaultDate = defaultEnd;
        
        const startEl = document.getElementById('compare-start-date');
        const endEl = document.getElementById('compare-end-date');
        if (startEl) startEl.value = defaultStart;
        if (endEl) endEl.value = defaultEnd;
    }
    
    state.flatpickrStartInstance = flatpickr('#compare-start-date', startConfig);
    state.flatpickrEndInstance = flatpickr('#compare-end-date', endConfig);
}

// Fetch and load Valuation Data
async function loadValuationData() {
    showLoading(true);
    try {
        const res = await fetch('/data/portfolio');
        if (!res.ok) throw new Error('Failed to fetch valuation data');
        const data = await res.json();
        
        if (!data.date) {
            showError('No portfolio snapshot records found in the database.');
            showLoading(false);
            return;
        }

        // Save state
        state.valuation.rawPositions = data.positions;
        state.valuation.totals = data.totals;
        
        // Update header snapshot date
        document.getElementById('snapshot-date').textContent = data.date;
        
        // Render valuation dashboard
        renderValuationDashboard();
        renderSectorValueDashboard();
    } catch (err) {
        console.error(err);
        showError(err.message);
    } finally {
        showLoading(false);
    }
}

// Render Valuation Cards, Charts, Stats and Tables
function renderValuationDashboard() {
    // 1. Populate Metrics Cards
    const totals = state.valuation.totals;
    document.getElementById('total-val').textContent = formatCurrency(totals.total_value);
    document.getElementById('total-cost').textContent = formatCurrency(totals.total_cost);
    
    const gainVal = totals.total_gain_dollar;
    const gainPct = totals.total_gain_percent;
    const gainCard = document.getElementById('total-gain');
    const gainPctSpan = document.getElementById('total-gain-percent');
    const gainIconContainer = document.getElementById('total-gain-icon-container');
    const gainIcon = document.getElementById('total-gain-icon');
    
    gainCard.textContent = formatCurrency(gainVal);
    gainPctSpan.textContent = formatPercent(gainPct);
    
    if (gainVal >= 0) {
        gainPctSpan.className = 'metric-subtext green-text';
        gainIconContainer.className = 'card-icon green';
        gainIcon.className = 'fa-solid fa-arrow-trend-up';
    } else {
        gainPctSpan.className = 'metric-subtext red-text';
        gainIconContainer.className = 'card-icon red';
        gainIcon.className = 'fa-solid fa-arrow-trend-down';
    }
    
    const cashVal = totals.cash_value || 0;
    const cashPct = totals.total_value > 0 ? (cashVal / totals.total_value * 100) : 0;
    document.getElementById('total-cash').textContent = formatCurrency(cashVal);
    document.getElementById('cash-percentage').textContent = `${cashPct.toFixed(1)}% Cash Sweep`;

    // 2. Render Allocation Chart
    renderAllocationChart();
    
    // 3. Render Key Stats and Top Holdings
    renderKeyStats();

    // 4. Filter, Sort, Paginate and Render Table
    filterAndRenderValuationTable();
}

// Draw allocation doughnut chart using Chart.js
function renderAllocationChart() {
    const canvas = document.getElementById('allocation-chart');
    if (!canvas) return;
    
    // Aggregate data for chart
    const positions = state.valuation.rawPositions;
    if (positions.length === 0) return;
    
    // Sort positions by value descending
    const sortedPositions = [...positions].sort((a, b) => b.dynamic_value - a.dynamic_value);
    
    // Group smaller allocations into 'Other' if > 6 positions
    const labels = [];
    const values = [];
    const backgroundColors = [
        '#6366f1', // Indigo
        '#10b981', // Emerald
        '#a855f7', // Purple
        '#f59e0b', // Warning
        '#0ea5e9', // Sky Blue
        '#f43f5e', // Rose
        '#84cc16', // Lime
        '#64748b'  // Slate
    ];
    
    const threshold = 6;
    let otherSum = 0;
    
    sortedPositions.forEach((pos, idx) => {
        if (idx < threshold) {
            labels.push(pos.symbol);
            values.push(pos.dynamic_value);
        } else {
            otherSum += pos.dynamic_value;
        }
    });
    
    if (otherSum > 0) {
        labels.push('Other');
        values.push(otherSum);
    }
    
    if (state.allocationChart) {
        state.allocationChart.destroy();
    }
    
    state.allocationChart = new Chart(canvas, {
        type: 'doughnut',
        data: {
            labels: labels,
            datasets: [{
                data: values,
                backgroundColor: backgroundColors.slice(0, labels.length),
                borderWidth: 1,
                borderColor: 'rgba(255, 255, 255, 0.08)'
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    position: 'right',
                    labels: {
                        color: '#94a3b8',
                        font: {
                            family: 'Inter',
                            size: 11
                        },
                        boxWidth: 12,
                        padding: 10
                    }
                },
                tooltip: {
                    callbacks: {
                        label: function(context) {
                            const val = context.raw;
                            const total = context.dataset.data.reduce((a, b) => a + b, 0);
                            const pct = (val / total * 100).toFixed(1);
                            return ` ${context.label}: ${formatCurrency(val)} (${pct}%)`;
                        }
                    }
                }
            },
            cutout: '65%'
        }
    });
}

// Render Key Stats Sidebar Panel
function renderKeyStats() {
    const positions = state.valuation.rawPositions;
    const totals = state.valuation.totals;
    
    // Total Unique positions
    document.getElementById('stat-total-positions').textContent = positions.length;
    
    // Equity Allocation
    const eqVal = totals.equity_value || 0;
    const eqPct = totals.total_value > 0 ? (eqVal / totals.total_value * 100) : 0;
    document.getElementById('stat-equity-alloc').textContent = `${formatCurrency(eqVal)} (${eqPct.toFixed(1)}%)`;
    
    // Cash Allocation
    const cashVal = totals.cash_value || 0;
    const cashPct = totals.total_value > 0 ? (cashVal / totals.total_value * 100) : 0;
    document.getElementById('stat-cash-alloc').textContent = `${formatCurrency(cashVal)} (${cashPct.toFixed(1)}%)`;

    // Render Top 5 Holdings list
    const topHoldingsContainer = document.getElementById('top-holdings-list');
    topHoldingsContainer.innerHTML = '';
    
    const sorted = [...positions].sort((a, b) => b.dynamic_value - a.dynamic_value).slice(0, 5);
    
    sorted.forEach(pos => {
        const weight = totals.total_value > 0 ? (pos.dynamic_value / totals.total_value * 100) : 0;
        const div = document.createElement('div');
        div.className = 'top-holding-item';
        div.innerHTML = `
            <div class="holding-meta">
                <span class="holding-symbol">${pos.symbol}</span>
                <span class="holding-account">${pos.account_name || 'N/A'}</span>
            </div>
            <div class="holding-value-group">
                <span class="holding-val">${formatCurrency(pos.dynamic_value)}</span>
                <span class="holding-weight">${weight.toFixed(1)}%</span>
            </div>
        `;
        topHoldingsContainer.appendChild(div);
    });
}

// Valuation Table Processing
function filterAndRenderValuationTable() {
    let list = [...state.valuation.rawPositions];
    
    // 1. Apply Search Query
    const query = state.valuation.searchQuery.toLowerCase().trim();
    if (query !== '') {
        list = list.filter(pos => {
            const sym = (pos.symbol || '').toLowerCase();
            const acc = (pos.account_name || '').toLowerCase();
            return sym.includes(query) || acc.includes(query);
        });
    }
    
    // 2. Apply Sorting
    const sortBy = state.valuation.sortBy;
    const dir = state.valuation.sortDir === 'asc' ? 1 : -1;
    
    list.sort((a, b) => {
        let valA = a[sortBy];
        let valB = b[sortBy];
        
        // Handle null values
        if (valA === null || valA === undefined) return 1;
        if (valB === null || valB === undefined) return -1;
        
        // String comparisons
        if (typeof valA === 'string') {
            return valA.localeCompare(valB) * dir;
        }
        
        // Numeric comparisons
        return (valA - valB) * dir;
    });
    
    state.valuation.filteredPositions = list;
    
    // Update count label
    document.getElementById('filtered-count').textContent = `(${list.length} positions)`;
    
    // 3. Paginate
    const pageSize = state.valuation.pageSize;
    const totalEntries = list.length;
    let paginatedList = [];
    
    if (pageSize === 'all') {
        state.valuation.currentPage = 1;
        paginatedList = list;
        document.getElementById('pag-start').textContent = totalEntries > 0 ? 1 : 0;
        document.getElementById('pag-end').textContent = totalEntries;
    } else {
        const limit = parseInt(pageSize);
        const totalPages = Math.ceil(totalEntries / limit) || 1;
        
        if (state.valuation.currentPage > totalPages) {
            state.valuation.currentPage = totalPages;
        }
        if (state.valuation.currentPage < 1) {
            state.valuation.currentPage = 1;
        }
        
        const startIdx = (state.valuation.currentPage - 1) * limit;
        const endIdx = Math.min(startIdx + limit, totalEntries);
        paginatedList = list.slice(startIdx, endIdx);
        
        document.getElementById('pag-start').textContent = totalEntries > 0 ? startIdx + 1 : 0;
        document.getElementById('pag-end').textContent = endIdx;
    }
    
    document.getElementById('pag-total').textContent = totalEntries;
    
    // 4. Render Rows
    const tbody = document.getElementById('holdings-table-body');
    tbody.innerHTML = '';
    
    if (paginatedList.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" class="text-muted" style="text-align: center; padding: 2rem;">No matching positions found.</td></tr>';
        renderPaginationControls('valuation');
        return;
    }
    
    paginatedList.forEach(pos => {
        const tr = document.createElement('tr');
        
        const changeClass = pos.gain_loss_dollar >= 0 ? 'green-text' : 'red-text';
        const isCashPos = pos.symbol === 'Money Market' || (pos.symbol && pos.symbol.endsWith('**'));
            
        tr.innerHTML = `
            <td class="text-bold">${pos.symbol}</td>
            <td><span class="text-muted">${pos.account_name || '-'}</span></td>
            <td class="text-right">${formatQuantity(pos.quantity)}</td>
            <td class="text-right">${formatCurrency(pos.cost_basis_total)}</td>
            <td class="text-right text-bold">${formatCurrency(pos.dynamic_value)}</td>
            <td class="text-right ${changeClass} text-bold">${isCashPos ? '-' : formatCurrency(pos.gain_loss_dollar)}</td>
            <td class="text-right ${changeClass} text-bold">${isCashPos ? '-' : formatPercent(pos.gain_loss_percent)}</td>
        `;
        tbody.appendChild(tr);
    });
    
    renderPaginationControls('valuation');
}

// Render Table Pagination Controls
function renderPaginationControls(viewType) {
    const viewState = state[viewType];
    const containerId = viewType === 'valuation' ? 'pagination-nav' : 'comparison-pagination-nav';
    const container = document.getElementById(containerId);
    if (!container) return;
    
    container.innerHTML = '';
    
    if (viewState.pageSize === 'all') return;
    
    const limit = parseInt(viewState.pageSize);
    const totalEntries = viewState.filteredPositions.length;
    const totalPages = Math.ceil(totalEntries / limit) || 1;
    
    // Prev Button
    const prevBtn = document.createElement('button');
    prevBtn.className = 'pag-btn';
    prevBtn.innerHTML = '<i class="fa-solid fa-chevron-left"></i>';
    prevBtn.disabled = viewState.currentPage === 1;
    prevBtn.addEventListener('click', () => {
        viewState.currentPage--;
        if (viewType === 'valuation') filterAndRenderValuationTable();
        else filterAndRenderComparisonTable();
    });
    container.appendChild(prevBtn);
    
    // Page Numbers (Simple logic, shows 1, 2, ... if many, but keeping it direct for usability)
    const maxVisible = 5;
    let startPage = Math.max(1, viewState.currentPage - Math.floor(maxVisible / 2));
    let endPage = Math.min(totalPages, startPage + maxVisible - 1);
    
    if (endPage - startPage + 1 < maxVisible) {
        startPage = Math.max(1, endPage - maxVisible + 1);
    }
    
    for (let i = startPage; i <= endPage; i++) {
        const btn = document.createElement('button');
        btn.className = `pag-btn ${i === viewState.currentPage ? 'active' : ''}`;
        btn.textContent = i;
        btn.addEventListener('click', () => {
            viewState.currentPage = i;
            if (viewType === 'valuation') filterAndRenderValuationTable();
            else filterAndRenderComparisonTable();
        });
        container.appendChild(btn);
    }
    
    // Next Button
    const nextBtn = document.createElement('button');
    nextBtn.className = 'pag-btn';
    nextBtn.innerHTML = '<i class="fa-solid fa-chevron-right"></i>';
    nextBtn.disabled = viewState.currentPage === totalPages;
    nextBtn.addEventListener('click', () => {
        viewState.currentPage++;
        if (viewType === 'valuation') filterAndRenderValuationTable();
        else filterAndRenderComparisonTable();
    });
    container.appendChild(nextBtn);
}

// Fetch and load Comparison Data
async function loadComparisonData() {
    const startInput = document.getElementById('compare-start-date');
    const endInput = document.getElementById('compare-end-date');
    if (!startInput || !startInput.value || !endInput || !endInput.value) {
        showError('Please select both start and end dates first.');
        return;
    }
    
    const startDate = startInput.value;
    const endDate = endInput.value;
    
    showLoading(true);
    try {
        let url = `/data/compare?start_date=${startDate}&end_date=${endDate}`;
        if (state.comparison.directory) url += `&directory=${encodeURIComponent(state.comparison.directory)}`;
        if (state.comparison.portfolio) url += `&portfolio=${encodeURIComponent(state.comparison.portfolio)}`;
        if (state.comparison.sector) url += `&sector=${encodeURIComponent(state.comparison.sector)}`;
        if (state.comparison.industry) url += `&industry=${encodeURIComponent(state.comparison.industry)}`;

        const res = await fetch(url);
        if (!res.ok) throw new Error('Failed to fetch comparison data');
        const data = await res.json();
        
        state.comparison.rawPositions = data.positions || [];
        state.comparison.rawIndustries = data.industry_totals || [];
        state.comparison.rawSectors = data.sector_totals || [];
        state.comparison.totals = data.totals || {};
        
        // Update available sector and industry options based on comparison data
        updateComparisonSectorOptions(data);

        // Render comparison dashboard
        renderComparisonDashboard(data.start_date, data.end_date);
    } catch (err) {
        console.error(err);
        showError(err.message);
    } finally {
        showLoading(false);
    }
}

// Render Comparison Cards and Tables
function renderComparisonDashboard(startDate, endDate) {
    const totals = state.comparison.totals;
    
    // 1. Metrics Cards
    document.getElementById('comp-start-val').textContent = formatCurrency(totals.start_value);
    document.getElementById('comp-start-date-label').textContent = `As of ${startDate}`;
    
    document.getElementById('comp-end-val').textContent = formatCurrency(totals.end_value);
    document.getElementById('comp-end-date-label').textContent = `As of ${endDate}`;
    
    const gainVal = totals.change_dollar;
    const gainPct = totals.change_percent;
    
    const gainCard = document.getElementById('comp-gain');
    const gainPctSpan = document.getElementById('comp-gain-percent');
    const gainIconContainer = document.getElementById('comp-gain-icon-container');
    const gainIcon = document.getElementById('comp-gain-icon');
    
    gainCard.textContent = formatCurrency(gainVal);
    gainPctSpan.textContent = formatPercent(gainPct);
    
    if (gainVal >= 0) {
        gainPctSpan.className = 'metric-subtext green-text';
        gainIconContainer.className = 'card-icon green';
        gainIcon.className = 'fa-solid fa-arrow-trend-up';
    } else {
        gainPctSpan.className = 'metric-subtext red-text';
        gainIconContainer.className = 'card-icon red';
        gainIcon.className = 'fa-solid fa-arrow-trend-down';
    }
    
    // 2. Filter, Sort and Render comparison table
    filterAndRenderComparisonTable();
}

// Comparison Table Processing
function filterAndRenderComparisonTable() {
    const viewMode = state.comparison.viewMode || 'positions';
    
    if (viewMode === 'industry') {
        renderIndustryComparisonTable();
        return;
    } else if (viewMode === 'sector') {
        renderSectorComparisonTable();
        return;
    }
    
    // Positions View (Default)
    let list = [...state.comparison.rawPositions];
    
    // 1. Search Query
    const query = state.comparison.searchQuery.toLowerCase().trim();
    if (query !== '') {
        list = list.filter(pos => {
            const sym = (pos.symbol || '').toLowerCase();
            const sec = (pos.sector || '').toLowerCase();
            const ind = (pos.industry || '').toLowerCase();
            const acc = (pos.account_name || '').toLowerCase();
            return sym.includes(query) || sec.includes(query) || ind.includes(query) || acc.includes(query);
        });
    }
    
    // 2. Sorting
    const sortBy = state.comparison.sortBy;
    const dir = state.comparison.sortDir === 'asc' ? 1 : -1;
    
    list.sort((a, b) => {
        let valA = a[sortBy];
        let valB = b[sortBy];
        
        if (valA === null || valA === undefined) return 1;
        if (valB === null || valB === undefined) return -1;
        
        if (typeof valA === 'string') {
            return valA.localeCompare(valB) * dir;
        }
        
        return (valA - valB) * dir;
    });
    
    state.comparison.filteredPositions = list;
    
    // Count Label
    document.getElementById('comp-filtered-count').textContent = `(${list.length} positions)`;
    
    // 3. Paginate
    const pageSize = state.comparison.pageSize;
    const totalEntries = list.length;
    let paginatedList = [];
    
    if (pageSize === 'all') {
        state.comparison.currentPage = 1;
        paginatedList = list;
        document.getElementById('comp-pag-start').textContent = totalEntries > 0 ? 1 : 0;
        document.getElementById('comp-pag-end').textContent = totalEntries;
    } else {
        const limit = parseInt(pageSize);
        const totalPages = Math.ceil(totalEntries / limit) || 1;
        
        if (state.comparison.currentPage > totalPages) {
            state.comparison.currentPage = totalPages;
        }
        if (state.comparison.currentPage < 1) {
            state.comparison.currentPage = 1;
        }
        
        const startIdx = (state.comparison.currentPage - 1) * limit;
        const endIdx = Math.min(startIdx + limit, totalEntries);
        paginatedList = list.slice(startIdx, endIdx);
        
        document.getElementById('comp-pag-start').textContent = totalEntries > 0 ? startIdx + 1 : 0;
        document.getElementById('comp-pag-end').textContent = endIdx;
    }
    
    document.getElementById('comp-pag-total').textContent = totalEntries;
    
    // 4. Render rows
    const tbody = document.getElementById('comparison-table-body');
    tbody.innerHTML = '';
    
    if (paginatedList.length === 0) {
        tbody.innerHTML = '<tr><td colspan="8" class="text-muted" style="text-align: center; padding: 2rem;">No matching positions found.</td></tr>';
        renderPaginationControls('comparison');
        return;
    }
    
    paginatedList.forEach(pos => {
        const tr = document.createElement('tr');
        const changeClass = pos.change_dollar >= 0 ? 'green-text' : 'red-text';
        const isCashPos = pos.symbol === 'Money Market' || (pos.symbol && pos.symbol.endsWith('**'));
        
        let qtyChangeStr = '-';
        let qtyChangeClass = 'text-muted';
        if (pos.qty_change !== null && pos.qty_change !== undefined) {
            const qtyDiff = pos.qty_change;
            if (qtyDiff > 0) {
                qtyChangeStr = `+${formatQuantity(qtyDiff)}`;
                qtyChangeClass = 'green-text text-bold';
            } else if (qtyDiff < 0) {
                qtyChangeStr = formatQuantity(qtyDiff);
                qtyChangeClass = 'red-text text-bold';
            } else {
                qtyChangeStr = '0';
                qtyChangeClass = '';
            }
        }
        
        tr.innerHTML = `
            <td class="text-bold">${pos.symbol}</td>
            <td><span class="badge-sector">${pos.sector || 'Unknown'}</span></td>
            <td><span class="text-muted">${pos.industry || 'Unknown'}</span></td>
            <td class="text-right ${qtyChangeClass}">${qtyChangeStr}</td>
            <td class="text-right">${formatCurrency(pos.start_value)}</td>
            <td class="text-right">${formatCurrency(pos.end_value)}</td>
            <td class="text-right ${changeClass} text-bold">${isCashPos ? '-' : formatCurrency(pos.change_dollar)}</td>
            <td class="text-right ${changeClass} text-bold">${isCashPos ? '-' : formatPercent(pos.change_percent)}</td>
        `;
        tbody.appendChild(tr);
    });
    
    renderPaginationControls('comparison');
}

// Industry Comparison Table Processing
function renderIndustryComparisonTable() {
    let list = [...(state.comparison.rawIndustries || [])];
    
    // 1. Search Query
    const query = state.comparison.searchQuery.toLowerCase().trim();
    if (query !== '') {
        list = list.filter(item => {
            const ind = (item.industry || '').toLowerCase();
            const sec = (item.sector || '').toLowerCase();
            const syms = (item.symbols || []).join(' ').toLowerCase();
            return ind.includes(query) || sec.includes(query) || syms.includes(query);
        });
    }
    
    // 2. Sorting
    const sortBy = state.comparison.sortIndBy || 'change_dollar';
    const dir = state.comparison.sortIndDir === 'asc' ? 1 : -1;
    
    list.sort((a, b) => {
        let valA = a[sortBy];
        let valB = b[sortBy];
        
        if (valA === null || valA === undefined) return 1;
        if (valB === null || valB === undefined) return -1;
        
        if (typeof valA === 'string') {
            return valA.localeCompare(valB) * dir;
        }
        return (valA - valB) * dir;
    });
    
    state.comparison.filteredPositions = list;
    
    // Count Label
    document.getElementById('comp-filtered-count').textContent = `(${list.length} industries)`;
    
    // 3. Paginate
    const pageSize = state.comparison.pageSize;
    const totalEntries = list.length;
    let paginatedList = [];
    
    if (pageSize === 'all') {
        state.comparison.currentPage = 1;
        paginatedList = list;
        document.getElementById('comp-pag-start').textContent = totalEntries > 0 ? 1 : 0;
        document.getElementById('comp-pag-end').textContent = totalEntries;
    } else {
        const limit = parseInt(pageSize);
        const totalPages = Math.ceil(totalEntries / limit) || 1;
        if (state.comparison.currentPage > totalPages) state.comparison.currentPage = totalPages;
        if (state.comparison.currentPage < 1) state.comparison.currentPage = 1;
        
        const startIdx = (state.comparison.currentPage - 1) * limit;
        const endIdx = Math.min(startIdx + limit, totalEntries);
        paginatedList = list.slice(startIdx, endIdx);
        
        document.getElementById('comp-pag-start').textContent = totalEntries > 0 ? startIdx + 1 : 0;
        document.getElementById('comp-pag-end').textContent = endIdx;
    }
    
    document.getElementById('comp-pag-total').textContent = totalEntries;
    
    // 4. Render rows
    const tbody = document.getElementById('comparison-industry-table-body');
    tbody.innerHTML = '';
    
    if (paginatedList.length === 0) {
        tbody.innerHTML = '<tr><td colspan="8" class="text-muted" style="text-align: center; padding: 2rem;">No matching industries found.</td></tr>';
        renderPaginationControls('comparison');
        return;
    }
    
    paginatedList.forEach(ind => {
        const tr = document.createElement('tr');
        const changeClass = ind.change_dollar >= 0 ? 'green-text' : 'red-text';
        const isCash = ind.industry === 'Cash';
        const tickersTooltip = (ind.symbols || []).join(', ');
        
        tr.innerHTML = `
            <td class="text-bold">${ind.industry}</td>
            <td><span class="badge-sector">${ind.sector || 'Unknown'}</span></td>
            <td class="text-center" title="${tickersTooltip}">
                <span class="badge-count">${ind.symbol_count}</span> <small class="text-muted">(${ind.symbols.slice(0, 3).join(', ')}${ind.symbols.length > 3 ? '...' : ''})</small>
            </td>
            <td class="text-right">${formatCurrency(ind.start_value)}</td>
            <td class="text-right">${formatCurrency(ind.end_value)}</td>
            <td class="text-right ${changeClass} text-bold">${isCash ? '-' : formatCurrency(ind.change_dollar)}</td>
            <td class="text-right ${changeClass} text-bold">${isCash ? '-' : formatPercent(ind.change_percent)}</td>
            <td class="text-right text-bold">${formatPercent(ind.weight_percent)}</td>
        `;
        tbody.appendChild(tr);
    });
    
    renderPaginationControls('comparison');
}

// Sector Comparison Table Processing
function renderSectorComparisonTable() {
    let list = [...(state.comparison.rawSectors || [])];
    
    // 1. Search Query
    const query = state.comparison.searchQuery.toLowerCase().trim();
    if (query !== '') {
        list = list.filter(item => {
            const sec = (item.sector || '').toLowerCase();
            const syms = (item.symbols || []).join(' ').toLowerCase();
            return sec.includes(query) || syms.includes(query);
        });
    }
    
    // 2. Sorting
    const sortBy = state.comparison.sortSecBy || 'change_dollar';
    const dir = state.comparison.sortSecDir === 'asc' ? 1 : -1;
    
    list.sort((a, b) => {
        let valA = a[sortBy];
        let valB = b[sortBy];
        
        if (valA === null || valA === undefined) return 1;
        if (valB === null || valB === undefined) return -1;
        
        if (typeof valA === 'string') {
            return valA.localeCompare(valB) * dir;
        }
        return (valA - valB) * dir;
    });
    
    state.comparison.filteredPositions = list;
    
    // Count Label
    document.getElementById('comp-filtered-count').textContent = `(${list.length} sectors)`;
    
    // 3. Paginate
    const pageSize = state.comparison.pageSize;
    const totalEntries = list.length;
    let paginatedList = [];
    
    if (pageSize === 'all') {
        state.comparison.currentPage = 1;
        paginatedList = list;
        document.getElementById('comp-pag-start').textContent = totalEntries > 0 ? 1 : 0;
        document.getElementById('comp-pag-end').textContent = totalEntries;
    } else {
        const limit = parseInt(pageSize);
        const totalPages = Math.ceil(totalEntries / limit) || 1;
        if (state.comparison.currentPage > totalPages) state.comparison.currentPage = totalPages;
        if (state.comparison.currentPage < 1) state.comparison.currentPage = 1;
        
        const startIdx = (state.comparison.currentPage - 1) * limit;
        const endIdx = Math.min(startIdx + limit, totalEntries);
        paginatedList = list.slice(startIdx, endIdx);
        
        document.getElementById('comp-pag-start').textContent = totalEntries > 0 ? startIdx + 1 : 0;
        document.getElementById('comp-pag-end').textContent = endIdx;
    }
    
    document.getElementById('comp-pag-total').textContent = totalEntries;
    
    // 4. Render rows
    const tbody = document.getElementById('comparison-sector-table-body');
    tbody.innerHTML = '';
    
    if (paginatedList.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" class="text-muted" style="text-align: center; padding: 2rem;">No matching sectors found.</td></tr>';
        renderPaginationControls('comparison');
        return;
    }
    
    paginatedList.forEach(sec => {
        const tr = document.createElement('tr');
        const changeClass = sec.change_dollar >= 0 ? 'green-text' : 'red-text';
        const isCash = sec.sector === 'Cash';
        
        tr.innerHTML = `
            <td class="text-bold"><span class="badge-sector">${sec.sector}</span></td>
            <td class="text-right">${formatCurrency(sec.start_value)}</td>
            <td class="text-right">${formatCurrency(sec.end_value)}</td>
            <td class="text-right ${changeClass} text-bold">${isCash ? '-' : formatCurrency(sec.change_dollar)}</td>
            <td class="text-right ${changeClass} text-bold">${isCash ? '-' : formatPercent(sec.change_percent)}</td>
            <td class="text-right text-bold">${formatPercent(sec.weight_percent)}</td>
        `;
        tbody.appendChild(tr);
    });
    
    renderPaginationControls('comparison');
}

// Bind sorting listeners to table headers
function initSortHeaders() {
    // Holdings table headers
    document.querySelectorAll('#holdings-table th.sortable').forEach(th => {
        th.addEventListener('click', () => {
            const field = th.dataset.sort;
            if (state.valuation.sortBy === field) {
                state.valuation.sortDir = state.valuation.sortDir === 'asc' ? 'desc' : 'asc';
            } else {
                state.valuation.sortBy = field;
                state.valuation.sortDir = 'desc'; // default high to low
            }
            
            // Update icons
            document.querySelectorAll('#holdings-table th.sortable i').forEach(i => {
                i.className = 'fa-solid fa-sort';
            });
            const icon = th.querySelector('i');
            icon.className = state.valuation.sortDir === 'asc' ? 'fa-solid fa-sort-up' : 'fa-solid fa-sort-down';
            
            filterAndRenderValuationTable();
        });
    });
    
    // Comparison positions table headers
    document.querySelectorAll('#comparison-table th.sortable').forEach(th => {
        th.addEventListener('click', () => {
            const field = th.dataset.sort;
            if (state.comparison.sortBy === field) {
                state.comparison.sortDir = state.comparison.sortDir === 'asc' ? 'desc' : 'asc';
            } else {
                state.comparison.sortBy = field;
                state.comparison.sortDir = 'desc';
            }
            
            // Update icons
            document.querySelectorAll('#comparison-table th.sortable i').forEach(i => {
                i.className = 'fa-solid fa-sort';
            });
            const icon = th.querySelector('i');
            icon.className = state.comparison.sortDir === 'asc' ? 'fa-solid fa-sort-up' : 'fa-solid fa-sort-down';
            
            filterAndRenderComparisonTable();
        });
    });

    // Comparison industry table headers
    document.querySelectorAll('#comparison-industry-table th.sortable').forEach(th => {
        th.addEventListener('click', () => {
            const field = th.dataset.sortInd;
            if (state.comparison.sortIndBy === field) {
                state.comparison.sortIndDir = state.comparison.sortIndDir === 'asc' ? 'desc' : 'asc';
            } else {
                state.comparison.sortIndBy = field;
                state.comparison.sortIndDir = 'desc';
            }
            
            // Update icons
            document.querySelectorAll('#comparison-industry-table th.sortable i').forEach(i => {
                i.className = 'fa-solid fa-sort';
            });
            const icon = th.querySelector('i');
            icon.className = state.comparison.sortIndDir === 'asc' ? 'fa-solid fa-sort-up' : 'fa-solid fa-sort-down';
            
            filterAndRenderComparisonTable();
        });
    });

    // Comparison sector table headers
    document.querySelectorAll('#comparison-sector-table th.sortable').forEach(th => {
        th.addEventListener('click', () => {
            const field = th.dataset.sortSec;
            if (state.comparison.sortSecBy === field) {
                state.comparison.sortSecDir = state.comparison.sortSecDir === 'asc' ? 'desc' : 'asc';
            } else {
                state.comparison.sortSecBy = field;
                state.comparison.sortSecDir = 'desc';
            }
            
            // Update icons
            document.querySelectorAll('#comparison-sector-table th.sortable i').forEach(i => {
                i.className = 'fa-solid fa-sort';
            });
            const icon = th.querySelector('i');
            icon.className = state.comparison.sortSecDir === 'asc' ? 'fa-solid fa-sort-up' : 'fa-solid fa-sort-down';
            
            filterAndRenderComparisonTable();
        });
    });

    // Ranks table headers
    document.querySelectorAll('#ranks-table th.sortable').forEach(th => {
        th.addEventListener('click', () => {
            const field = th.dataset.sort;
            const isRankField = field.endsWith('_rank');
            if (state.ranks.sortBy === field) {
                state.ranks.sortDir = state.ranks.sortDir === 'asc' ? 'desc' : 'asc';
            } else {
                state.ranks.sortBy = field;
                // Ranks are usually sorted asc (1, 2, 3...) whereas percentages are sorted desc (high to low)
                state.ranks.sortDir = isRankField ? 'asc' : 'desc';
            }
            
            // Update icons
            document.querySelectorAll('#ranks-table th.sortable i').forEach(i => {
                i.className = 'fa-solid fa-sort';
            });
            const icon = th.querySelector('i');
            icon.className = state.ranks.sortDir === 'asc' ? 'fa-solid fa-sort-up' : 'fa-solid fa-sort-down';
            
            filterAndRenderRanksTable();
        });
    });
}

// Bind search and size controls
function initToolbarControls() {
    // Valuation Search
    const searchVal = document.getElementById('search-input');
    searchVal.addEventListener('input', (e) => {
        state.valuation.searchQuery = e.target.value;
        state.valuation.currentPage = 1;
        filterAndRenderValuationTable();
    });
    
    // Valuation Page Size
    const sizeVal = document.getElementById('page-size-select');
    sizeVal.addEventListener('change', (e) => {
        state.valuation.pageSize = e.target.value;
        state.valuation.currentPage = 1;
        filterAndRenderValuationTable();
    });
    
    // Comparison Search
    const searchComp = document.getElementById('compare-search-input');
    searchComp.addEventListener('input', (e) => {
        state.comparison.searchQuery = e.target.value;
        state.comparison.currentPage = 1;
        filterAndRenderComparisonTable();
    });
    
    // Comparison Page Size
    const sizeComp = document.getElementById('compare-page-size-select');
    sizeComp.addEventListener('change', (e) => {
        state.comparison.pageSize = e.target.value;
        state.comparison.currentPage = 1;
        filterAndRenderComparisonTable();
    });

    // Comparison View Mode Toggle (Positions / Industry / Sector)
    document.querySelectorAll('#comp-view-mode-toggle button').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('#comp-view-mode-toggle button').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            state.comparison.viewMode = btn.dataset.view;
            state.comparison.currentPage = 1;
            
            // Toggle table containers
            document.getElementById('comp-positions-table-container').classList.toggle('hidden', state.comparison.viewMode !== 'positions');
            document.getElementById('comp-industry-table-container').classList.toggle('hidden', state.comparison.viewMode !== 'industry');
            document.getElementById('comp-sector-table-container').classList.toggle('hidden', state.comparison.viewMode !== 'sector');
            
            // Update Title
            const titleEl = document.getElementById('comp-table-title');
            if (state.comparison.viewMode === 'positions') titleEl.textContent = 'Holdings Valuation Delta';
            else if (state.comparison.viewMode === 'industry') titleEl.textContent = 'Performance by Industry';
            else if (state.comparison.viewMode === 'sector') titleEl.textContent = 'Performance by Sector';
            
            filterAndRenderComparisonTable();
        });
    });
    
    // Refresh Button click
    document.getElementById('btn-refresh').addEventListener('click', () => {
        loadValuationData();
    });
    
    // Compare Button click
    document.getElementById('btn-compare').addEventListener('click', () => {
        loadComparisonData();
    });

    // Ranks Search Input
    const searchRanks = document.getElementById('ranks-search-input');
    searchRanks.addEventListener('input', (e) => {
        state.ranks.searchQuery = e.target.value;
        state.ranks.currentPage = 1;
        filterAndRenderRanksTable();
    });

    // Ranks Period select
    const periodRanks = document.getElementById('rank-period-select');
    periodRanks.addEventListener('change', (e) => {
        state.ranks.period = e.target.value;
        state.ranks.currentPage = 1;
        loadRanksData();
    });

    // Ranks Portfolio select
    const portRanks = document.getElementById('rank-port-select');
    portRanks.addEventListener('change', (e) => {
        state.ranks.portfolio = e.target.value;
        state.ranks.currentPage = 1;
        loadRanksData();
    });

    // Ranks Industry select
    const indRanks = document.getElementById('rank-industry-select');
    indRanks.addEventListener('change', (e) => {
        state.ranks.industry = e.target.value;
        state.ranks.currentPage = 1;
        loadRanksData();
    });

    // Ranks Slider Threshold Input
    const sliderRanks = document.getElementById('rank-slider-input');
    const sliderVal = document.getElementById('rank-slider-val');
    sliderRanks.addEventListener('input', (e) => {
        const val = parseInt(e.target.value);
        sliderVal.textContent = val === 100 ? 'All' : `Top ${val}`;
        state.ranks.rankFilter = val;
        state.ranks.currentPage = 1;
        loadRanksData();
    });

    // Ranks Step Mode radio buttons
    const stepRadios = document.querySelectorAll('input[name="rank-daily-step"]');
    stepRadios.forEach(radio => {
        radio.addEventListener('change', (e) => {
            state.ranks.dailyStep = e.target.value === 'true';
            state.ranks.currentPage = 1;
            loadRanksData();
        });
    });

    // Detail Panel close button click
    const btnCloseDetail = document.getElementById('btn-close-detail');
    btnCloseDetail.addEventListener('click', () => {
        document.getElementById('ranks-detail-panel').classList.add('hidden');
    });
}

// Load Options (folders, portfolios, sectors, industries) for Rankings & Comparison
async function loadRanksOptions() {
    try {
        const res = await fetch('/data/ticker-ranks/options');
        if (!res.ok) throw new Error('Failed to load ranking options');
        const data = await res.json();
        
        state.ranks.sectorsIndustries = data.sectors_industries;
        state.ranks.dirsPortfolios = data.dirs_portfolios;
        state.ranks.optionsLoaded = true;
        
        populateRanksFilters();
        populateComparisonFilters();
    } catch (err) {
        showError('Error loading options: ' + err.message);
    }
}

// Dynamically refresh sector and industry options for rankings based on selected folder/portfolio
async function refreshRanksSectors(folder, portfolio) {
    try {
        let url = '/data/ticker-ranks/options';
        const params = [];
        if (folder) params.push(`directory=${encodeURIComponent(folder)}`);
        if (portfolio) params.push(`portfolio=${encodeURIComponent(portfolio)}`);
        if (params.length > 0) url += `?${params.join('&')}`;

        const res = await fetch(url);
        if (res.ok) {
            const data = await res.json();
            state.ranks.sectorsIndustries = data.sectors_industries || {};
            
            const sectorSelect = document.getElementById('rank-sector-select');
            if (sectorSelect) {
                const prevSector = state.ranks.sector;
                sectorSelect.innerHTML = '<option value="">-- All Sectors --</option>';
                Object.keys(state.ranks.sectorsIndustries).sort().forEach(sec => {
                    const opt = document.createElement('option');
                    opt.value = sec;
                    opt.textContent = sec;
                    sectorSelect.appendChild(opt);
                });
                
                if (prevSector && state.ranks.sectorsIndustries[prevSector]) {
                    sectorSelect.value = prevSector;
                } else {
                    state.ranks.sector = '';
                    sectorSelect.value = '';
                }
            }
            populateRanksIndustries(state.ranks.sector);
        }
    } catch (e) {
        console.error('Error refreshing ranks sectors:', e);
    }
}

// Update comparison sector dropdown based on actual records returned in comparison data
function updateComparisonSectorOptions(data) {
    const sectorSelect = document.getElementById('compare-sector-select');
    if (!sectorSelect) return;

    // Collect distinct sectors and industries from the positions dataset
    const sectorIndustries = {};
    (data.positions || []).forEach(p => {
        const sec = p.sector;
        const ind = p.industry;
        if (sec && sec !== 'Unknown') {
            if (!sectorIndustries[sec]) sectorIndustries[sec] = new Set();
            if (ind && ind !== 'Unknown') sectorIndustries[sec].add(ind);
        }
    });

    state.comparison.availableSectorIndustries = sectorIndustries;

    // Rebuild Sector dropdown preserving current value if still valid
    const prevSector = state.comparison.sector;
    sectorSelect.innerHTML = '<option value="">-- All Sectors --</option>';
    Object.keys(sectorIndustries).sort().forEach(sec => {
        const opt = document.createElement('option');
        opt.value = sec;
        opt.textContent = sec;
        sectorSelect.appendChild(opt);
    });

    if (prevSector && sectorIndustries[prevSector]) {
        sectorSelect.value = prevSector;
    } else if (prevSector && !sectorIndustries[prevSector]) {
        state.comparison.sector = '';
        sectorSelect.value = '';
    }

    populateComparisonIndustries(state.comparison.sector);
}

// Populate Comparison Filter Dropdowns
function populateComparisonFilters() {
    const dirSelect = document.getElementById('compare-dir-select');
    const sectorSelect = document.getElementById('compare-sector-select');
    if (!dirSelect || !sectorSelect) return;
    
    // Clear and populate Folders
    dirSelect.innerHTML = '<option value="">-- All Folders --</option>';
    Object.keys(state.ranks.dirsPortfolios || {}).forEach(folder => {
        const opt = document.createElement('option');
        opt.value = folder;
        opt.textContent = folder;
        dirSelect.appendChild(opt);
    });
    
    // Dynamic dependency listeners
    dirSelect.addEventListener('change', (e) => {
        state.comparison.directory = e.target.value;
        state.comparison.portfolio = '';
        state.comparison.sector = '';
        state.comparison.industry = '';
        state.comparison.currentPage = 1;
        populateComparisonPortfolios(e.target.value);
        loadComparisonData();
    });
    
    const portSelect = document.getElementById('compare-port-select');
    if (portSelect) {
        portSelect.addEventListener('change', (e) => {
            state.comparison.portfolio = e.target.value;
            state.comparison.sector = '';
            state.comparison.industry = '';
            state.comparison.currentPage = 1;
            loadComparisonData();
        });
    }
    
    sectorSelect.addEventListener('change', (e) => {
        state.comparison.sector = e.target.value;
        state.comparison.industry = '';
        state.comparison.currentPage = 1;
        populateComparisonIndustries(e.target.value);
        loadComparisonData();
    });
    
    const indSelect = document.getElementById('compare-industry-select');
    if (indSelect) {
        indSelect.addEventListener('change', (e) => {
            state.comparison.industry = e.target.value;
            state.comparison.currentPage = 1;
            loadComparisonData();
        });
    }
}

function populateComparisonPortfolios(folder) {
    const portSelect = document.getElementById('compare-port-select');
    if (!portSelect) return;
    portSelect.innerHTML = '<option value="">-- All Portfolios --</option>';
    if (folder && state.ranks.dirsPortfolios && state.ranks.dirsPortfolios[folder]) {
        state.ranks.dirsPortfolios[folder].forEach(port => {
            const opt = document.createElement('option');
            opt.value = port;
            opt.textContent = port;
            portSelect.appendChild(opt);
        });
    }
}

function populateComparisonIndustries(sector) {
    const indSelect = document.getElementById('compare-industry-select');
    if (!indSelect) return;
    indSelect.innerHTML = '<option value="">-- All Industries --</option>';
    
    const secIndMap = state.comparison.availableSectorIndustries || {};
    let industries = [];
    if (sector && secIndMap[sector]) {
        industries = Array.from(secIndMap[sector]).sort();
    } else if (sector && state.ranks.sectorsIndustries && state.ranks.sectorsIndustries[sector]) {
        industries = state.ranks.sectorsIndustries[sector];
    }
    
    industries.forEach(ind => {
        const opt = document.createElement('option');
        opt.value = ind;
        opt.textContent = ind;
        indSelect.appendChild(opt);
    });
}

// Populate Rankings Filter Dropdowns
function populateRanksFilters() {
    const dirSelect = document.getElementById('rank-dir-select');
    const sectorSelect = document.getElementById('rank-sector-select');
    if (!dirSelect || !sectorSelect) return;
    
    // Clear and populate Folders
    dirSelect.innerHTML = '<option value="">-- All Folders --</option>';
    Object.keys(state.ranks.dirsPortfolios).forEach(folder => {
        const opt = document.createElement('option');
        opt.value = folder;
        opt.textContent = folder;
        dirSelect.appendChild(opt);
    });
    
    // Clear and populate Sectors
    sectorSelect.innerHTML = '<option value="">-- All Sectors --</option>';
    Object.keys(state.ranks.sectorsIndustries).sort().forEach(sector => {
        const opt = document.createElement('option');
        opt.value = sector;
        opt.textContent = sector;
        sectorSelect.appendChild(opt);
    });
    
    // Wire up dynamic dependency listeners
    dirSelect.addEventListener('change', async (e) => {
        state.ranks.directory = e.target.value;
        state.ranks.portfolio = '';
        state.ranks.sector = '';
        state.ranks.industry = '';
        state.ranks.currentPage = 1;
        populateRanksPortfolios(e.target.value);
        await refreshRanksSectors(e.target.value, '');
        loadRanksData();
    });
    
    const portSelect = document.getElementById('rank-port-select');
    if (portSelect) {
        portSelect.addEventListener('change', async (e) => {
            state.ranks.portfolio = e.target.value;
            state.ranks.sector = '';
            state.ranks.industry = '';
            state.ranks.currentPage = 1;
            await refreshRanksSectors(state.ranks.directory, e.target.value);
            loadRanksData();
        });
    }
    
    sectorSelect.addEventListener('change', (e) => {
        state.ranks.sector = e.target.value;
        state.ranks.industry = '';
        state.ranks.currentPage = 1;
        populateRanksIndustries(e.target.value);
        loadRanksData();
    });
}

function populateRanksPortfolios(folder) {
    const portSelect = document.getElementById('rank-port-select');
    if (!portSelect) return;
    portSelect.innerHTML = '<option value="">-- All Portfolios --</option>';
    if (folder && state.ranks.dirsPortfolios[folder]) {
        state.ranks.dirsPortfolios[folder].forEach(port => {
            const opt = document.createElement('option');
            opt.value = port;
            opt.textContent = port;
            portSelect.appendChild(opt);
        });
    }
}

function populateRanksIndustries(sector) {
    const indSelect = document.getElementById('rank-industry-select');
    if (!indSelect) return;
    indSelect.innerHTML = '<option value="">-- All Industries --</option>';
    if (sector && state.ranks.sectorsIndustries[sector]) {
        state.ranks.sectorsIndustries[sector].forEach(ind => {
            const opt = document.createElement('option');
            opt.value = ind;
            opt.textContent = ind;
            indSelect.appendChild(opt);
        });
    }
}

// Load Rankings Data from Server
async function loadRanksData() {
    showLoading(true);
    try {
        let url = `/data/ticker-ranks?period=${state.ranks.period}&daily_step=${state.ranks.dailyStep}`;
        if (state.ranks.directory) url += `&directory=${state.ranks.directory}`;
        if (state.ranks.portfolio) url += `&portfolio=${state.ranks.portfolio}`;
        if (state.ranks.sector) url += `&sector=${encodeURIComponent(state.ranks.sector)}`;
        if (state.ranks.industry) url += `&industry=${encodeURIComponent(state.ranks.industry)}`;
        if (state.ranks.rankFilter < 100) url += `&rank_filter=${state.ranks.rankFilter}`;
        
        const res = await fetch(url);
        if (!res.ok) throw new Error('Failed to load ranking data');
        state.ranks.rawTickers = await res.json();
        state.ranks.dataLoaded = true;
        
        filterAndRenderRanksTable();
    } catch (err) {
        showError('Error loading ranking data: ' + err.message);
    } finally {
        showLoading(false);
    }
}

// Filter and Render the Ranks Table
function filterAndRenderRanksTable() {
    let tickers = [...state.ranks.rawTickers];
    
    // Apply client-side text search
    if (state.ranks.searchQuery) {
        const query = state.ranks.searchQuery.toUpperCase();
        tickers = tickers.filter(t => t.ticker.toUpperCase().includes(query));
    }
    
    // Sort
    const field = state.ranks.sortBy;
    const dir = state.ranks.sortDir === 'asc' ? 1 : -1;
    tickers.sort((a, b) => {
        let valA = a[field];
        let valB = b[field];
        
        if (valA === null || valA === undefined) return 1;
        if (valB === null || valB === undefined) return -1;
        
        if (typeof valA === 'string') {
            return valA.localeCompare(valB) * dir;
        }
        return (valA - valB) * dir;
    });
    
    state.ranks.filteredTickers = tickers;
    document.getElementById('ranks-filtered-count').textContent = `(${tickers.length} tickers)`;
    
    // Pagination
    const total = tickers.length;
    const size = state.ranks.pageSize === 'all' ? total : parseInt(state.ranks.pageSize);
    const totalPages = Math.ceil(total / size) || 1;
    
    if (state.ranks.currentPage > totalPages) {
        state.ranks.currentPage = totalPages;
    }
    
    const startIdx = (state.ranks.currentPage - 1) * size;
    const endIdx = Math.min(startIdx + size, total);
    const paginated = tickers.slice(startIdx, endIdx);
    
    // Update pagination info label
    document.getElementById('ranks-pag-start').textContent = total === 0 ? 0 : startIdx + 1;
    document.getElementById('ranks-pag-end').textContent = endIdx;
    document.getElementById('ranks-pag-total').textContent = total;
    
    // Render Rows
    const tbody = document.getElementById('ranks-table-body');
    tbody.innerHTML = '';
    
    if (paginated.length === 0) {
        tbody.innerHTML = `<tr><td colspan="8" class="text-center text-muted">No ranked tickers found matching current filters.</td></tr>`;
        renderRanksPagination(totalPages);
        return;
    }
    
    paginated.forEach(t => {
        const tr = document.createElement('tr');
        tr.className = 'clickable-row';
        tr.innerHTML = `
            <td class="text-bold">${t.ticker}</td>
            <td class="text-right rank-highlight">#${t.risk_reward_rank}</td>
            <td class="text-right ${t.over_pc >= 0 ? 'green-text' : 'red-text'}">${t.over_pc.toFixed(2)}%</td>
            <td class="text-right">${t.pc_mean.toFixed(3)}%</td>
            <td class="text-right">${t.pc_std.toFixed(3)}%</td>
            <td class="text-right">#${t.rel_strength_ind_rank}</td>
            <td class="text-right">#${t.stretch_score_rank}</td>
            <td class="text-right">#${t.kelly_fraction_rank}</td>
        `;
        tr.addEventListener('click', () => showRanksDetail(t.ticker));
        tbody.appendChild(tr);
    });
    
    renderRanksPagination(totalPages);
}

// Render Rankings Pagination Controls
function renderRanksPagination(totalPages) {
    const nav = document.getElementById('ranks-pagination-nav');
    nav.innerHTML = '';
    
    if (totalPages <= 1) return;
    
    // Prev Button
    const prevBtn = document.createElement('button');
    prevBtn.className = `btn btn-secondary btn-sm ${state.ranks.currentPage === 1 ? 'disabled' : ''}`;
    prevBtn.innerHTML = '<i class="fa-solid fa-angle-left"></i>';
    prevBtn.addEventListener('click', () => {
        if (state.ranks.currentPage > 1) {
            state.ranks.currentPage--;
            filterAndRenderRanksTable();
        }
    });
    nav.appendChild(prevBtn);
    
    // Page Numbers
    for (let i = 1; i <= totalPages; i++) {
        if (i === 1 || i === totalPages || Math.abs(state.ranks.currentPage - i) <= 1) {
            const pageBtn = document.createElement('button');
            pageBtn.className = `btn btn-sm ${state.ranks.currentPage === i ? 'btn-primary' : 'btn-secondary'}`;
            pageBtn.textContent = i;
            pageBtn.addEventListener('click', () => {
                state.ranks.currentPage = i;
                filterAndRenderRanksTable();
            });
            nav.appendChild(pageBtn);
        } else if (i === 2 || i === totalPages - 1) {
            const ellipsis = document.createElement('span');
            ellipsis.className = 'pagination-ellipsis';
            ellipsis.textContent = '...';
            nav.appendChild(ellipsis);
        }
    }
    
    // Next Button
    const nextBtn = document.createElement('button');
    nextBtn.className = `btn btn-secondary btn-sm ${state.ranks.currentPage === totalPages ? 'disabled' : ''}`;
    nextBtn.innerHTML = '<i class="fa-solid fa-angle-right"></i>';
    nextBtn.addEventListener('click', () => {
        if (state.ranks.currentPage < totalPages) {
            state.ranks.currentPage++;
            filterAndRenderRanksTable();
        }
    });
    nav.appendChild(nextBtn);
}

// Show Ticker Rankings Multi-period Detail Table
async function showRanksDetail(ticker) {
    const panel = document.getElementById('ranks-detail-panel');
    panel.classList.remove('hidden');
    
    document.getElementById('detail-ticker-name').textContent = ticker;
    document.getElementById('detail-company-info').textContent = 'Loading profile details...';
    
    const container = document.getElementById('detail-periods-container');
    container.innerHTML = '<tr><td colspan="9" style="text-align:center;padding:2rem;"><div class="spinner"></div></td></tr>';
    
    try {
        let url = `/data/ticker-ranks/detail?ticker=${ticker}&daily_step=${state.ranks.dailyStep}`;
        if (state.ranks.rankFilter < 100) url += `&rank_filter=${state.ranks.rankFilter}`;
        
        const res = await fetch(url);
        if (!res.ok) throw new Error('Failed to load ticker detail');
        const periods = await res.json();
        
        container.innerHTML = '';
        if (periods.length === 0) {
            container.innerHTML = '<tr><td colspan="9" class="text-muted" style="text-align:center;padding:1rem;">No rankings records available for this ticker under current filters.</td></tr>';
            return;
        }
        
        // Update profile labels
        const first = periods[0];
        document.getElementById('detail-company-info').textContent = `${first.sector || 'Unknown'} — ${first.industry || 'Unknown'}`;
        
        periods.forEach(p => {
            const dateRange = formatDateRange(p['Date Range'] || '');
            const row = document.createElement('tr');
            row.innerHTML = `
                <td><strong>${p.Period}</strong></td>
                <td class="text-muted">${dateRange}</td>
                <td class="text-right rank-highlight">#${p.risk_reward_rank}</td>
                <td class="text-right ${p.over_pc >= 0 ? 'green-text' : 'red-text'}">${p.over_pc.toFixed(2)}%</td>
                <td class="text-right">${p.pc_mean.toFixed(3)}%</td>
                <td class="text-right">${p.pc_std.toFixed(3)}%</td>
                <td class="text-right ${p.rel_strength_ind !== null && p.rel_strength_ind !== undefined ? (p.rel_strength_ind >= 0 ? 'green-text' : 'red-text') : ''}">${p.rel_strength_ind !== null && p.rel_strength_ind !== undefined ? (p.rel_strength_ind >= 0 ? '+' : '') + p.rel_strength_ind.toFixed(2) + '%' : 'N/A'} <span class="rank-highlight">#${p.rel_strength_ind_rank}</span></td>
                <td class="text-right">${p.stretch_score.toFixed(2)} <span class="rank-highlight">#${p.stretch_score_rank}</span></td>
                <td class="text-right">${p.kelly_fraction.toFixed(2)} <span class="rank-highlight">#${p.kelly_fraction_rank}</span></td>
            `;
            container.appendChild(row);
        });
    } catch (err) {
        container.innerHTML = `<tr><td colspan="9" class="red-text" style="text-align:center;padding:1rem;">Error: ${err.message}</td></tr>`;
    }
}

// Format date range string from "YYYY-MM-DD to YYYY-MM-DD" to "Jul 1 to Jul 10"
function formatDateRange(rangeStr) {
    if (!rangeStr) return '';
    const parts = rangeStr.split(' to ');
    if (parts.length !== 2) return rangeStr;
    
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    
    function fmtDate(dateStr) {
        const d = new Date(dateStr + 'T00:00:00');
        if (isNaN(d)) return dateStr;
        return `${months[d.getMonth()]} ${d.getDate()}`;
    }
    
    return `${fmtDate(parts[0])} – ${fmtDate(parts[1])}`;
}

// ================= HOLDING SECTOR VALUE VIEW LOGIC =================

const SECTOR_VALUE_COLORS = [
    '#3b82f6', '#ec4899', '#10b981', '#ef4444', '#a855f7',
    '#f59e0b', '#06b6d4', '#6366f1', '#14b8a6', '#f97316',
    '#84cc16', '#e11d48', '#8b5cf6', '#0ea5e9'
];

function getEquityPositionsForSectorView() {
    const positions = state.valuation.rawPositions || [];
    return positions.filter(p => {
        const sym = (p.symbol || '').toUpperCase();
        const sec = (p.sector || '').toUpperCase();
        return sym !== 'MONEY MARKET' && sec !== 'CASH' && (p.dynamic_value || 0) > 0;
    });
}

function renderSectorValueDashboard() {
    const totals = state.valuation.totals || {};
    const equityPositions = getEquityPositionsForSectorView();

    const totalVal = totals.total_value || 0;
    const cashVal = totals.cash_value || 0;
    const equityVal = equityPositions.reduce((acc, p) => acc + (p.dynamic_value || 0), 0);
    const equityPct = totalVal > 0 ? (equityVal / totalVal * 100) : 0;
    const cashPct = totalVal > 0 ? (cashVal / totalVal * 100) : 0;

    // Group equity positions by sector (Money Market excluded)
    const sectorMap = {};
    equityPositions.forEach(p => {
        const sec = p.sector || 'Unknown';
        if (!sectorMap[sec]) sectorMap[sec] = 0;
        sectorMap[sec] += (p.dynamic_value || 0);
    });

    const sectors = Object.entries(sectorMap)
        .map(([sector, total_value]) => ({ sector, total_value }))
        .sort((a, b) => b.total_value - a.total_value);

    // Update KPI cards
    const elTotal = document.getElementById('sv-total-val');
    if (!elTotal) return;
    elTotal.textContent = formatCurrency(totalVal);
    document.getElementById('sv-equity-val').textContent = formatCurrency(equityVal);
    document.getElementById('sv-equity-pct').textContent = `${equityPct.toFixed(1)}% of Total`;
    document.getElementById('sv-cash-val').textContent = formatCurrency(cashVal);
    document.getElementById('sv-cash-pct').textContent = `${cashPct.toFixed(1)}% of Total`;
    document.getElementById('sv-sector-count').textContent = sectors.length;
    document.getElementById('sv-equity-positions').textContent = `${equityPositions.length} equity tickers`;

    renderSectorValueChart(sectors, equityVal);

    // Preserve selection if still present after refresh
    if (state.sectorValue.selectedSector && sectorMap[state.sectorValue.selectedSector]) {
        selectSectorValueSector(state.sectorValue.selectedSector, true);
    } else {
        state.sectorValue.selectedSector = null;
        state.sectorValue.selectedIndustry = null;
        const placeholder = document.getElementById('sv-right-chart-placeholder');
        const wrapper = document.getElementById('sv-right-chart-wrapper');
        const detailsSec = document.getElementById('sector-details-section');
        const tickCard = document.getElementById('sector-ticker-details-card');
        if (placeholder) placeholder.classList.remove('hidden');
        if (wrapper) wrapper.classList.add('hidden');
        if (detailsSec) detailsSec.classList.add('hidden');
        if (tickCard) tickCard.classList.add('hidden');
    }
}

function renderSectorValueChart(sectors, totalEquityVal) {
    const canvas = document.getElementById('sector-value-chart');
    if (!canvas) return;

    if (state.sectorValue.sectorChart) {
        state.sectorValue.sectorChart.destroy();
    }

    const labels = sectors.map(s => s.sector);
    const values = sectors.map(s => s.total_value);
    const colors = sectors.map((_, idx) => SECTOR_VALUE_COLORS[idx % SECTOR_VALUE_COLORS.length]);

    state.sectorValue.sectorChart = new Chart(canvas.getContext('2d'), {
        type: 'doughnut',
        data: {
            labels,
            datasets: [{
                data: values,
                backgroundColor: colors,
                borderColor: '#0e1424',
                borderWidth: 2,
                hoverOffset: 10
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            cutout: '42%',
            onClick: (event, elements) => {
                if (elements && elements.length > 0) {
                    const idx = elements[0].index;
                    const clickedSector = labels[idx];
                    if (clickedSector) {
                        selectSectorValueSector(clickedSector, false);
                    }
                }
            },
            plugins: {
                legend: {
                    position: 'right',
                    labels: {
                        color: '#cbd5e1',
                        font: { family: 'Inter', size: 12 },
                        padding: 14,
                        usePointStyle: true,
                        pointStyle: 'rect'
                    },
                    onClick: (e, legendItem) => {
                        const clickedSector = legendItem.text;
                        if (clickedSector) {
                            selectSectorValueSector(clickedSector, false);
                        }
                    }
                },
                tooltip: {
                    backgroundColor: 'rgba(15, 23, 42, 0.95)',
                    titleColor: '#f8fafc',
                    bodyColor: '#e2e8f0',
                    borderColor: 'rgba(255, 255, 255, 0.1)',
                    borderWidth: 1,
                    padding: 12,
                    callbacks: {
                        label: (ctx) => {
                            const val = ctx.parsed || 0;
                            const pct = totalEquityVal > 0 ? (val / totalEquityVal * 100).toFixed(2) : '0.00';
                            return ` ${ctx.label}: ${formatCurrency(val)} (${pct}%)`;
                        }
                    }
                }
            }
        }
    });
}

function selectSectorValueSector(sectorName, keepIndustry) {
    state.sectorValue.selectedSector = sectorName;
    if (!keepIndustry) {
        state.sectorValue.selectedIndustry = null;
    }

    const sectorPositions = getEquityPositionsForSectorView().filter(
        p => (p.sector || 'Unknown') === sectorName
    );

    // Aggregate by Industry within the selected Sector
    const indMap = {};
    let sectorTotal = 0;
    sectorPositions.forEach(p => {
        const ind = p.industry || 'Unknown';
        const val = p.dynamic_value || 0;
        sectorTotal += val;
        if (!indMap[ind]) {
            indMap[ind] = { industry: ind, tickers: [], positions: [], total_value: 0 };
        }
        indMap[ind].tickers.push(p.symbol);
        indMap[ind].positions.push(p);
        indMap[ind].total_value += val;
    });

    const industries = Object.values(indMap).map(item => ({
        ...item,
        tickers_str: item.tickers.slice().sort().join(', ')
    }));

    // Update Right Doughnut Chart: Industries in <Sector>
    document.getElementById('sv-right-chart-title').textContent = `Industries in ${sectorName}`;
    document.getElementById('sv-right-chart-subtitle').textContent =
        `${industries.length} ${industries.length === 1 ? 'industry' : 'industries'} · ${formatCurrency(sectorTotal)}`;
    document.getElementById('sv-right-chart-placeholder').classList.add('hidden');
    document.getElementById('sv-right-chart-wrapper').classList.remove('hidden');

    renderSectorIndustriesChart(industries, sectorTotal);

    // Show Details Section & render Industries table
    document.getElementById('sv-details-heading').textContent = `Details for Sector: ${sectorName}`;
    document.getElementById('sector-details-section').classList.remove('hidden');

    renderSectorIndustriesTable(industries);

    // Show/hide Ticker Details table on the right
    const tickCard = document.getElementById('sector-ticker-details-card');
    if (state.sectorValue.selectedIndustry && indMap[state.sectorValue.selectedIndustry]) {
        renderSectorTickerDetailsTable(
            state.sectorValue.selectedIndustry,
            indMap[state.sectorValue.selectedIndustry].positions
        );
        tickCard.classList.remove('hidden');
    } else {
        tickCard.classList.add('hidden');
    }
}

function renderSectorIndustriesChart(industries, sectorTotal) {
    const canvas = document.getElementById('sector-industries-chart');
    if (!canvas) return;

    if (state.sectorValue.industriesChart) {
        state.sectorValue.industriesChart.destroy();
    }

    const sorted = industries.slice().sort((a, b) => b.total_value - a.total_value);
    const labels = sorted.map(i => i.industry);
    const values = sorted.map(i => i.total_value);
    const colors = sorted.map((_, idx) => SECTOR_VALUE_COLORS[idx % SECTOR_VALUE_COLORS.length]);

    state.sectorValue.industriesChart = new Chart(canvas.getContext('2d'), {
        type: 'doughnut',
        data: {
            labels,
            datasets: [{
                data: values,
                backgroundColor: colors,
                borderColor: '#0e1424',
                borderWidth: 2,
                hoverOffset: 10
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            cutout: '42%',
            onClick: (event, elements) => {
                if (elements && elements.length > 0) {
                    const clickedInd = labels[elements[0].index];
                    if (clickedInd) {
                        selectSectorValueIndustry(clickedInd);
                    }
                }
            },
            plugins: {
                legend: {
                    position: 'right',
                    labels: {
                        color: '#cbd5e1',
                        font: { family: 'Inter', size: 12 },
                        padding: 14,
                        usePointStyle: true,
                        pointStyle: 'rect'
                    },
                    onClick: (e, legendItem) => {
                        if (legendItem.text) {
                            selectSectorValueIndustry(legendItem.text);
                        }
                    }
                },
                tooltip: {
                    backgroundColor: 'rgba(15, 23, 42, 0.95)',
                    titleColor: '#f8fafc',
                    bodyColor: '#e2e8f0',
                    borderColor: 'rgba(255, 255, 255, 0.1)',
                    borderWidth: 1,
                    padding: 12,
                    callbacks: {
                        label: (ctx) => {
                            const val = ctx.parsed || 0;
                            const pct = sectorTotal > 0 ? (val / sectorTotal * 100).toFixed(2) : '0.00';
                            return ` ${ctx.label}: ${formatCurrency(val)} (${pct}%)`;
                        }
                    }
                }
            }
        }
    });
}

function renderSectorIndustriesTable(industries) {
    const tbody = document.getElementById('sv-industries-tbody');
    const countEl = document.getElementById('sv-industry-count');
    if (!tbody) return;

    const { sortIndBy, sortIndDir, selectedIndustry } = state.sectorValue;
    const sorted = industries.slice().sort((a, b) => {
        let valA = a[sortIndBy];
        let valB = b[sortIndBy];
        if (typeof valA === 'string') {
            return sortIndDir === 'asc' ? valA.localeCompare(valB) : valB.localeCompare(valA);
        }
        return sortIndDir === 'asc' ? (valA - valB) : (valB - valA);
    });

    countEl.textContent = `(${sorted.length} ${sorted.length === 1 ? 'industry' : 'industries'})`;
    tbody.innerHTML = '';

    sorted.forEach(item => {
        const isSelected = selectedIndustry === item.industry;
        const tr = document.createElement('tr');
        if (isSelected) tr.classList.add('sector-row-selected');

        tr.innerHTML = `
            <td class="radio-col">
                <input type="radio" name="sv-industry-radio" ${isSelected ? 'checked' : ''} aria-label="Select ${item.industry}">
            </td>
            <td><strong>${item.industry}</strong></td>
            <td class="text-muted">${item.tickers_str}</td>
            <td class="text-right"><strong>${formatCurrency(item.total_value)}</strong></td>
        `;

        tr.addEventListener('click', () => {
            selectSectorValueIndustry(item.industry);
        });
        tbody.appendChild(tr);
    });
}

function selectSectorValueIndustry(industryName) {
    state.sectorValue.selectedIndustry = industryName;
    if (state.sectorValue.selectedSector) {
        selectSectorValueSector(state.sectorValue.selectedSector, true);
    }
}

function renderSectorTickerDetailsTable(industryName, positions) {
    const tbody = document.getElementById('sv-tickers-tbody');
    const titleEl = document.getElementById('sv-ticker-details-title');
    const countEl = document.getElementById('sv-ticker-details-count');
    if (!tbody) return;

    const { sortTickBy, sortTickDir } = state.sectorValue;
    const sorted = positions.slice().sort((a, b) => {
        let valA = a[sortTickBy];
        let valB = b[sortTickBy];
        if (typeof valA === 'string') {
            return sortTickDir === 'asc' ? valA.localeCompare(valB) : valB.localeCompare(valA);
        }
        return sortTickDir === 'asc' ? ((valA || 0) - (valB || 0)) : ((valB || 0) - (valA || 0));
    });

    titleEl.textContent = `Ticker Details — ${industryName}`;
    countEl.textContent = `(${sorted.length} ${sorted.length === 1 ? 'ticker' : 'tickers'})`;
    tbody.innerHTML = '';

    sorted.forEach(pos => {
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td><strong>${pos.symbol}</strong></td>
            <td class="text-right"><strong>${formatCurrency(pos.dynamic_value)}</strong></td>
        `;
        tbody.appendChild(tr);
    });
}

function initSectorValueSortHeaders() {
    document.querySelectorAll('#sv-industries-table th[data-sv-ind-sort]').forEach(th => {
        th.addEventListener('click', () => {
            const field = th.getAttribute('data-sv-ind-sort');
            if (state.sectorValue.sortIndBy === field) {
                state.sectorValue.sortIndDir = state.sectorValue.sortIndDir === 'asc' ? 'desc' : 'asc';
            } else {
                state.sectorValue.sortIndBy = field;
                state.sectorValue.sortIndDir = field === 'industry' ? 'asc' : 'desc';
            }
            if (state.sectorValue.selectedSector) {
                selectSectorValueSector(state.sectorValue.selectedSector, true);
            }
        });
    });

    document.querySelectorAll('#sv-tickers-table th[data-sv-tick-sort]').forEach(th => {
        th.addEventListener('click', () => {
            const field = th.getAttribute('data-sv-tick-sort');
            if (state.sectorValue.sortTickBy === field) {
                state.sectorValue.sortTickDir = state.sectorValue.sortTickDir === 'asc' ? 'desc' : 'asc';
            } else {
                state.sectorValue.sortTickBy = field;
                state.sectorValue.sortTickDir = field === 'symbol' ? 'asc' : 'desc';
            }
            if (state.sectorValue.selectedSector) {
                selectSectorValueSector(state.sectorValue.selectedSector, true);
            }
        });
    });
}

// Application Startup
document.addEventListener('DOMContentLoaded', () => {
    initTabs();
    initSortHeaders();
    initSectorValueSortHeaders();
    initToolbarControls();
    
    // Initial fetch of current portfolio data
    loadValuationData();
});
