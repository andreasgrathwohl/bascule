// Verbindung zur App. Protokoll: docs/FORMAT.md, Abschnitt Bluetooth.
#include "bascule.h"
#include "sdkconfig.h"

#if !CONFIG_BSC_BLE
esp_err_t ble_init(void) { return ESP_OK; }
bool ble_connected(void) { return false; }
void ble_live_sample(uint32_t i, const bsc_imu_sample_t *s) { (void)i; (void)s; }
#else
#include "esp_app_desc.h"
#include "esp_check.h"
#include "esp_log.h"
#include "esp_mac.h"
#include "esp_task_wdt.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/queue.h"
#include "freertos/task.h"
#include "host/ble_hs.h"
#include "host/util/util.h"
#include "nimble/nimble_port.h"
#include "nimble/nimble_port_freertos.h"
#include "services/gap/ble_svc_gap.h"
#include "services/gatt/ble_svc_gatt.h"
#include <stdio.h>
#include <math.h>
#include <string.h>

static const char *TAG = "funk";
void ble_store_config_init(void);

enum { OP_STATUS = 1, OP_SET_TIME, OP_SET_SPORT, OP_SET_ROLE, OP_LIST, OP_READ, OP_CONFIRM, OP_START, OP_STOP, OP_LIVE, OP_MARKER, OP_CANCEL, OP_RIDE_SPORT, OP_FORMAT };
enum { RES_OK = 0, RES_BAD_REQUEST, RES_UNKNOWN_OP, RES_NOT_FOUND, RES_BUSY, RES_IO, RES_ON_USB, RES_FULL, RES_FAULT, RES_BATTERY, RES_NEEDS_USB };
#define FORMAT_CODE 0x4d524f46u // "FORM", gegen Versehen
#define UNREADABLE 0xffffu      // Versatz: Diese Seite gibt der Speicher nicht mehr her
#define PAIRING_S 120           // so lange nach dem Einstecken darf ein neues Handy koppeln
#define SECURE_S 10             // so lange darf eine Verbindung ohne Schlüssel bestehen
#define SECURE_PAIRING_S 60     // mit Kopplung: Jemand muss am Handy zustimmen
#define IDLE_S 300

typedef struct __attribute__((packed)) {
    uint8_t protocol, state, battery_percent, role;
    uint16_t battery_mv;
    uint8_t gnss_fix, satellites;
    uint32_t session_id, seconds, samples_lost, pages_dropped, pages_free, pages_total;
    uint8_t device_id[6];
    char firmware[18];
    uint8_t faults; // FAULT_…
    uint16_t speed_dm_min; // Tempo vom GPS in 0,1 m/min, 0xffff = unbekannt
} status_msg_t;

typedef struct __attribute__((packed)) {
    uint32_t first_index;
    uint8_t step, count; // step = Proben je Mittelwert
    bsc_imu_sample_t s[6];
} live_msg_t;

typedef struct { uint8_t op, tag; uint16_t len; uint8_t arg[16]; } request_t;

static uint8_t s_own_addr;
static uint16_t s_ctrl, s_data, s_live;
static volatile uint16_t s_conn = BLE_HS_CONN_HANDLE_NONE;
static volatile bool s_secure, s_live_on;
static volatile bool s_pairing;           // neue Handys willkommen
static volatile int64_t s_connected_us, s_active_us; // Beginn und letzte Anfrage der Verbindung
static QueueHandle_t s_requests, s_live_q;
static struct { bool on; uint8_t tag; uint32_t id, seq, end; } s_job;
static void advertise(void);

#define UUID(n) BLE_UUID128_INIT(0x41, 0x7a, 0x0d, 0x5e, 0x2b, 0x91, 0x6c, 0x8f, 0x3e, 0x4d, 0x57, 0xa2, n, 0x00, 0x5c, 0xb1)
static const ble_uuid128_t U_SVC = UUID(1), U_CTRL = UUID(2), U_DATA = UUID(3), U_LIVE = UUID(4);

