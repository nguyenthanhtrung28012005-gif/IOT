// ===== KẾT NỐI SOCKET.IO =====
const socket = io();

// ===== STATE MANAGEMENT =====
const state = {
    currentGarden: 0,
    gardens: [],  // Danh sách các khu vườn
    mqtt: false,
    pumpState: false,
    lightState: false,
    sensorData: { temp: 0, humidity: 0, soil: 0, light: 0 },
    sensorHistory: [],
    statusHistory: [],
    deviceLogs: [],  // LAB 2: Device logs
    lwtData: {},     // LAB 3: LWT status
    deviceMode: "station",  // LAB 1: station or ap
    charts: {},
    config: {
        tempPin: -1,           // -1 = not configured
        humidityPin: -1,
        soilPin: -1,
        lightPin: -1,
        pumpPin: 25,
        lightControlPin: 26,
        soilMin: 300,
        soilMax: 800,
        tempMin: 15,
        tempMax: 35,
        humidityMin: 30,
        humidityMax: 90,
        lightMin: 200,
        lightMax: 1000
    }
};

// ===== LOAD CONFIG FROM LOCALSTORAGE =====
function loadConfig() {
    const saved = localStorage.getItem('gardensConfig');
    if (saved) {
        try {
            state.gardens = JSON.parse(saved);
        } catch (e) {
            console.error('Failed to parse saved gardens config:', e);
            initializeDefaultGardens();
        }
    } else {
        // Khởi tạo 10 khu vườn mặc định nếu chưa có dữ liệu
        initializeDefaultGardens();
    }
}

// ===== KHỞI TẠO 10 KHU VƯỜN MẶC ĐỊNH =====
function initializeDefaultGardens() {
    state.gardens = [];
    for (let i = 0; i < 10; i++) {
        state.gardens.push({
            id: i,
            name: `Khu vườn ${i + 1}`,
            type: 'Rau gia vị',
            is_online: false,
            is_configured: false,
            sensor_data: { temp: 0, humidity: 0, soil: 0, light: 0, pump: false, light_status: false },
            config: {
                tempPin: -1,           // -1 = not configured
                humidityPin: -1,
                soilPin: -1,
                lightPin: -1,
                pumpPin: 25,
                lightControlPin: 26,
                soilMin: 300,
                soilMax: 800,
                tempMin: 15,
                tempMax: 35,
                humidityMin: 30,
                humidityMax: 90,
                lightMin: 200,
                lightMax: 1000
            }
        });
    }
    localStorage.setItem('gardensConfig', JSON.stringify(state.gardens));
}

// ===== INITIALIZE GARDENS =====
function initGardens() {
    const gardensGrid = document.getElementById('gardensGrid');
    gardensGrid.innerHTML = '';
    
    state.gardens.forEach((garden, i) => {
        const gardenCard = document.createElement('div');
        gardenCard.className = 'garden-card';
        gardenCard.id = `garden-card-${i}`;
        
        const statusClass = garden.is_online && garden.is_configured ? 'online' : 'offline';
        
        gardenCard.innerHTML = `
            <i class="fas fa-leaf" style="font-size: 2em; color: #28a745; margin-bottom: 10px;"></i>
            <h3 id="garden-name-${i}" class="garden-name" title="Nhấp đúp để đổi tên">${garden.name}</h3>
            <p id="garden-id-${i}" title="Nhấp để đổi ID"><strong>ID:</strong> <span class="editable">Garden_${i + 1}</span></p>
            <p id="garden-type-${i}" title="Nhấp để đổi loại"><strong>Loại:</strong> <span class="editable">${garden.type || 'Rau gia vị'}</span></p>
            <span id="garden-status-${i}" class="garden-status ${statusClass}">
                ${garden.is_configured ? (garden.is_online ? 'Online' : 'Offline') : 'Chưa cấu hình'}
            </span>
        `;
        
        // Nhấp vào tên để đổi
        const nameEl = gardenCard.querySelector(`#garden-name-${i}`);
        nameEl.addEventListener('dblclick', (e) => {
            e.stopPropagation();
            editGardenName(i);
        });
        
        // Nhấp vào ID để đổi
        const idEl = gardenCard.querySelector(`#garden-id-${i}`);
        idEl.addEventListener('click', (e) => {
            e.stopPropagation();
            editGardenId(i);
        });
        
        // Nhấp vào Loại để đổi
        const typeEl = gardenCard.querySelector(`#garden-type-${i}`);
        typeEl.addEventListener('click', (e) => {
            e.stopPropagation();
            editGardenType(i);
        });
        
        // Nhấp vào card để xem chi tiết
        gardenCard.addEventListener('click', () => {
            selectGarden(i);
        });
        
        gardensGrid.appendChild(gardenCard);
    });
}

