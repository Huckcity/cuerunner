// cuerunner-audio — the Cuerunner native playback engine.
//
// Two modes:
//   serve      listen on a local socket and execute playback verbs (the app's path)
//   offline    render a script to a WAV with deterministic sample-level output (CI)
//
// Everything else (device enumeration, limits, capture tee) is a flag on those.
#include "engine.h"
#include "offline.h"
#include "ltc.h"
#include "protocol.h"
#include "transport.h"
#include "util.h"

#include <clocale>
#include <atomic>
#include <cerrno>
#include <chrono>
#include <csignal>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <memory>
#include <string>
#include <thread>
#include <vector>

#ifndef _WIN32
#include <dirent.h>
#include <signal.h>
#include <unistd.h>
#if defined(__linux__)
#include <sys/prctl.h>
#endif
#else
#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#include <windows.h>
#include <condition_variable>
#include <cstdint>
#include <mutex>
#include <string_view>
#endif

namespace {

ws::SocketServer* g_server = nullptr;
std::atomic<int> g_clientCount{0};

// With nobody connected, the engine must not keep a device open and a show playing: it
// silences everything and then exits unless a client comes back.
constexpr int kClientGraceSeconds = 3;

/** A dev declaration's ceiling. A protocol number is a small count; past this it is a typo. */

void onSignal(int) {
  if (g_server != nullptr) g_server->requestStop();
}

// `--test-probe-fault crash`: the list process dies as a driver fault killed it (#84), and
// leaves nothing behind on the machine that ran the test. On Linux it is SIGFPE, as alsa-lib
// raised, with the process marked non-dumpable first so systemd-coredump keeps no core of it
// on every run. On a Mac a fault signal would write a crash report into the home of whoever
// runs the tests (the Mac mini runs CI as its owner), so there it ends with SIGKILL, which
// writes none. On Windows the runtime ends a raised SIGFPE with exit code 3, and no report.
[[noreturn]] void raiseProbeFault() {
#if defined(__linux__)
  prctl(PR_SET_DUMPABLE, 0, 0, 0, 0);
  std::raise(SIGFPE);
#elif defined(__APPLE__)
  kill(getpid(), SIGKILL);
#else
  std::raise(SIGFPE);
#endif
  std::_Exit(3);
}

void usage() {
  std::fprintf(stderr,
               "cuerunner-audio %s\n"
               "usage:\n"
               "  cuerunner-audio --socket <path> [options]\n"
               "  cuerunner-audio --offline-render <script.json> --out <out.wav> [--events <events.jsonl>] [options]\n"
               "  cuerunner-audio --list-devices [--kind <devices|inputs|outputs|ltcInputs>] [options]\n"
               "options:\n"
               "  --backend <auto|wasapi|coreaudio|alsa|pulseaudio|jack|asio|silent|offline>\n"
               "  --device <id>              device id from --list-devices\n"
               "  --sample-rate <hz>         default 48000\n"
               "  --channels <n>             default: device channels\n"
               "  --exclusive <0|1>          request exclusive device access (WASAPI/CoreAudio)\n"
               "  --buffer-frames <n>        device period in frames, default 512\n"
               "  --capture <file.wav>       tee mixed output to a float WAV (dev/test)\n"
               "  --cache-max-bytes <n>      decoded cache byte budget (default: the declaration)\n"
               "  --cache-max-files <n>      decoded cache file count\n"
               "  --cache-max-file-bytes <n> files above this decoded size stream instead\n"
               "  --stream-preroll-ms <n>    decoded audio kept ahead per stream\n"
               "  --stream-max-bytes-per-voice <n>\n"
               "                             ring byte cap per streaming voice (0 = the declared bound)\n"
               "  --stream-max-total-bytes <n>\n"
               "                             total streaming budget (0 = no budget)\n"
               "  --schedule-horizon-ms <n>  how far ahead a stamped verb may be scheduled\n"
               "  --frames <n>               offline: render exactly this many frames\n"
               "  --test-inputs              offer the synthetic live inputs (test:tone, test:ramp)\n"
               "  --test-outputs             offer the test output devices (test:out-a, test:out-b); with\n"
               "                             --capture, each tees what it plays beside the capture\n"
               "  --test-read-delay-us <n>   tests: pause before every streaming read (a slow disk)\n"
               "  --test-probe-fault <crash|hang>\n"
               "                             tests: --list-devices --kind faults the way a driver can\n"
               "  --protocol                 print the wire declaration: the protocol, every verb, every event and the shared bounds\n"
               "  --version\n",
               ws::kEngineVersion);
}

bool nextValue(int argc, char** argv, int& index, std::string& out) {
  if (index + 1 >= argc) return false;
  out = argv[++index];
  return true;
}

bool parseArgs(int argc, char** argv, ws::EngineOptions& engine, std::string& socketPath, std::string& scriptPath,
               std::string& outPath, std::string& eventsPath, bool& listDevices, std::string& listKind,
               std::string& probeFault, bool& version, bool& protocol, int64_t& frames) {
  for (int i = 1; i < argc; i++) {
    const std::string arg = argv[i];
    std::string value;
    if (arg == "--socket") {
      if (!nextValue(argc, argv, i, socketPath)) return false;
    } else if (arg == "--backend") {
      if (!nextValue(argc, argv, i, engine.backend)) return false;
    } else if (arg == "--device") {
      if (!nextValue(argc, argv, i, engine.deviceId)) return false;
    } else if (arg == "--sample-rate") {
      if (!nextValue(argc, argv, i, value)) return false;
      engine.sampleRate = std::atoi(value.c_str());
    } else if (arg == "--channels") {
      if (!nextValue(argc, argv, i, value)) return false;
      engine.channels = std::atoi(value.c_str());
    } else if (arg == "--exclusive") {
      if (!nextValue(argc, argv, i, value)) return false;
      engine.exclusive = value == "1" || value == "true";
    } else if (arg == "--buffer-frames") {
      if (!nextValue(argc, argv, i, value)) return false;
      engine.bufferFrames = std::atoi(value.c_str());
    } else if (arg == "--capture") {
      if (!nextValue(argc, argv, i, engine.capturePath)) return false;
    } else if (arg == "--cache-max-bytes") {
      if (!nextValue(argc, argv, i, value)) return false;
      engine.cacheMaxBytes = std::atoll(value.c_str());
    } else if (arg == "--cache-max-files") {
      if (!nextValue(argc, argv, i, value)) return false;
      engine.cacheMaxFiles = std::atoi(value.c_str());
    } else if (arg == "--cache-max-file-bytes") {
      if (!nextValue(argc, argv, i, value)) return false;
      engine.cacheMaxFileBytes = std::atoll(value.c_str());
    } else if (arg == "--stream-preroll-ms") {
      if (!nextValue(argc, argv, i, value)) return false;
      engine.streamPrerollMs = std::atoll(value.c_str());
    } else if (arg == "--stream-max-bytes-per-voice") {
      if (!nextValue(argc, argv, i, value)) return false;
      engine.streamMaxBytesPerVoice = std::atoll(value.c_str());
    } else if (arg == "--stream-max-total-bytes") {
      if (!nextValue(argc, argv, i, value)) return false;
      engine.streamMaxTotalBytes = std::atoll(value.c_str());
    } else if (arg == "--schedule-horizon-ms") {
      if (!nextValue(argc, argv, i, value)) return false;
      engine.scheduleHorizonMs = std::atoll(value.c_str());
    } else if (arg == "--offline-render") {
      if (!nextValue(argc, argv, i, scriptPath)) return false;
    } else if (arg == "--out") {
      if (!nextValue(argc, argv, i, outPath)) return false;
    } else if (arg == "--events") {
      if (!nextValue(argc, argv, i, eventsPath)) return false;
    } else if (arg == "--frames") {
      if (!nextValue(argc, argv, i, value)) return false;
      frames = std::atoll(value.c_str());
    } else if (arg == "--test-inputs") {
      engine.testInputs = true;
    } else if (arg == "--test-outputs") {
      engine.testOutputs = true;
    } else if (arg == "--test-read-delay-us") {
      if (!nextValue(argc, argv, i, value)) return false;
      engine.testReadDelayUs = std::atoll(value.c_str());
    } else if (arg == "--list-devices") {
      listDevices = true;
    } else if (arg == "--kind") {
      if (!nextValue(argc, argv, i, listKind)) return false;
    } else if (arg == "--test-probe-fault") {
      if (!nextValue(argc, argv, i, probeFault)) return false;
    } else if (arg == "--protocol") {
      protocol = true;
    } else if (arg == "--version") {
      version = true;
    } else if (arg == "--help" || arg == "-h") {
      usage();
      std::exit(0);
    } else {
      std::fprintf(stderr, "unknown option '%s'\n", arg.c_str());
      return false;
    }
  }
  return true;
}

#ifndef _WIN32
// Every descriptor above stdio that the engine did not open itself, closed before it opens any.
//
// The app spawns the engine from Electron's main process with stdin, stdout and stderr only, but
// a POSIX child inherits every descriptor its parent had open without close-on-exec. Electron's
// main has dozens: resource packs, GPU caches, and the sockets of the renderer's IPC channel.
// While the engine held a copy of a renderer's channel, a renderer that died was never seen to
// die. Its socket stayed open, so Electron fired no render-process-gone, and the window was not
// reloaded, the crash was not explained and the engine was not told to silence. That was seen on
// Linux with Electron 45: the killed renderer was a zombie a minute later, and the window still
// reported it as alive. The engine opens its own socket by path and needs nothing inherited.
void closeInheritedDescriptors() {
#if defined(__linux__)
  const char* listing = "/proc/self/fd";
#else
  const char* listing = "/dev/fd";
#endif
  std::vector<int> inherited;
  if (DIR* dir = opendir(listing)) {
    const int own = dirfd(dir);
    while (dirent* entry = readdir(dir)) {
      char* end = nullptr;
      const long fd = std::strtol(entry->d_name, &end, 10);
      if (end == entry->d_name || *end != '\0') continue;
      if (fd > 2 && fd != own) inherited.push_back(static_cast<int>(fd));
    }
    closedir(dir);
  } else {
    // No listing to read: every number up to the limit, which is slower and just as thorough.
    long limit = sysconf(_SC_OPEN_MAX);
    if (limit < 0 || limit > 65536) limit = 65536;
    for (long fd = 3; fd < limit; ++fd) inherited.push_back(static_cast<int>(fd));
  }
  for (const int fd : inherited) close(fd);
}
#else
// Whether a pipe's name, as GetFileInformationByHandleEx gives it (`\LOCAL\mojo.2476.6136.118…`
// for Chromium's), is one end of a Mojo channel.
bool isMojoPipeName(std::wstring_view name) {
  return name.find(L"\\mojo.") != std::wstring_view::npos;
}

// Whether `handle` is one end of a Mojo channel. It can block: a query on a handle opened for
// synchronous I/O waits while another process sharing that handle is inside a call on it.
bool isMojoPipe(HANDLE handle) {
  if (GetFileType(handle) != FILE_TYPE_PIPE) return false;
  alignas(FILE_NAME_INFO) unsigned char buffer[sizeof(FILE_NAME_INFO) + 512 * sizeof(WCHAR)];
  if (!GetFileInformationByHandleEx(handle, FileNameInfo, buffer, sizeof buffer)) return false;
  const auto* info = reinterpret_cast<const FILE_NAME_INFO*>(buffer);
  return isMojoPipeName(std::wstring_view(info->FileName, info->FileNameLength / sizeof(WCHAR)));
}

// Every end of a Chromium Mojo channel the engine inherited, closed; nothing else is touched.
//
// The Windows form of closeInheritedDescriptors (#53). libuv starts every child with handle
// inheritance on and no list of the handles meant, so the engine inherits whatever Electron's main
// has marked inheritable at that instant. While Chromium launches a process of its own, that
// includes one end of the new process's Mojo channel. The app spawns the engine as the window's
// renderer launches, and on a hosted Windows runner with Electron 45 the engine held a renderer's
// channel in 4 runs of 8. A renderer that then died was never seen to die: no render-process-gone,
// no reload, no explanation, and the engine not told to silence.
//
// Only what was inherited is looked at, which is what carries the inherit flag (the engine opens
// nothing inheritable), apart from stdio; and of that, only Mojo pipes are closed. A query on one
// of main's synchronous handles can wait for as long as main is inside a call on it: one did, on
// every run, and held the first version of this scan short of the Mojo handle. So each handle is
// asked about on a thread of its own and given 250 ms; a handle that does not answer is left as it
// is, and its thread with it. All of it runs beside startup, which waits for none of it.
void closeInheritedMojoPipes() {
  std::thread([] {
    const HANDLE stdio[] = {GetStdHandle(STD_INPUT_HANDLE), GetStdHandle(STD_OUTPUT_HANDLE),
                            GetStdHandle(STD_ERROR_HANDLE)};
    DWORD expected = 0;
    if (!GetProcessHandleCount(GetCurrentProcess(), &expected)) expected = 0;
    std::vector<HANDLE> inherited;
    // Handle values are multiples of four. Stop once every handle there was has been seen, with
    // room for the engine's own opened meanwhile, or at a value no table this size reaches.
    DWORD seen = 0;
    for (uintptr_t value = 4; value < (uintptr_t{1} << 20) && seen < expected + 512; value += 4) {
      HANDLE handle = reinterpret_cast<HANDLE>(value);
      DWORD flags = 0;
      if (!GetHandleInformation(handle, &flags)) continue;
      ++seen;
      if (!(flags & HANDLE_FLAG_INHERIT)) continue;
      if (handle == stdio[0] || handle == stdio[1] || handle == stdio[2]) continue;
      inherited.push_back(handle);
    }
    struct Answer {
      std::mutex lock;
      std::condition_variable ready;
      bool given = false;
      bool mojo = false;
    };
    DWORD closed = 0;
    for (HANDLE handle : inherited) {
      auto answer = std::make_shared<Answer>();
      std::thread([answer, handle] {
        const bool mojo = isMojoPipe(handle);
        std::lock_guard<std::mutex> hold(answer->lock);
        answer->mojo = mojo;
        answer->given = true;
        answer->ready.notify_one();
      }).detach();
      std::unique_lock<std::mutex> hold(answer->lock);
      if (answer->ready.wait_for(hold, std::chrono::milliseconds(250), [&] { return answer->given; }) &&
          answer->mojo) {
        CloseHandle(handle);
        ++closed;
      }
    }
    if (closed > 0) std::fprintf(stderr, "[cuerunner-audio] let go of %lu inherited Mojo pipe(s)\n", closed);
  }).detach();
}
#endif

}  // namespace