static int on_ctrl(uint16_t conn, uint16_t attr, struct ble_gatt_access_ctxt *c, void *arg)
{
    (void)conn; (void)attr; (void)arg;
    request_t r = {0};
    uint16_t n = OS_MBUF_PKTLEN(c->om);
    if (c->op != BLE_GATT_ACCESS_OP_WRITE_CHR)
        return BLE_ATT_ERR_UNLIKELY;
    if (n < 2 || n > 2 + sizeof r.arg)
        return BLE_ATT_ERR_INVALID_ATTR_VALUE_LEN;
    if (!s_secure)
        return BLE_ATT_ERR_INSUFFICIENT_AUTHEN;
    uint8_t b[18];
    os_mbuf_copydata(c->om, 0, n, b);
    r.op = b[0];
    r.tag = b[1];
    r.len = n - 2;
    memcpy(r.arg, b + 2, r.len);
    return xQueueSend(s_requests, &r, 0) == pdTRUE ? 0 : BLE_ATT_ERR_INSUFFICIENT_RES;
}
static int no_read(uint16_t conn, uint16_t attr, struct ble_gatt_access_ctxt *c, void *arg) { (void)conn; (void)attr; (void)c; (void)arg; return BLE_ATT_ERR_READ_NOT_PERMITTED; }

static const struct ble_gatt_svc_def s_services[] = {
    {.type = BLE_GATT_SVC_TYPE_PRIMARY, .uuid = &U_SVC.u,
     .characteristics = (struct ble_gatt_chr_def[]){
         {.uuid = &U_CTRL.u, .access_cb = on_ctrl, .val_handle = &s_ctrl,
          .flags = BLE_GATT_CHR_F_WRITE | BLE_GATT_CHR_F_WRITE_ENC | BLE_GATT_CHR_F_NOTIFY | BLE_GATT_CHR_F_NOTIFY_INDICATE_ENC},
         {.uuid = &U_DATA.u, .access_cb = no_read, .val_handle = &s_data, .flags = BLE_GATT_CHR_F_NOTIFY | BLE_GATT_CHR_F_NOTIFY_INDICATE_ENC},
         {.uuid = &U_LIVE.u, .access_cb = no_read, .val_handle = &s_live, .flags = BLE_GATT_CHR_F_NOTIFY | BLE_GATT_CHR_F_NOTIFY_INDICATE_ENC},
         {0}}},
    {0}};

// Wartet, wenn der Funk gerade nicht nachkommt. false = Verbindung weg.
static bool notify(uint16_t attr, const void *a, size_t an, const void *b, size_t bn, bool wait)
{
    while (s_conn != BLE_HS_CONN_HANDLE_NONE && s_secure) {
        esp_task_wdt_reset(); // endet mit der Verbindung
        struct os_mbuf *om = ble_hs_mbuf_from_flat(a, (uint16_t)an);
        if (om && bn && os_mbuf_append(om, b, (uint16_t)bn)) {
            os_mbuf_free_chain(om);
            om = NULL;
        }
        if (om) {
            int rc = ble_gatts_notify_custom(s_conn, attr, om); // gibt om immer frei
            if (rc == 0)
                return true;
            if (rc != BLE_HS_ENOMEM)
                return false;
        }
        if (!wait)
            return true;
        vTaskDelay(pdMS_TO_TICKS(5));
    }
    return false;
}

static void reply(const request_t *r, uint8_t result, const void *p, size_t n)
{
    const uint8_t h[3] = {r->op | 0x80, r->tag, result};
    notify(s_ctrl, h, sizeof h, p, n, true);
}

static uint32_t arg32(const request_t *r, int i) { uint32_t v; memcpy(&v, r->arg + 4 * i, 4); return v; }

// Nur ein frischer, brauchbarer Punkt zählt: dieselbe Grenze wie in der Auswertung.
static uint16_t speed_dm_min(const bsc_gnss_t *g)
{
    if (g->fix < 3 || g->s_acc_mms >= 1000 || esp_timer_get_time() - (int64_t)g->rx_us > 2000000)
        return 0xffff;
    // Das GPS liefert mm/s: mal 60 je Minute, durch 100 für 0,1 m.
    const float v = hypotf(g->vel_n_mms, g->vel_e_mms) * 0.6f;
    return v < 36000 ? (uint16_t)lroundf(v) : 0xffff;
}