// ===== EDIT GARDEN ID =====
function editGardenId(index) {
    const garden = state.gardens[index];
    const newId = prompt('Nhập ID khu vườn:', `Garden_${index + 1}`);
    
    if (newId && newId.trim() !== '') {
        // Cập nhật display ID
        const idEl = document.getElementById(`garden-id-${index}`);
        if (idEl) {
            idEl.querySelector('span').textContent = newId.trim();
        }
        
        // Lưu vào localStorage
        localStorage.setItem('gardensConfig', JSON.stringify(state.gardens));
        
        // Gửi lên server nếu cần
        socket.emit('update_garden_id', {
            garden_id: index,
            id: newId.trim()
        });
    }
}

// ===== EDIT GARDEN TYPE =====
function editGardenType(index) {
    const garden = state.gardens[index];
    const currentType = garden.type || 'Rau gia vị';
    const newType = prompt('Nhập loại khu vườn (vd: Rau gia vị, Trái cây, Rau lá):', currentType);
    
    if (newType && newType.trim() !== '') {
        garden.type = newType.trim();
        
        // Cập nhật display
        const typeEl = document.getElementById(`garden-type-${index}`);
        if (typeEl) {
            typeEl.querySelector('span').textContent = newType.trim();
        }
        
        // Lưu vào localStorage
        localStorage.setItem('gardensConfig', JSON.stringify(state.gardens));
        
        // Gửi lên server
        socket.emit('update_garden_type', {
            garden_id: index,
            type: newType.trim()
        });
    }
}

// ===== EDIT GARDEN NAME =====
function editGardenName(index) {
    const garden = state.gardens[index];
    const nameEl = document.getElementById(`garden-name-${index}`);
    const newName = prompt('Nhập tên khu vườn:', garden.name);
    
    if (newName && newName.trim() !== '') {
        garden.name = newName.trim();
        nameEl.textContent = newName;
        
        // Lưu vào localStorage
        localStorage.setItem('gardensConfig', JSON.stringify(state.gardens));
        
        // Gửi tên mới lên server
        socket.emit('update_garden_name', {
            garden_id: index,
            name: newName
        });
    }
}

// ===== NAVIGATION =====
function goToMain() {
    hideAllViews();
    document.getElementById('mainView').classList.remove('hidden');
}

function goToGardens() {
    hideAllViews();
    document.getElementById('gardensView').classList.remove('hidden');
    initGardens();
}

function goToDetail() {
    hideAllViews();
    document.getElementById('gardenDetailView').classList.remove('hidden');
    updateDetailView();
}

function goToHistory() {
    hideAllViews();
    document.getElementById('historyView').classList.remove('hidden');
    setTimeout(() => {
        renderCharts();
    }, 100);
}

function goToSettings() {
    hideAllViews();
    document.getElementById('settingsView').classList.remove('hidden');
    updateSettingsForm();
}

function goToLogs() {
    hideAllViews();
    document.getElementById('logsView').classList.remove('hidden');
    renderLogs();
}

function selectGarden(index) {
    state.currentGarden = index;
    state.config = { ...state.gardens[index].config };
    state.pumpState = false;
    state.lightState = false;
    state.sensorData = { temp: 0, humidity: 0, soil: 0, light: 0 };
    
    // Emit event để server biết garden nào đang active
    socket.emit('select_garden', { garden_id: index });
    
    goToDetail();
}

