const SHEET_ID = '1wiNTmW0WKNd0BSG8bveFstoiSM8BPoyoUnFdN5ZA8Lc';
const SHEET_TITLE = 'Hoja 1';
let DATOS_BRUTOS = [];
let COL_TIPO = -1;
let playerMap = {};
let teamData = {};
let matchFullData = {};
let validPlayersForChem = [];
const monthNames = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];

// Load Google Charts
google.charts.load('current', { 'packages': ['corechart', 'line'], 'language': 'es' });

/**
 * Switches between different dashboard views/tabs.
 * @param {string} view - The ID of the view to switch to.
 */
function switchTab(view) {
    document.querySelectorAll('main > section').forEach(s => s.classList.add('hidden'));
    document.querySelectorAll('.nav-tab').forEach(t => t.classList.remove('active'));
    document.getElementById(`view-${view}`).classList.remove('hidden');
    document.getElementById(`tab-${view}`).classList.add('active');
    if (view === 'equipo') setTimeout(drawCharts, 150);
    if (view === 'chemistry') {
        const metricEl = document.getElementById('matrix-metric-filter');
        const playerEl = document.getElementById('matrix-filter-player');
        if (metricEl && playerEl) {
            // Set defaults if it's the default state or empty
            if (metricEl.value === 'wr') metricEl.value = 'general';
            if (!playerEl.value || playerEl.value.includes('VIEW ALL')) {
                playerEl.value = 'VIEW ALL (Y-AXIS)';
            }
        }
        renderChemistryMatrix();
    }
    if (view === 'perfil') mostrarPerfilIndividual();
}

/**
 * Resets all active filters to their default state.
 */
function clearFilters() {
    document.getElementById('filter-torneo').value = 'TODOS';
    document.getElementById('filter-rival').value = 'TODOS';
    if (document.getElementById('filter-tipo')) document.getElementById('filter-tipo').value = 'TODOS';
    if (document.getElementById('filter-prestamos')) document.getElementById('filter-prestamos').value = 'SIN';
    document.getElementById('filter-date-type').value = 'mes';
    document.getElementById('filter-fecha').value = 'TODOS';
    document.getElementById('date-start').value = '';
    document.getElementById('date-end').value = '';
    toggleDateType();
    procesarYMostrar();
}

/**
 * Toggles visibility between month/year filter and date range filter.
 */
function toggleDateType() {
    const type = document.getElementById('filter-date-type').value;
    if (type === 'mes') {
        document.getElementById('filter-fecha').classList.remove('hidden');
        document.getElementById('filter-rango').classList.add('hidden');
    } else {
        document.getElementById('filter-fecha').classList.add('hidden');
        document.getElementById('filter-rango').classList.remove('hidden');
    }
    procesarYMostrar();
}

/**
 * Attempts to load data from the Google Sheet.
 */
