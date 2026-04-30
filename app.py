import eventlet
eventlet.monkey_patch() # BẮT BUỘC ĐẶT Ở DÒNG ĐẦU TIÊN

from flask import Flask
from flask_socketio import SocketIO
import paho.mqtt.client as mqtt
import json
from datetime import datetime

app = Flask(__name__, static_url_path='', static_folder=".")
socketio = SocketIO(app, cors_allowed_origins="*", async_mode='eventlet')

MQTT_BROKER = "192.168.1.12"
MQTT_PORT = 1883

TOPIC_SENSOR = "farm/sensor/data"
TOPIC_STATUS = "farm/device/status"
TOPIC_CONTROL = "farm/device/control"
TOPIC_CONFIG = "farm/device/config"

esp_online = False
sensor_history = []
status_history = []
device_logs = []  # LAB 2: Device logs
device_mode = "station"  # LAB 1: station or ap
lwt_status = {}  # LAB 3: LWT tracking
duplicate_check = set()  # LAB 3: Anti-duplicate tracking
gardens_status = {}  # { garden_id: {status, configured, last_update} }
active_garden_id = None  # Garden hiện tại đang hoạt động

# ===== MQTT =====
def on_connect(client, userdata, flags, rc):
    print("[MQTT] Connected:", rc)
    global device_mode, lwt_status
    
    # LAB 3: Track LWT status
    lwt_status['status'] = 'online'
    lwt_status['timestamp'] = datetime.now().isoformat()
    
    client.subscribe([(TOPIC_SENSOR, 0), (TOPIC_STATUS, 0), ("farm/logs", 0)])
    print("[MQTT] Subscribed to topics")

def on_message(client, userdata, msg):
    global esp_online, active_garden_id

    topic = msg.topic
    payload = msg.payload.decode()

    print("[MQTT]", topic, payload)

    # ===== LOGS (LAB 2) =====
    if topic == "farm/logs":
        try:
            logData = json.loads(payload)
            logData['received_at'] = datetime.now().isoformat()
            device_logs.append(logData)
            if len(device_logs) > 500:
                device_logs.pop(0)
            socketio.emit("device_log", logData)
            print(f"[LOG] {logData.get('message', '')}")
        except Exception as e:
            print("[ERROR] Log parse:", e)
        return

    # ===== STATUS (LWT) =====
    if topic == TOPIC_STATUS:
        global active_garden_id
        esp_online = (payload == "online")
        
        print(f"[MQTT STATUS] Received: {payload}")
        
        # LAB 3: Update LWT status
        lwt_status['status'] = payload
        lwt_status['timestamp'] = datetime.now().isoformat()
        
        # Ensure garden 0 exists as default if online
        if 0 not in gardens_status:
            gardens_status[0] = {
                'status': payload,
                'configured': False,
                'last_update': datetime.now().isoformat()
            }
        
        # Set active garden to 0 if not set yet
        if active_garden_id is None:
            active_garden_id = 0
        
        # Cập nhật status của garden active
        target_garden = active_garden_id if active_garden_id is not None else 0
        if target_garden in gardens_status:
            gardens_status[target_garden]['status'] = payload
            gardens_status[target_garden]['last_update'] = datetime.now().isoformat()
        
        print(f"[STATUS] ESP32 {payload} - Garden {target_garden}")
        
        socketio.emit("device_status", {
            "status": payload,
            "garden_id": target_garden,
            "configured": gardens_status.get(target_garden, {}).get('configured', False),
            "lwt_data": lwt_status,
            "gardens_status": gardens_status
        }, )
        
        # Add to status history
        timestamp = datetime.now().isoformat()
        status_history.append({
            "timestamp": timestamp,
            "status": payload,
            "garden_id": active_garden_id
        })
        if len(status_history) > 1000:
            status_history.pop(0)
        return

    # ===== SENSOR =====
    if topic == TOPIC_SENSOR:
        try:
            data = json.loads(payload)
            
            # LAB 3: Anti-duplicate check
            msg_id = data.get('msg_id', 0)
            if msg_id in duplicate_check:
                print(f"[DUPLICATE] Message {msg_id} already received")
                return
            duplicate_check.add(msg_id)
            
            # Clean old IDs to prevent memory leak
            if len(duplicate_check) > 1000:
                duplicate_check.clear()
            
            # Add timestamp
            data['timestamp'] = datetime.now().isoformat()
            # Gắn garden_id từ active garden
            data['garden_id'] = active_garden_id
            
            # Store in history
            sensor_history.append(data)
            if len(sensor_history) > 1000:
                sensor_history.pop(0)
            
            socketio.emit("sensor_update", data)
        except Exception as e:
            print("[ERROR] Sensor parse:", e)

