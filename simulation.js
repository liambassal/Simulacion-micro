// ==========================================
// Oligopoly ABM Simulation (Spatial Network)
// ==========================================

// Config & State
const config = {
    gridSize: 10, // 10x10 = 100 nodes
    numNodes: 100,
    linkDistance: 40,
    colors: {
        'C': '#06b6d4',   // Cyan
        'D': '#ef4444',   // Red
        'TFT': '#a855f7'  // Purple
    }
};

let state = {
    nodes: [],
    links: [],
    round: 0,
    isPlaying: false,
    intervalId: null,
    params: {
        t: 5, r: 3, p: 1, s: 0, beta: 1.0
    },
    history: {
        labels: [],
        c: [], d: [], tft: []
    }
};

// DOM Elements
const d3Container = document.getElementById('d3-container');
const btnPlay = document.getElementById('btn-play');
const btnPause = document.getElementById('btn-pause');
const btnStep = document.getElementById('btn-step');
const btnReset = document.getElementById('btn-reset');
const btnScen1 = document.getElementById('btn-scen1');
const btnScen2 = document.getElementById('btn-scen2');

// Parameters DOM
const inputs = ['t', 'r', 'p', 's', 'beta'];
inputs.forEach(p => {
    const el = document.getElementById(`param-${p}`);
    const valEl = document.getElementById(`val-${p}`);
    el.addEventListener('input', (e) => {
        state.params[p] = parseFloat(e.target.value);
        valEl.textContent = state.params[p].toFixed(p==='beta'?1:1);
    });
});

// Chart.js Setup
const ctx = document.getElementById('historyChart').getContext('2d');
const chart = new Chart(ctx, {
    type: 'line',
    data: {
        labels: [],
        datasets: [
            { label: 'C', borderColor: config.colors['C'], data: [], fill: false, tension: 0.1, pointRadius: 0, borderWidth: 2 },
            { label: 'D', borderColor: config.colors['D'], data: [], fill: false, tension: 0.1, pointRadius: 0, borderWidth: 2 },
            { label: 'TFT', borderColor: config.colors['TFT'], data: [], fill: false, tension: 0.1, pointRadius: 0, borderWidth: 2 }
        ]
    },
    options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        scales: {
            x: { display: false },
            y: { min: 0, max: 100, ticks: { color: '#94a3b8' }, grid: { color: 'rgba(255,255,255,0.05)' } }
        },
        plugins: {
            legend: { display: false }
        }
    }
});

// D3.js Setup
let svg, simulation, link, node;

function initD3() {
    const width = d3Container.clientWidth;
    const height = d3Container.clientHeight;

    d3Container.innerHTML = '';
    svg = d3.select("#d3-container").append("svg")
        .attr("width", width)
        .attr("height", height);

    simulation = d3.forceSimulation()
        .force("link", d3.forceLink().id(d => d.id).distance(config.linkDistance))
        .force("charge", d3.forceManyBody().strength(-100))
        .force("center", d3.forceCenter(width / 2, height / 2))
        .force("collide", d3.forceCollide().radius(15));
}

function renderNetwork() {
    // Links
    link = svg.append("g")
        .attr("class", "links")
        .selectAll("line")
        .data(state.links)
        .enter().append("line")
        .attr("class", "link");

    // Nodes
    node = svg.append("g")
        .attr("class", "nodes")
        .selectAll("circle")
        .data(state.nodes)
        .enter().append("circle")
        .attr("class", "node")
        .attr("r", 10)
        .attr("fill", d => config.colors[d.strategy])
        .call(d3.drag()
            .on("start", dragstarted)
            .on("drag", dragged)
            .on("end", dragended));

    simulation.nodes(state.nodes).on("tick", ticked);
    simulation.force("link").links(state.links);
    simulation.alpha(1).restart();
}

function updateNetworkColors() {
    node.attr("fill", d => config.colors[d.strategy]);
}

function ticked() {
    // Keep within bounds
    const radius = 10;
    const width = d3Container.clientWidth;
    const height = d3Container.clientHeight;
    
    node
        .attr("cx", d => d.x = Math.max(radius, Math.min(width - radius, d.x)))
        .attr("cy", d => d.y = Math.max(radius, Math.min(height - radius, d.y)));

    link
        .attr("x1", d => d.source.x)
        .attr("y1", d => d.source.y)
        .attr("x2", d => d.target.x)
        .attr("y2", d => d.target.y);
}

