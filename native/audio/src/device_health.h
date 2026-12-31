// Whether an open device has gone, for the main device and every extra one.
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
  return device.pulse.pStreamPlayback != nullptr &&
         reinterpret_cast<StateOf>(pulse.pa_stream_get_state)(device.pulse.pStreamPlayback) >= kStreamFailed;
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

}  // namespace ws
