# Tóm tắt các sửa chữa

## Vấn đề ban đầu
1. ESP kết nối nhưng web không hiển thị Online
2. Khu vườn không tự động chuyển sang Online khi lưu config
3. Sensor data không hiện trên web dù DHT11 đã kết nối

## Nguyên nhân
- **Hệ thống không tracking trạng thái từng khu vườn riêng lẻ** - chỉ tracking ESP32 toàn cục
- **Không có logic để mark garden thành Online khi config được lưu**
- **Sensor data không được gắn với garden_id, nên web không biết data thuộc garden nào**

---

## Các thay đổi trong app.py (Backend)

### 1. Thêm tracking gardens_status
```python
gardens_status = {}  # { garden_id: {status, configured, last_update} }
active_garden_id = None  # Garden hiện tại đang hoạt động
```

### 2. Sửa MQTT callback
- Khi nhận status "online/offline" → cập nhật gardens_status[active_garden_id]
- Khi nhận sensor data → gắn garden_id từ active_garden_id

### 3. Thêm select_garden handler
```python
@socketio.on("select_garden")
def select_garden_handler(msg):
    global active_garden_id
    active_garden_id = msg.get('garden_id')
    # Khởi tạo garden nếu chưa có
```

### 4. Sửa config_update handler
- Extract garden_id từ client
- Mark garden thành `configured: true`
- Emit `config_applied` event để client update UI

### 5. Sửa on_client_connect
- Emit toàn bộ gardens_status khi client connect

---

## Các thay đổi trong main.js (Frontend)

### 1. Sửa selectGarden()
```javascript
function selectGarden(index) {
    state.currentGarden = index;
    state.config = { ...state.gardens[index].config };
    state.pumpState = false;
    state.lightState = false;
    state.sensorData = { temp: 0, humidity: 0, soil: 0, light: 0 };
    
    // ✓ Emit event để server biết garden nào đang active
    socket.emit('select_garden', { garden_id: index });
    
    goToDetail();
}
```

### 2. Sửa device_status handler
- Handle gardens_status dict từ server
- Update status của từng garden
- Xử lý lại logic để garden chỉ "Online" khi cả `is_online = true` AND `is_configured = true`

### 3. Sửa sensor_update handler
```javascript
socket.on('sensor_update', (msg) => {
    if (msg.garden_id === state.currentGarden) {
        // ✓ Sử dụng đúng cấu trúc - data nằm trực tiếp trong msg
        state.sensorData = {
            temp: msg.temp || 0,
            humidity: msg.humidity || 0,
            soil: msg.soil || 0,
            light: msg.light || 0
        };
        
        state.pumpState = msg.pump || false;
        state.lightState = msg.light_status || false;
        
        // Thêm vào history
        state.sensorHistory.push({
            time: new Date(msg.timestamp),
            temp: msg.temp,
            humidity: msg.humidity,
            soil: msg.soil,
            light: msg.light
        });
        
        updateDetailView();
    }
});
```

### 4. Thêm config_applied handler
```javascript
socket.on('config_applied', (msg) => {
    if (state.gardens[msg.garden_id]) {
        state.gardens[msg.garden_id].is_configured = true;
        // Update status badge
    }
});
```

### 5. Sửa saveSettings()
- Đã có sẵn emit config_update kèm garden_id (không thay đổi)

---

## Dòng chảy hoạt động (Flow)

### Khi chọn khu vườn:
```
User click garden 1
  ↓
selectGarden(1) gọi
  ↓
socket.emit('select_garden', {garden_id: 1})
  ↓
Server: active_garden_id = 1
  ↓
goToDetail() → hiển thị settings garden 1
```

### Khi lưu cấu hình chân:
```
User bấm "Lưu cấu hình"
  ↓
saveSettings() gọi
  ↓
socket.emit('config_update', {garden_id: 1, config: {...}})
  ↓
Server nhận → đánh dấu gardens_status[1].configured = true
  ↓
Server gửi config tới ESP32 via MQTT (topic: farm/device/config)
  ↓
Server emit 'config_applied' event
  ↓
Client: Nhập 'config_applied' → update UI (garden status = Online)
```

### Khi ESP32 gửi sensor data:
```
ESP32 đọc sensor DHT11
  ↓
Gửi JSON: {"temp": 25, "humidity": 60, "soil": 500, "light": 800}
  ↓
Server nhận → gắn garden_id từ active_garden_id
  ↓
Server emit 'sensor_update' {garden_id: 1, temp: 25, ...}
  ↓
Client: Nhập 'sensor_update' → Update sensorData nếu garden_id = currentGarden
  ↓
updateDetailView() → Cập nhật UI
```

---

## Cách test

### Bước 1: Khởi động server
```powershell
cd "d:\server iot"
python app.py
```

### Bước 2: Mở web
- Truy cập: http://localhost:5001
- Bấm "Xem các khu vườn"

### Bước 3: Chọn khu vườn 1
- Click vào "Khu vườn 1"
- Trạng thái sẽ là "Chưa cấu hình" (vì chưa lưu config)

### Bước 4: Lưu cấu hình chân
- Click "Cấu hình"
- Giữ nguyên các giá trị (hoặc thay đổi nếu cần)
- **Bấm "Lưu cấu hình"**
- Xem trong Console (F12) có log "config_applied" không

### Bước 5: ESP32 kết nối
- Upload code lên ESP32
- Kiểm tra Serial Monitor xem có "Status: ONLINE" không
- Xem trong server terminal có "[MQTT] farm/device/status online" không

### Bước 6: Kiểm tra sensor data
- Gắn DHT11 vào chân ESP32 (theo cấu hình trong settings)
- Xem web có hiển thị sensor data không?
  - Nếu có: ✓ Thành công!
  - Nếu không: Kiểm tra server terminal có log "[MQTT] farm/sensor/data" không?

---

## Debug tips

### Bạn cần kiểm tra:
1. **Console web (F12 → Console)**: Có lỗi JavaScript không?
2. **Server terminal**: Có log "[MQTT] farm/..." không?
3. **ESP32 Serial Monitor**: Có "Status: ONLINE" không?
4. **main.cpp config**: Chân ADC có đúng không? (35, 34, 33, 32 cho sensors)

### Nếu sensor data không hiện:
- Check ESP32 serial: "Sent: ..." có xuất hiện không?
- Check server: "[MQTT] farm/sensor/data ..." có log không?
- Check web console: "sensor_update" event có emit không? (thêm log: `socket.on('sensor_update', (msg) => console.log('Received:', msg))`)

### Nếu garden không chuyển sang Online:
- Bấm "Lưu cấu hình" → Xem web console có "config_applied" event không?
- Xem server terminal có "[CONFIG] Garden 0 marked as configured" không?