function hideAllViews() {
    document.querySelectorAll('.view').forEach(view => {
        view.classList.add('hidden');
    });
}

// ===== UPDATE DETAIL VIEW =====
function updateDetailView() {
    const garden = state.gardens[state.currentGarden];
    if (!garden) return;
    
    document.getElementById('gardenDetailTitle').textContent = `${garden.name} - Chi tiết`;
    
    // Update sensor values - show "--" if sensor is not configured (value = -1)
    document.getElementById('detail-temp').textContent = (state.sensorData.temp === -1 || !isPinConfigured('temp')) ? '--' : state.sensorData.temp + ' °C';
    document.getElementById('detail-humidity').textContent = (state.sensorData.humidity === -1 || !isPinConfigured('humidity')) ? '--' : state.sensorData.humidity + ' %';
    document.getElementById('detail-soil').textContent = (state.sensorData.soil === -1 || !isPinConfigured('soil')) ? '--' : state.sensorData.soil;
    document.getElementById('detail-light').textContent = (state.sensorData.light === -1 || !isPinConfigured('light')) ? '--' : state.sensorData.light + ' lux';
    
    // Update control states
    document.getElementById('detail-pumpStatus').textContent = state.pumpState ? "Đang bật" : "Đang tắt";
    document.getElementById('detail-pumpStatus').style.color = state.pumpState ? "#28a745" : "#555";
    
    document.getElementById('detail-lightStatus').textContent = state.lightState ? "Đang bật" : "Đang tắt";
    document.getElementById('detail-lightStatus').style.color = state.lightState ? "#28a745" : "#555";
}

// Check if pin is configured (not -1)
function isPinConfigured(sensorType) {
    const pinMap = {
        'temp': 'tempPin',
        'humidity': 'humidityPin',
        'soil': 'soilPin',
        'light': 'lightPin'
    };
    const pin = state.config[pinMap[sensorType]];
    return pin && pin !== -1;
}

// ===== TOGGLE PUMP =====
function togglePump() {
    state.pumpState = !state.pumpState;
    document.getElementById('detail-pumpStatus').textContent = state.pumpState ? "Đang bật" : "Đang tắt";
    document.getElementById('detail-pumpStatus').style.color = state.pumpState ? "#28a745" : "#555";
    
    socket.emit('control', { 
        garden_id: state.currentGarden,
        pump: state.pumpState 
    });
}

// ===== TOGGLE LIGHT =====
function toggleLight() {
    state.lightState = !state.lightState;
    document.getElementById('detail-lightStatus').textContent = state.lightState ? "Đang bật" : "Đang tắt";
    document.getElementById('detail-lightStatus').style.color = state.lightState ? "#28a745" : "#555";
    
    socket.emit('control', { 
        garden_id: state.currentGarden,
        light: state.lightState 
    });
}

// ===== TOGGLE STATUS PANEL =====
function toggleStatusPanel() {
    const panel = document.getElementById('statusPanel');
    panel.classList.toggle('hidden');
}

// ===== LOGS VIEW (LAB 2) =====
function renderLogs() {
    const logsList = document.getElementById('logsList');
    if (!logsList) return;
    
    logsList.innerHTML = '';
    
    if (state.deviceLogs.length === 0) {
        logsList.innerHTML = '<div style="padding: 20px; text-align: center; color: #999;">Không có logs</div>';
        return;
    }
    
    // Render logs in reverse order (newest first)
    [...state.deviceLogs].reverse().forEach(log => {
        const logItem = document.createElement('div');
        logItem.className = `log-item ${log.level === 1 ? 'warn' : log.level === 2 ? 'error' : 'info'}`;
        
        const levelMap = {0: 'INFO', 1: 'WARN', 2: 'ERROR'};
        const level = levelMap[log.level] || 'INFO';
        
        const timeStr = new Date(log.received_at).toLocaleTimeString('vi-VN', {
            year: 'numeric',
            month: '2-digit', 
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit'
        });
        
        logItem.innerHTML = `
            <div class="log-message">
                <div class="log-text">${log.message || 'No message'}</div>
                <div class="log-time">${timeStr}</div>
            </div>
            <div class="log-level ${level.toLowerCase()}">${level}</div>
        `;
        
        logsList.appendChild(logItem);
    });
}