# Khai báo phiên bản API để sửa cảnh báo DeprecationWarning
mqtt_client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION1)
mqtt_client.on_connect = on_connect
mqtt_client.on_message = on_message
mqtt_client.connect(MQTT_BROKER, MQTT_PORT, 60)
mqtt_client.loop_start()

# ===== SELECT GARDEN =====
@socketio.on("select_garden")
def select_garden_handler(msg):
    global active_garden_id
    active_garden_id = msg.get('garden_id')
    print(f"[SELECT] Garden {active_garden_id}")
    
    # Khởi tạo garden nếu chưa có
    if active_garden_id not in gardens_status:
        gardens_status[active_garden_id] = {
            'status': 'offline',
            'configured': False,
            'last_update': datetime.now().isoformat()
        }
    
    socketio.emit('garden_selected', {'garden_id': active_garden_id})

# ===== CONTROL =====
@socketio.on("control")
def control(msg):
    mqtt_client.publish(TOPIC_CONTROL, json.dumps(msg))

# ===== CONFIG UPDATE =====
@socketio.on("config_update")
def config_update(data):
    global active_garden_id
    print("[CONFIG] Updating:", data)
    
    # Extract garden_id va config tu data
    garden_id = data.get('garden_id', active_garden_id)
    config = data.get('config', data)
    
    if garden_id is not None:
        active_garden_id = garden_id
    
    # Gui config toi ESP32
    mqtt_client.publish(TOPIC_CONFIG, json.dumps(config))
    
    # Cap nhat status garden thanh configured
    if active_garden_id is not None:
        if active_garden_id not in gardens_status:
            gardens_status[active_garden_id] = {
                'status': 'offline',
                'configured': False,
                'last_update': datetime.now().isoformat()
            }
        
        gardens_status[active_garden_id]['configured'] = True
        # LAB 1+3: Khi config xong, cũng mark status = online
        gardens_status[active_garden_id]['status'] = 'online'
        gardens_status[active_garden_id]['last_update'] = datetime.now().isoformat()
        
        # Emit event thong bao garden da config thanh cong
        socketio.emit("config_applied", {
            "garden_id": active_garden_id,
            "status": "success",
            "online": True
        })
        print(f"[CONFIG] Garden {active_garden_id} marked as configured")
    
    socketio.emit("config_ack", {"status": "sent"})

# ===== ON CLIENT CONNECT =====
@socketio.on("connect")
def on_client_connect():
    global active_garden_id
    
    # Ensure garden 0 exists as default
    if 0 not in gardens_status:
        gardens_status[0] = {
            'status': 'online' if esp_online else 'offline',
            'configured': False,
            'last_update': datetime.now().isoformat()
        }
    
    # Set default active garden if not set
    if active_garden_id is None:
        active_garden_id = 0
    
    # Mỗi khi F5 hoặc mở web, báo ngay trạng thái hiện tại cho web biết
    current_status = "online" if esp_online else "offline"
    socketio.emit("device_status", {
        "status": current_status,
        "garden_id": active_garden_id,
        "configured": gardens_status.get(active_garden_id, {}).get('configured', False),
        "gardens_status": gardens_status,
        "lwt_data": lwt_status,
        "device_mode": device_mode
    })
    
    # Send recent history + logs
    socketio.emit("history_data", {
        "sensors": sensor_history[-100:],  # Last 100 readings
        "status": status_history[-50:],     # Last 50 status changes
        "logs": device_logs[-50:]           # Last 50 logs (LAB 2)
    })
    
    # Send default config template (with -1 for unconfigured pins)
    socketio.emit("initial_config", {
        "tempPin": -1,
        "humidityPin": -1,
        "soilPin": -1,
        "lightPin": -1,
        "pumpPin": 25,
        "lightControlPin": 26,
        "soilMin": 300,
        "soilMax": 800,
        "tempMin": 15,
        "tempMax": 35,
        "humidityMin": 30,
        "humidityMax": 90,
        "lightMin": 200,
        "lightMax": 1000
    })

# ===== API ENDPOINTS =====
@app.route("/api/sensor-history")
def sensor_history_api():
    return {"data": sensor_history[-500:]}

@app.route("/api/status-history")
def status_history_api():
    return {"data": status_history[-100:]}

@app.route("/api/device-logs")
def device_logs_api():
    return {"data": device_logs[-200:]}

@app.route("/api/device-status")
def device_status_api():
    return {
        "online": esp_online,
        "lwt_status": lwt_status,
        "device_mode": device_mode,
        "gardens": gardens_status
    }

@app.route("/")
def index():
    return app.send_static_file("public/index.html")

if __name__ == "__main__":
    socketio.run(app, host="0.0.0.0", port=5001
    )
