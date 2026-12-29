#include "bsc_store.h"
#include <string.h>

#define SLOT_MAGIC 0x54525342u // "BSRT"

_Static_assert(sizeof(bsc_session_t) == 32, "Verzeichniseintrag");

static uint32_t slot_crc(const bsc_session_t *e)
{
    return bsc_crc32(0, e, offsetof(bsc_session_t, crc));
}

static bool live(const bsc_session_t *e)
{
    return e->magic == SLOT_MAGIC && !(e->flags & BSC_SESSION_FREE);
}

static bool save_slot(bsc_store_t *s, unsigned i)
{
    s->slots[i].crc = slot_crc(&s->slots[i]);
    memset(s->buf, 0, sizeof s->buf);
    memcpy(s->buf, &s->slots[i], sizeof s->slots[i]);
    return s->dev.write(s->dev.ctx, i, s->buf);
}

static int index_of(const bsc_store_t *s, uint32_t id)
{
    int i = (int)(id % BSC_SLOTS);
    return id && live(&s->slots[i]) && s->slots[i].id == id ? i : -1;
}

static int oldest(const bsc_store_t *s)
{
    int best = -1;
    for (unsigned i = 0; i < BSC_SLOTS; i++)
        if (live(&s->slots[i]) && (best < 0 || s->slots[i].id < s->slots[best].id))
            best = (int)i;
    return best;
}

static bool page_of(bsc_store_t *s, const bsc_session_t *e, uint32_t seq)
{
    return s->dev.read(s->dev.ctx, BSC_SLOTS + (e->first_page + seq) % s->ring, s->buf) &&
           bsc_page_valid(s->buf, e->id, seq);
}

// Seiten entstehen streng der Reihe nach, also ist "gültig" monoton und das
// Ende per Halbierung in rund 18 Schritten gefunden.
static uint32_t find_end(bsc_store_t *s, const bsc_session_t *e, uint32_t max)
{
    uint32_t lo = 0, hi = max;
    while (lo < hi) {
        uint32_t mid = lo + (hi - lo) / 2;
        if (page_of(s, e, mid))
            lo = mid + 1;
        else
            hi = mid;
    }
    return lo;
}

bsc_store_result_t bsc_store_mount(bsc_store_t *s, bsc_device_t dev)
{
    memset(s, 0, sizeof *s);
    s->dev = dev;
    s->open = -1;
    s->next_id = 1;
    if (dev.pages <= BSC_SLOTS + 1)
        return BSC_STORE_STATE;
    s->ring = dev.pages - BSC_SLOTS;

    int newest = -1;
    for (unsigned i = 0; i < BSC_SLOTS; i++) {
        bsc_session_t e;
        if (!dev.read(dev.ctx, i, s->buf))
            return BSC_STORE_IO;
        memcpy(&e, s->buf, sizeof e);
        if (e.magic != SLOT_MAGIC || e.crc != slot_crc(&e) || e.id % BSC_SLOTS != i ||
            e.first_page >= s->ring || e.page_count > s->ring)
            continue;
        s->slots[i] = e;
        if (e.id >= s->next_id)
            s->next_id = e.id + 1;
        if (live(&e) && (newest < 0 || e.id > s->slots[newest].id))
            newest = (int)i;
    }
    if (newest < 0)
        return BSC_STORE_OK;

    bsc_session_t *n = &s->slots[newest];
    if (n->flags & BSC_SESSION_OPEN) {
        n->page_count = find_end(s, n, s->ring);
        n->flags = (uint8_t)((n->flags & ~BSC_SESSION_OPEN) | BSC_SESSION_RECOVERED);
        if (!n->page_count)
            n->flags |= BSC_SESSION_FREE;
        // Beim Anlegen steht der Eintrag vor den Daten. Er ist deshalb
        // der einzige, der offen sein kann.
        if (!save_slot(s, (unsigned)newest) || !dev.sync(dev.ctx))
            return BSC_STORE_IO;
    }
    s->head = (n->first_page + n->page_count) % s->ring;
    for (unsigned i = 0; i < BSC_SLOTS; i++)
        if (live(&s->slots[i]))
            s->used += s->slots[i].page_count;
    return BSC_STORE_OK;
}

// Gibt den ältesten Ritt frei, aber nur, wenn die App ihn bestätigt hat.
static bsc_store_result_t release_oldest(bsc_store_t *s)
{
    int i = oldest(s);
    if (i < 0 || i == s->open || !(s->slots[i].flags & BSC_SESSION_TRANSFERRED))
        return BSC_STORE_FULL;
    s->slots[i].flags |= BSC_SESSION_FREE;
    if (!save_slot(s, (unsigned)i))
        return BSC_STORE_IO;
    s->used -= s->slots[i].page_count;
    return BSC_STORE_OK;
}