function clearLogs() {
    if (confirm('Bạn có chắc chắn muốn xóa tất cả logs?')) {
        state.deviceLogs = [];
        renderLogs();
    }
}

// ===== SOCKET.IO EVENTS =====
socket.on('connect', () => {
    state.mqtt = true;
    document.getElementById('mqttStatus').textContent = 'Online';
    document.getElementById('mqttStatus').className = 'online pulse';
});

socket.on('disconnect', () => {
    state.mqtt = false;
    document.getElementById('mqttStatus').textContent = 'Offline';
    document.getElementById('mqttStatus').className = 'offline';
    document.getElementById('esp32Status').textContent = 'Offline';
    document.getElementById('esp32Status').className = 'offline';
});

// Nhận initial config từ backend (pin configuration)
socket.on('initial_config', (config) => {
    console.log('[INITIAL_CONFIG] Received:', config);
    // Update state config
    state.config = config;
    // Update form nếu đang ở settings view
    if (!document.getElementById('settingsView').classList.contains('hidden')) {
        updateSettingsForm();
    }
});

// Nhận danh sách khu vườn
socket.on('gardens_list', (list) => {
    state.gardens = list;
    localStorage.setItem('gardensConfig', JSON.stringify(state.gardens));
    console.log('Received gardens list from server:', list);
    // Luôn cập nhật giao diện khi nhận danh sách từ server
    initGardens();
});

// Cập nhật trạng thái thiết bị
socket.on('device_status', (msg) => {
    console.log('[DEVICE_STATUS] Received:', msg);  // DEBUG
    const gardenId = msg.garden_id;
    const statusBadge = document.getElementById('esp32Status');
    
    // LAB 3: Update LWT status
    if (msg.lwt_data) {
        state.lwtData = msg.lwt_data;
        document.getElementById('lwtStatusBadge').textContent = msg.lwt_data.status || 'Unknown';
        document.getElementById('lwtStatusBadge').className = (msg.lwt_data.status === 'online') 
            ? 'online pulse' 
            : 'offline';
    }
    
    // LAB 1: Update device mode
    if (msg.device_mode) {
        state.deviceMode = msg.device_mode;
        document.getElementById('deviceModeBadge').textContent = 
            (msg.device_mode === 'ap') ? 'AP Mode' : 'Station Mode';
    }
    
    if (msg.status === 'online' && msg.configured) {
        if (statusBadge) {
            statusBadge.textContent = 'Online';
            statusBadge.className = 'online pulse';
        }
    } else {
        if (statusBadge) {
            statusBadge.textContent = 'Offline';
            statusBadge.className = 'offline';
        }
    }
    
    // Cập nhật từng garden từ gardens_status dict
    if (msg.gardens_status) {
        console.log('[GARDENS_STATUS] Updating:', msg.gardens_status);  // DEBUG
        Object.entries(msg.gardens_status).forEach(([gId, gStatus]) => {
            const gIdNum = parseInt(gId);
            if (state.gardens[gIdNum]) {
                state.gardens[gIdNum].is_online = (gStatus.status === 'online');
                state.gardens[gIdNum].is_configured = gStatus.configured;
                
                const statusEl = document.getElementById(`garden-status-${gIdNum}`);
                if (statusEl) {
                    const statusText = state.gardens[gIdNum].is_configured 
                        ? (state.gardens[gIdNum].is_online ? 'Online' : 'Offline')
                        : 'Chưa cấu hình';
                    const statusClass = (state.gardens[gIdNum].is_online && state.gardens[gIdNum].is_configured) 
                        ? 'online' 
                        : 'offline';
                    
                    statusEl.textContent = statusText;
                    statusEl.className = 'garden-status ' + statusClass;
                    console.log(`[GARDEN ${gIdNum}] Status: ${statusText}`);  // DEBUG
                }
            }
        });
    }
    
    // Update ESP32 status for current garden
    if (gardenId === state.currentGarden && state.gardens[gardenId]) {
        state.gardens[gardenId].is_online = (msg.status === 'online' && msg.configured);
        state.gardens[gardenId].is_configured = msg.configured;
        updateDetailView();
    }
});