static void send_status(const request_t *r)
{
    recorder_status_t s;
    recorder_status(&s);
    status_msg_t m = {.protocol = 1, .state = s.state, .role = recorder_role(), .battery_mv = power_battery_mv(),
                      .gnss_fix = s.gnss.fix, .satellites = s.gnss.satellites, .session_id = s.state == BSC_RECORDING ? s.session_id : 0,
                      .seconds = s.seconds, .samples_lost = s.samples_lost, .pages_dropped = s.pages_dropped, .faults = faults(),
                      .speed_dm_min = speed_dm_min(&s.gnss)};
    m.battery_percent = power_battery_percent(m.battery_mv);
    storage_lock();
    m.pages_free = bsc_store_writable(&g_store);
    m.pages_total = g_store.ring;
    storage_unlock();
    esp_read_mac(m.device_id, ESP_MAC_BASE);
    strlcpy(m.firmware, esp_app_get_description()->version, sizeof m.firmware);
    reply(r, RES_OK, &m, sizeof m);
}

static uint8_t start_result(void)
{
    switch (recorder_start()) {
    case START_USB: return RES_ON_USB;
    case START_FULL: return RES_FULL;
    case START_FAULT: return RES_FAULT;
    case START_BATTERY: return RES_BATTERY;
    default: return RES_OK;
    }
}

// Letzter Ausweg bei einem Speicher, den nichts anderes mehr heilt. Kabel und
// Verschlüsselung zusammen heißen: Wer das auslöst, hat das Gerät in der Hand.
static uint8_t format(const request_t *r)
{
    if (r->len != 4 || arg32(r, 0) != FORMAT_CODE)
        return RES_BAD_REQUEST;
    if (!power_usb())
        return RES_NEEDS_USB;
    if (s_job.on || !recorder_pause_for_format(true))
        return RES_BUSY;
    esp_task_wdt_delete(NULL); // dauert länger, als der Wächter erlaubt
    const esp_err_t e = storage_format();
    esp_task_wdt_add(NULL);
    if (e == ESP_OK) {
        recorder_reserve_ids();
        recorder_storage_freed();
    }
    recorder_pause_for_format(false);
    return e == ESP_OK ? RES_OK : RES_IO;
}

static void handle(const request_t *r)
{
    uint8_t res = RES_OK;
    switch (r->op) {
    case OP_STATUS:
        send_status(r);
        return;
    case OP_SET_TIME: {
        uint64_t ms;
        if (r->len != 8) { res = RES_BAD_REQUEST; break; }
        memcpy(&ms, r->arg, 8);
        recorder_phone_time(ms);
        break;
    }
    case OP_SET_SPORT:
    case OP_SET_ROLE:
        if (r->len != 1 || r->arg[0] >= (r->op == OP_SET_SPORT ? (int)BSC_SPORT_COUNT : (int)BSC_ROLE_COUNT))
            res = RES_BAD_REQUEST;
        else if (r->op == OP_SET_SPORT)
            recorder_set_sport(r->arg[0]);
        else
            recorder_set_role(r->arg[0]);
        break;
    case OP_LIST: { // Argument: letzte schon bekannte Nummer. Antwort: nächster Ritt.
        if (r->len != 4) { res = RES_BAD_REQUEST; break; }
        storage_lock();
        const bsc_session_t *e = bsc_store_next(&g_store, arg32(r, 0));
        bsc_session_t copy = e ? *e : (bsc_session_t){0};
        storage_unlock();
        reply(r, e ? RES_OK : RES_NOT_FOUND, &copy, e ? sizeof copy : 0);
        return;
    }
    case OP_READ: { // Nummer, erste Seite, Anzahl. Abbruch und Fortsetzen jederzeit.
        if (r->len != 12) { res = RES_BAD_REQUEST; break; }
        if (s_job.on) { res = RES_BUSY; break; }
        storage_lock();
        const bsc_session_t *e = bsc_store_find(&g_store, arg32(r, 0));
        uint32_t pages = e ? e->page_count : 0;
        storage_unlock();
        uint32_t from = arg32(r, 1), count = arg32(r, 2);
        if (!e || from >= pages) { res = RES_NOT_FOUND; break; }
        if (count > pages - from)
            count = pages - from;
        s_job.id = arg32(r, 0);
        s_job.seq = from;
        s_job.end = from + count;
        s_job.tag = r->tag;
        s_job.on = count > 0;
        break;
    }
    case OP_CANCEL:
        s_job.on = false;
        break;
    case OP_CONFIRM: // Nummer und Seitenzahl. Erst wenn die App alles geprüft hat.
    {
        if (r->len != 8) { res = RES_BAD_REQUEST; break; }
        storage_lock();
        const bsc_session_t *e = bsc_store_find(&g_store, arg32(r, 0));
        if (!e || e->page_count != arg32(r, 1))
            res = RES_NOT_FOUND;
        else if (bsc_store_mark_transferred(&g_store, arg32(r, 0)) != BSC_STORE_OK)
            res = RES_BUSY;
        storage_unlock();
        if (res == RES_OK)
            recorder_storage_freed();
        break;
    }
    case OP_RIDE_SPORT: // Nummer und Sportart eines gespeicherten Ritts
        if (r->len != 5) { res = RES_BAD_REQUEST; break; }
        storage_lock();
        res = bsc_store_set_sport(&g_store, arg32(r, 0), r->arg[4]) == BSC_STORE_OK ? RES_OK : RES_NOT_FOUND;
        storage_unlock();
        break;
    case OP_START: res = start_result(); break;
    case OP_STOP: recorder_stop(); break;
    case OP_FORMAT: res = format(r); break;
    case OP_LIVE:
        if (r->len != 1) { res = RES_BAD_REQUEST; break; }
        s_live_on = r->arg[0] != 0;
        break;
    case OP_MARKER:
        if (r->len != 4) { res = RES_BAD_REQUEST; break; }
        recorder_marker(arg32(r, 0));
        break;
    default: res = RES_UNKNOWN_OP;
    }
    reply(r, res, NULL, 0);
}

