#pragma once
#include "spanpic.h"
#include <exception>
#include <stdexcept>

namespace spanpic {
// Keep the trace and its row buffer alive for the lifetime of every scope.
class Scope {
    sp_trace& trace_;
    int exceptions_ = std::uncaught_exceptions();
    bool failed_ = false;
public:
    Scope(sp_trace& trace, const char* name) : trace_(trace) {
        if (sp_begin(&trace_, name)) throw std::runtime_error("Cannot start SpanPic step");
    }
    Scope(const Scope&) = delete;
    Scope& operator=(const Scope&) = delete;
    void fail() noexcept { failed_ = true; }
    ~Scope() noexcept {
        // A clock failure leaves the trace open. sp_write then rejects it.
        sp_end(&trace_, failed_ || std::uncaught_exceptions() > exceptions_);
    }
};
}
