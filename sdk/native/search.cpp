#include "spanpic.hpp"
#include <chrono>
#include <thread>

int main() {
    sp_trace trace;
    sp_row rows[8];
    if (sp_init(&trace, rows, 8, "Search", "catalog")) return 1;
    {
        spanpic::Scope request(trace, "Request");
        try {
            spanpic::Scope read(trace, "Read index");
            throw std::runtime_error("simulated timeout");
        } catch (const std::runtime_error&) {
            spanpic::Scope retry(trace, "Read backup");
            std::this_thread::sleep_for(std::chrono::milliseconds(12));
        }
        spanpic::Scope answer(trace, "Answer \"café\"");
        if (sp_usage(&trace, "sample", 120, 30, 4000)) return 1;
    }
    FILE* events = fopen("events.json", "wb");
    if (!events) return 1;
    int result = sp_write(&trace, events, 1);
    if (fclose(events) || result) return 1;
    return sp_write(&trace, stdout, 0) || fflush(stdout) != 0;
}
