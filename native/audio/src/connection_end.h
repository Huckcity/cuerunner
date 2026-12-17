// Why a connection's read loop ended, and whether that is worth a line on stderr.
//
// A connection the engine lets go of mid-show is the one event the log must explain (#96:
// the NUC's e2e saw main's pipe close once, with nothing on either side to say which end
// let go). Most endings need no line: the client closed its end, or the engine is stopping
// and closed the handle itself. Anything else (a read the system failed) is printed with
// its error code, so the next time it happens it can be read rather than guessed at.
//
// The rule lives here, with no Windows header and no socket in it, so that
// tests/connection-end.cpp can hold it on any machine with a C++ compiler. The Windows
// error numbers are written out for the same reason; they are stable parts of the Win32 ABI.
#pragma once

#include <cerrno>
#include <string>

namespace ws {
namespace connection_end {

enum class Platform { Windows, Posix };

// Win32 error codes a named pipe's read reports when the client has gone.
constexpr unsigned long kErrorBrokenPipe = 109;        // ERROR_BROKEN_PIPE: the client closed its end
constexpr unsigned long kErrorNoData = 232;            // ERROR_NO_DATA: the pipe is being closed
constexpr unsigned long kErrorPipeNotConnected = 233;  // ERROR_PIPE_NOT_CONNECTED: no client on the instance

// True when `error` is the client hanging up, which every connection does once.
inline bool isHangUp(Platform platform, unsigned long error) {
  if (platform == Platform::Windows) {
    return error == kErrorBrokenPipe || error == kErrorNoData || error == kErrorPipeNotConnected;
  }
  return error == static_cast<unsigned long>(ECONNRESET);
}

// The line to print when a connection's read fails with `error`, or "" when the ending is an
// ordinary one. `stopping` is the engine closing its own handles, which fails a pending read
// with whatever the system says about a closed handle; that is the engine's doing, not news.
inline std::string readFailureNote(Platform platform, unsigned long error, bool stopping) {
  if (stopping || isHangUp(platform, error)) return {};
  return std::string("[cuerunner-audio] connection dropped (read failed, ") +
         (platform == Platform::Windows ? "error " : "errno ") + std::to_string(error) + ")";
}

}  // namespace connection_end
}  // namespace ws
