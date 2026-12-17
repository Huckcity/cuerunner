// When a connection's read ends, which endings the engine says something about (#96).
//
// The rule is in src/connection_end.h with no Windows header in it, so this runs on any
// machine with a C++ compiler; tests/connection-end.mjs compiles and runs it. The error
// numbers are written out rather than taken from <windows.h>: a table copied from the code
// it checks would prove nothing.
#include "connection_end.h"

#include <cerrno>
#include <cstdio>
#include <string>

using ws::connection_end::isHangUp;
using ws::connection_end::Platform;
using ws::connection_end::readFailureNote;

namespace {

int checks = 0;
int failures = 0;

void expect(const char* what, const std::string& got, const std::string& want) {
  checks++;
  if (got == want) return;
  failures++;
  std::printf("FAIL %s: got \"%s\", want \"%s\"\n", what, got.c_str(), want.c_str());
}

void expectTrue(const char* what, bool got, bool want) {
  checks++;
  if (got == want) return;
  failures++;
  std::printf("FAIL %s: got %s, want %s\n", what, got ? "true" : "false", want ? "true" : "false");
}

}  // namespace

int main() {
  // The client closing its end is every connection's last read; it says nothing.
  expectTrue("Windows broken pipe is a hang-up", isHangUp(Platform::Windows, 109), true);
  expectTrue("Windows pipe being closed is a hang-up", isHangUp(Platform::Windows, 232), true);
  expectTrue("Windows pipe not connected is a hang-up", isHangUp(Platform::Windows, 233), true);
  expectTrue("POSIX connection reset is a hang-up", isHangUp(Platform::Posix, ECONNRESET), true);
  expect("Windows hang-up is quiet", readFailureNote(Platform::Windows, 109, false), "");
  expect("POSIX hang-up is quiet", readFailureNote(Platform::Posix, ECONNRESET, false), "");

  // The engine closing its own handles while it stops fails the pending read; also quiet.
  expect("Windows abort while stopping is quiet", readFailureNote(Platform::Windows, 995, true), "");
  expect("Windows invalid handle while stopping is quiet", readFailureNote(Platform::Windows, 6, true), "");
  expect("POSIX bad descriptor while stopping is quiet", readFailureNote(Platform::Posix, EBADF, true), "");

  // Anything else is the case #96 could not explain: said, with the number.
  expect("Windows abort mid-show is said", readFailureNote(Platform::Windows, 995, false),
         "[cuerunner-audio] connection dropped (read failed, error 995)");
  expect("Windows more-data is said", readFailureNote(Platform::Windows, 234, false),
         "[cuerunner-audio] connection dropped (read failed, error 234)");
  expectTrue("Windows more-data is not a hang-up", isHangUp(Platform::Windows, 234), false);
  expect("POSIX bad descriptor mid-show is said", readFailureNote(Platform::Posix, EBADF, false),
         "[cuerunner-audio] connection dropped (read failed, errno " + std::to_string(EBADF) + ")");
  // A Windows number that happens to equal ECONNRESET on some platform is still Windows's.
  expectTrue("Windows reads Windows numbers only", isHangUp(Platform::Windows, ECONNRESET), false);

  std::printf("%d/%d checks passed\n", checks - failures, checks);
  return failures == 0 ? 0 : 1;
}