// Nhận cập nhật dữ liệu cảm biến
socket.on('sensor_update', (msg) => {
    if (msg.garden_id === state.currentGarden) {
        // Lấy dữ liệu cảm biến từ msg
        state.sensorData = {
            temp: msg.temp || 0,
            humidity: msg.humidity || 0,
            soil: msg.soil || 0,
            light: msg.light || 0
        };
        
        // Update pump & light status
        state.pumpState = msg.pump || false;
        state.lightState = msg.light_status || false;
        
        // Add to history for charts
        const timestamp = new Date(msg.timestamp || new Date());
        state.sensorHistory.push({
            time: timestamp,
            temp: msg.temp || 0,
            humidity: msg.humidity || 0,
            soil: msg.soil || 0,
            light: msg.light || 0
        });
        
        // Keep only last 1000 data points
        if (state.sensorHistory.length > 1000) {
            state.sensorHistory.shift();
        }
        
        updateDetailView();
    }
});

// Khi chọn khu vườn
socket.on('garden_selected', (msg) => {
    const garden = state.gardens[msg.garden_id];
    if (garden) {
        garden.name = msg.name;
        garden.config = msg.config;
        garden.is_online = msg.is_online && msg.is_configured;
        garden.is_configured = msg.is_configured;
        
        state.sensorData = msg.sensor_data;
        state.sensorHistory = [];
        state.statusHistory = [];
        state.pumpState = msg.sensor_data.pump || false;
        state.lightState = msg.sensor_data.light_status || false;
        
        // Cập nhật cấu hình hiển thị
        state.config = { ...garden.config };
        
        updateDetailView();
        updateSettingsForm();
    }
});

// Cập nhật tên khu vườn
socket.on('garden_name_updated', (msg) => {
    if (state.gardens[msg.garden_id]) {
        state.gardens[msg.garden_id].name = msg.name;
        const nameEl = document.getElementById(`garden-name-${msg.garden_id}`);
        if (nameEl) {
            nameEl.textContent = msg.name;
        }
    }
});

// Nhận dữ liệu lịch sử
socket.on('history_data', (data) => {
    if (data.sensors) {
        state.sensorHistory = data.sensors.map(s => ({
            ...s,
            time: new Date(s.timestamp)
        }));
    }
    if (data.status) {
        state.statusHistory = data.status;
    }
    if (data.logs) {  // LAB 2
        state.deviceLogs = data.logs;
    }
});

// LAB 2: Listen for device logs in real-time
socket.on('device_log', (logEntry) => {
    state.deviceLogs.push(logEntry);
    if (state.deviceLogs.length > 500) {
        state.deviceLogs.shift();
    }
    renderLogs();
});

// Cập nhật tên khu vườn
socket.on('garden_name_updated', (msg) => {
    if (state.gardens[msg.garden_id]) {
        state.gardens[msg.garden_id].name = msg.name;
        const nameEl = document.getElementById(`garden-name-${msg.garden_id}`);
        if (nameEl) {
            nameEl.textContent = msg.name;
        }
    }
});

// Cập nhật ID khu vườn
socket.on('garden_id_updated', (msg) => {
    if (state.gardens[msg.garden_id]) {
        const idEl = document.getElementById(`garden-id-${msg.garden_id}`);
        if (idEl) {
            idEl.querySelector('span').textContent = msg.id;
        }
    }
});

// Cập nhật loại khu vườn
socket.on('garden_type_updated', (msg) => {
    if (state.gardens[msg.garden_id]) {
        state.gardens[msg.garden_id].type = msg.type;
        const typeEl = document.getElementById(`garden-type-${msg.garden_id}`);
        if (typeEl) {
            typeEl.querySelector('span').textContent = msg.type;
        }
    }
});