int main(int argc, char** argv) {
#ifndef _WIN32
  // First, before anything here opens a descriptor of its own (closeInheritedDescriptors says why).
  closeInheritedDescriptors();
#else
  // First, so a renderer's channel is let go of as early as possible (closeInheritedMojoPipes).
  closeInheritedMojoPipes();
#endif
#ifdef _WIN32
  // A path arrives from the app as UTF-8, and this engine opens files with the C runtime's
  // narrow functions — `fopen`, `stat`, and the decoders' own `*_init_file`. On Windows
  // those read a narrow path in the machine's ANSI code page unless told otherwise, so any
  // character outside ASCII named a file that was not there: a show kept under "Théâtre",
  // and the demo's own audio for anybody whose Windows user name has an accent in it,
  // because the demo is copied into their profile. With the character type set to UTF-8
  // the runtime converts the path as the UTF-8 it is. Only the character type: the number
  // format stays the C locale's, which is what the JSON on the wire is written in. A
  // runtime too old to know the code page answers null and is left as it was.
  std::setlocale(LC_CTYPE, ".UTF8");
#endif
  // `--ltc-decode <file.wav> [--channel <n>]`: reads the LTC on one channel of a file and
  // prints every frame it found — the native timecode test's reader (ltc.h). Handled
  // before the engine's own flags, because it opens no engine at all.
  if (argc >= 3 && std::string(argv[1]) == "--ltc-decode") {
    int channel = 0;
    if (argc >= 5 && std::string(argv[3]) == "--channel") channel = std::atoi(argv[4]);
    return ws::printLtcDecode(argv[2], channel);
  }
  ws::EngineOptions engineOptions;
  std::string socketPath;
  std::string scriptPath;
  std::string outPath;
  std::string eventsPath;
  bool listDevices = false;
  std::string listKind;
  std::string probeFault;
  bool version = false;
  bool protocol = false;
  int64_t frames = -1;

  if (!parseArgs(argc, argv, engineOptions, socketPath, scriptPath, outPath, eventsPath, listDevices, listKind,
                 probeFault, version, protocol, frames)) {
    usage();
    return 2;
  }
  if (protocol) {
    // The declaration this engine carries, as JSON — the verbs it validates requests
    // with, the bounds both ends share and the protocol connections open with.
    // src/main/audio/audioWire.test.ts compares it with the ones in src/shared/audio.ts.
    const std::string declaration = ws::wireDeclarationJson();
    std::printf("%s\n", declaration.c_str());
    return 0;
  }
  if (version) {
    std::printf("{\"name\":\"cuerunner-audio\",\"version\":\"%s\",\"protocol\":%d}\n", ws::kEngineVersion,
                ws::kWireProtocolVersion);
    return 0;
  }
  if (!scriptPath.empty()) {
    ws::OfflineOptions options;
    options.scriptPath = scriptPath;
    options.outPath = outPath.empty() ? std::string("offline.wav") : outPath;
    options.eventsPath = eventsPath;
    options.maxFrames = frames;
    return ws::runOfflineRender(engineOptions, options);
  }
  if (listDevices && !listKind.empty()) {
    // A device list taken for the app, in a process of its own (src/main/audio/deviceProbe.ts).
    // Asking a driver what it has is the riskiest call the engine makes: alsa-lib 1.2.16 raises
    // SIGFPE inside its own direct-plugin probe on a machine that falls back to ALSA (#84), and
    // a driver can hang. Asked inside the engine that plays the show, either one stopped the
    // sound because somebody opened a menu. Here it takes down only this process, and the app
    // says the list could not be taken. The answer is the socket verb's own reply, from the
    // same handler, so the list cannot drift from what the engine would have said.
    if (listKind != "devices" && listKind != "inputs" && listKind != "outputs" && listKind != "ltcInputs") {
      std::fprintf(stderr, "unknown --kind '%s'\n", listKind.c_str());
      return 2;
    }
    if (probeFault == "crash") raiseProbeFault();
    if (probeFault == "hang") {
      for (;;) std::this_thread::sleep_for(std::chrono::seconds(60));
    }
    auto engine = std::make_unique<ws::Engine>(engineOptions);
    engine->configureForListing();
    bool shutdown = false;
    const std::string reply = ws::handleRequestLine(*engine, "{\"id\":1,\"verb\":\"" + listKind + "\"}", shutdown);
    std::printf("%s\n", reply.c_str());
    std::fflush(stdout);
    return 0;
  }
  if (listDevices) {
    // The engine is several MiB of embedded queues, and Windows gives a thread one MiB of
    // stack: every Engine lives on the heap, on every path, so startup cannot overflow
    // before the process has printed a word. (It did: main died with 0xC00000FD.)
    // Its options come in at construction because nothing here calls start(): the list is
    // of the backend the caller named, not of whatever the platform defaults to.
    auto engine = std::make_unique<ws::Engine>(engineOptions);
    std::vector<ws::DeviceDTO> devices;
    ws::EngineError error;
    if (!engine->devices(devices, error)) {
      std::fprintf(stderr, "cannot enumerate devices: %s\n", error.message.c_str());
      return 3;
    }
    std::printf("{\"devices\":[");
    for (size_t i = 0; i < devices.size(); i++) {
      const ws::DeviceDTO& device = devices[i];
      std::printf("%s{\"id\":\"%s\",\"name\":\"%s\",\"isDefault\":%s,\"channels\":%d,\"defaultSampleRate\":%d,"
                  "\"minSampleRate\":%d,\"maxSampleRate\":%d,\"exclusive\":%s}",
                  i == 0 ? "" : ",", ws::jsonEscape(device.id).c_str(), ws::jsonEscape(device.name).c_str(),
                  device.isDefault ? "true" : "false", device.channels, device.defaultSampleRate,
                  device.minSampleRate, device.maxSampleRate, device.exclusive ? "true" : "false");
    }
    std::printf("]}\n");
    return 0;
  }
  if (socketPath.empty()) {
    usage();
    return 2;
  }

  auto engine = std::make_unique<ws::Engine>();
  ws::EngineError startError;
  if (!engine->start(engineOptions, startError)) {
    std::fprintf(stderr, "audio engine failed to start: %s (%s)\n", startError.message.c_str(),
                 startError.code.c_str());
    return 3;
  }

  ws::SocketServer server(*engine);
  g_server = &server;
  engine->setEventCallback([&server, &engine](const ws::Event& event) {
    const std::string line = ws::eventLine(event, engine->sessionId());
    if (!line.empty()) server.broadcast(line);
  });

  std::signal(SIGINT, onSignal);
  std::signal(SIGTERM, onSignal);

  server.setClientCountCallback([](int count) {
    g_clientCount.store(count);
    if (count == 0) return;  // handled by the watchdog below
    std::fprintf(stderr, "[cuerunner-audio] client connected (%d)\n", count);
  });

  std::string listenError;
  if (!server.listen(socketPath, listenError)) {
    std::fprintf(stderr, "%s\n", listenError.c_str());
    engine->stop();
    return 3;
  }

  std::thread watchdog([&server, &engine] {
    // Give the first client a generous window to connect, then treat an empty room as
    // the end of the session.
    auto deadline = std::chrono::steady_clock::now() + std::chrono::seconds(10);
    bool silenced = false;
    for (;;) {
      std::this_thread::sleep_for(std::chrono::milliseconds(200));
      const int count = g_clientCount.load();
      if (count > 0) {
        deadline = std::chrono::steady_clock::now() + std::chrono::seconds(kClientGraceSeconds);
        silenced = false;
        continue;
      }
      if (std::chrono::steady_clock::now() < deadline) continue;
      if (!silenced) {
        std::fprintf(stderr, "[cuerunner-audio] no client connected; silencing and exiting\n");
        ws::CommandResultDTO ignored;
        ws::EngineError ignoredError;
        engine->stopAll(0.0, ignored, ignoredError);
        silenced = true;
        deadline = std::chrono::steady_clock::now() + std::chrono::seconds(kClientGraceSeconds);
        continue;
      }
      server.requestStop();
      return;
    }
  });
  watchdog.detach();

  server.serve();
  engine->stop();
  return 0;
}