// Eine Seite in Stücken: Seitennummer, Versatz, Daten. Nur der belegte Teil.
static void send_page(void)
{
    static uint8_t page[BSC_PAGE_SIZE];
    bsc_store_result_t r = BSC_STORE_IO;
    for (int i = 0; i < 3 && r == BSC_STORE_IO; i++) {
        storage_lock();
        r = bsc_store_read(&g_store, s_job.id, s_job.seq, page);
        storage_unlock();
    }
    const request_t done = {.op = OP_READ, .tag = s_job.tag};
    uint8_t res = RES_NOT_FOUND;
    if (r == BSC_STORE_IO) {
        // Endgültig unlesbar: der App melden und weitermachen. Sonst käme alles dahinter nie an.
        struct __attribute__((packed)) { uint32_t seq; uint16_t offset; } p = {s_job.seq, UNREADABLE};
        if (!notify(s_data, &p, sizeof p, NULL, 0, true)) {
            s_job.on = false;
            return;
        }
        if (++s_job.seq < s_job.end)
            return;
        res = RES_OK;
    } else if (r == BSC_STORE_OK) {
        bsc_page_header_t h;
        memcpy(&h, page, sizeof h);
        size_t len = BSC_HEADER_SIZE + h.used, chunk = ble_att_mtu(s_conn);
        chunk = chunk > 3 + 6 + 20 ? chunk - 3 - 6 : 11;
        for (size_t o = 0; o < len; o += chunk) {
            struct __attribute__((packed)) { uint32_t seq; uint16_t offset; } p = {s_job.seq, (uint16_t)o};
            if (!notify(s_data, &p, sizeof p, page + o, len - o < chunk ? len - o : chunk, true)) {
                s_job.on = false;
                return;
            }
        }
        if (++s_job.seq < s_job.end)
            return;
        res = RES_OK;
    }
    // Zweite Antwort auf OP_READ: Ende, mit der nächsten Seitennummer.
    s_job.on = false;
    reply(&done, res, &s_job.seq, 4);
}

