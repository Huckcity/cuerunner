// The thread an ASIO driver lives on. No SDK in it, so tests/asio-thread.cpp proves it on any
// Windows machine, with no driver.
#pragma once

#if defined(_WIN32)

#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <windows.h>
#include <objbase.h>

#include <functional>
#include <future>
#include <memory>
#include <mutex>
#include <queue>
#include <thread>
#include <utility>

namespace ws {
namespace asio {

/**
 * The thread the driver lives on.
 *
 * ASIO drivers are in-process COM servers registered as `ThreadingModel=Apartment`, so they
 * can only be created, and called, from a single-threaded apartment. The engine's threads are
 * not that and cannot be made to be: miniaudio asks for the *multi*-threaded apartment on any
 * thread that initializes a context (`MA_COINIT_VALUE`), which on Windows happens for WASAPI
 * long before a show asks for ASIO, and a thread cannot change its apartment afterwards.
 * Making the engine's threads STA up front is not an option either: miniaudio's WASAPI device
 * notifications depend on the apartment it chose.
 *
 * So the backend owns one thread of its own, in an STA, and every driver call that is not the
 * driver's own callback runs there. Calls arrive as tasks through `run`, which blocks until
 * the answer is ready, so the caller's view is synchronous while the driver sees one thread.
 *
 * Between tasks the thread dispatches Windows messages. COM requires it of a single-threaded
 * apartment, which receives its calls as messages, and a driver may run its own start or its
 * timers through a window it made here; a thread that only waited would leave them undelivered.
 *
 * The thread is detached and lives as long as the process: a driver outlives any device, and
 * joining this thread at exit is a way to hang inside a driver's teardown.
 *
 * The one exception is the driver's callback thread, which is the driver's own: `outputReady`
 * and `getLatencies` are called from inside `processBlock` below and stay there. That is what
 * ASIO expects of a host — the interface has no proxy, and the driver is asking for those
 * calls from inside its own callback.
 */
class DriverThread {
 public:
  static DriverThread& instance() {
    static DriverThread thread;
    return thread;
  }

  template <typename Fn>
  auto run(Fn&& fn) -> decltype(fn()) {
    // Re-entrant by construction: a task that ends up here again (a call from inside a task)
    // would otherwise wait for itself.
    if (std::this_thread::get_id() == id_) return fn();

    using Result = decltype(fn());
    auto task = std::make_shared<std::packaged_task<Result()>>(std::forward<Fn>(fn));
    std::future<Result> answer = task->get_future();
    {
      std::lock_guard<std::mutex> lock(mutex_);
      queue_.emplace([task]() { (*task)(); });
    }
    SetEvent(wake_);
    return answer.get();
  }

 private:
  DriverThread() {
    // The constructor does not return until the worker has its apartment and an id: without
    // that, a `run` arriving in the gap would find `id_` still equal to the *caller's* thread
    // id and execute the task inline, on a thread with no apartment of its own — which is
    // the E_NOINTERFACE this whole class exists to avoid, arriving as "the driver could not
    // be loaded".
    std::promise<void> ready;
    std::future<void> started = ready.get_future();
    worker_ = std::thread([this, &ready]() {
      CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED);
      id_ = std::this_thread::get_id();
      ready.set_value();
      loop();
    });
    started.wait();
    worker_.detach();
  }
  DriverThread(const DriverThread&) = delete;
  DriverThread& operator=(const DriverThread&) = delete;

  void loop() {
    for (;;) {
      std::function<void()> task;
      {
        std::lock_guard<std::mutex> lock(mutex_);
        if (!queue_.empty()) {
          task = std::move(queue_.front());
          queue_.pop();
        }
      }
      if (task) {
        task();
        continue;
      }
      MSG message;
      while (PeekMessageW(&message, nullptr, 0, 0, PM_REMOVE)) {
        TranslateMessage(&message);
        DispatchMessageW(&message);
      }
      // The event stays set for a task queued since the look above, so none is slept through.
      MsgWaitForMultipleObjectsEx(1, &wake_, INFINITE, QS_ALLINPUT, MWMO_INPUTAVAILABLE);
    }
  }

  std::thread worker_;
  std::thread::id id_;  // set by the worker before the constructor returns
  std::mutex mutex_;
  HANDLE wake_ = CreateEventW(nullptr, FALSE, FALSE, nullptr);  // auto-reset
  std::queue<std::function<void()>> queue_;
};

}  // namespace asio
}  // namespace ws

#endif  // _WIN32
