// The ASIO driver thread, with no driver: a task runs on it, and between tasks it dispatches
// Windows messages. A driver that starts its stream through a window or a timer it made on
// this thread hears nothing otherwise, and never calls the host back (#140).
#include "asio_thread.h"

#include <atomic>
#include <cstdio>

namespace {

int failures = 0;
void check(const char* name, bool condition) {
  if (!condition) failures++;
  std::printf("  %s %s\n", condition ? "ok  " : "FAIL", name);
}

std::atomic<int> ticks{0};
void CALLBACK onTimer(HWND, UINT, UINT_PTR, DWORD) { ticks++; }

template <typename Ready>
bool within(int ms, Ready ready) {
  for (int waited = 0; waited < ms; waited += 5) {
    if (ready()) return true;
    Sleep(5);
  }
  return ready();
}

}  // namespace

int main() {
  auto& thread = ws::asio::DriverThread::instance();
  const DWORD caller = GetCurrentThreadId();
  const DWORD driver = thread.run([]() { return GetCurrentThreadId(); });
  check("a task runs on the driver's thread, not the caller's", driver != caller);
  check("a task asked for from inside a task runs at once",
        thread.run([&]() { return thread.run([]() { return GetCurrentThreadId(); }); }) == driver);
  check("the thread is a single-threaded apartment", thread.run([]() {
          APTTYPE type = APTTYPE_NA;
          APTTYPEQUALIFIER qualifier = APTTYPEQUALIFIER_NONE;
          return SUCCEEDED(CoGetApartmentType(&type, &qualifier)) &&
                 (type == APTTYPE_STA || type == APTTYPE_MAINSTA);
        }));

  const UINT_PTR timer = thread.run([]() { return SetTimer(nullptr, 0, 10, onTimer); });
  check("a timer the driver set is made", timer != 0);
  check("the timer fires while the thread has no task", within(5000, []() { return ticks.load() >= 3; }));
  thread.run([timer]() { return KillTimer(nullptr, timer); });

  int answered = 0;
  for (int i = 0; i < 20000; i++) answered += thread.run([]() { return 1; });
  check("20,000 tasks in a row are all answered", answered == 20000);
  std::printf("%s\n", failures == 0 ? "asio-thread: passed" : "asio-thread: FAILED");
  std::fflush(stdout);
  return failures == 0 ? 0 : 1;
}