// Fremde und vergessene Verbindungen beenden: Beide hielten den Sensor bis zum leeren
// Akku wach. Koppeln geht nur kurz nach dem Einstecken; sonst könnte jedes Handy in
// Funkreichweite, solange der Sensor lädt.
static void housekeeping(void)
{
    static int64_t plugged_us = -1;
    const int64_t t = esp_timer_get_time();
    if (!power_usb())
        plugged_us = -1;
    else if (plugged_us < 0)
        plugged_us = t;
    s_pairing = plugged_us >= 0 && t - plugged_us < PAIRING_S * 1000000ll;
    // Stufe 1 lehnt jede neue Kopplung ab, bevor Schlüssel entstehen. Mit den Schlüsseln
    // einer früheren Kopplung verschlüsselt NimBLE weiterhin.
    ble_hs_cfg.sm_sec_lvl = s_pairing ? 0 : 1;

    const uint16_t conn = s_conn;
    if (conn == BLE_HS_CONN_HANDLE_NONE)
        return;
    if (s_job.on || s_live_on)
        s_active_us = t;
    const bool foreign = !s_secure && t - s_connected_us > (s_pairing ? SECURE_PAIRING_S : SECURE_S) * 1000000ll;
    const bool idle = s_secure && !power_usb() && t - s_active_us > IDLE_S * 1000000ll;
    if (foreign || idle) {
        ESP_LOGI(TAG, "Verbindung getrennt: %s", idle ? "ungenutzt" : "nicht verschlüsselt");
        s_connected_us = s_active_us = t; // nicht jede Runde erneut
        ble_gap_terminate(conn, BLE_ERR_REM_USER_CONN_TERM);
    }
}

static void app_task(void *arg)
{
    (void)arg;
    request_t r;
    live_msg_t l;
    esp_task_wdt_add(NULL);
    while (true) {
        esp_task_wdt_reset();
        housekeeping();
        while (xQueueReceive(s_requests, &r, 0) == pdTRUE) {
            s_active_us = esp_timer_get_time();
            handle(&r);
        }
        while (xQueueReceive(s_live_q, &l, 0) == pdTRUE)
            notify(s_live, &l, offsetof(live_msg_t, s) + l.count * sizeof l.s[0], NULL, 0, false);
        if (s_job.on)
            send_page();
        else
            vTaskDelay(pdMS_TO_TICKS(20));
    }
}

void ble_live_sample(uint32_t index, const bsc_imu_sample_t *s)
{
    enum { STEP = BSC_ODR_HZ / 60, N = 6 };
    static int32_t sum[6];
    static uint8_t n;
    static uint32_t expect;
    static live_msg_t m;
    if (!s_live_on)
        return;
    if (index != expect) // Lücke: angefangenes Paket verwerfen
        n = m.count = 0;
    expect = index + 1;
    if (!n) {
        memset(sum, 0, sizeof sum);
        if (!m.count)
            m.first_index = index;
    }
    for (int a = 0; a < 3; a++) {
        sum[a] += s->acc[a];
        sum[3 + a] += s->gyro[a];
    }
    if (++n < STEP)
        return;
    n = 0;
    for (int a = 0; a < 3; a++) {
        m.s[m.count].acc[a] = (int16_t)(sum[a] / STEP);
        m.s[m.count].gyro[a] = (int16_t)(sum[3 + a] / STEP);
    }
    m.step = STEP;
    if (++m.count == N) {
        xQueueSend(s_live_q, &m, 0); // nie warten: Aufnahme geht vor
        m.count = 0;
    }
}

static int on_gap(struct ble_gap_event *e, void *arg)
{
    (void)arg;
    struct ble_gap_conn_desc d;
    switch (e->type) {
    case BLE_GAP_EVENT_CONNECT:
        if (e->connect.status) {
            advertise();
            break;
        }
        s_secure = s_live_on = false;
        s_connected_us = s_active_us = esp_timer_get_time();
        s_conn = e->connect.conn_handle;
        ble_gap_set_prefered_le_phy(s_conn, BLE_GAP_LE_PHY_2M_MASK, BLE_GAP_LE_PHY_2M_MASK, 0);
        ble_gap_set_data_len(s_conn, 251, 2120);
        ble_gap_security_initiate(s_conn);
        break;
    case BLE_GAP_EVENT_DISCONNECT:
        s_conn = BLE_HS_CONN_HANDLE_NONE;
        s_secure = s_live_on = false;
        s_job.on = false;
        advertise();
        break;
    case BLE_GAP_EVENT_ENC_CHANGE:
        if (e->enc_change.status || ble_gap_conn_find(e->enc_change.conn_handle, &d) || !d.sec_state.encrypted || !d.sec_state.bonded) {
            ble_gap_terminate(e->enc_change.conn_handle, BLE_ERR_AUTH_FAIL);
            break;
        }
        // Neue Handys sind hier schon ausgesiebt, siehe housekeeping().
        s_secure = true;
        s_active_us = esp_timer_get_time();
        break;
    case BLE_GAP_EVENT_REPEAT_PAIRING:
        // Bekanntes Handy will neu koppeln (App neu installiert): nur kurz nach dem Einstecken.
        if (!s_pairing || ble_gap_conn_find(e->repeat_pairing.conn_handle, &d))
            return BLE_GAP_REPEAT_PAIRING_IGNORE;
        ble_store_util_delete_peer(&d.peer_id_addr);
        return BLE_GAP_REPEAT_PAIRING_RETRY;
    case BLE_GAP_EVENT_ADV_COMPLETE:
        advertise();
        break;
    }
    return 0;
}

