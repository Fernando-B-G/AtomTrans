import { Simulation } from './physics.js';
import { Renderer } from './renderer.js';

const setupPresets = [
    { name: "1s -> 2px", n1: 1, n2: 2, setup: (s)=> {s.states[0].setRe(1);}, speed: 15, str: 149, bri: 1191, dir: 0 },
    { name: "1s -> 2pz", n1: 1, n2: 2, setup: (s)=> {s.states[0].setRe(1);}, speed: 15, str: 149, bri: 1191, dir: 2 },
    { name: "2p+1 -> 3d+1", n1: 2, n2: 3, setup: (s)=> {s.getState(2,1,1).setRe(1);}, speed: 27, str: 127, bri: 1429, dir: 2 },
    { name: "Superposição 2s + 2p", n1: 2, n2: 2, setup: (s)=> {
        s.getState(2,0,0).setRe(0.707); s.getState(2,1,0).setRe(0.707);
    }, speed: 10, str: 0, bri: 1200, dir: 0 }
];

let renderer = null;
let dragging = false;
let dragX, dragY;

function init() {
    const canvas = document.getElementById('mainCanvas');
    renderer = new Renderer(canvas);
    Simulation.init();
    setupUI();
    handleResolutionChange();
    loadPreset(0);
    requestAnimationFrame(loop);
}

function setupUI() {
    const el = (id) => document.getElementById(id);
    
    // Selects manuais N1/N2
    const nOptions = [1, 2, 3, 4, 5];
    const populate = (selId) => {
        const sel = el(selId);
        sel.innerHTML = '';
        nOptions.forEach(n => {
            let opt = document.createElement('option');
            opt.value = n; opt.text = `n = ${n}`;
            sel.appendChild(opt);
        });
    };
    populate('n1Select'); populate('n2Select');

    el('resetBtn').onclick = () => { Simulation.t = 0; loadPreset(el('setupSelect').value); };
    el('resRange').onchange = handleResolutionChange;
    el('setupSelect').onchange = (e) => loadPreset(e.target.value);
    
    el('n1Select').onchange = (e) => {
        const n = parseInt(e.target.value);
        Simulation.states.forEach(s => s.setRe(0));
        const baseState = Simulation.getState(n, 0, 0);
        if(baseState) baseState.setRe(1);
        Simulation.normalize();
        Simulation.t = 0;
        Simulation.updateOrbitals(renderer.dataSize, renderer.resadj);
    };

    const cvs = el('mainCanvas');
    cvs.onmousedown = (e) => { dragging = true; dragX = e.clientX; dragY = e.clientY; };
    document.onmouseup = () => { dragging = false; };
    document.onmousemove = (e) => {
        if (!dragging) return;
        let dx = e.clientX - dragX;
        let dy = e.clientY - dragY;
        renderer.rotate(dx, -dy);
        dragX = e.clientX; dragY = e.clientY;
    };

    const sel = el('setupSelect');
    setupPresets.forEach((p, i) => {
        let opt = document.createElement('option');
        opt.value = i; opt.text = p.name;
        sel.appendChild(opt);
    });
}

function handleResolutionChange() {
    let val = parseInt(document.getElementById('resRange').value);
    const { dataSize, resadj } = renderer.setResolution(val);
    Simulation.updateOrbitals(dataSize, resadj);
}

function loadPreset(idx) {
    let p = setupPresets[idx];
    document.getElementById('n1Select').value = p.n1;
    document.getElementById('n2Select').value = p.n2;
    Simulation.states.forEach(s => s.setRe(0));
    p.setup(Simulation);
    document.getElementById('speedRange').value = p.speed;
    document.getElementById('strengthRange').value = p.str;
    document.getElementById('brightnessRange').value = p.bri;
    document.getElementById('dirSelect').value = p.dir;
    Simulation.normalize();
    const val = parseInt(document.getElementById('resRange').value);
    renderer.setResolution(val);
    Simulation.updateOrbitals(renderer.dataSize, renderer.resadj);
    document.getElementById('status').innerText = p.name + " Carregado";
}

function loop() {
    const el = (id) => document.getElementById(id);
    
    if (!dragging) {
        const params = {
            speed: parseInt(el('speedRange').value),
            strength: parseInt(el('strengthRange').value),
            n1: parseInt(el('n1Select').value), 
            n2: parseInt(el('n2Select').value),
            dir: parseInt(el('dirSelect').value)
        };
        
        // AUMENTO DE PERFORMANCE:
        // Executa 24 passos de física para cada frame desenhado.
        // Isso resolve o problema da "ondulação eterna" fazendo o tempo passar rápido o suficiente.
        const steps = 24;
        for(let i=0; i<steps; i++) Simulation.step(params);
    }

    const options = {
        useColor: el('checkColor').checked,
        showAxes: el('checkAxes').checked,
        showPot: el('checkPot').checked,
        brightness: Math.exp(el('brightnessRange').value / 100.0)
    };

    renderer.render(Simulation.orbitals, Simulation.states, options);
    requestAnimationFrame(loop);
}

init();