// Nhận thông báo config đã được áp dụng
socket.on('config_applied', (msg) => {
    console.log('[CONFIG APPLIED] Garden', msg.garden_id);
    
    if (state.gardens[msg.garden_id]) {
        state.gardens[msg.garden_id].is_configured = true;
        // LAB 1+3: Khi config xong, cũng mark is_online = true
        state.gardens[msg.garden_id].is_online = msg.online || true;
        
        // Update status badge
        const statusEl = document.getElementById(`garden-status-${msg.garden_id}`);
        if (statusEl) {
            statusEl.textContent = 'Online';
            statusEl.className = 'garden-status online';
        }
        
        // Refresh gardens grid nếu đang view gardensView
        if (document.getElementById('gardensView').classList.contains('hidden') === false) {
            initGardens();
        }
    }
    
    // Reload UI nếu đang xem garden này
    if (msg.garden_id === state.currentGarden) {
        updateDetailView();
    }
});

// ===== CHARTS RENDERING =====
function renderCharts() {
    destroyCharts();
    
    const timeRange = document.getElementById('historyTimeRange').value;
    const filteredData = filterDataByTimeRange(timeRange);
    
    const chartConfig = {
        responsive: true,
        maintainAspectRatio: true,
        plugins: {
            legend: {
                display: true,
                labels: {
                    usePointStyle: true
                }
            }
        },
        scales: {
            y: {
                beginAtZero: true,
                grace: '5%'
            }
        }
    };
    
    const times = filteredData.map(d => new Date(d.time).toLocaleTimeString('vi-VN'));
    
    // Temp Chart
    const tempCtx = document.getElementById('tempChart').getContext('2d');
    state.charts.temp = new Chart(tempCtx, {
        type: 'line',
        data: {
            labels: times,
            datasets: [{
                label: 'Nhiệt độ (°C)',
                data: filteredData.map(d => d.temp),
                borderColor: '#ff6b6b',
                backgroundColor: 'rgba(255, 107, 107, 0.1)',
                borderWidth: 2,
                fill: true,
                tension: 0.4
            }]
        },
        options: chartConfig
    });
    
    // Humidity Chart
    const humidityCtx = document.getElementById('humidityChart').getContext('2d');
    state.charts.humidity = new Chart(humidityCtx, {
        type: 'line',
        data: {
            labels: times,
            datasets: [{
                label: 'Độ ẩm không khí (%)',
                data: filteredData.map(d => d.humidity),
                borderColor: '#45b7d1',
                backgroundColor: 'rgba(69, 183, 209, 0.1)',
                borderWidth: 2,
                fill: true,
                tension: 0.4
            }]
        },
        options: chartConfig
    });
    
    // Soil Chart
    const soilCtx = document.getElementById('soilChart').getContext('2d');
    state.charts.soil = new Chart(soilCtx, {
        type: 'line',
        data: {
            labels: times,
            datasets: [{
                label: 'Độ ẩm đất',
                data: filteredData.map(d => d.soil),
                borderColor: '#4ecdc4',
                backgroundColor: 'rgba(78, 205, 196, 0.1)',
                borderWidth: 2,
                fill: true,
                tension: 0.4
            }]
        },
        options: chartConfig
    });
    
    // Light Chart
    const lightCtx = document.getElementById('lightChart').getContext('2d');
    state.charts.light = new Chart(lightCtx, {
        type: 'line',
        data: {
            labels: times,
            datasets: [{
                label: 'Ánh sáng (lux)',
                data: filteredData.map(d => d.light),
                borderColor: '#f0ad4e',
                backgroundColor: 'rgba(240, 173, 78, 0.1)',
                borderWidth: 2,
                fill: true,
                tension: 0.4
            }]
        },
        options: chartConfig
    });
    
    renderStatusHistory();
}

function destroyCharts() {
    Object.values(state.charts).forEach(chart => {
        if (chart) chart.destroy();
    });
    state.charts = {};
}

