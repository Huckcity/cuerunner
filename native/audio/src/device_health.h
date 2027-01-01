// Whether an open device has gone, for the main device, every extra one and every live input.
#pragma once

#include "miniaudio_setup.h"

namespace ws {

#if defined(MA_HAS_PULSEAUDIO)
/**
 * True once PulseAudio's own connection or stream has failed for good. miniaudio's loop
 * waits on without noticing, so its device stays `started` when the server dies and the
 * clock freezes with nothing said (#143). A suspended sink or a machine asleep leaves both
 * states ready, so this never takes a pause for a loss.
 *
 * The states are plain integers that the device's thread writes; the read is a poll, and
 * the next tick sees what this one missed. The caller holds the device open.
 */
inline bool pulseConnectionFailed(const ma_device& device) {
  using StateOf = int (*)(const void*);
  constexpr int kContextFailed = 5;  // PA_CONTEXT_FAILED; 6 is PA_CONTEXT_TERMINATED
  constexpr int kStreamFailed = 3;   // PA_STREAM_FAILED; 4 is PA_STREAM_TERMINATED
  if (device.pContext->backend != ma_backend_pulseaudio) return false;
  const auto& pulse = device.pContext->pulse;
  if (device.pulse.pPulseContext != nullptr &&
      reinterpret_cast<StateOf>(pulse.pa_context_get_state)(device.pulse.pPulseContext) >= kContextFailed) {
    return true;
  }
  const auto streamFailed = [&pulse](ma_ptr stream) {
    return stream != nullptr && reinterpret_cast<StateOf>(pulse.pa_stream_get_state)(stream) >= kStreamFailed;
  };
  return streamFailed(device.pulse.pStreamPlayback) || streamFailed(device.pulse.pStreamCapture);
}
#endif

/** True when a device that should be running has stopped, or will never play again. */
inline bool deviceGone(const ma_device& device) {
  const ma_device_state state = ma_device_get_state(&device);
  if (state == ma_device_state_stopped || state == ma_device_state_stopping) return true;
#if defined(MA_HAS_PULSEAUDIO)
  return pulseConnectionFailed(device);
#else
  return false;
#endif
}

/**
 * `ma_device_uninit` that returns for a device that has gone. It waits for the device's worker
 * without waking it, and PulseAudio's worker sleeps until its stream has something to say: a
 * stream that was killed while the server lives never does, and the close hung for good. The
 * stop wakes it first. Only a failed connection is stopped: miniaudio leaves the stop out of
 * its own uninit because it can hang on other backends after a sleep.
 */
inline void closeDevice(ma_device& device) {
#if defined(MA_HAS_PULSEAUDIO)
  if (pulseConnectionFailed(device) && ma_device_get_state(&device) == ma_device_state_started) ma_device_stop(&device);
#endif
  ma_device_uninit(&device);
}

}  // namespace ws
