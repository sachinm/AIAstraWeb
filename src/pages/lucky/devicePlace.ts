/** The phone's position, only ever to a tenth of a degree: about 10 km, enough for sunrise and not a home address. */
export interface DeviceAt {
  lat: number;
  lon: number;
  tz: string;
}

export function deviceAt(): Promise<DeviceAt> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('no geolocation'));
    const near = (n: number) => Math.round(n * 10) / 10;
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: near(p.coords.latitude), lon: near(p.coords.longitude), tz: Intl.DateTimeFormat().resolvedOptions().timeZone }),
      reject,
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 3_600_000 },
    );
  });
}

/** Where the phone is now, if the person already allowed it and it has moved from the stored place. Never prompts. */
export async function movedTo(stored: string): Promise<DeviceAt | null> {
  const m = /^geo:([-\d.]+),([-\d.]+),(.+)$/.exec(stored);
  if (!m || !navigator.permissions?.query) return null;
  try {
    if ((await navigator.permissions.query({ name: 'geolocation' })).state !== 'granted') return null;
    const at = await deviceAt();
    return at.lat === Number(m[1]) && at.lon === Number(m[2]) && at.tz === m[3] ? null : at;
  } catch {
    return null;
  }
}