// Drag functions
function dragstarted(event, d) {
    if (!event.active) simulation.alphaTarget(0.3).restart();
    d.fx = d.x; d.fy = d.y;
}
function dragged(event, d) {
    d.fx = event.x; d.fy = event.y;
}
function dragended(event, d) {
    if (!event.active) simulation.alphaTarget(0);
    d.fx = null; d.fy = null;
}

// ==========================================
// Simulation Logic
// ==========================================

function createNetwork(distC=0.33, distD=0.33) {
    state.nodes = [];
    state.links = [];
    
    // Create grid nodes
    for (let i = 0; i < config.numNodes; i++) {
        let rand = Math.random();
        let strat = rand < distC ? 'C' : (rand < distC + distD ? 'D' : 'TFT');
        
        state.nodes.push({
            id: i,
            strategy: strat,
            nextStrategy: strat,
            lastAction: 'C', // Initial action
            payoff: 0,
            neighbors: []
        });
    }

    // Create edges (2D Lattice, no wrap)
    for (let r = 0; r < config.gridSize; r++) {
        for (let c = 0; c < config.gridSize; c++) {
            let id = r * config.gridSize + c;
            // Right neighbor
            if (c < config.gridSize - 1) addLink(id, id + 1);
            // Bottom neighbor
            if (r < config.gridSize - 1) addLink(id, id + config.gridSize);
        }
    }
}

function addLink(source, target) {
    state.links.push({ source, target });
    state.nodes[source].neighbors.push(target);
    state.nodes[target].neighbors.push(source);
}

function simulateRound() {
    const {t, r, p, s, beta} = state.params;
    const k = 5; // Iterated game of 5 rounds per generation
    
    // 1. Play Iterated Games and Accumulate Payoffs
    for(let node of state.nodes) node.payoff = 0;

    for (let link of state.links) {
        let uObj = typeof link.source === 'object' ? link.source : state.nodes[link.source];
        let vObj = typeof link.target === 'object' ? link.target : state.nodes[link.target];
        
        let stratU = uObj.strategy;
        let stratV = vObj.strategy;
        let payU = 0, payV = 0;

        if (stratU === 'C' && stratV === 'C') { 
            payU = k * r; payV = k * r; 
        }
        else if (stratU === 'C' && stratV === 'D') { 
            payU = k * s; payV = k * t; 
        }
        else if (stratU === 'D' && stratV === 'C') { 
            payU = k * t; payV = k * s; 
        }
        else if (stratU === 'D' && stratV === 'D') { 
            payU = k * p; payV = k * p; 
        }
        else if (stratU === 'TFT' && stratV === 'C') { 
            payU = k * r; payV = k * r; 
        }
        else if (stratU === 'C' && stratV === 'TFT') { 
            payU = k * r; payV = k * r; 
        }
        else if (stratU === 'TFT' && stratV === 'TFT') { 
            payU = k * r; payV = k * r; 
        }
        else if (stratU === 'TFT' && stratV === 'D') {
            payU = s + (k - 1) * p;
            payV = t + (k - 1) * p;
        }
        else if (stratU === 'D' && stratV === 'TFT') {
            payU = t + (k - 1) * p;
            payV = s + (k - 1) * p;
        }

        uObj.payoff += payU;
        vObj.payoff += payV;
    }

    // 2. Update Strategies (Fermi Rule)
    for (let i = 0; i < config.numNodes; i++) {
        let node = state.nodes[i];
        node.nextStrategy = node.strategy;

        // Pick random neighbor
        let randNeighborId = node.neighbors[Math.floor(Math.random() * node.neighbors.length)];
        let neighbor = state.nodes[randNeighborId];

        // Fermi probability
        if (neighbor.payoff > node.payoff) {
            let prob = 1 / (1 + Math.exp(-beta * (neighbor.payoff - node.payoff)));
            if (Math.random() < prob) {
                node.nextStrategy = neighbor.strategy;
            }
        }
    }

    // 3. Apply new strategies
    for(let node of state.nodes) {
        node.strategy = node.nextStrategy;
    }

    state.round++;
}

