import { headingFromOrientation } from '@sun-and-soil/domain';

/**
 * Reads the phone's compass through the browser's device-orientation events.
 * Works on phones over HTTPS (or localhost). Computers have no compass, so the button is hidden there.
 */

type IOSOrientationEvent = typeof DeviceOrientationEvent & { requestPermission?: () => Promise<'granted' | 'denied'> };

export function compassAvailable(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.isSecureContext &&
    'DeviceOrientationEvent' in window &&
    window.matchMedia('(pointer: coarse)').matches
  );
}

/**
 * Starts listening and calls onHeading with each reading (degrees clockwise from north).
 * Must be called from a tap: iPhones ask the user for permission first.
 * Returns a function that stops listening.
 */
export async function startCompass(
  onHeading: (deg: number) => void,
  onProblem: (message: string) => void
): Promise<() => void> {
  const Orientation = DeviceOrientationEvent as IOSOrientationEvent;
  if (typeof Orientation.requestPermission === 'function') {
    try {
      if ((await Orientation.requestPermission()) !== 'granted') {
        onProblem('The compass needs permission. You can pick the direction yourself instead.');
        return () => {};
      }
    } catch {
      onProblem('The compass could not start. You can pick the direction yourself instead.');
      return () => {};
    }
  }

  let gotOne = false;
  const handle = (e: Event) => {
    const o = e as DeviceOrientationEvent & { webkitCompassHeading?: number };
    const deg = headingFromOrientation({ alpha: o.alpha, absolute: o.absolute, webkitCompassHeading: o.webkitCompassHeading });
    if (deg === null) return;
    gotOne = true;
    onHeading(deg);
  };

  // Android Chrome sends north-based readings as "deviceorientationabsolute"; iPhones use "deviceorientation".
  window.addEventListener('deviceorientationabsolute', handle);
  window.addEventListener('deviceorientation', handle);
  const timer = setTimeout(() => {
    if (!gotOne) onProblem('This phone did not give a compass reading. You can pick the direction yourself instead.');
  }, 3000);

  return () => {
    clearTimeout(timer);
    window.removeEventListener('deviceorientationabsolute', handle);
    window.removeEventListener('deviceorientation', handle);
  };
}