// Voller Schlüsselspeicher: nur beim erlaubten Koppeln das älteste Handy verdrängen.
static int on_store_status(struct ble_store_status_event *e, void *arg)
{
    return s_pairing ? ble_store_util_status_rr(e, arg) : BLE_HS_ESTORE_CAP;
}

static void advertise(void)
{
    struct ble_hs_adv_fields f = {.flags = BLE_HS_ADV_F_DISC_GEN | BLE_HS_ADV_F_BREDR_UNSUP, .uuids128 = &U_SVC, .num_uuids128 = 1, .uuids128_is_complete = 1};
    struct ble_hs_adv_fields r = {0};
    const char *name = ble_svc_gap_device_name();
    r.name = (const uint8_t *)name;
    r.name_len = (uint8_t)strlen(name);
    r.name_is_complete = 1;
    struct ble_gap_adv_params p = {.conn_mode = BLE_GAP_CONN_MODE_UND, .disc_mode = BLE_GAP_DISC_MODE_GEN,
                                   .itvl_min = BLE_GAP_ADV_ITVL_MS(300), .itvl_max = BLE_GAP_ADV_ITVL_MS(400)};
    if (ble_gap_adv_set_fields(&f) || ble_gap_adv_rsp_set_fields(&r) ||
        ble_gap_adv_start(s_own_addr, NULL, BLE_HS_FOREVER, &p, on_gap, NULL))
        ESP_LOGE(TAG, "Sichtbarkeit nicht gestartet");
}

static void on_sync(void)
{
    ble_hs_util_ensure_addr(0);
    ble_hs_id_infer_auto(0, &s_own_addr);
    advertise();
}

static void host_task(void *arg)
{
    (void)arg;
    nimble_port_run();
    nimble_port_freertos_deinit();
}

bool ble_connected(void) { return s_conn != BLE_HS_CONN_HANDLE_NONE && s_secure; }

esp_err_t ble_init(void)
{
    s_requests = xQueueCreate(8, sizeof(request_t));
    s_live_q = xQueueCreate(4, sizeof(live_msg_t));
    ESP_RETURN_ON_ERROR(nimble_port_init(), TAG, "Funk");
    ble_hs_cfg.sync_cb = on_sync;
    ble_hs_cfg.store_status_cb = on_store_status;
    ble_hs_cfg.sm_io_cap = BLE_HS_IO_NO_INPUT_OUTPUT;
    ble_hs_cfg.sm_sec_lvl = 1; // housekeeping() öffnet
    ble_hs_cfg.sm_bonding = 1;
    ble_hs_cfg.sm_sc = 1;
    ble_hs_cfg.sm_our_key_dist = ble_hs_cfg.sm_their_key_dist = BLE_SM_PAIR_KEY_DIST_ENC | BLE_SM_PAIR_KEY_DIST_ID;
    ble_svc_gap_init();
    ble_svc_gatt_init();
    if (ble_gatts_count_cfg(s_services) || ble_gatts_add_svcs(s_services))
        return ESP_FAIL;
    uint8_t mac[6];
    char name[16];
    esp_read_mac(mac, ESP_MAC_BASE);
    snprintf(name, sizeof name, "Bascule %02X%02X", mac[4], mac[5]);
    ble_svc_gap_device_name_set(name);
    ble_store_config_init();
    xTaskCreatePinnedToCore(app_task, "app", 6144, NULL, 5, NULL, 0);
    nimble_port_freertos_init(host_task);
    return ESP_OK;
}
#endif