function updateStats() {
    let counts = { 'C': 0, 'D': 0, 'TFT': 0 };
    for (let node of state.nodes) counts[node.strategy]++;

    let pctC = (counts['C'] / config.numNodes * 100).toFixed(1);
    let pctD = (counts['D'] / config.numNodes * 100).toFixed(1);
    let pctTFT = (counts['TFT'] / config.numNodes * 100).toFixed(1);

    document.getElementById('stat-c-pct').textContent = pctC + '%';
    document.getElementById('stat-d-pct').textContent = pctD + '%';
    document.getElementById('stat-tft-pct').textContent = pctTFT + '%';
    document.getElementById('round-display').textContent = state.round;

    // Update Chart
    state.history.labels.push(state.round);
    state.history.c.push(pctC);
    state.history.d.push(pctD);
    state.history.tft.push(pctTFT);

    // Keep history manageable
    if (state.history.labels.length > 50) {
        state.history.labels.shift();
        state.history.c.shift();
        state.history.d.shift();
        state.history.tft.shift();
    }

    chart.data.labels = state.history.labels;
    chart.data.datasets[0].data = state.history.c;
    chart.data.datasets[1].data = state.history.d;
    chart.data.datasets[2].data = state.history.tft;
    chart.update();

    // Update Analysis Text
    let analysis = document.getElementById('analysis-text');
    if (counts['D'] > 80) analysis.innerHTML = "⚠️ <strong>Colapso del Oligopolio:</strong> Las guerras de precios (D) dominan el mercado. Márgenes mínimos.";
    else if (counts['C'] > 80) analysis.innerHTML = "✅ <strong>Colusión Tácita Estable:</strong> Los cooperadores dominan. Márgenes altos sostenidos sin acuerdos explícitos.";
    else if (counts['TFT'] > 30) analysis.innerHTML = "⚖️ <strong>Estabilización en curso:</strong> La estrategia TFT está creando fronteras que contienen la guerra de precios y protegen los clústeres de cooperadores.";
    else analysis.innerHTML = "🔄 <strong>Fase de transición:</strong> El mercado está ajustándose a la competencia local. Alta volatilidad en los márgenes.";
}

// ==========================================
// Controllers
// ==========================================

function init(distC=0.33, distD=0.33) {
    pause();
    state.round = 0;
    state.history = { labels: [], c: [], d: [], tft: [] };
    
    initD3();
    createNetwork(distC, distD);
    renderNetwork();
    updateStats();
}

function step() {
    simulateRound();
    updateNetworkColors();
    updateStats();
}

function play() {
    if(state.isPlaying) return;
    state.isPlaying = true;
    btnPlay.classList.replace('primary', 'secondary');
    btnPause.classList.replace('secondary', 'primary');
    state.intervalId = setInterval(step, 500); // 500ms per round
}

function pause() {
    if(!state.isPlaying) return;
    state.isPlaying = false;
    btnPause.classList.replace('primary', 'secondary');
    btnPlay.classList.replace('secondary', 'primary');
    clearInterval(state.intervalId);
}

// Event Listeners
btnPlay.addEventListener('click', play);
btnPause.addEventListener('click', pause);
btnStep.addEventListener('click', () => { pause(); step(); });
btnReset.addEventListener('click', () => init(0.33, 0.33));

// Scenarios
btnScen1.addEventListener('click', () => {
    // Guerra de precios: 90% C, 10% D centralizados
    init(1.0, 0); // Start all C
    
    // Inject D in the middle
    let centerNodes = [44, 45, 54, 55]; // center of 10x10
    for(let id of centerNodes) {
        state.nodes[id].strategy = 'D';
    }
    updateNetworkColors();
    updateStats();
    document.getElementById('analysis-text').innerHTML = "🛡️ <strong>Escenario 1:</strong> Se ha introducido una cadena <em>low-cost</em> en el centro de un mercado colusivo. Dale a Play para ver el contagio.";
});

btnScen2.addEventListener('click', () => {
    // Estabilización: 40% C, 30% D, 30% TFT
    init(0.40, 0.30);
    document.getElementById('analysis-text').innerHTML = "⚖️ <strong>Escenario 2:</strong> Mercado mixto con TFT. Dale a Play para ver cómo TFT estabiliza el mercado y forma clústeres geográficos.";
});

// Boot
window.addEventListener('resize', () => {
    if(svg) {
        initD3();
        renderNetwork();
    }
});

// Start
init();
