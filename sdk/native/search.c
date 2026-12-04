#define _POSIX_C_SOURCE 200809L
#include "spanpic.h"

int main(void) {
    sp_trace trace;
    sp_row rows[4];
    if (sp_init(&trace, rows, 4, "Search", "catalog")) return 1;
    if (!sp_begin(&trace, "\xc0\xaf") || !sp_end(&trace, 0)) return 1;
    if (sp_begin(&trace, "Request")) return 1;
    /* Simulate a failed lookup followed by a successful fallback. */
    if (sp_begin(&trace, "Read index") || sp_end(&trace, 1)) return 1;
    if (sp_begin(&trace, "Read backup")) return 1;
    struct timespec wait = {0, 12000000};
    nanosleep(&wait, NULL);
    if (sp_end(&trace, 0)) return 1;
    if (sp_begin(&trace, "Answer \"café\"")) return 1;
    if (sp_usage(&trace, "sample", 120, 30, -1)) return 1;
    if (!sp_usage(&trace, "duplicate", 1, 2, 0)) return 1;
    if (sp_end(&trace, 0) || sp_end(&trace, 0)) return 1;
    if (!sp_begin(&trace, "Over capacity")) return 1;
    return sp_write(&trace, stdout, 0) || fflush(stdout) != 0;
}