bsc_store_result_t bsc_store_begin(bsc_store_t *s, uint32_t start_unix, uint8_t role, uint8_t sport, uint32_t *id)
{
    if (s->open >= 0)
        return BSC_STORE_STATE;
    unsigned i = s->next_id % BSC_SLOTS;
    // Der Platz im Verzeichnis gehört dem ältesten Ritt, falls alle belegt sind.
    while (live(&s->slots[i])) {
        bsc_store_result_t r = release_oldest(s);
        if (r != BSC_STORE_OK)
            return r;
    }
    if (s->used >= s->ring) {
        bsc_store_result_t r = release_oldest(s);
        if (r != BSC_STORE_OK)
            return r;
    }
    s->slots[i] = (bsc_session_t){.magic = SLOT_MAGIC, .id = s->next_id, .first_page = s->head,
                                  .start_unix = start_unix, .flags = BSC_SESSION_OPEN,
                                  .role = role, .sport = sport};
    if (!save_slot(s, i) || !s->dev.sync(s->dev.ctx)) {
        s->slots[i].flags = BSC_SESSION_FREE;
        return BSC_STORE_IO;
    }
    s->open = (int)i;
    s->next_id++;
    if (id)
        *id = s->slots[i].id;
    return BSC_STORE_OK;
}

bsc_store_result_t bsc_store_append(bsc_store_t *s, uint8_t *page)
{
    if (s->open < 0)
        return BSC_STORE_STATE;
    if (s->used >= s->ring) {
        bsc_store_result_t r = release_oldest(s);
        if (r != BSC_STORE_OK)
            return r;
    }
    bsc_session_t *e = &s->slots[s->open];
    bsc_page_seal(page, e->id, e->page_count);
    if (!s->dev.write(s->dev.ctx, BSC_SLOTS + s->head, page))
        return BSC_STORE_IO;
    e->page_count++;
    s->used++;
    s->head = (s->head + 1) % s->ring;
    return BSC_STORE_OK;
}

bsc_store_result_t bsc_store_end(bsc_store_t *s, uint32_t duration_s, uint32_t start_unix)
{
    if (s->open < 0)
        return BSC_STORE_STATE;
    unsigned i = (unsigned)s->open;
    bsc_session_t *e = &s->slots[i];
    e->flags &= (uint8_t)~BSC_SESSION_OPEN;
    e->duration_s = duration_s;
    if (start_unix)
        e->start_unix = start_unix;
    if (!e->page_count)
        e->flags |= BSC_SESSION_FREE;
    s->open = -1;
    return save_slot(s, i) && s->dev.sync(s->dev.ctx) ? BSC_STORE_OK : BSC_STORE_IO;
}

bsc_store_result_t bsc_store_read(bsc_store_t *s, uint32_t id, uint32_t seq, uint8_t *page)
{
    int i = index_of(s, id);
    if (i < 0 || seq >= s->slots[i].page_count)
        return BSC_STORE_STATE;
    if (!s->dev.read(s->dev.ctx, BSC_SLOTS + (s->slots[i].first_page + seq) % s->ring, page))
        return BSC_STORE_IO;
    return bsc_page_valid(page, id, seq) ? BSC_STORE_OK : BSC_STORE_IO;
}

static bsc_store_result_t update(bsc_store_t *s, int i)
{
    return save_slot(s, (unsigned)i) && s->dev.sync(s->dev.ctx) ? BSC_STORE_OK : BSC_STORE_IO;
}

bsc_store_result_t bsc_store_mark_transferred(bsc_store_t *s, uint32_t id)
{
    int i = index_of(s, id);
    if (i < 0 || i == s->open)
        return BSC_STORE_STATE;
    s->slots[i].flags |= BSC_SESSION_TRANSFERRED;
    return update(s, i);
}

bsc_store_result_t bsc_store_set_sport(bsc_store_t *s, uint32_t id, uint8_t sport)
{
    int i = index_of(s, id);
    if (i < 0 || i == s->open || sport >= BSC_SPORT_COUNT)
        return BSC_STORE_STATE;
    s->slots[i].sport = sport;
    return update(s, i);
}

const bsc_session_t *bsc_store_find(const bsc_store_t *s, uint32_t id)
{
    int i = index_of(s, id);
    return i < 0 ? NULL : &s->slots[i];
}

const bsc_session_t *bsc_store_next(const bsc_store_t *s, uint32_t after_id)
{
    const bsc_session_t *best = NULL;
    for (unsigned i = 0; i < BSC_SLOTS; i++) {
        const bsc_session_t *e = &s->slots[i];
        if (live(e) && e->id > after_id && (!best || e->id < best->id))
            best = e;
    }
    return best;
}

uint32_t bsc_store_writable(const bsc_store_t *s)
{
    uint32_t n = s->ring - s->used;
    // Freigegeben wird der Reihe nach: Ein ungelesener Ritt schützt alles danach.
    for (const bsc_session_t *e = bsc_store_next(s, 0);
         e && (e->flags & BSC_SESSION_TRANSFERRED); e = bsc_store_next(s, e->id))
        n += e->page_count;
    return n;
}