function intentarCargar() {
    const script = document.createElement('script');
    script.src = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=responseHandler:renderizar&sheet=${encodeURIComponent(SHEET_TITLE)}`;
    document.body.appendChild(script);
}

/**
 * Callback function for Google Sheets JSONP response.
 * @param {Object} data - The data returned from Google Sheets.
 */
function renderizar(data) {
    if (!data || !data.table || !data.table.rows) return;
    DATOS_BRUTOS = data.table.rows;
    if (DATOS_BRUTOS.length > 0) {
        COL_TIPO = DATOS_BRUTOS[0].c.length - 1;
    }
    generarFiltrosIniciales();
    procesarYMostrar();
}

/**
 * Populates filter selects based on the unique values in the raw data.
 */
function generarFiltrosIniciales() {
    const t = new Set(['TODOS']), r = new Set(['TODOS']), f = new Set(['TODOS']), tp = new Set(['TODOS']);
    DATOS_BRUTOS.forEach(row => {
        const c = row.c;
        if (c[2]?.v) t.add(c[2].v);
        if (c[1]?.v) r.add(c[1].v);
        if (COL_TIPO !== -1 && c[COL_TIPO]?.v) tp.add(c[COL_TIPO].v);
        if (c[0]?.f) { 
            const p = c[0].f.split('/'); 
            if (p.length === 3) f.add(`${monthNames[parseInt(p[1]) - 1]} ${p[2]}`); 
        }
    });
    poblarSelect('filter-torneo', t); 
    poblarSelect('filter-rival', r); 
    poblarSelect('filter-tipo', tp);
    poblarSelect('filter-fecha', f);
}

/**
 * Helper to populate a select element with options from a Set.
 */
function poblarSelect(id, set) {
    const el = document.getElementById(id);
    if (!el) return;
    const val = el.value || 'TODOS';
    el.innerHTML = Array.from(set).map(v => `<option value="${v}">${v}</option>`).join('');
    el.value = set.has(val) ? val : 'TODOS';
}

/**
 * Handles cascading filter logic (e.g., updating Rivals when a Tournament is selected).
 */
function actualizarFiltrosCascada(cambio) {
    if (cambio === 'torneo') {
        const tVal = document.getElementById('filter-torneo').value;
        const rSet = new Set(['TODOS']);
        DATOS_BRUTOS.forEach(row => { 
            if (tVal === 'TODOS' || row.c[2]?.v === tVal) {
                if (row.c[1]?.v) rSet.add(row.c[1].v); 
            }
        });
        poblarSelect('filter-rival', rSet);
    }
    procesarYMostrar();
}

function parseInputDate(dateStr) {
    if (!dateStr) return null;
    const parts = dateStr.split('-');
    if (parts.length !== 3) return null;
    return new Date(parts[0], parts[1] - 1, parts[2]);
}

function parseGoogleDate(dateStr) {
    const parts = dateStr.split('/');
    if (parts.length !== 3) return null;
    return new Date(parts[2], parts[1] - 1, parts[0]);
}

/**
 * Main data processing engine. Filters and aggregates stats.
 */
function procesarYMostrar() {
    const fT = document.getElementById('filter-torneo').value;
    const fR = document.getElementById('filter-rival').value;
    const fTipo = document.getElementById('filter-tipo') ? document.getElementById('filter-tipo').value : 'TODOS';
    const fP = document.getElementById('filter-prestamos') ? document.getElementById('filter-prestamos').value : 'SIN';

    const dateType = document.getElementById('filter-date-type').value;
    const fF = document.getElementById('filter-fecha').value;
    const dStart = parseInputDate(document.getElementById('date-start').value);
    const dEnd = parseInputDate(document.getElementById('date-end').value);

    playerMap = {}; 
    matchFullData = {};
    teamData = { matches: [], wins: 0, draws: 0, loss: 0, gf: 0, gc: 0, torneosResults: {}, lugares: {}, streaks: [] };
    const idToName = {};
    DATOS_BRUTOS.forEach(row => { if (row.c[6]?.v && row.c[19]?.v) idToName[String(row.c[19].v)] = row.c[6].v; });

    // Group rows by matchId
    const matchGroups = {};
    DATOS_BRUTOS.forEach(row => {
        const c = row.c;
        if (!c[0] || !c[1]) return;
        const matchId = `${c[0].f}_${c[1].v}`;
        if (!matchGroups[matchId]) matchGroups[matchId] = [];
        matchGroups[matchId].push(row);
    });

    Object.values(matchGroups).forEach(group => {
        const first = group[0].c;
        const rF = first[0].f, rR = first[1].v, rT = first[2]?.v || "Cup", rRes = first[5]?.v || "D", matchId = `${rF}_${rR}`, gcM = parseInt(first[4]?.v) || 0;
        const rParts = rF.split('/'); const rMA = rParts.length === 3 ? `${monthNames[parseInt(rParts[1]) - 1]} ${rParts[2]}` : "";
        const rVid = first[21]?.v || "";

        if (fT !== 'TODOS' && rT !== fT) return;
        if (fR !== 'TODOS' && rR !== fR) return;

        const rTipo = (COL_TIPO !== -1 && first[COL_TIPO]?.v) ? first[COL_TIPO].v : "";
        if (fTipo !== 'TODOS' && rTipo !== fTipo) return;

        if (dateType === 'mes') {
            if (fF !== 'TODOS' && rMA !== fF) return;
        } else {
            const rDateObj = parseGoogleDate(rF);
            if (dStart && rDateObj < dStart) return;
            if (dEnd && rDateObj > dEnd) return;
        }

        // Check Match Eligibility for Loan Filter
        let hasBorrowedOutfielder = false;
        group.forEach(row => {
            const c = row.c;
            const jug = c[6]?.v, played = c[7]?.v === 'Sí', isP = String(jug).toLowerCase().includes('prestado');
            const pos = String(c[13]?.v || "N/A").toUpperCase();
            if (played && isP && pos !== 'PORTERO') {
                hasBorrowedOutfielder = true;
            }
        });

        if (fP === 'SIN' && hasBorrowedOutfielder) return;
        if (fP === 'CON' && !hasBorrowedOutfielder) return;

        // If match is valid, process team data
        if (!matchFullData[matchId]) {
            matchFullData[matchId] = { id: matchId, date: rF, rival: rR, tor: rT, res: rRes, gf: parseInt(first[3]?.v) || 0, gc: gcM, squad: [], events: [], link: rVid };
        }

        teamData.matches.push({ id: matchId, res: rRes, gf: parseInt(first[3]?.v) || 0, gc: gcM, rival: rR, fecha: rF, tor: rT });
        teamData.gf += parseInt(first[3]?.v) || 0; teamData.gc += gcM;
        if (rRes === 'Victoria') teamData.wins++; else if (rRes === 'Empate') teamData.draws++; else teamData.loss++;
        if (!teamData.torneosResults[rT]) teamData.torneosResults[rT] = { Victoria: 0, Empate: 0, Derrota: 0 };
        teamData.torneosResults[rT][rRes]++;
        teamData.lugares[first[15]?.v || "N/A"] = (teamData.lugares[first[15]?.v || "N/A"] || 0) + 1;
        teamData.streaks.push(rRes);

        // Process individual players in this match
        group.forEach(row => {
            const c = row.c;
            const jug = c[6]?.v, played = c[7]?.v === 'Sí', isP = String(jug).toLowerCase().includes('prestado');
            const pos = String(c[13]?.v || "N/A").toUpperCase();

            // We always process players to build the map, but we'll filter the UI later
            if (jug && played) {
                if (!playerMap[jug]) playerMap[jug] = {
                    nombre: jug, pj: 0, win: 0, draw: 0, loss: 0, goles: 0, asist: 0, punc: 0, clean: 0, gc: 0, rivals: {},
                    gD: 0, gI: 0, gC: 0, isPrestado: isP, assistsTo: {}, pos: c[13]?.v || "N/A", history: []
                };
                const p = playerMap[jug]; p.pj++;
                if (rRes === 'Victoria') p.win++; else if (rRes === 'Empate') p.draw++; else p.loss++;
                const curG = (parseInt(c[9]?.v) || 0), curA = (parseInt(c[10]?.v) || 0);
                p.goles += curG; p.asist += curA; p.gc += gcM;
                p.gD += (parseInt(c[16]?.v) || 0); p.gI += (parseInt(c[17]?.v) || 0); p.gC += (parseInt(c[18]?.v) || 0);
                if (String(c[14]?.v).toUpperCase() === 'SI') p.punc++;
                if (p.pos.toUpperCase() === 'PORTERO' && gcM === 0) p.clean++;
                p.history.push({ date: rF, res: rRes, g: curG, a: curA, pj_count: p.pj, win_count: p.win });

                const rawAsist = String(c[20]?.v || "");
                if (rawAsist.includes('(')) {
                    rawAsist.split(')').forEach(part => {
                        if (part.includes('(')) {
                            const sub = part.split('(');
                            const target = idToName[sub[1]];
                            if (target) p.assistsTo[target] = (p.assistsTo[target] || 0) + parseInt(sub[0]);
                        }
                    });
                }
                if (!p.rivals[rR]) p.rivals[rR] = { pj: 0, w: 0, d: 0, l: 0, g: 0, a: 0, gc: 0, mIds: [] };
                p.rivals[rR].pj++; p.rivals[rR].g += curG; p.rivals[rR].a += curA; p.rivals[rR].gc += gcM;
                if (rRes === 'Victoria') p.rivals[rR].w++; else if (rRes === 'Empate') p.rivals[rR].d++; else p.rivals[rR].l++;
                p.rivals[rR].mIds.push(matchId);

                matchFullData[matchId].squad.push(jug);
                if (curG > 0 || curA > 0) matchFullData[matchId].events.push({ n: jug, g: curG, a: curA });
            }
        });
    });

    const regularPlayers = Object.keys(playerMap).filter(n => !playerMap[n].isPrestado);
    validPlayersForChem = regularPlayers.sort();
    
    poblarSelect('select-perfil', new Set(['SELECCIONAR JUGADOR...', ...regularPlayers.sort()]));
    poblarSelect('matrix-filter-player', new Set(['VIEW ALL (Y-AXIS)', ...validPlayersForChem]));
    calcularRachas(); 
    mostrarEquipo(); 
    mostrarJugadores(); 
    renderHistoryList();

    // Auto-refresh active view
    const activeTab = document.querySelector('.nav-tab.active')?.id;
    if (activeTab === 'tab-perfil') mostrarPerfilIndividual();
    if (activeTab === 'tab-chemistry') renderChemistryMatrix();
}

function calcularRachas() {
    let maxW = 0, maxL = 0, curW = 0, curL = 0;
    teamData.streaks.forEach(r => {
        if (r === 'Victoria') { curW++; maxW = Math.max(maxW, curW); curL = 0; }
        else if (r === 'Derrota') { curL++; maxL = Math.max(maxL, curL); curW = 0; }
        else { curW = 0; curL = 0; }
    });
    document.getElementById('streak-win').innerText = maxW;
    document.getElementById('streak-loss').innerText = maxL;
}

function mostrarEquipo() {
    document.getElementById('team-games').innerText = teamData.matches.length;
    document.getElementById('team-wins').innerText = teamData.wins;
    document.getElementById('team-draws').innerText = teamData.draws;
    document.getElementById('team-loss').innerText = teamData.loss;
    document.getElementById('team-gf-total').innerText = teamData.gf;
    document.getElementById('team-gc-total').innerText = teamData.gc;

    const eff = teamData.matches.length ? Math.round((teamData.wins / teamData.matches.length) * 100) : 0;
    const effEl = document.getElementById('team-eff');
    effEl.innerText = eff + '%';
    effEl.style.color = eff >= 70 ? '#22c55e' : (eff >= 51 ? '#facc15' : '#ef4444');

    document.getElementById('match-history').innerHTML = teamData.matches.slice(-5).reverse().map(m => `<div class="flex justify-between items-center bg-slate-800/40 p-3 rounded-xl border-l-4 ${m.res === 'Victoria' ? 'border-green-500' : (m.res === 'Empate' ? 'border-yellow-500' : 'border-red-500')}"><div class="truncate pr-2"><p class="text-[9px] font-black text-slate-200 uppercase truncate">${m.rival}</p><p class="text-[7px] text-slate-500">${m.fecha}</p></div><div class="stats-font text-md font-bold text-yellow-500 italic shrink-0">${m.gf} - ${m.gc}</div></div>`).join('');
    document.getElementById('lugar-stats').innerHTML = Object.entries(teamData.lugares).map(([l, c]) => `<div class="card p-2 rounded-lg text-center"><p class="text-[7px] text-slate-500 uppercase font-black truncate">${l}</p><p class="text-md font-black stats-font italic text-white">${c}</p></div>`).join('');
    drawCharts();
}

function drawCharts() {
    document.getElementById('charts-container').innerHTML = ''; // Clear container before redrawing
    Object.keys(teamData.torneosResults).forEach((tor, i) => {
        const id = `chart_${i}`;
        if (!document.getElementById(id)) {
            const div = document.createElement('div');
            div.className = "bg-slate-900/50 p-2 rounded-xl border border-slate-800";
            div.innerHTML = `<h4 class="text-[8px] font-black text-slate-500 uppercase mb-1 text-center italic">${tor}</h4><div id="${id}" style="height: 120px;"></div>`;
            document.getElementById('charts-container').appendChild(div);
        }
        const d = google.visualization.arrayToDataTable([['R', 'Q'], ['W', teamData.torneosResults[tor].Victoria], ['D', teamData.torneosResults[tor].Empate], ['L', teamData.torneosResults[tor].Derrota]]);
        new google.visualization.PieChart(document.getElementById(id)).draw(d, { backgroundColor: 'transparent', colors: ['#22c55e', '#facc15', '#ef4444'], pieHole: 0.6, legend: 'none', chartArea: { width: '90%', height: '90%' } });
    });
}

function mostrarJugadores() {
    const regularPlayers = Object.keys(playerMap).filter(n => !playerMap[n].isPrestado);
    const players = regularPlayers.map(n => {
        const p = playerMap[n];
        const contrib = p.goles + p.asist;
        return { ...p, contrib, wr: Math.round((p.win / p.pj) * 100), effG: (p.goles / p.pj).toFixed(2), effA: (p.asist / p.pj).toFixed(2), effC: (contrib / p.pj).toFixed(2), puncP: Math.round((p.punc / p.pj) * 100) };
    });
    const mode = document.getElementById('global-squad-filter').value;
    const top = (l, c, k) => l.slice(0, 3).map(p => `<div class="card p-3 rounded-xl flex justify-between items-center border-l-4 ${c}"><span class="font-bold stats-font italic text-[10px] truncate w-32">${p.nombre}</span><span class="font-black stats-font italic text-md text-white">${p[k]}</span></div>`).join('');

    const kC = mode === 'total' ? 'contrib' : 'effC';
    const kG = mode === 'total' ? 'goles' : 'effG';
    const kA = mode === 'total' ? 'asist' : 'effA';

    document.getElementById('podium-contrib').innerHTML = top([...players].sort((a, b) => b[kC] - a[kC]), 'border-green-500', kC);
    document.getElementById('podium-goles').innerHTML = top([...players].sort((a, b) => b[kG] - a[kG]), 'border-yellow-500', kG);
    document.getElementById('podium-asist').innerHTML = top([...players].sort((a, b) => b[kA] - a[kA]), 'border-blue-500', kA);
    window.currentPlayers = players; renderTabla();
}

function renderTabla() {
    const keys = ['pj', 'wr', 'goles', 'asist', 'effG', 'effA', 'puncP'];
    const maxV = {}; keys.forEach(k => maxV[k] = Math.max(...window.currentPlayers.map(p => Number(p[k]))));

    document.getElementById('player-table').innerHTML = window.currentPlayers.map(p => {
        const cPunc = p.puncP >= 70 ? '#22c55e' : (p.puncP >= 50 ? '#facc15' : '#ef4444');

        return `<tr class="hover:bg-slate-800/60 transition-colors">
            <td class="px-4 py-4 font-bold text-slate-200 truncate">${p.nombre}</td>
            <td class="px-4 text-center font-mono text-[10px] ${p.pj == maxV.pj && maxV.pj > 0 ? 'highlight-max' : ''}">${p.pj}</td>
            <td class="px-4 text-center font-black stats-font" style="color:${p.wr >= 70 ? '#22c55e' : (p.wr >= 50 ? '#facc15' : '#ef4444')}">${p.wr}%</td>
            <td class="px-4 text-center font-black text-yellow-400">${p.goles}</td>
            <td class="px-4 text-center font-black text-blue-400 ${p.asist == maxV.asist && maxV.asist > 0 ? 'highlight-max' : ''}">${p.asist}</td>
            <td class="px-4 text-center italic text-[10px]">${p.effG}</td>
            <td class="px-4 text-center italic text-[10px]">${p.effA}</td>
            <td class="px-4 text-center font-black text-[10px]" style="color:${cPunc}">${p.puncP}%</td>
        </tr>`;
    }).join('');
}

function mostrarPerfilIndividual() {
    const name = document.getElementById('select-perfil').value;
    if (!name || name.includes('SELECCIONAR')) { 
        document.getElementById('perfil-dynamic-data').classList.add('hidden'); 
        document.getElementById('perfil-info-default').classList.remove('hidden'); 
        return; 
    }
    document.getElementById('perfil-info-default').classList.add('hidden'); 
    document.getElementById('perfil-dynamic-data').classList.remove('hidden');
    const p = playerMap[name];
    const puncP = Math.round((p.punc / p.pj) * 100);

    const isP = p.pos.toUpperCase() === 'PORTERO';
    if (isP) { 
        document.getElementById('badge-portero').classList.remove('hidden'); 
        document.getElementById('clean-sheets-count').innerText = p.clean; 
        document.getElementById('portero-stats-extra').classList.remove('hidden'); 
        document.getElementById('avg-gc-perfil').innerText = (p.gc / p.pj).toFixed(2); 
    }
    else { 
        document.getElementById('badge-portero').classList.add('hidden'); 
        document.getElementById('portero-stats-extra').classList.add('hidden'); 
    }

    const puncColor = puncP >= 70 ? '#22c55e' : (puncP >= 50 ? '#facc15' : '#ef4444');

    document.getElementById('perfil-content').innerHTML = `<div class="card p-4 rounded-xl col-span-2 md:col-span-4 bg-gradient-to-br from-slate-800 to-slate-900 border-yellow-500/20"><h4 class="text-2xl font-black stats-font italic truncate leading-tight">${p.nombre}</h4><p class="text-[10px] text-slate-500 font-bold uppercase">${p.pos}</p></div><div class="card p-3 rounded-lg text-center"><p class="text-[8px] text-slate-500 uppercase font-black mb-1">Played</p><p class="text-xl font-black stats-font">${p.pj}</p></div><div class="card p-3 rounded-lg text-center"><p class="text-[8px] text-yellow-500 uppercase font-black mb-1">Goals</p><p class="text-xl font-black stats-font text-yellow-400">${p.goles}</p></div><div class="card p-3 rounded-lg text-center"><p class="text-[8px] text-blue-500 uppercase font-black mb-1">Assists</p><p class="text-xl font-black stats-font text-blue-400">${p.asist}</p></div><div class="card p-3 rounded-lg text-center"><p class="text-[8px] text-white uppercase font-black italic mb-1">Punc %</p><p class="text-xl font-black stats-font" style="color:${puncColor}">${puncP}%</p></div>`;

    const dRes = google.visualization.arrayToDataTable([['R', 'V'], ['W', p.win], ['D', p.draw], ['L', p.loss]]);
    new google.visualization.PieChart(document.getElementById('player-result-chart')).draw(dRes, { backgroundColor: 'transparent', colors: ['#22c55e', '#facc15', '#ef4444'], pieHole: 0.6, legend: 'none', chartArea: { width: '90%', height: '90%' } });
    const dGoal = google.visualization.arrayToDataTable([['T', 'V'], ['Der', p.gD], ['Izq', p.gI], ['Cab', p.gC]]);
    new google.visualization.PieChart(document.getElementById('player-goals-chart')).draw(dGoal, { backgroundColor: 'transparent', colors: ['#facc15', '#3b82f6', '#ec4899'], pieHole: 0.6, legend: 'none', chartArea: { width: '90%', height: '90%' } });
    document.getElementById('goal-parts-list').innerHTML = `<div class="flex justify-between text-yellow-500"><span>Right:</span><span>${p.gD}</span></div><div class="flex justify-between text-blue-400"><span>Left:</span><span>${p.gI}</span></div><div class="flex justify-between text-pink-400"><span>Header:</span><span>${p.gC}</span></div>`;
    document.getElementById('asistencias-detalle').innerHTML = Object.entries(p.assistsTo).length ? Object.entries(p.assistsTo).map(([n, q]) => `<div class="flex justify-between text-[10px] border-b border-slate-800 pb-1"><span>${n}</span><span class="text-blue-400 font-bold">${q}</span></div>`).join('') : '<p class="text-[10px] text-slate-600 italic">None</p>';

    document.getElementById('perfil-rivals-table').innerHTML = Object.entries(p.rivals).map(([riv, s]) => `
        <tr class="hover:bg-slate-800/40">
            <td class="px-3 py-3 font-bold text-slate-300 truncate">${riv}</td>
            <td class="text-center font-bold">${s.pj}</td>
            <td class="text-center text-yellow-500 font-bold">${s.g}</td>
            <td class="text-center text-blue-500 font-bold">${s.a}</td>
            <td class="text-center text-[8px] text-slate-500">${s.w}-${s.d}-${s.l}</td>
        </tr>
        <tr><td colspan="5" class="p-0 border-b border-slate-700 bg-slate-950/30">
            <div class="flex flex-col px-4 py-2 space-y-1">
                ${s.mIds.map(id => `<div onclick="goToMatch('${id}')" class="cursor-pointer text-[10px] flex justify-between items-center text-blue-400 underline hover:text-yellow-400 transition-colors"><span>${matchFullData[id].date} | Vs ${matchFullData[id].rival}</span><span class="stats-font font-black text-yellow-500 no-underline">${matchFullData[id].gf} - ${matchFullData[id].gc}</span></div>`).join('')}
            </div>
        </td></tr>
    `).join('');

    drawTrendChart();
}

function drawTrendChart() {
    const name = document.getElementById('select-perfil').value;
    const type = document.getElementById('trend-filter').value;
    const p = playerMap[name]; if (!p) return;

    const data = new google.visualization.DataTable();
    data.addColumn('string', 'Match'); data.addColumn('number', type === 'wr' ? 'Win Rate %' : (type === 'goles' ? 'Goals' : 'Assists'));
    let rows = p.history.map((h, i) => [`M${i + 1}`, type === 'wr' ? Math.round((h.win_count / h.pj_count) * 100) : h[type === 'goles' ? 'g' : 'a']]);
    data.addRows(rows);
    new google.visualization.LineChart(document.getElementById('trend-chart')).draw(data, { backgroundColor: 'transparent', colors: [type === 'goles' ? '#facc15' : (type === 'asist' ? '#3b82f6' : '#22c55e')], hAxis: { textStyle: { color: '#64748b' } }, vAxis: { textStyle: { color: '#64748b' } }, legend: 'none', chartArea: { width: '85%', height: '70%' } });
}

function renderChemistryMatrix() {
    const players = validPlayersForChem;
    const filterVal = document.getElementById('matrix-filter-player').value;
    const metric = document.getElementById('matrix-metric-filter').value;
    const isViewAll = filterVal.includes('VIEW ALL');
    const rowsToRender = isViewAll ? players : [filterVal];
    const wrapper = document.getElementById('chemistry-matrix-wrapper');
    const topListEl = document.getElementById('chemistry-top-list');
    const connections = [];

    let html = `<div class="matrix-container" style="grid-template-columns: 100px repeat(${players.length}, 45px);">`;
    html += `<div class="matrix-cell bg-slate-900"></div>`;
    players.forEach(p => html += `<div class="matrix-header">${p}</div>`);

    rowsToRender.forEach(p1 => {
        html += `<div class="matrix-row-label">${p1}</div>`;
        players.forEach(p2 => {
            if (p1 === p2) { html += `<div class="matrix-cell bg-slate-800"></div>`; return; }

            let mTogether = 0, wTogether = 0, gf = 0, gc = 0, aportes = 0;
            Object.values(matchFullData).forEach(m => {
                if (m.squad.includes(p1) && m.squad.includes(p2)) {
                    mTogether++;
                    if (m.res === 'Victoria') wTogether++;
                    gf += m.gf;
                    gc += m.gc;
                    const e1 = m.events.find(e => e.n === p1);
                    const e2 = m.events.find(e => e.n === p2);
                    if (e1) aportes += (e1.g + e1.a);
                    if (e2) aportes += (e2.g + e2.a);
                }
            });

            let asistMutuas = (playerMap[p1].assistsTo[p2] || 0) + (playerMap[p2].assistsTo[p1] || 0);
            let content = '-', color = 'bg-slate-900/50', sortVal = -999;

            if (mTogether > 0) {
                if (metric === 'wr') {
                    let wr = Math.round((wTogether / mTogether) * 100);
                    content = wr + '%';
                    color = wr >= 75 ? 'bg-green-600/60' : (wr >= 50 ? 'bg-yellow-600/60' : 'bg-red-600/60');
                    sortVal = wr;
                } else if (metric === 'aportes') {
                    content = aportes;
                    color = aportes >= 10 ? 'bg-green-600/60' : (aportes >= 5 ? 'bg-yellow-600/60' : 'bg-red-600/60');
                    sortVal = aportes;
                } else if (metric === 'ga') {
                    let avg = (gc / mTogether).toFixed(1);
                    content = avg;
                    color = avg <= 1.5 ? 'bg-green-600/60' : (avg <= 3.0 ? 'bg-yellow-600/60' : 'bg-red-600/60');
                    sortVal = -parseFloat(avg); // Lower is better
                } else if (metric === 'net') {
                    let net = gf - gc;
                    content = net > 0 ? '+' + net : net;
                    color = net > 0 ? 'bg-green-600/60' : (net === 0 ? 'bg-yellow-600/60' : 'bg-red-600/60');
                    sortVal = net;
                } else if (metric === 'asist') {
                    content = asistMutuas;
                    color = asistMutuas >= 3 ? 'bg-green-600/60' : (asistMutuas >= 1 ? 'bg-yellow-600/60' : 'bg-red-600/60');
                    sortVal = asistMutuas;
                } else if (metric === 'general') {
                    let nWR = Math.min(1, (wTogether / mTogether) / 0.75);
                    let nAportes = Math.min(1, aportes / 10);
                    let nGA = Math.max(0, 1 - (gc / mTogether) / 3.0);
                    let nNet = Math.min(1, Math.max(0, (gf - gc) / 5 + 0.5));
                    let nAsist = Math.min(1, asistMutuas / 3);
                    let generalScore = Math.round((nWR * 0.30 + nNet * 0.25 + nGA * 0.15 + nAportes * 0.15 + nAsist * 0.15) * 100);
                    content = generalScore + '%';
                    color = generalScore >= 75 ? 'bg-green-600/60' : (generalScore >= 50 ? 'bg-yellow-600/60' : 'bg-red-600/60');
                    sortVal = generalScore;
                }
                
                if (isViewAll && p1 < p2) {
                    connections.push({ p1, p2, val: sortVal, content, color, m: mTogether });
                }
            }
            html += `<div class="matrix-cell ${color}">${content}</div>`;
        });
    });
    html += `</div>`;
    wrapper.innerHTML = html;

    if (isViewAll && connections.length > 0) {
        const top5 = connections.sort((a, b) => b.val - a.val).slice(0, 5);
        topListEl.innerHTML = top5.map(c => `
            <div class="card p-3 rounded-xl border-t-4 ${c.color.replace('bg-', 'border-').replace('/60', '')} flex flex-col items-center justify-center text-center shadow-lg transition-transform hover:scale-105">
                <p class="text-[7px] text-slate-500 font-black uppercase mb-1 truncate w-full">${c.p1} x ${c.p2}</p>
                <p class="text-md font-black stats-font italic text-white">${c.content}</p>
                <p class="text-[6px] text-slate-400 uppercase font-bold">Matches: ${c.m}</p>
            </div>
        `).join('');
        topListEl.classList.remove('hidden');
    } else {
        topListEl.innerHTML = '';
        topListEl.classList.add('hidden');
    }
}

function renderHistoryList() {
    document.getElementById('history-match-list').innerHTML = teamData.matches.slice().reverse().map(m => `<div onclick="showMatchDetail('${m.id}')" class="card p-3 rounded-xl cursor-pointer hover:border-yellow-500 transition-all border-l-4 ${m.res === 'Victoria' ? 'border-green-500' : (m.res === 'Empate' ? 'border-yellow-500' : 'border-red-500')}"><div class="flex justify-between text-[8px] font-black text-slate-500 mb-1"><span>${m.fecha}</span><span>${m.tor}</span></div><div class="flex justify-between items-center"><span class="stats-font font-bold text-xs">${m.rival}</span><span class="stats-font font-black text-yellow-400">${m.gf} - ${m.gc}</span></div></div>`).join('');
}

function showMatchDetail(id) {
    const m = matchFullData[id];
    document.getElementById('history-placeholder').classList.add('hidden');
    const det = document.getElementById('history-detail'); det.classList.remove('hidden');
    document.getElementById('hist-header').className = `card p-6 rounded-2xl border-l-8 ${m.res === 'Victoria' ? 'border-green-500' : (m.res === 'Empate' ? 'border-yellow-500' : 'border-red-500')} bg-gradient-to-r from-slate-800 to-slate-900`;
    document.getElementById('hist-header').innerHTML = `<div class="flex justify-between items-start"><div><p class="text-xs font-black text-slate-500 uppercase">${m.tor} | ${m.date}</p><h2 class="text-3xl font-black stats-font italic leading-tight">Vs ${m.rival}</h2></div><div class="text-right"><p class="text-4xl font-black stats-font italic">${m.gf} - ${m.gc}</p></div></div>`;

    const vActionArea = document.getElementById('video-action-area');
    if (m.link) {
        vActionArea.innerHTML = `
        <div onclick="window.open('${m.link}', '_blank')" class="w-full aspect-video bg-slate-800 rounded-xl border border-slate-600 flex flex-col items-center justify-center cursor-pointer hover:border-yellow-500 transition-all shadow-lg" style="background: linear-gradient(rgba(0,0,0,0.6), rgba(0,0,0,0.6)), url('https://images.unsplash.com/photo-1518605368461-1e12d5371581?auto=format&fit=crop&w=640&q=80') center/cover;">
            <div class="w-16 h-16 bg-yellow-500 rounded-full flex items-center justify-center mb-2 shadow-[0_0_15px_rgba(250,204,21,0.5)]">
                <svg width="30" height="30" viewBox="0 0 24 24" fill="black"><path d="M8 5v14l11-7z"/></svg>
            </div>
            <p class="stats-font text-xs font-black text-white italic tracking-widest">REPRODUCIR VIDEO EN PESTAÑA NUEVA</p>
        </div>`;
    } else {
        vActionArea.innerHTML = `<div class="w-full aspect-video flex items-center justify-center text-slate-500 bg-black/40 rounded-2xl border border-dashed border-slate-700 italic text-xs">Video no disponible</div>`;
    }

    document.getElementById('hist-events').innerHTML = m.events.length ? m.events.map(e => `<div class="flex justify-between text-xs p-2 bg-slate-900/50 rounded mb-1"><b>${e.n}</b><span>${e.g ? '⚽ ' + e.g : ''} ${e.a ? '🅰️ ' + e.a : ''}</span></div>`).join('') : '<p class="text-xs text-slate-500 italic">No events recorded</p>';
    document.getElementById('hist-squad').innerHTML = m.squad.map(s => `<div class="text-[9px] bg-slate-800 p-2 rounded text-slate-300 border border-slate-700 truncate">${s}</div>`).join('');
}

function goToMatch(id) {
    switchTab('history');
    showMatchDetail(id);
}

function ordenarTabla(col) {
    window.currentPlayers.sort((a, b) => {
        let vA = col === 'wr' ? a.wr : a[col], vB = col === 'wr' ? b.wr : b[col];
        if (col === 'wr' || col === 'effG' || col === 'effA' || col === 'punc' || col === 'pj' || col === 'goles' || col === 'asist') {
            vA = Number(vA); vB = Number(vB);
        }
        return typeof vA === 'string' ? vB.localeCompare(vA) : vB - vA;
    });
    renderTabla();
}

window.onload = intentarCargar;
window.renderizar = renderizar; // Make it global for JSONP