function filterDataByTimeRange(range) {
    const now = new Date();
    let startTime;
    
    switch(range) {
        case '1h':
            startTime = new Date(now - 60 * 60 * 1000);
            break;
        case '6h':
            startTime = new Date(now - 6 * 60 * 60 * 1000);
            break;
        case '24h':
            startTime = new Date(now - 24 * 60 * 60 * 1000);
            break;
        case '7d':
            startTime = new Date(now - 7 * 24 * 60 * 60 * 1000);
            break;
        default:
            startTime = new Date(now - 24 * 60 * 60 * 1000);
    }
    
    return state.sensorHistory.filter(d => new Date(d.time) >= startTime);
}

function updateCharts() {
    renderCharts();
}

function renderStatusHistory() {
    const list = document.getElementById('statusHistoryList');
    list.innerHTML = '';
    
    state.statusHistory.slice(0, 50).forEach(item => {
        const div = document.createElement('div');
        div.className = 'history-item';
        const timestamp = new Date(item.timestamp).toLocaleTimeString('vi-VN');
        const statusText = item.status === 'online' ? 'Kết nối' : 'Ngắt kết nối';
        div.innerHTML = `
            <div class="history-item-time">${timestamp}</div>
            <div class="history-item-text">ESP32 ${statusText}</div>
        `;
        list.appendChild(div);
    });
}

// ===== SETTINGS =====
function updateSettingsForm() {
    document.getElementById('tempPin').value = state.config.tempPin;
    document.getElementById('humidityPin').value = state.config.humidityPin;
    document.getElementById('soilPin').value = state.config.soilPin;
    document.getElementById('lightPin').value = state.config.lightPin;
    document.getElementById('pumpPin').value = state.config.pumpPin;
    document.getElementById('lightControlPin').value = state.config.lightControlPin;
    
    document.getElementById('soilMin').value = state.config.soilMin;
    document.getElementById('soilMax').value = state.config.soilMax;
    document.getElementById('tempMin').value = state.config.tempMin;
    document.getElementById('tempMax').value = state.config.tempMax;
    document.getElementById('humidityMin').value = state.config.humidityMin;
    document.getElementById('humidityMax').value = state.config.humidityMax;
    document.getElementById('lightMin').value = state.config.lightMin;
    document.getElementById('lightMax').value = state.config.lightMax;
}

function saveSettings() {
    state.config = {
        tempPin: parseInt(document.getElementById('tempPin').value),
        humidityPin: parseInt(document.getElementById('humidityPin').value),
        soilPin: parseInt(document.getElementById('soilPin').value),
        lightPin: parseInt(document.getElementById('lightPin').value),
        pumpPin: parseInt(document.getElementById('pumpPin').value),
        lightControlPin: parseInt(document.getElementById('lightControlPin').value),
        
        soilMin: parseInt(document.getElementById('soilMin').value),
        soilMax: parseInt(document.getElementById('soilMax').value),
        tempMin: parseInt(document.getElementById('tempMin').value),
        tempMax: parseInt(document.getElementById('tempMax').value),
        humidityMin: parseInt(document.getElementById('humidityMin').value),
        humidityMax: parseInt(document.getElementById('humidityMax').value),
        lightMin: parseInt(document.getElementById('lightMin').value),
        lightMax: parseInt(document.getElementById('lightMax').value)
    };
    
    // Cập nhật trong state
    state.gardens[state.currentGarden].config = state.config;
    state.gardens[state.currentGarden].is_configured = true;
    localStorage.setItem('gardensConfig', JSON.stringify(state.gardens));
    
    // Send to ESP32 via server
    socket.emit('config_update', {
        garden_id: state.currentGarden,
        config: state.config
    });
    
    const msgEl = document.getElementById('settingMessage');
    msgEl.textContent = 'Cấu hình đã được lưu và gửi đến ESP32!';
    msgEl.className = 'message success';
    
    setTimeout(() => {
        msgEl.textContent = '';
        msgEl.className = 'message';
    }, 3000);
}

// ===== INITIALIZATION =====
document.addEventListener('DOMContentLoaded', () => {
    console.log('Page loaded, initializing...');
    loadConfig();
    console.log('Loaded gardens:', state.gardens.length);
    initGardens();  // Hiển thị danh sách khu vườn ngay
    goToMain();
});
