#ifndef SPANPIC_H
#define SPANPIC_H

/* POSIX. Define _POSIX_C_SOURCE=200809L before including system headers.
 * One trace per thread, caller-owned row storage, no allocations on begin/end.
 * Functions return 0 on success and -1 on error. Labels occupy up to 160 bytes. */
#include <stddef.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>
#include <time.h>

typedef struct {
    char name[161], model[161];
    int parent;
    int failed;
    int64_t start, duration, input, output, micro_usd;
} sp_row;

typedef struct {
    char title[161], service[161];
    sp_row *rows;
    int capacity, count, active;
    int64_t origin;
} sp_trace;

/* Validate UTF-8 before copying a caller's potentially short-lived label. */
static inline int sp_label(char dest[161], const char *s) {
    if (!s) return -1;
    size_t n = strlen(s);
    if (!n || n > 160) return -1;
    int printable = 0;
    for (size_t i = 0; i < n; i++) {
        unsigned c = (unsigned char)s[i];
        if (c > 32) printable = 1;
        if (c < 128) continue;
        if (c < 194 || c > 244) return -1;
        unsigned extra = c < 224 ? 1 : c < 240 ? 2 : 3;
        if (i + extra >= n) return -1;
        unsigned second = (unsigned char)s[i+1];
        if ((c == 224 && second < 160) || (c == 237 && second >= 160) ||
            (c == 240 && second < 144) || (c == 244 && second >= 144)) return -1;
        while (extra--) if (((unsigned char)s[++i] & 192) != 128) return -1;
    }
    if (!printable) return -1;
    memcpy(dest, s, n+1);
    return 0;
}

static inline int64_t sp_now(void) {
    struct timespec t;
    if (clock_gettime(CLOCK_MONOTONIC, &t) != 0) return -1;
    return (int64_t)t.tv_sec * 1000000000 + t.tv_nsec;
}

static inline int sp_init(sp_trace *t, sp_row *rows, int capacity,
                          const char *title, const char *service) {
    if (!t || !rows || capacity < 1 || capacity > 50000 ||
        sp_label(t->title, title) || sp_label(t->service, service)) return -1;
    t->rows = rows;
    t->capacity = capacity;
    t->count = 0;
    t->active = -1;
    return 0;
}

static inline int sp_begin(sp_trace *t, const char *name) {
    if (!t || t->count >= t->capacity) return -1;
    sp_row *r = &t->rows[t->count];
    if (sp_label(r->name, name)) return -1;
    int64_t now = sp_now();
    if (now < 0) return -1;
    if (!t->count) t->origin = now;
    r->start = now - t->origin;
    r->parent = t->active;
    r->model[0] = 0;
    t->active = t->count++;
    return 0;
}

static inline int sp_end(sp_trace *t, int failed) {
    if (!t || t->active < 0) return -1;
    sp_row *r = &t->rows[t->active];
    int64_t now = sp_now();
    if (now < 0) return -1;
    r->duration = now - t->origin - r->start;
    r->failed = !!failed;
    t->active = r->parent;
    return 0;
}

/* Total cost in millionths of a US dollar. Pass -1 if unknown. */
static inline int sp_usage(sp_trace *t, const char *model, int64_t input,
                           int64_t output, int64_t micro_usd) {
    if (!t || t->active < 0 || input < 0 || output < 0 ||
        input > 1000000000000LL || output > 1000000000000LL || micro_usd < -1) return -1;
    sp_row *r = &t->rows[t->active];
    if (r->model[0] || sp_label(r->model, model)) return -1;
    r->input = input;
    r->output = output;
    r->micro_usd = micro_usd;
    return 0;
}

static inline void sp_quote(FILE *out, const char *s) {
    fputc('"', out);
    while (*s) {
        unsigned c = (unsigned char)*s++;
        if (c < 32) fprintf(out, "\\u%04x", c);
        else {
            if (c == '"' || c == '\\') fputc('\\', out);
            fputc((int)c, out);
        }
    }
    fputc('"', out);
}

/* Split the integer so LC_NUMERIC cannot change the JSON decimal separator. */
static inline void sp_decimal(FILE *out, int64_t n, int divisor, int digits) {
    fprintf(out, "%lld.%0*lld", (long long)(n / divisor), digits, (long long)(n % divisor));
}

static inline int sp_write(const sp_trace *t, FILE *out, int chrome_events) {
    if (!t || !out || !t->count || t->active >= 0) return -1;
    if (chrome_events) fputs("{\"traceEvents\":[", out);
    else {
#ifdef __cplusplus
        fputs("{\"version\":1,\"language\":\"C++\",\"title\":", out);
#else
        fputs("{\"version\":1,\"language\":\"C\",\"title\":", out);
#endif
        sp_quote(out, t->title);
        fputs(",\"spans\":[", out);
    }
    for (int i = 0; i < t->count; i++) {
        const sp_row *r = &t->rows[i];
        if (i) fputc(',', out);
        fputs("{\"name\":", out);
        sp_quote(out, r->name);
        if (chrome_events) {
            fputs(",\"ph\":\"X\",\"pid\":1,\"tid\":1,\"ts\":", out);
            sp_decimal(out, r->start, 1000, 3);
            fputs(",\"dur\":", out);
            sp_decimal(out, r->duration, 1000, 3);
            fprintf(out, ",\"args\":{\"failed\":%s}", r->failed ? "true" : "false");
        } else {
            fputs(",\"service\":", out);
            sp_quote(out, t->service);
            fputs(",\"parent\":", out);
            if (r->parent < 0) fputs("null", out);
            else fprintf(out, "%d", r->parent);
            fputs(",\"start\":", out);
            sp_decimal(out, r->start, 1000000, 6);
            fputs(",\"duration\":", out);
            sp_decimal(out, r->duration, 1000000, 6);
            fprintf(out, ",\"failed\":%s", r->failed ? "true" : "false");
            if (r->model[0]) {
                fputs(",\"model\":", out);
                sp_quote(out, r->model);
                fprintf(out, ",\"usage\":{\"input\":%lld,\"output\":%lld,\"usd\":",
                        (long long)r->input, (long long)r->output);
                sp_decimal(out, r->micro_usd < 0 ? 0 : r->micro_usd, 1000000, 6);
                fprintf(out, ",\"unpriced\":%d}", r->micro_usd < 0);
            }
        }
        fputc('}', out);
    }
    fputs("]}\n", out);
    return ferror(out) ? -1 : 0;
}
#endif
