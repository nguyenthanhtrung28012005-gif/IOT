# Fixes Applied - IoT Farm System

## 1. **ESP32 Online Status (app.py)** ✅
### Vấn đề: 
ESP32 kết nối MQTT nhưng web không hiển thị "Online"

### Fix:
- ✅ Sửa `on_client_connect()` - ensure garden 0 được init mặc định khi client kết nối
- ✅ Thêm `garden_id` và `configured` field vào device_status emit
- ✅ Sửa `on_message()` STATUS handler - broadcast tới tất cả clients, không chỉ emit
- ✅ Đảm bảo khi MQTT nhận "online" message, nó set active_garden_id = 0
- ✅ Thêm debug log "[STATUS] ESP32 {online/offline}" để kiểm tra

---

## 2. **Sensor Pin Configuration on Demand** ✅ (NEW)
### Vấn đề: 
Ban đầu, sensor đọc dữ liệu từ pin mặc định mà không cần config.
User muốn: Chỉ khi set chân GPIO rồi bấm "Lưu", thì mới bắt đầu đọc dữ liệu từ chân đó.

### Fix:

**main.cpp:**
- ✅ Thay đổi `PinConfig` mặc định: `tempPin = -1, humidityPin = -1, soilPin = -1, lightPin = -1`
- ✅ Thêm hàm `isPinConfigured(pin)` - check xem pin có hợp lệ không (32-39 cho ADC)
- ✅ Các hàm `readTemperature()`, `readHumidity()`, `readSoil()`, `readLight()`:
  - Kiểm tra pin đã được config chưa
  - Nếu pin = -1 → return -1 (invalid/unconfigured)
  - Chỉ đọc giá trị khi pin hợp lệ
- ✅ Sửa `setup()` - không init sensor pins (vì còn -1)
- ✅ Sửa config callback - validate pin trước khi set, log lại giá trị pin mới

**app.py:**
- ✅ Gửi `initial_config` event khi client connect
- ✅ Initial config có sensor pins = -1 để báo hiệu chưa config

**main.js:**
- ✅ Thêm handler `socket.on('initial_config')` để nhận initial pin config
- ✅ Update `state.config` mặc định: sensor pins = -1
- ✅ Update `initializeDefaultGardens()`: sensor pins = -1
- ✅ Thêm hàm `isPinConfigured(sensorType)` để check pin config
- ✅ Sửa `updateDetailView()`: hiển thị "--" khi sensor invalid (pin = -1 hoặc dữ liệu = -1)

**index.html:**
- ✅ Thêm option "Chưa cấu hình" (value = -1) cho sensor pin selects

### Kết quả:
1. **Ban đầu (chưa config):**
   - Sensor pins = -1 (unconfigured)
   - Web hiển thị "-- °C", "-- %", "--" cho tất cả sensors
   - Không gửi dữ liệu sensor lên web

2. **Sau khi config:**
   - User vào Settings
   - Select pin GPIO (32-39) cho từng sensor
   - Bấm "Lưu cấu hình"
   - Config được gửi tới ESP32 via MQTT
   - ESP32 set `pinMode()` và bắt đầu đọc dữ liệu từ chân đó
   - Web nhận dữ liệu và hiển thị giá trị thực

---

## 3. **Sensor Random Values** ✅
### Vấn đề:
Độ ẩm & ánh sáng chạy số miết ngay cả khi chưa set chân

### Fix:
- ✅ Thêm hàm `isValidSensorReading()` - check raw value có hợp lệ không
- ✅ Nếu raw value > 4050 (floating pin) → return -1 (invalid)
- ✅ Nếu raw value = 0 và chưa init → return -1 (invalid)
- ✅ Trong main loop, check nếu sensor trả -1 → SKIP cycle, không gửi dữ liệu invalid

### Kết quả:
Sensor sẽ không gửi dữ liệu ngẫu nhiên. Chỉ khi chân được set đúng mới gửi tín hiệu.

---

## 4. **MQTT Online Status Keepalive** ✅
### Fix:
- ✅ Khi connected, mỗi 30 giây publish "online" message (retained)
- ✅ Đảm bảo LWT status luôn sync với server

---

## HOW TO DEPLOY:

### 1. Update Backend (d:\server iot\app.py)
```bash
# Nếu app.py đang chạy, stop nó (Ctrl+C)
# Sau đó chạy lại:
python app.py
# Port: 5000 (hoặc 5001 - check app.py)
```

### 2. Update ESP32 Firmware (main.cpp)
```bash
# Upload firmware mới lên ESP32:
pio run -t upload -e esp32
# Hoặc từ PlatformIO IDE: Upload button
```

### 3. Test Flow:
1. Upload firmware
2. Mở web ở http://localhost:5000 (hoặc 5001)
3. Xem "Trạng thái hệ thống" → ESP32 phải hiển thị **Online**
4. Khu vườn hiển thị "-- °C", "-- %", "--" (unconfigured)
5. Bấm vào khu vườn → "⚙️ Cấu hình"
6. Select GPIO pins cho từng sensor (32-39 cho temp, humidity, soil, light)
7. Bấm "Lưu cấu hình"
8. Quay lại Detail → Sensors bắt đầu hiển thị số thực tế ✓

---

## DEBUG TIPS:

**Kiểm tra ESP32 logs:**
- Serial Monitor: Xem "[MQTT] Connected"
- Xem "Config: tempPin set to GPIO 32" (khi config được gửi)
- Xem "Sensor: Invalid" warnings nếu pin chưa config

**Kiểm tra Backend:**
- Terminal: Xem "[STATUS] ESP32 online"
- Xem "[MQTT] farm/device/config ..." khi user lưu config

**Nếu vẫn offline:**
1. Kiểm tra MQTT broker (192.168.1.87:1883) online chưa
2. Kiểm tra WiFi ESP32 kết nối chưa (xem Serial output)
3. Restart ESP32 + Backend

**Nếu sensor vẫn random:**
1. Verify pin đã set trong Settings
2. Check Serial logs: "Config: tempPin set to GPIO 32"
3. Verify physical wiring of sensor

**Nếu web không nhận config:**
1. Kiểm tra browser console (F12)
2. Kiểm tra Socket.IO connection (Trạng thái MQTT phải Online)
3. Restart browser (F5)

